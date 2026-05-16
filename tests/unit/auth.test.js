// ============================================================
// PULSE - Tests de Autenticación
// CRÍTICO #1: Login/Register deben funcionar antes del deploy
// ============================================================
const request = require('supertest');
const { app, generateTestToken, authHeaders } = require('../helpers/setup');

// Mock de la base de datos
jest.mock('../../backend/config/db', () => {
    const users = [];
    const refreshTokens = [];
    let userIdCounter = 1;

    return {
        query: jest.fn().mockImplementation((text, params) => {
            // --- REGISTER ---
            if (text.includes('INSERT INTO users')) {
                const user = {
                    id: `00000000-0000-0000-0000-00000000000${userIdCounter++}`,
                    full_name: params[1],
                    email: params[2],
                    password_hash: params[3],
                    phone: params[4] || null,
                    cedula: params[5] || null,
                    created_at: new Date(),
                };
                users.push(user);
                return { rows: [user] };
            }

            // --- FIND BY EMAIL ---
            if (text.includes('SELECT * FROM users WHERE email')) {
                const user = users.find(u => u.email === params[0]);
                return { rows: user ? [user] : [] };
            }

            // --- FIND BY ID ---
            if (text.includes('SELECT * FROM users WHERE id')) {
                const user = users.find(u => u.id === params[0]);
                return { rows: user ? [{
                    id: user.id,
                    full_name: user.full_name,
                    email: user.email,
                    phone: user.phone,
                    cedula: user.cedula,
                    created_at: user.created_at,
                }] : [] };
            }

            // --- UPDATE ---
            if (text.includes('UPDATE users')) {
                const user = users.find(u => u.id === params[params.length - 1]);
                if (user) {
                    if (params[0]) user.full_name = params[0];
                    if (params[1]) user.email = params[1];
                    if (params[2]) user.phone = params[2];
                }
                return { rows: [user] };
            }

            // --- REFRESH TOKENS ---
            if (text.includes('INSERT INTO refresh_tokens')) {
                refreshTokens.push({ token_hash: params[1], user_id: params[0] });
                return { rows: [{ id: 'rt-1' }] };
            }
            if (text.includes('SELECT * FROM refresh_tokens WHERE token_hash')) {
                const rt = refreshTokens.find(t => t.token_hash === params[0]);
                return { rows: rt ? [{ ...rt, expires_at: new Date(Date.now() + 86400000) }] : [] };
            }

            return { rows: [] };
        }),
        pool: { on: jest.fn() },
        testConnection: jest.fn().mockResolvedValue(true),
    };
});

// Forzar bcrypt para tests
jest.mock('bcryptjs', () => ({
    hash: jest.fn().mockResolvedValue('$2a$12$hashedpassword1234567890abcdef'),
    compare: jest.fn().mockImplementation((plain, hash) => {
        // Simular: "password123" es correcto para cualquier hash
        return Promise.resolve(plain === 'password123');
    }),
}));

describe('🔐 Auth API', () => {
    // ──────────────────────────────────────────────
    // REGISTER
    // ──────────────────────────────────────────────
    describe('POST /api/auth/register', () => {
        const validUser = {
            fullName: 'Usuario Test',
            email: 'test@pulse.store',
            password: 'password123',
            phone: '04121234567',
            cedula: 'V12345678',
        };

        test('✅ Registro exitoso devuelve 201 + token', async () => {
            const res = await request(app)
                .post('/api/auth/register')
                .send(validUser);
            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('token');
            expect(res.body).toHaveProperty('user');
            expect(res.body.user).toHaveProperty('email', 'test@pulse.store');
        });

        test('❌ Email duplicado devuelve 409', async () => {
            const res = await request(app)
                .post('/api/auth/register')
                .send(validUser);
            expect(res.status).toBe(409);
            expect(res.body).toHaveProperty('error');
        });

        test('❌ Campos faltantes devuelven 400', async () => {
            const res = await request(app)
                .post('/api/auth/register')
                .send({ fullName: 'Solo nombre' });
            expect(res.status).toBe(400);
        });

        test('❌ Email inválido devuelve 400', async () => {
            const res = await request(app)
                .post('/api/auth/register')
                .send({ ...validUser, email: 'invalido' });
            expect(res.status).toBe(400);
        });

        test('❌ Password muy corto devuelve 400', async () => {
            const res = await request(app)
                .post('/api/auth/register')
                .send({ ...validUser, email: 'otro@pulse.store', password: '123' });
            expect(res.status).toBe(400);
        });
    });

    // ──────────────────────────────────────────────
    // LOGIN
    // ──────────────────────────────────────────────
    describe('POST /api/auth/login', () => {
        test('✅ Login exitoso devuelve 200 + token', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({ email: 'test@pulse.store', password: 'password123' });
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('token');
            expect(res.body).toHaveProperty('user');
        });

        test('❌ Email inexistente devuelve 401', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({ email: 'noexiste@pulse.store', password: 'password123' });
            expect(res.status).toBe(401);
        });

        test('❌ Password incorrecto devuelve 401', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({ email: 'test@pulse.store', password: 'wrongpassword' });
            expect(res.status).toBe(401);
        });
    });

    // ──────────────────────────────────────────────
    // GET ME (Perfil)
    // ──────────────────────────────────────────────
    describe('GET /api/auth/me', () => {
        test('✅ Token válido devuelve usuario', async () => {
            const token = generateTestToken();
            const res = await request(app)
                .get('/api/auth/me')
                .set(authHeaders(token));
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('user');
        });

        test('❌ Sin token devuelve 401', async () => {
            const res = await request(app).get('/api/auth/me');
            expect(res.status).toBe(401);
        });

        test('❌ Token inválido devuelve 401', async () => {
            const res = await request(app)
                .get('/api/auth/me')
                .set({ Authorization: 'Bearer token_invalido' });
            expect(res.status).toBe(401);
        });
    });
});
