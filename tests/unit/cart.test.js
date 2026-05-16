// ============================================================
// PULSE - Tests del Carrito
// ============================================================
const request = require('supertest');
const { app, generateTestToken, authHeaders } = require('../helpers/setup');
const token = generateTestToken();
const headers = authHeaders(token);

const mockCartItems = [];
let itemIdCounter = 1;

jest.mock('../../backend/config/db', () => ({
    query: jest.fn().mockImplementation((text, params) => {
        // Get cart
        if (text.includes('FROM cart_items ci JOIN')) {
            return { rows: [...mockCartItems], rowCount: mockCartItems.length };
        }

        // Check if product exists in cart
        if (text.includes('FROM cart_items WHERE') && text.includes('product_id')) {
            const existing = mockCartItems.find(item => item.product_id === params[1]);
            return { rows: existing ? [existing] : [] };
        }

        // Insert
        if (text.includes('INSERT INTO cart_items')) {
            const newItem = {
                id: `cart-item-${itemIdCounter++}`,
                user_id: params[0],
                product_id: params[1],
                quantity: params[2],
                unit_price_usd: params[3],
            };
            mockCartItems.push(newItem);
            return { rows: [newItem] };
        }

        // Update
        if (text.includes('UPDATE cart_items')) {
            const item = mockCartItems.find(i => i.id === params[0]);
            if (item) item.quantity = params[1];
            return { rows: item ? [item] : [] };
        }

        // Delete
        if (text.includes('DELETE FROM cart_items WHERE')) {
            const idx = mockCartItems.findIndex(i => i.id === params[0]);
            if (idx !== -1) mockCartItems.splice(idx, 1);
            return { rows: [] };
        }

        // Delete all
        if (text.includes('DELETE FROM cart_items') && !text.includes('WHERE')) {
            mockCartItems.length = 0;
            return { rows: [] };
        }

        // Product lookup
        if (text.includes('FROM products WHERE')) {
            return { rows: [{ id: params[0], price_usd: 999, name: 'Test Product', slug: 'test-product', is_active: true }] };
        }

        return { rows: [], rowCount: 0 };
    }),
    pool: { on: jest.fn() },
}));

describe('🛒 Cart API', () => {
    describe('GET /api/cart', () => {
        test('✅ Carrito vacío devuelve 200 con cart []', async () => {
            const res = await request(app).get('/api/cart').set(headers);
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('cart');
        });

        test('❌ Sin auth devuelve 401', async () => {
            const res = await request(app).get('/api/cart');
            expect(res.status).toBe(401);
        });
    });

    describe('POST /api/cart/add', () => {
        test('✅ Agregar producto devuelve 200', async () => {
            const res = await request(app)
                .post('/api/cart/add')
                .set(headers)
                .send({ productId: 'prod-1', quantity: 1 });
            expect(res.status).toBe(200);
        });

        test('❌ Sin productId devuelve 400', async () => {
            const res = await request(app)
                .post('/api/cart/add')
                .set(headers)
                .send({ quantity: 1 });
            expect(res.status).toBe(400);
        });
    });

    describe('DELETE /api/cart/item/:itemId', () => {
        test('✅ Eliminar item existente devuelve 200', async () => {
            const res = await request(app)
                .delete('/api/cart/item/cart-item-1')
                .set(headers);
            expect(res.status).toBe(200);
        });
    });
});
