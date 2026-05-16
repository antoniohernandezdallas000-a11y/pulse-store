// ============================================================
// PULSE API - Rutas de Productos
// ============================================================
const { Router } = require('express');
const { query } = require('express-validator');
const {
    getProducts,
    getProduct,
    getFeatured,
    getByCategory,
} = require('../controllers/product.controller');

const router = Router();

// ============================================================
// Validaciones para query params de listado
// ============================================================
const listValidation = [
    query('page')
        .optional()
        .isInt({ min: 1 }).withMessage('La página debe ser un número entero positivo'),
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 }).withMessage('El límite debe ser entre 1 y 100'),
    query('minPrice')
        .optional()
        .isFloat({ min: 0 }).withMessage('Precio mínimo inválido'),
    query('maxPrice')
        .optional()
        .isFloat({ min: 0 }).withMessage('Precio máximo inválido'),
    query('sortBy')
        .optional()
        .isIn(['name_asc', 'name_desc', 'price_asc', 'price_desc', 'newest', 'oldest', 'popular'])
        .withMessage('Ordenamiento inválido'),
];

// ============================================================
// Rutas públicas
// ============================================================
router.get('/', listValidation, getProducts);
router.get('/featured', getFeatured);
router.get('/category/:slug', getByCategory);
router.get('/:id', getProduct);

module.exports = router;
