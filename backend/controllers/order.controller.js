// ============================================================
// PULSE API - Controlador de Órdenes
// ============================================================
const { query, pool } = require('../config/db');

// ============================================================
// UTIL: Generar número de orden PULSE-YYYYMMDD-XXXX
// ============================================================
const generateOrderNumber = async () => {
    const date = new Date();
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const prefix = `PULSE-${yyyy}${mm}${dd}-`;

    // Obtener el último número secuencial del día
    const seqResult = await query(
        `SELECT COUNT(*)::int AS count
         FROM orders
         WHERE order_number LIKE $1 || '%'`,
        [prefix]
    );

    const nextSeq = (seqResult.rows[0]?.count || 0) + 1;
    const sequential = String(nextSeq).padStart(4, '0');

    return `${prefix}${sequential}`;
};

// ============================================================
// POST /api/orders/create — Crear orden desde el carrito
// ============================================================
const createOrder = async (req, res, next) => {
    const client = await pool.connect();

    try {
        const userId = req.user.id;
        const { shipping_address, billing_address, notes } = req.body;

        // ── Validar dirección de envío ──
        if (!shipping_address || typeof shipping_address !== 'object') {
            return res.status(400).json({
                success: false,
                error: 'La dirección de envío (shipping_address) es requerida',
                code: 'MISSING_SHIPPING_ADDRESS',
            });
        }

        await client.query('BEGIN');

        // ── Obtener items del carrito con datos del producto ──
        const cartResult = await client.query(
            `SELECT ci.id          AS cart_item_id,
                    ci.product_id,
                    ci.quantity,
                    ci.unit_price_usd,
                    p.name         AS product_name,
                    p.sku          AS product_sku,
                    p.price_usd
             FROM cart_items ci
                      JOIN products p ON ci.product_id = p.id
             WHERE ci.user_id = $1
             ORDER BY ci.created_at ASC`,
            [userId]
        );

        if (cartResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({
                success: false,
                error: 'El carrito está vacío. Agrega productos antes de crear la orden.',
                code: 'EMPTY_CART',
            });
        }

        const items = cartResult.rows;

        // ── Calcular totales ──
        const subtotal = items.reduce((sum, item) => {
            const price = parseFloat(item.unit_price_usd) || 0;
            const qty = parseInt(item.quantity, 10) || 0;
            return sum + price * qty;
        }, 0);

        const shipping = 0; // Por defecto envío gratis; puede configurarse desde el body si se requiere
        const taxRate = 0.16; // IVA 16%
        const tax = subtotal * taxRate;
        const discount = 0; // Sin descuento por defecto
        const total = subtotal + shipping + tax - discount;

        // ── Generar número de orden ──
        const orderNumber = await generateOrderNumber();

        // ── Insertar en orders ──
        const orderResult = await client.query(
            `INSERT INTO orders
                 (order_number, user_id, status, payment_status,
                  subtotal_usd, shipping_usd, tax_usd, discount_usd, total_usd,
                  shipping_address, billing_address, notes)
             VALUES ($1, $2, 'pending', 'unpaid',
                     $3, $4, $5, $6, $7,
                     $8::jsonb, $9::jsonb, $10)
             RETURNING *`,
            [
                orderNumber,
                userId,
                Math.round(subtotal * 100) / 100,
                Math.round(shipping * 100) / 100,
                Math.round(tax * 100) / 100,
                Math.round(discount * 100) / 100,
                Math.round(total * 100) / 100,
                JSON.stringify(shipping_address),
                JSON.stringify(billing_address || shipping_address),
                notes || null,
            ]
        );

        const order = orderResult.rows[0];

        // ── Insertar en order_items (snapshot de productos) ──
        for (const item of items) {
            const itemTotal = parseFloat(item.unit_price_usd) * parseInt(item.quantity, 10);

            await client.query(
                `INSERT INTO order_items
                     (order_id, product_id, product_name, product_sku,
                      quantity, unit_price_usd, total_price_usd)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [
                    order.id,
                    item.product_id,
                    item.product_name,
                    item.product_sku || null,
                    item.quantity,
                    Math.round(parseFloat(item.unit_price_usd) * 100) / 100,
                    Math.round(itemTotal * 100) / 100,
                ]
            );
        }

        // ── Vaciar carrito del usuario ──
        await client.query('DELETE FROM cart_items WHERE user_id = $1', [userId]);

        await client.query('COMMIT');

        return res.status(201).json({
            success: true,
            message: 'Orden creada exitosamente',
            order,
        });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('[OrderController] createOrder error:', err.message);
        return next(err);
    } finally {
        client.release();
    }
};

// ============================================================
// GET /api/orders — Listar órdenes del usuario (paginación)
// ============================================================
const getOrders = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
        const offset = (page - 1) * limit;
        const status = req.query.status; // Filtro opcional

        let whereClause = 'WHERE o.user_id = $1';
        const params = [userId];
        let paramIndex = 2;

        if (status) {
            whereClause += ` AND o.status = $${paramIndex}`;
            params.push(status);
            paramIndex++;
        }

        // Total de registros para paginación
        const countResult = await query(
            `SELECT COUNT(*)::int AS total FROM orders o ${whereClause}`,
            params
        );
        const total = countResult.rows[0]?.total || 0;

        // Datos paginados
        const dataResult = await query(
            `SELECT o.id,
                    o.order_number,
                    o.status,
                    o.payment_status,
                    o.subtotal_usd,
                    o.shipping_usd,
                    o.tax_usd,
                    o.discount_usd,
                    o.total_usd,
                    o.created_at
             FROM orders o ${whereClause}
             ORDER BY o.created_at DESC
             LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
            [...params, limit, offset]
        );

        return res.json({
            success: true,
            orders: dataResult.rows,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (err) {
        console.error('[OrderController] getOrders error:', err.message);
        return next(err);
    }
};

// ============================================================
// GET /api/orders/:id — Obtener detalle de una orden
// ============================================================
const getOrder = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { id } = req.params;

        const orderResult = await query(
            `SELECT *
             FROM orders
             WHERE id = $1
               AND user_id = $2`,
            [id, userId]
        );

        if (orderResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Orden no encontrada',
                code: 'ORDER_NOT_FOUND',
            });
        }

        const itemsResult = await query(
            `SELECT oi.*
             FROM order_items oi
             WHERE oi.order_id = $1
             ORDER BY oi.id ASC`,
            [id]
        );

        return res.json({
            success: true,
            order: orderResult.rows[0],
            items: itemsResult.rows,
        });
    } catch (err) {
        console.error('[OrderController] getOrder error:', err.message);
        return next(err);
    }
};

// ============================================================
// GET /api/orders/invoice/:orderId — Obtener datos de factura
// ============================================================
const getInvoice = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { orderId } = req.params;

        const orderResult = await query(
            `SELECT o.*,
                    u.email         AS user_email,
                    u.full_name     AS user_name,
                    u.document_id   AS user_document_id,
                    u.phone         AS user_phone
             FROM orders o
                      JOIN users u ON o.user_id = u.id
             WHERE o.id = $1
               AND o.user_id = $2`,
            [orderId, userId]
        );

        if (orderResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Orden no encontrada',
                code: 'ORDER_NOT_FOUND',
            });
        }

        const itemsResult = await query(
            `SELECT *
             FROM order_items
             WHERE order_id = $1
             ORDER BY id ASC`,
            [orderId]
        );

        const order = orderResult.rows[0];

        return res.json({
            success: true,
            invoice: {
                order_number: order.order_number,
                created_at: order.created_at,
                status: order.status,
                payment_status: order.payment_status,
                // Datos del cliente
                customer: {
                    name: order.user_name,
                    email: order.user_email,
                    document_id: order.user_document_id,
                    phone: order.user_phone,
                },
                // Direcciones
                shipping_address: order.shipping_address,
                billing_address: order.billing_address,
                // Items
                items: itemsResult.rows,
                // Totales
                subtotal_usd: order.subtotal_usd,
                shipping_usd: order.shipping_usd,
                tax_usd: order.tax_usd,
                discount_usd: order.discount_usd,
                total_usd: order.total_usd,
            },
        });
    } catch (err) {
        console.error('[OrderController] getInvoice error:', err.message);
        return next(err);
    }
};

module.exports = {
    createOrder,
    getOrders,
    getOrder,
    getInvoice,
};
