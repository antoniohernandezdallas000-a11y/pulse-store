// ============================================================
// PULSE API - Rutas del Carrito de Compras
// ============================================================
const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const {
    getCart,
    addItem,
    updateItemQuantity,
    removeItem,
    clearCart,
} = require('../controllers/cart.controller');

const router = Router();

// Todas las rutas requieren autenticación
router.use(authenticate);

// GET /api/cart — Obtener carrito del usuario autenticado
router.get('/', getCart);

// POST /api/cart/add — Agregar producto al carrito
router.post('/add', addItem);

// PUT /api/cart/item/:itemId — Actualizar cantidad de un item
router.put('/item/:itemId', updateItemQuantity);

// DELETE /api/cart/item/:itemId — Eliminar un item del carrito
router.delete('/item/:itemId', removeItem);

// DELETE /api/cart — Vaciar carrito completo
router.delete('/', clearCart);

module.exports = router;
