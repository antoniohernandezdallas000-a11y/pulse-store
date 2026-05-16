// ============================================================
// PULSE API - Rutas de Órdenes
// ============================================================
const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const {
    createOrder,
    getOrders,
    getOrder,
    getInvoice,
} = require('../controllers/order.controller');

const router = Router();

// Todas las rutas requieren autenticación
router.use(authenticate);

// POST /api/orders/create — Crear orden desde el carrito
router.post('/create', createOrder);

// GET /api/orders — Listar órdenes del usuario (con paginación)
router.get('/', getOrders);

// GET /api/orders/:id — Obtener detalle de una orden
router.get('/:id', getOrder);

// GET /api/orders/invoice/:orderId — Obtener datos de factura de una orden
router.get('/invoice/:orderId', getInvoice);

module.exports = router;
