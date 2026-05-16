// ============================================================
// PULSE API - Rutas de Pagos
// ============================================================
const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const {
    initiateC2P,
    confirmC2P,
    getC2PStatus,
    createStripeIntent,
    handleStripeWebhook,
    getTransactions,
} = require('../controllers/payment.controller');

const router = Router();

// ────────────────────────────────────────────────────────────
// Webhook de Stripe — DEBE ir ANTES del middleware authenticate
// porque Stripe envía su propio raw body y no usa JWT.
// ────────────────────────────────────────────────────────────
router.post('/stripe/webhook', handleStripeWebhook);

// ────────────────────────────────────────────────────────────
// Rutas protegidas (requieren autenticación)
// ────────────────────────────────────────────────────────────
router.use(authenticate);

// ── C2P (Pago Móvil Venezuela) ────────────────────────────
// POST /api/payment/c2p/initiate — Iniciar pago C2P
router.post('/c2p/initiate', initiateC2P);

// POST /api/payment/c2p/confirm — Confirmar pago C2P con OTP
router.post('/c2p/confirm', confirmC2P);

// GET /api/payment/c2p/status/:transactionId — Estado de transacción C2P
router.get('/c2p/status/:transactionId', getC2PStatus);

// ── Stripe ────────────────────────────────────────────────
// POST /api/payment/stripe/create-intent — Crear PaymentIntent
router.post('/stripe/create-intent', createStripeIntent);

// ── Transacciones ────────────────────────────────────────
// GET /api/payment/transactions — Listar transacciones del usuario
router.get('/transactions', getTransactions);

module.exports = router;
