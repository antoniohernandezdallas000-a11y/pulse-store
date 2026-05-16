// ============================================================
// PULSE API - Controlador de Pagos (C2P + Stripe)
// ============================================================
const { query } = require('../config/db');
const { stripe, STRIPE_WEBHOOK_SECRET } = require('../config/stripe');
const {
    BANKS,
    MERCHANT,
    isValidVenezuelanPhone,
    isValidVenezuelanId,
} = require('../config/c2p');
const crypto = require('crypto');

// ============================================================
// HELPERS
// ============================================================

/**
 * Genera una referencia única para cada transacción
 */
const generateReference = () => {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `PULSE-${timestamp}-${random}`;
};

/**
 * Simula el envío de OTP al teléfono del cliente
 */
const simulateSendOTP = async (phone) => {
    // En producción aquí se integraría con Twilio, AWS SNS, etc.
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    console.log(`[C2P-SIM] OTP enviado al ${phone}: ${otp}`);
    return otp;
};

// ============================================================
// C2P — INICIAR PAGO
// ============================================================
const initiateC2P = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { cedula, phone, bankCode, amount, orderId } = req.body;

        // ── Validaciones ──
        if (!cedula || !phone || !bankCode || !amount || !orderId) {
            return res.status(400).json({
                success: false,
                error: 'Todos los campos son requeridos: cedula, phone, bankCode, amount, orderId',
                code: 'MISSING_FIELDS',
            });
        }

        // Validar cédula venezolana
        if (!isValidVenezuelanId(cedula)) {
            return res.status(400).json({
                success: false,
                error: 'Formato de cédula inválido. Ej: V12345678',
                code: 'INVALID_CEDULA',
            });
        }

        // Validar teléfono venezolano
        const cleanPhone = phone.replace(/[\s-]/g, '');
        if (!isValidVenezuelanPhone(cleanPhone)) {
            return res.status(400).json({
                success: false,
                error: 'Formato de teléfono inválido. Ej: 04121234567',
                code: 'INVALID_PHONE',
            });
        }

        // Validar código de banco
        const bank = BANKS.find((b) => b.code === bankCode);
        if (!bank) {
            return res.status(400).json({
                success: false,
                error: `Código de banco inválido. Bancos soportados: ${BANKS.map((b) => `${b.code} (${b.name})`).join(', ')}`,
                code: 'INVALID_BANK',
            });
        }

        const parsedAmount = parseFloat(amount);
        if (isNaN(parsedAmount) || parsedAmount <= 0) {
            return res.status(400).json({
                success: false,
                error: 'El monto debe ser un número positivo',
                code: 'INVALID_AMOUNT',
            });
        }

        // Verificar que la orden existe y pertenece al usuario
        const orderCheck = await query(
            'SELECT id, status, payment_status, total_usd FROM orders WHERE id = $1 AND user_id = $2',
            [orderId, userId]
        );

        if (orderCheck.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Orden no encontrada',
                code: 'ORDER_NOT_FOUND',
            });
        }

        const order = orderCheck.rows[0];

        if (order.payment_status === 'paid') {
            return res.status(400).json({
                success: false,
                error: 'Esta orden ya fue pagada',
                code: 'ORDER_ALREADY_PAID',
            });
        }

        // ── Simular llamada a API del banco ──
        const sessionId = crypto.randomUUID();
        const reference = generateReference();
        const otp = await simulateSendOTP(cleanPhone);

        // Guardar OTP en memoria para simulación (en producción iría a Redis/BD cifrado)
        // Usamos una tabla temporal o variable — para este ejemplo lo guardamos en la transacción
        const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

        // ── Guardar transacción ──
        const transactionResult = await query(
            `INSERT INTO transactions
                 (order_id, user_id, payment_method, status, amount_usd,
                  c2p_session_id, c2p_bank_code, c2p_cedula, c2p_phone, c2p_otp_hash, c2p_reference)
             VALUES ($1, $2, 'c2p', 'pending', $3, $4, $5, $6, $7, $8, $9)
             RETURNING *`,
            [
                orderId,
                userId,
                Math.round(parsedAmount * 100) / 100,
                sessionId,
                bankCode,
                cedula,
                cleanPhone,
                hashedOtp,
                reference,
            ]
        );

        return res.status(201).json({
            success: true,
            message: 'Pago C2P iniciado. Se ha enviado un OTP al teléfono registrado.',
            transaction: transactionResult.rows[0],
            session_id: sessionId,
            reference,
        });
    } catch (err) {
        console.error('[PaymentController] initiateC2P error:', err.message);
        return next(err);
    }
};

// ============================================================
// C2P — CONFIRMAR PAGO CON OTP
// ============================================================
const confirmC2P = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { transactionId, otp } = req.body;

        if (!transactionId || !otp) {
            return res.status(400).json({
                success: false,
                error: 'transactionId y otp son requeridos',
                code: 'MISSING_FIELDS',
            });
        }

        // Validar OTP de 6 dígitos
        const otpStr = String(otp).trim();
        if (!/^\d{6}$/.test(otpStr)) {
            return res.status(400).json({
                success: false,
                error: 'El OTP debe ser un código de 6 dígitos numéricos',
                code: 'INVALID_OTP_FORMAT',
            });
        }

        // Buscar transacción
        const txnResult = await query(
            `SELECT *
             FROM transactions
             WHERE id = $1
               AND user_id = $2
               AND payment_method = 'c2p'
               AND status = 'pending'`,
            [transactionId, userId]
        );

        if (txnResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Transacción no encontrada o ya procesada',
                code: 'TRANSACTION_NOT_FOUND',
            });
        }

        const transaction = txnResult.rows[0];

        // ── Validar OTP ──
        const hashedInputOtp = crypto.createHash('sha256').update(otpStr).digest('hex');

        if (transaction.c2p_otp_hash !== hashedInputOtp) {
            return res.status(400).json({
                success: false,
                error: 'OTP incorrecto. Verifica el código enviado a tu teléfono.',
                code: 'INVALID_OTP',
            });
        }

        // ── Simular confirmación con el banco ──
        const bankReference = `BNK-${Date.now()}`;

        // Actualizar transacción a 'completed'
        await query(
            `UPDATE transactions
             SET status           = 'completed',
                 gateway_transaction_id = $1,
                 completed_at     = NOW()
             WHERE id = $2`,
            [bankReference, transactionId]
        );

        // Actualizar orden a pagada
        const orderUpdateResult = await query(
            `UPDATE orders
             SET payment_status = 'paid',
                 status         = 'confirmed'
             WHERE id = $1
             RETURNING *`,
            [transaction.order_id]
        );

        return res.json({
            success: true,
            message: 'Pago C2P confirmado exitosamente',
            transaction: {
                id: transactionId,
                status: 'completed',
                payment_method: 'c2p',
                gateway_transaction_id: bankReference,
                completed_at: new Date().toISOString(),
            },
            order: orderUpdateResult.rows[0],
            reference: bankReference,
        });
    } catch (err) {
        console.error('[PaymentController] confirmC2P error:', err.message);
        return next(err);
    }
};

// ============================================================
// C2P — CONSULTAR ESTADO DE TRANSACCIÓN
// ============================================================
const getC2PStatus = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { transactionId } = req.params;

        const result = await query(
            `SELECT id,
                    order_id,
                    payment_method,
                    status,
                    amount_usd,
                    c2p_session_id,
                    c2p_bank_code,
                    gateway_transaction_id,
                    error_message,
                    created_at,
                    completed_at
             FROM transactions
             WHERE id = $1
               AND user_id = $2
               AND payment_method = 'c2p'`,
            [transactionId, userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Transacción no encontrada',
                code: 'TRANSACTION_NOT_FOUND',
            });
        }

        return res.json({
            success: true,
            transaction: result.rows[0],
        });
    } catch (err) {
        console.error('[PaymentController] getC2PStatus error:', err.message);
        return next(err);
    }
};

// ============================================================
// STRIPE — CREAR PAYMENT INTENT
// ============================================================
const createStripeIntent = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { amount, currency, orderId } = req.body;

        if (!amount || !orderId) {
            return res.status(400).json({
                success: false,
                error: 'amount y orderId son requeridos',
                code: 'MISSING_FIELDS',
            });
        }

        const parsedAmount = parseFloat(amount);
        if (isNaN(parsedAmount) || parsedAmount <= 0) {
            return res.status(400).json({
                success: false,
                error: 'El monto debe ser un número positivo',
                code: 'INVALID_AMOUNT',
            });
        }

        // Verificar orden
        const orderCheck = await query(
            'SELECT id, status, payment_status, total_usd FROM orders WHERE id = $1 AND user_id = $2',
            [orderId, userId]
        );

        if (orderCheck.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Orden no encontrada',
                code: 'ORDER_NOT_FOUND',
            });
        }

        const order = orderCheck.rows[0];

        if (order.payment_status === 'paid') {
            return res.status(400).json({
                success: false,
                error: 'Esta orden ya fue pagada',
                code: 'ORDER_ALREADY_PAID',
            });
        }

        // Stripe trabaja en centavos
        const amountInCents = Math.round(parsedAmount * 100);
        const selectedCurrency = (currency || 'usd').toLowerCase();

        // ── Crear PaymentIntent en Stripe ──
        const paymentIntent = await stripe.paymentIntents.create({
            amount: amountInCents,
            currency: selectedCurrency,
            metadata: {
                order_id: orderId,
                user_id: userId,
                app: 'PULSE',
            },
        });

        // ── Guardar transacción ──
        const transactionResult = await query(
            `INSERT INTO transactions
                 (order_id, user_id, payment_method, status, amount_usd,
                  stripe_payment_intent_id, stripe_client_secret)
             VALUES ($1, $2, 'stripe', 'pending', $3, $4, $5)
             RETURNING *`,
            [
                orderId,
                userId,
                Math.round(parsedAmount * 100) / 100,
                paymentIntent.id,
                paymentIntent.client_secret,
            ]
        );

        // ── Actualizar order con Stripe info ──
        await query(
            `UPDATE orders
             SET payment_status = 'processing'
             WHERE id = $1`,
            [orderId]
        );

        return res.status(201).json({
            success: true,
            message: 'PaymentIntent creado exitosamente',
            transaction: transactionResult.rows[0],
            clientSecret: paymentIntent.client_secret,
            paymentIntentId: paymentIntent.id,
        });
    } catch (err) {
        // Manejar errores específicos de Stripe
        if (err.type && err.type.startsWith('Stripe')) {
            console.error('[PaymentController] Stripe error:', err.message);
            return res.status(402).json({
                success: false,
                error: err.message,
                code: 'STRIPE_ERROR',
                stripeCode: err.code,
            });
        }

        console.error('[PaymentController] createStripeIntent error:', err.message);
        return next(err);
    }
};

// ============================================================
// STRIPE — WEBHOOK HANDLER
// ============================================================
const handleStripeWebhook = async (req, res, next) => {
    const sig = req.headers['stripe-signature'];

    if (!sig) {
        return res.status(400).json({
            success: false,
            error: 'Firma de Stripe no encontrada en los headers',
            code: 'MISSING_STRIPE_SIGNATURE',
        });
    }

    let event;

    try {
        // El body debe ser raw Buffer — la ruta se registra con express.raw en server.js
        event = stripe.webhooks.constructEvent(req.body, sig, STRIPE_WEBHOOK_SECRET);
    } catch (err) {
        console.error('[StripeWebhook] Error de firma:', err.message);
        return res.status(401).json({
            success: false,
            error: 'Firma de webhook inválida',
            code: 'INVALID_SIGNATURE',
        });
    }

    // Responder 200 rápido para que Stripe no reintente
    // (el procesamiento continúa después de la respuesta si es necesario,
    //  pero aquí lo hacemos inline para simplicidad)
    try {
        switch (event.type) {
            case 'payment_intent.succeeded': {
                const paymentIntent = event.data.object;
                await handlePaymentIntentSucceeded(paymentIntent);
                break;
            }

            case 'payment_intent.payment_failed': {
                const paymentIntent = event.data.object;
                await handlePaymentIntentFailed(paymentIntent);
                break;
            }

            default:
                console.log(`[StripeWebhook] Evento no manejado: ${event.type}`);
        }

        return res.json({ received: true });
    } catch (err) {
        console.error('[StripeWebhook] Error procesando evento:', err.message);
        // Stripe espera un 200 para no reintentar, pero indicamos el error
        return res.status(200).json({
            received: true,
            warning: 'Evento recibido pero hubo un error interno',
        });
    }
};

// ── Manejador interno: payment_intent.succeeded ──
const handlePaymentIntentSucceeded = async (paymentIntent) => {
    const stripePaymentIntentId = paymentIntent.id;
    const orderId = paymentIntent.metadata?.order_id;

    if (!orderId) {
        console.warn('[StripeWebhook] PaymentIntent sin order_id en metadata:', stripePaymentIntentId);
        return;
    }

    // Actualizar transacción a 'completed'
    await query(
        `UPDATE transactions
         SET status           = 'completed',
             gateway_transaction_id = $1,
             completed_at     = NOW()
         WHERE stripe_payment_intent_id = $1
           AND status = 'pending'`,
        [stripePaymentIntentId]
    );

    // Actualizar orden a pagada
    await query(
        `UPDATE orders
         SET payment_status = 'paid',
             status         = 'confirmed'
         WHERE id = $1
           AND payment_status IN ('unpaid', 'processing')`,
        [orderId]
    );

    console.log(`[StripeWebhook] Pago exitoso: PI=${stripePaymentIntentId}, Order=${orderId}`);
};

// ── Manejador interno: payment_intent.payment_failed ──
const handlePaymentIntentFailed = async (paymentIntent) => {
    const stripePaymentIntentId = paymentIntent.id;
    const orderId = paymentIntent.metadata?.order_id;
    const errorMessage = paymentIntent.last_payment_error?.message || 'Error desconocido';

    // Actualizar transacción a 'failed'
    await query(
        `UPDATE transactions
         SET status        = 'failed',
             error_message = $1
         WHERE stripe_payment_intent_id = $2
           AND status = 'pending'`,
        [errorMessage, stripePaymentIntentId]
    );

    // Revertir orden a 'unpaid'
    if (orderId) {
        await query(
            `UPDATE orders
             SET payment_status = 'unpaid'
             WHERE id = $1`,
            [orderId]
        );
    }

    console.log(`[StripeWebhook] Pago fallido: PI=${stripePaymentIntentId}, Error=${errorMessage}`);
};

// ============================================================
// GET /api/payment/transactions — Listar transacciones del usuario
// ============================================================
const getTransactions = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
        const offset = (page - 1) * limit;

        const countResult = await query(
            'SELECT COUNT(*)::int AS total FROM transactions WHERE user_id = $1',
            [userId]
        );
        const total = countResult.rows[0]?.total || 0;

        const dataResult = await query(
            `SELECT id,
                    order_id,
                    payment_method,
                    status,
                    amount_usd,
                    gateway_transaction_id,
                    c2p_session_id,
                    c2p_bank_code,
                    c2p_reference,
                    error_message,
                    created_at,
                    completed_at
             FROM transactions
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT $2 OFFSET $3`,
            [userId, limit, offset]
        );

        return res.json({
            success: true,
            transactions: dataResult.rows,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (err) {
        console.error('[PaymentController] getTransactions error:', err.message);
        return next(err);
    }
};

module.exports = {
    initiateC2P,
    confirmC2P,
    getC2PStatus,
    createStripeIntent,
    handleStripeWebhook,
    getTransactions,
};
