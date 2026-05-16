// ============================================================
// PULSE - Tests de Órdenes
// ============================================================
const request = require('supertest');
const { app, generateTestToken, authHeaders } = require('../helpers/setup');
const token = generateTestToken({ userId: 'user-order-test' });
const headers = authHeaders(token);

const mockOrders = [];
let orderCounter = 1;

jest.mock('../../backend/config/db', () => ({
    query: jest.fn().mockImplementation((text, params) => {
        // Create order - BEGIN
        if (text.includes('BEGIN')) return { rows: [] };

        // Get cart items for order
        if (text.includes('FROM cart_items ci JOIN products')) {
            return {
                rows: [
                    { id: 'ci-1', product_id: 'p1', quantity: 2, unit_price_usd: 1299, name: 'UltraBook Pro', sku: 'UB-001' },
                ],
                rowCount: 1,
            };
        }

        // Insert order
        if (text.includes('INSERT INTO orders')) {
            const order = {
                id: `order-${orderCounter}`,
                order_number: `PULSE-20260516-${String(orderCounter).padStart(4, '0')}`,
                user_id: params[0],
                subtotal_usd: params[6],
                shipping_usd: params[7],
                tax_usd: params[8],
                total_usd: params[10],
                status: 'pending',
                payment_status: 'unpaid',
                created_at: new Date(),
            };
            mockOrders.push(order);
            orderCounter++;
            return { rows: [order] };
        }

        // Insert order items
        if (text.includes('INSERT INTO order_items')) {
            return { rows: [{ id: 'oi-1' }] };
        }

        // Delete cart items
        if (text.includes('DELETE FROM cart_items')) {
            return { rows: [] };
        }

        // COMMIT
        if (text.includes('COMMIT')) return { rows: [] };

        // Get orders list
        if (text.includes('FROM orders WHERE user_id') && !text.includes('COUNT')) {
            return { rows: mockOrders, rowCount: mockOrders.length };
        }

        // Get order by id
        if (text.includes('FROM orders WHERE id')) {
            const order = mockOrders.find(o => o.id === params[0]);
            return { rows: order ? [order] : [], rowCount: order ? 1 : 0 };
        }

        // Get order items
        if (text.includes('FROM order_items WHERE order_id')) {
            return { rows: [{ id: 'oi-1', product_name: 'UltraBook Pro', quantity: 2, unit_price_usd: 1299 }] };
        }

        // Count
        if (text.includes('COUNT(*)')) {
            return { rows: [{ count: mockOrders.length.toString() }] };
        }

        return { rows: [], rowCount: 0 };
    }),
    pool: { on: jest.fn() },
}));

describe('📋 Orders API', () => {
    describe('POST /api/orders/create', () => {
        test('✅ Crear orden devuelve 201 con order + order_number', async () => {
            const res = await request(app)
                .post('/api/orders/create')
                .set(headers)
                .send({
                    shipping_address: { city: 'Caracas', state: 'Distrito Capital' },
                    notes: 'Entregar en horario laboral',
                });
            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('order');
            expect(res.body.order).toHaveProperty('order_number');
            expect(res.body.order.order_number).toMatch(/^PULSE-/);
        });

        test('❌ Sin auth devuelve 401', async () => {
            const res = await request(app).post('/api/orders/create');
            expect(res.status).toBe(401);
        });
    });

    describe('GET /api/orders', () => {
        test('✅ Listar órdenes devuelve 200', async () => {
            const res = await request(app).get('/api/orders').set(headers);
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('orders');
        });
    });

    describe('GET /api/orders/:id', () => {
        test('✅ Obtener orden por ID devuelve 200', async () => {
            const res = await request(app).get('/api/orders/order-1').set(headers);
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('order');
        });

        test('❌ Orden inexistente devuelve 404', async () => {
            const res = await request(app).get('/api/orders/order-no-existe').set(headers);
            expect(res.status).toBe(404);
        });
    });
});
