// ============================================================
// PULSE - Configuración Stripe
// ============================================================
const Stripe = require('stripe');

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder', {
    apiVersion: '2024-11-20.acacia',
});

const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_placeholder';
const STRIPE_CURRENCY = process.env.STRIPE_CURRENCY || 'usd';

module.exports = { stripe, STRIPE_WEBHOOK_SECRET, STRIPE_CURRENCY };
