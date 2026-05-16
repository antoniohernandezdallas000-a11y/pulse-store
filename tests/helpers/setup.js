// ============================================================
// PULSE - Setup de Tests
// ============================================================
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key_32_chars_minimum!!';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_32_chars_min!!';
process.env.STRIPE_SECRET_KEY = 'sk_test_mock';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_mock';
process.env.MERCHANT_ID = 'TEST-MERCHANT-001';
process.env.MERCHANT_PHONE = '04121234567';
process.env.MERCHANT_CEDULA = 'V12345678';
process.env.MERCHANT_BANK_CODE = '0171';
process.env.BANK_API_URL = 'https://mock-bank-api.test';
process.env.BANK_API_KEY = 'mock_key';
process.env.DB_HOST = 'localhost';
process.env.DB_NAME = 'pulse_test';
process.env.DB_USER = 'test';
process.env.DB_PASSWORD = 'test';
process.env.PORT = '0'; // random port for supertest

const app = require('../../backend/server');
const jwt = require('jsonwebtoken');

// Generar token JWT de prueba
const generateTestToken = (overrides = {}) => {
    return jwt.sign(
        {
            userId: overrides.userId || '00000000-0000-0000-0000-000000000001',
            email: overrides.email || 'test@pulse.store',
            role: overrides.role || 'user',
        },
        process.env.JWT_SECRET,
        { expiresIn: '15m' }
    );
};

// Headers de autenticación para tests
const authHeaders = (token) => ({
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
});

module.exports = { app, generateTestToken, authHeaders };
