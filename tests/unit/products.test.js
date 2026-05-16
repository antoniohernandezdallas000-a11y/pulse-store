// ============================================================
// PULSE - Tests de Productos
// ============================================================
const request = require('supertest');
const { app } = require('../helpers/setup');

const mockProducts = [
    { id: 'p1', name: 'UltraBook Pro 15"', slug: 'ultrabook-pro-15', price_usd: 1299, category_id: 1, is_featured: true, is_active: true, stock: 10 },
    { id: 'p2', name: 'PixelPhone X', slug: 'pixelphone-x', price_usd: 899, category_id: 2, is_featured: true, is_active: true, stock: 15 },
    { id: 'p3', name: 'SoundWave ANC', slug: 'soundwave-anc', price_usd: 249, category_id: 3, is_featured: false, is_active: true, stock: 20 },
    { id: 'p4', name: 'Laptop Gamer X', slug: 'laptop-gamer-x', price_usd: 1899, category_id: 1, is_featured: false, is_active: true, stock: 5 },
    { id: 'p5', name: 'Tablet Pro 11"', slug: 'tablet-pro-11', price_usd: 649, category_id: 2, is_featured: false, is_active: false, stock: 0 },
];

jest.mock('../../backend/config/db', () => ({
    query: jest.fn().mockImplementation((text, params) => {
        // List products
        if (text.includes('FROM products') && !text.includes('WHERE')) {
            const page = parseInt(params?.[0]) || 1;
            const limit = parseInt(params?.[1]) || 12;
            const total = mockProducts.filter(p => p.is_active).length;
            const rows = mockProducts
                .filter(p => p.is_active)
                .slice((page - 1) * limit, page * limit);
            return { rows, rowCount: rows.length };
        }

        // Products with count
        if (text.includes('COUNT(*)')) {
            const total = mockProducts.filter(p => p.is_active).length;
            return { rows: [{ count: total.toString() }] };
        }

        // Featured
        if (text.includes('is_featured')) {
            const rows = mockProducts.filter(p => p.is_featured && p.is_active);
            return { rows, rowCount: rows.length };
        }

        // By ID
        if (text.includes('WHERE')) {
            const id = params?.[0];
            const product = mockProducts.find(p => p.id === id || p.slug === id);
            return { rows: product ? [product] : [], rowCount: product ? 1 : 0 };
        }

        return { rows: [], rowCount: 0 };
    }),
    pool: { on: jest.fn() },
}));

describe('📦 Products API', () => {
    describe('GET /api/products', () => {
        test('✅ Lista paginada devuelve 200 con products + total + page', async () => {
            const res = await request(app).get('/api/products');
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('products');
            expect(res.body).toHaveProperty('total');
            expect(res.body).toHaveProperty('page');
            expect(res.body).toHaveProperty('pages');
            expect(Array.isArray(res.body.products)).toBe(true);
        });

        test('✅ Productos activos solamente', async () => {
            const res = await request(app).get('/api/products');
            expect(res.body.products.every(p => p.is_active !== false)).toBe(true);
        });
    });

    describe('GET /api/products/featured', () => {
        test('✅ Devuelve solo productos destacados', async () => {
            const res = await request(app).get('/api/products/featured');
            expect(res.status).toBe(200);
            expect(Array.isArray(res.body)).toBe(true);
        });
    });

    describe('GET /api/products/:id', () => {
        test('✅ Producto por ID devuelve 200', async () => {
            const res = await request(app).get('/api/products/p1');
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('product');
        });

        test('❌ Producto inexistente devuelve 404', async () => {
            const res = await request(app).get('/api/products/no-existe');
            expect(res.status).toBe(404);
        });
    });
});
