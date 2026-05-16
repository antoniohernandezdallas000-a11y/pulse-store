// ============================================================
// PULSE - Tests de Pagos (C2P + Stripe)
// CRÍTICO #2: Flujo de pago C2P completo antes del deploy
// CRÍTICO #3: Webhook de Stripe antes del deploy
// ============================================================
const request = require('supertest');
const { app, generateTestToken, authHeaders } = require('../helpers/setup');
const token = generateTestToken({ userId: 'user-payment-test' });
const headers = authHeaders(token);

let transactions = [];
let txCounter = 1;

jest.mock('../../backend/config/db', () => ({
    query: jest.fn().mockImplementation((text, params) => {
        // Insert transaction
        if (text.includes('INSERT INTO transactions')) {
            const tx = {
                id: `tx-${txCounter}`,
                user_id: params[1],
                payment_method: params[2],
                status: params[4] || 'pending',
                amount_usd: params[5],
                c2p_session_id: params[11] || null,
                c2p_bank_code: params[12] || null,
                stripe_payment_intent_id: params[13] || null,
                stripe_client_secret: params[14] || null,
                created_at: new Date(),
            };
            transactions.push(tx);
            txCounter++;
            return { rows: [tx] };
        }

        // Update transaction
        if (text.includes('UPDATE transactions')) {
            const tx = transactions.find(t => t.id === params[params.length - 1]);
            if (tx) {
                tx.status = params[0] || tx.status;
                tx.gateway_transaction_id = params[1] || tx.gateway_transaction_id;
                tx.gateway_reference = params[2] || tx.gateway_reference;
                tx.completed_at = params[3] || tx.completed_at;
            }
            return { rows: tx ? [tx] : [] };
        }

        // Find transaction by id
        if (text.includes('FROM transactions WHERE id')) {
            const tx = transactions.find(t => t.id === params[0]);
            return { rows: tx ? [tx] : [], rowCount: tx ? 1 : 0 };
        }

        // Find transaction by session
        if (text.includes('FROM transactions WHERE c2p_session_id')) {
            const tx = transactions.find(t => t.c2p_session_id === params[0]);
            return { rows: tx ? [tx] : [], rowCount: tx ? 1 : 0 };
        }

        // Find transaction by stripe intent
        if (text.includes('FROM transactions WHERE stripe_payment_intent_id')) {
            const tx = transactions.find(t => t.stripe_payment_intent_id === params[0]);
            return { rows: tx ? [tx] : [], rowCount: tx ? 1 : 0 };
        }

        // Update order
        if (text.includes('UPDATE orders')) {
            return { rows: [{ id: 'order-1', payment_status: 'paid', status: 'confirmed' }] };
        }

        // Find order
        if (text.includes('FROM orders WHERE id')) {
            return { rows: [{ id: 'order-1', user_id: 'user-payment-test', total_usd: 100 }] };
        }

        // List transactions
        if (text.includes('FROM transactions WHERE user_id')) {
            return { rows: transactions, rowCount: transactions.length };
        }

        return { rows: [], rowCount: 0 };
    }),
    pool: { on: jest.fn() },
}));

// Mock stripe
jest.mock('../../backend/config/stripe', () => ({
    stripe: {
        paymentIntents: {
            create: jest.fn().mockResolvedValue({
                id: 'pi_test_mock_123',
                client_secret: 'pi_test_mock_123_secret_abc',
                amount: 10000,
                currency: 'usd',
                status: 'requires_payment_method',
            }),
        },
        webhooks: {
            constructEvent: jest.fn().mockImplementation((body, sig, secret) => ({
                id: 'evt_test_mock',
                type: body.type || 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_test_mock_123',
                        amount: 10000,
                        currency: 'usd',
                        metadata: { orderId: 'order-1', transactionId: 'tx-1' },
                    },
                },
            })),
        },
    },
    STRIPE_WEBHOOK_SECRET: 'whsec_mock',
}));

describe('💳 Payment API - C2P', () => {
    describe('POST /api/payment/c2p/initiate', () => {
        test('✅ Datos válidos devuelven 200 con session_id', async () => {
            const res = await request(app)
                .post('/api/payment/c2p/initiate')
                .set(headers)
                .send({ cedula: 'V12345678', phone: '04121234567', bankCode: '0171', amount: 100 });
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('transaction');
            expect(res.body.transaction).toHaveProperty('id');
        });

        test('❌ Cédula inválida devuelve 400', async () => {
            const res = await request(app)
                .post('/api/payment/c2p/initiate')
                .set(headers)
                .send({ cedula: '12345', phone: '04121234567', bankCode: '0171', amount: 100 });
            expect(res.status).toBe(400);
        });

        test('❌ Teléfono inválido devuelve 400', async () => {
            const res = await request(app)
                .post('/api/payment/c2p/initiate')
                .set(headers)
                .send({ cedula: 'V12345678', phone: '1111111', bankCode: '0171', amount: 100 });
            expect(res.status).toBe(400);
        });

        test('❌ Banco no soportado devuelve 400', async () => {
            const res = await request(app)
                .post('/api/payment/c2p/initiate')
                .set(headers)
                .send({ cedula: 'V12345678', phone: '04121234567', bankCode: '9999', amount: 100 });
            expect(res.status).toBe(400);
        });
    });

    describe('POST /api/payment/c2p/confirm', () => {
        test('✅ OTP correcta devuelve 200 con referencia', async () => {
            const res = await request(app)
                .post('/api/payment/c2p/confirm')
                .set(headers)
                .send({ transactionId: 'tx-1', otp: '123456' });
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('reference');
        });

        test('❌ OTP inválida (menos de 6 dígitos) devuelve 400', async () => {
            const res = await request(app)
                .post('/api/payment/c2p/confirm')
                .set(headers)
                .send({ transactionId: 'tx-1', otp: '123' });
            expect(res.status).toBe(400);
        });

        test('❌ Transaction no existe devuelve 404', async () => {
            const res = await request(app)
                .post('/api/payment/c2p/confirm')
                .set(headers)
                .send({ transactionId: 'tx-no-existe', otp: '123456' });
            expect(res.status).toBe(404);
        });
    });

    describe('GET /api/payment/c2p/status/:transactionId', () => {
        test('✅ Transacción existente devuelve estado', async () => {
            const res = await request(app)
                .get('/api/payment/c2p/status/tx-1')
                .set(headers);
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('status');
        });

        test('❌ Transacción inexistente devuelve 404', async () => {
            const res = await request(app)
                .get('/api/payment/c2p/status/tx-no-existe')
                .set(headers);
            expect(res.status).toBe(404);
        });
    });
});

describe('💳 Payment API - Stripe', () => {
    describe('POST /api/payment/stripe/create-intent', () => {
        test('✅ Monto válido devuelve 200 con clientSecret', async () => {
            const res = await request(app)
                .post('/api/payment/stripe/create-intent')
                .set(headers)
                .send({ amount: 100, currency: 'usd', orderId: 'order-1' });
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('clientSecret');
        });

        test('❌ Monto inválido devuelve 400', async () => {
            const res = await request(app)
                .post('/api/payment/stripe/create-intent')
                .set(headers)
                .send({ amount: -1, currency: 'usd' });
            expect(res.status).toBe(400);
        });
    });

    describe('POST /api/payment/stripe/webhook', () => {
        test('✅ Evento succeeded devuelve 200', async () => {
            const res = await request(app)
                .post('/api/payment/stripe/webhook')
                .send({ type: 'payment_intent.succeeded', data: { object: { id: 'pi_test_mock_123' } } })
                .set('stripe-signature', 'valid_sig');
            expect(res.status).toBe(200);
        });

        test('✅ Evento failed devuelve 200', async () => {
            const res = await request(app)
                .post('/api/payment/stripe/webhook')
                .send({ type: 'payment_intent.payment_failed', data: { object: { id: 'pi_test_mock_123' } } })
                .set('stripe-signature', 'valid_sig');
            expect(res.status).toBe(200);
        });

        test('❌ Firma inválida devuelve 400', async () => {
            const { stripe } = require('../../backend/config/stripe');
            stripe.webhooks.constructEvent.mockImplementationOnce(() => {
                throw new Error('Invalid signature');
            });
            const res = await request(app)
                .post('/api/payment/stripe/webhook')
                .send({ type: 'payment_intent.succeeded' })
                .set('stripe-signature', 'invalid_sig');
            expect(res.status).toBe(400);
        });
    });
});
