// ============================================================
// PULSE API - Rutas de Autenticación
// ============================================================
const { Router } = require('express');
const { body } = require('express-validator');
const { authenticate } = require('../middleware/auth');
const {
    register,
    login,
    refresh,
    getProfile,
    updateProfile,
    changePassword,
} = require('../controllers/auth.controller');

const router = Router();

// ============================================================
// Validaciones
// ============================================================
const registerValidation = [
    body('name')
        .trim()
        .notEmpty().withMessage('El nombre es requerido')
        .isLength({ min: 2, max: 100 }).withMessage('El nombre debe tener entre 2 y 100 caracteres'),
    body('email')
        .trim()
        .notEmpty().withMessage('El email es requerido')
        .isEmail().withMessage('Email inválido')
        .normalizeEmail(),
    body('password')
        .notEmpty().withMessage('La contraseña es requerida')
        .isLength({ min: 8, max: 128 }).withMessage('La contraseña debe tener al menos 8 caracteres')
        .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('La contraseña debe contener mayúsculas, minúsculas y números'),
    body('phone')
        .trim()
        .notEmpty().withMessage('El teléfono es requerido')
        .matches(/^\+?[\d\s\-()]{7,20}$/).withMessage('Teléfono inválido'),
    body('cedula')
        .trim()
        .notEmpty().withMessage('La cédula es requerida')
        .matches(/^\d{6,15}$/).withMessage('Cédula inválida (solo números, 6-15 dígitos)'),
];

const loginValidation = [
    body('email')
        .trim()
        .notEmpty().withMessage('El email es requerido')
        .isEmail().withMessage('Email inválido')
        .normalizeEmail(),
    body('password')
        .notEmpty().withMessage('La contraseña es requerida'),
];

const refreshValidation = [
    body('refreshToken')
        .notEmpty().withMessage('El refresh token es requerido'),
];

const updateProfileValidation = [
    body('name')
        .optional()
        .trim()
        .isLength({ min: 2, max: 100 }).withMessage('El nombre debe tener entre 2 y 100 caracteres'),
    body('phone')
        .optional()
        .trim()
        .matches(/^\+?[\d\s\-()]{7,20}$/).withMessage('Teléfono inválido'),
    body('cedula')
        .optional()
        .trim()
        .matches(/^\d{6,15}$/).withMessage('Cédula inválida (solo números, 6-15 dígitos)'),
];

const changePasswordValidation = [
    body('currentPassword')
        .notEmpty().withMessage('La contraseña actual es requerida'),
    body('newPassword')
        .notEmpty().withMessage('La nueva contraseña es requerida')
        .isLength({ min: 8, max: 128 }).withMessage('La nueva contraseña debe tener al menos 8 caracteres')
        .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('La nueva contraseña debe contener mayúsculas, minúsculas y números'),
];

// ============================================================
// Rutas públicas
// ============================================================
router.post('/register', registerValidation, register);
router.post('/login', loginValidation, login);
router.post('/refresh', refreshValidation, refresh);

// ============================================================
// Rutas protegidas (requieren autenticación)
// ============================================================
router.get('/me', authenticate, getProfile);
router.put('/me', authenticate, updateProfileValidation, updateProfile);
router.put('/me/password', authenticate, changePasswordValidation, changePassword);

module.exports = router;
