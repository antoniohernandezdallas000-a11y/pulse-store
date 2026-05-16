// ============================================================
// PULSE API - Controlador del Carrito de Compras
// ============================================================
const { query } = require('../config/db');

// ============================================================
// GET /api/cart — Obtener carrito del usuario
// ============================================================
const getCart = async (req, res, next) => {
    try {
        const userId = req.user.id;

        const result = await query(
            `SELECT ci.id          AS cart_item_id,
                    ci.product_id,
                    ci.quantity,
                    ci.unit_price_usd,
                    ci.created_at  AS added_at,
                    p.name,
                    p.price_usd,
                    p.slug,
                    p.image_url,
                    p.stock
             FROM cart_items ci
                      JOIN products p ON ci.product_id = p.id
             WHERE ci.user_id = $1
             ORDER BY ci.created_at ASC`,
            [userId]
        );

        const cart = result.rows;
        const total = cart.reduce((sum, item) => {
            const price = parseFloat(item.unit_price_usd) || 0;
            const qty = parseInt(item.quantity, 10) || 0;
            return sum + price * qty;
        }, 0);

        return res.json({
            success: true,
            cart,
            total: Math.round(total * 100) / 100,
        });
    } catch (err) {
        console.error('[CartController] getCart error:', err.message);
        return next(err);
    }
};

// ============================================================
// POST /api/cart/add — Agregar item al carrito
// ============================================================
const addItem = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { productId, quantity = 1 } = req.body;

        // Validaciones básicas
        if (!productId) {
            return res.status(400).json({
                success: false,
                error: 'El campo productId es requerido',
                code: 'MISSING_PRODUCT_ID',
            });
        }
        const qty = parseInt(quantity, 10);
        if (isNaN(qty) || qty < 1) {
            return res.status(400).json({
                success: false,
                error: 'La cantidad debe ser un número mayor a 0',
                code: 'INVALID_QUANTITY',
            });
        }

        // Obtener precio actual del producto
        const productResult = await query(
            'SELECT id, price_usd, stock, active FROM products WHERE id = $1 AND active = true',
            [productId]
        );

        if (productResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Producto no encontrado o desactivado',
                code: 'PRODUCT_NOT_FOUND',
            });
        }

        const product = productResult.rows[0];

        // Verificar si el producto ya está en el carrito del usuario
        const existingResult = await query(
            'SELECT id, quantity FROM cart_items WHERE user_id = $1 AND product_id = $2',
            [userId, productId]
        );

        if (existingResult.rows.length > 0) {
            // Ya existe → incrementar cantidad
            const existing = existingResult.rows[0];
            const newQuantity = parseInt(existing.quantity, 10) + qty;

            await query(
                `UPDATE cart_items
                 SET quantity       = $1,
                     unit_price_usd = $2,
                     updated_at     = NOW()
                 WHERE id = $3`,
                [newQuantity, product.price_usd, existing.id]
            );

            return res.json({
                success: true,
                message: 'Cantidad actualizada en el carrito',
                itemId: existing.id,
                quantity: newQuantity,
            });
        }

        // No existe → INSERT
        const insertResult = await query(
            `INSERT INTO cart_items (user_id, product_id, quantity, unit_price_usd)
             VALUES ($1, $2, $3, $4)
             RETURNING id, product_id, quantity, unit_price_usd, created_at`,
            [userId, productId, qty, product.price_usd]
        );

        return res.status(201).json({
            success: true,
            message: 'Producto agregado al carrito',
            item: insertResult.rows[0],
        });
    } catch (err) {
        console.error('[CartController] addItem error:', err.message);
        return next(err);
    }
};

// ============================================================
// PUT /api/cart/item/:itemId — Actualizar cantidad de un item
// ============================================================
const updateItemQuantity = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { itemId } = req.params;
        const { quantity } = req.body;

        const qty = parseInt(quantity, 10);
        if (isNaN(qty) || qty < 1) {
            return res.status(400).json({
                success: false,
                error: 'La cantidad debe ser un número mayor a 0',
                code: 'INVALID_QUANTITY',
            });
        }

        // Verificar que el item pertenece al usuario
        const ownership = await query(
            'SELECT id FROM cart_items WHERE id = $1 AND user_id = $2',
            [itemId, userId]
        );

        if (ownership.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Item no encontrado en tu carrito',
                code: 'ITEM_NOT_FOUND',
            });
        }

        await query(
            `UPDATE cart_items
             SET quantity   = $1,
                 updated_at = NOW()
             WHERE id = $2`,
            [qty, itemId]
        );

        return res.json({
            success: true,
            message: 'Cantidad actualizada',
            itemId,
            quantity: qty,
        });
    } catch (err) {
        console.error('[CartController] updateItemQuantity error:', err.message);
        return next(err);
    }
};

// ============================================================
// DELETE /api/cart/item/:itemId — Eliminar item del carrito
// ============================================================
const removeItem = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { itemId } = req.params;

        const result = await query(
            'DELETE FROM cart_items WHERE id = $1 AND user_id = $2 RETURNING id',
            [itemId, userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Item no encontrado en tu carrito',
                code: 'ITEM_NOT_FOUND',
            });
        }

        return res.json({
            success: true,
            message: 'Item eliminado del carrito',
        });
    } catch (err) {
        console.error('[CartController] removeItem error:', err.message);
        return next(err);
    }
};

// ============================================================
// DELETE /api/cart — Vaciar carrito completo
// ============================================================
const clearCart = async (req, res, next) => {
    try {
        const userId = req.user.id;

        await query('DELETE FROM cart_items WHERE user_id = $1', [userId]);

        return res.json({
            success: true,
            message: 'Carrito vaciado correctamente',
            cart: [],
            total: 0,
        });
    } catch (err) {
        console.error('[CartController] clearCart error:', err.message);
        return next(err);
    }
};

module.exports = {
    getCart,
    addItem,
    updateItemQuantity,
    removeItem,
    clearCart,
};
