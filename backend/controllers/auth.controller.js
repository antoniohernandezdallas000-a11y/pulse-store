// ============================================================
// PULSE API - Controlador de Autenticación
// ============================================================
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { validationResult } = require('express-validator');
const { query } = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'pulse_dev_secret_change_in_production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const REFRESH_TOKEN_EXPIRES_DAYS = parseInt(process.env.REFRESH_TOKEN_EXPIRES_DAYS) || 7;

// ============================================================
// Helpers
// ============================================================

/**
 * Genera un access token JWT
 */
const generateAccessToken = (user) => {
    return jwt.sign(
        { userId: user.id, email: user.email, role: user.role || 'user' },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );
};

/**
 * Genera un refresh token aleatorio y lo almacena hasheado en BD
 */
const generateRefreshToken = async (userId) => {
    const rawToken = crypto.randomBytes(64).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_EXPIRES_DAYS);

    await query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [userId, tokenHash, expiresAt]
    );

    return rawToken;
};

/**
 * Limpia refresh tokens expirados de un usuario
 */
const cleanExpiredRefreshTokens = async (userId) => {
    await query(
        `DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at < NOW()`,
        [userId]
    );
};

/**
 * Serializa el usuario para la respuesta (sin campos sensibles)
 */
const serializeUser = (user) => ({
    id: user.id,
    fullName: user.full_name || user.name,
    email: user.email,
    phone: user.phone,
    cedula: user.cedula,
    role: user.role || 'user',
    avatar: user.avatar || null,
    createdAt: user.created_at || user.createdAt,
});

/**
 * Valida resultados de express-validator y responde 422 si hay errores
 */
const validateRequest = (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(422).json({
            error: 'Datos inválidos',
            code: 'VALIDATION_ERROR',
            details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
        });
    }
    return null;
};

// ============================================================
// POST /api/auth/register
// ============================================================
const register = async (req, res) => {
    const validationError = validateRequest(req, res);
    if (validationError) return;

    const { name, email, password, phone, cedula } = req.body;

    try {
        // Verificar si el email ya existe
        const existingUser = await query(
            `SELECT id FROM users WHERE email = $1`,
            [email.toLowerCase().trim()]
        );

        if (existingUser.rows.length > 0) {
            return res.status(409).json({
                error: 'El email ya está registrado',
                code: 'EMAIL_EXISTS',
            });
        }

        // Verificar si la cédula ya existe
        const existingCedula = await query(
            `SELECT id FROM users WHERE cedula = $1`,
            [cedula.trim()]
        );

        if (existingCedula.rows.length > 0) {
            return res.status(409).json({
                error: 'La cédula ya está registrada',
                code: 'CEDULA_EXISTS',
            });
        }

        // Hash de la contraseña
        const salt = await bcrypt.genSalt(12);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Crear usuario
        const result = await query(
            `INSERT INTO users (full_name, email, password_hash, phone, cedula, role)
             VALUES ($1, $2, $3, $4, $5, 'user')
             RETURNING id, full_name, email, phone, cedula, role, created_at`,
            [name.trim(), email.toLowerCase().trim(), hashedPassword, phone.trim(), cedula.trim()]
        );

        const newUser = result.rows[0];

        // Generar tokens
        const token = generateAccessToken(newUser);
        const refreshToken = await generateRefreshToken(newUser.id);

        res.status(201).json({
            user: serializeUser(newUser),
            token,
            refreshToken,
        });
    } catch (err) {
        console.error('Error en register:', err);
        res.status(500).json({
            error: 'Error al registrar usuario',
            code: 'REGISTER_ERROR',
        });
    }
};

// ============================================================
// POST /api/auth/login
// ============================================================
const login = async (req, res) => {
    const validationError = validateRequest(req, res);
    if (validationError) return;

    const { email, password } = req.body;

    try {
        // Buscar usuario por email
        const result = await query(
            `SELECT id, full_name, email, password_hash, phone, cedula, role, avatar, created_at
             FROM users WHERE email = $1`,
            [email.toLowerCase().trim()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                error: 'Credenciales inválidas',
                code: 'INVALID_CREDENTIALS',
            });
        }

        const user = result.rows[0];

        // Verificar contraseña
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({
                error: 'Credenciales inválidas',
                code: 'INVALID_CREDENTIALS',
            });
        }

        // Limpiar tokens expirados
        await cleanExpiredRefreshTokens(user.id);

        // Generar tokens
        const token = generateAccessToken(user);
        const refreshToken = await generateRefreshToken(user.id);

        res.json({
            user: serializeUser(user),
            token,
            refreshToken,
        });
    } catch (err) {
        console.error('Error en login:', err);
        res.status(500).json({
            error: 'Error al iniciar sesión',
            code: 'LOGIN_ERROR',
        });
    }
};

// ============================================================
// POST /api/auth/refresh
// ============================================================
const refresh = async (req, res) => {
    const validationError = validateRequest(req, res);
    if (validationError) return;

    const { refreshToken } = req.body;

    try {
        const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

        // Buscar el token en BD
        const result = await query(
            `SELECT rt.id, rt.user_id, u.email, u.role, u.full_name, u.phone, u.cedula, u.avatar, u.created_at
             FROM refresh_tokens rt
             JOIN users u ON u.id = rt.user_id
             WHERE rt.token_hash = $1 AND rt.expires_at > NOW()
             AND rt.revoked_at IS NULL`,
            [tokenHash]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                error: 'Refresh token inválido o expirado',
                code: 'INVALID_REFRESH_TOKEN',
            });
        }

        const user = result.rows[0];

        // Revocar el refresh token usado (rotación)
        await query(
            `UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1`,
            [result.rows[0].id]
        );

        // Generar nuevos tokens
        const token = generateAccessToken(user);
        const newRefreshToken = await generateRefreshToken(user.id);

        res.json({
            user: serializeUser(user),
            token,
            refreshToken: newRefreshToken,
        });
    } catch (err) {
        console.error('Error en refresh:', err);
        res.status(500).json({
            error: 'Error al renovar token',
            code: 'REFRESH_ERROR',
        });
    }
};

// ============================================================
// GET /api/auth/me
// ============================================================
const getProfile = async (req, res) => {
    try {
        const result = await query(
            `SELECT id, full_name, email, phone, cedula, role, avatar, created_at, updated_at
             FROM users WHERE id = $1`,
            [req.user.userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Usuario no encontrado',
                code: 'USER_NOT_FOUND',
            });
        }

        res.json({
            user: serializeUser(result.rows[0]),
        });
    } catch (err) {
        console.error('Error en getProfile:', err);
        res.status(500).json({
            error: 'Error al obtener perfil',
            code: 'PROFILE_ERROR',
        });
    }
};

// ============================================================
// PUT /api/auth/me
// ============================================================
const updateProfile = async (req, res) => {
    const validationError = validateRequest(req, res);
    if (validationError) return;

    const { name, phone, cedula } = req.body;

    try {
        // Verificar que el usuario existe
        const userCheck = await query(
            `SELECT id FROM users WHERE id = $1`,
            [req.user.userId]
        );

        if (userCheck.rows.length === 0) {
            return res.status(404).json({
                error: 'Usuario no encontrado',
                code: 'USER_NOT_FOUND',
            });
        }

        // Si se actualiza cédula, verificar que no exista ya
        if (cedula) {
            const cedulaCheck = await query(
                `SELECT id FROM users WHERE cedula = $1 AND id != $2`,
                [cedula.trim(), req.user.userId]
            );

            if (cedulaCheck.rows.length > 0) {
                return res.status(409).json({
                    error: 'La cédula ya está registrada por otro usuario',
                    code: 'CEDULA_EXISTS',
                });
            }
        }

        // Construir UPDATE dinámico
        const fields = [];
        const values = [];
        let paramIndex = 1;

        if (name) {
            fields.push(`full_name = $${paramIndex++}`);
            values.push(name.trim());
        }
        if (phone) {
            fields.push(`phone = $${paramIndex++}`);
            values.push(phone.trim());
        }
        if (cedula) {
            fields.push(`cedula = $${paramIndex++}`);
            values.push(cedula.trim());
        }

        fields.push(`updated_at = NOW()`);

        if (fields.length === 1) {
            // Solo updated_at, no hay cambios
            return res.json({
                user: serializeUser({ id: req.user.userId, ...req.body, email: req.user.email }),
                message: 'Sin cambios',
            });
        }

        values.push(req.user.userId);

        const result = await query(
            `UPDATE users SET ${fields.join(', ')} WHERE id = $${paramIndex}
             RETURNING id, full_name, email, phone, cedula, role, avatar, created_at, updated_at`,
            values
        );

        res.json({
            user: serializeUser(result.rows[0]),
            message: 'Perfil actualizado correctamente',
        });
    } catch (err) {
        console.error('Error en updateProfile:', err);
        res.status(500).json({
            error: 'Error al actualizar perfil',
            code: 'UPDATE_PROFILE_ERROR',
        });
    }
};

// ============================================================
// PUT /api/auth/me/password
// ============================================================
const changePassword = async (req, res) => {
    const validationError = validateRequest(req, res);
    if (validationError) return;

    const { currentPassword, newPassword } = req.body;

    try {
        // Obtener usuario con su password actual
        const result = await query(
            `SELECT id, password_hash FROM users WHERE id = $1`,
            [req.user.userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Usuario no encontrado',
                code: 'USER_NOT_FOUND',
            });
        }

        const user = result.rows[0];

        // Verificar contraseña actual
        const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({
                error: 'La contraseña actual es incorrecta',
                code: 'INVALID_PASSWORD',
            });
        }

        // Verificar que la nueva sea diferente
        const isSame = await bcrypt.compare(newPassword, user.password_hash);
        if (isSame) {
            return res.status(400).json({
                error: 'La nueva contraseña debe ser diferente a la actual',
                code: 'SAME_PASSWORD',
            });
        }

        // Hash de la nueva contraseña
        const salt = await bcrypt.genSalt(12);
        const hashedPassword = await bcrypt.hash(newPassword, salt);

        await query(
            `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
            [hashedPassword, req.user.userId]
        );

        // Revocar todos los refresh tokens del usuario (medida de seguridad)
        await query(
            `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
            [req.user.userId]
        );

        res.json({
            message: 'Contraseña actualizada correctamente',
        });
    } catch (err) {
        console.error('Error en changePassword:', err);
        res.status(500).json({
            error: 'Error al cambiar contraseña',
            code: 'CHANGE_PASSWORD_ERROR',
        });
    }
};

module.exports = {
    register,
    login,
    refresh,
    getProfile,
    updateProfile,
    changePassword,
};
