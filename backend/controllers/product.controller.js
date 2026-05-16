// ============================================================
// PULSE API - Controlador de Productos
// ============================================================
const { validationResult } = require('express-validator');
const { query } = require('../config/db');

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

// ============================================================
// Helpers
// ============================================================

/**
 * Valida query params y responde 422 si hay errores
 */
const validateQuery = (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(422).json({
            error: 'Parámetros de consulta inválidos',
            code: 'VALIDATION_ERROR',
            details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
        });
    }
    return null;
};

/**
 * Serializa un producto para la respuesta
 */
const serializeProduct = (product) => ({
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    price: parseFloat(product.price),
    comparePrice: product.compare_price ? parseFloat(product.compare_price) : null,
    currency: product.currency || 'PYG',
    images: product.images || [],
    thumbnail: product.thumbnail || null,
    stock: product.stock ?? 0,
    sku: product.sku,
    isFeatured: product.is_featured || false,
    isActive: product.is_active ?? true,
    specs: product.specs || null,
    category: product.category_name
        ? {
              id: product.category_id,
              name: product.category_name,
              slug: product.category_slug,
          }
        : null,
    createdAt: product.created_at,
    updatedAt: product.updated_at,
});

/**
 * Construye los filtros WHERE dinámicamente
 */
const buildProductFilters = (filters) => {
    const conditions = ['p.is_active = true'];
    const params = [];
    let paramIndex = 1;

    if (filters.category) {
        conditions.push(`c.slug = $${paramIndex++}`);
        params.push(filters.category);
    }

    if (filters.search) {
        conditions.push(`(p.name ILIKE $${paramIndex} OR p.description ILIKE $${paramIndex})`);
        params.push(`%${filters.search}%`);
        paramIndex++;
    }

    if (filters.minPrice !== undefined && filters.minPrice !== null) {
        conditions.push(`p.price >= $${paramIndex++}`);
        params.push(filters.minPrice);
    }

    if (filters.maxPrice !== undefined && filters.maxPrice !== null) {
        conditions.push(`p.price <= $${paramIndex++}`);
        params.push(filters.maxPrice);
    }

    if (filters.isFeatured !== undefined) {
        conditions.push(`p.is_featured = $${paramIndex++}`);
        params.push(filters.isFeatured);
    }

    return { whereClause: conditions.join(' AND '), params };
};

/**
 * Resuelve el ordenamiento
 */
const buildOrderClause = (sortBy) => {
    const sortMap = {
        name_asc: 'p.name ASC',
        name_desc: 'p.name DESC',
        price_asc: 'p.price ASC',
        price_desc: 'p.price DESC',
        newest: 'p.created_at DESC',
        oldest: 'p.created_at ASC',
        popular: 'p.sales_count DESC NULLS LAST',
    };
    return sortMap[sortBy] || 'p.created_at DESC';
};

// ============================================================
// GET /api/products
// ============================================================
const getProducts = async (req, res) => {
    const validationError = validateQuery(req, res);
    if (validationError) return;

    try {
        const {
            category,
            search,
            minPrice,
            maxPrice,
            sortBy,
            page: rawPage,
            limit: rawLimit,
        } = req.query;

        const page = Math.max(1, parseInt(rawPage) || 1);
        const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(rawLimit) || DEFAULT_LIMIT));
        const offset = (page - 1) * limit;

        // Construir filtros
        const { whereClause, params } = buildProductFilters({
            category,
            search,
            minPrice: minPrice !== undefined ? parseFloat(minPrice) : undefined,
            maxPrice: maxPrice !== undefined ? parseFloat(maxPrice) : undefined,
        });

        const orderClause = buildOrderClause(sortBy);

        // Obtener total de productos que coinciden
        const countResult = await query(
            `SELECT COUNT(*) as total
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             WHERE ${whereClause}`,
            params
        );
        const total = parseInt(countResult.rows[0].total);

        // Obtener productos paginados
        const paramsWithPagination = [...params, limit, offset];
        const result = await query(
            `SELECT
                p.id,
                p.name,
                p.slug,
                p.description,
                p.price,
                p.compare_price,
                p.currency,
                p.images,
                p.thumbnail,
                p.stock,
                p.sku,
                p.is_featured,
                p.is_active,
                p.specs,
                p.sales_count,
                p.created_at,
                p.updated_at,
                c.id AS category_id,
                c.name AS category_name,
                c.slug AS category_slug
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             WHERE ${whereClause}
             ORDER BY ${orderClause}
             LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
            paramsWithPagination
        );

        const totalPages = Math.ceil(total / limit);

        res.json({
            products: result.rows.map(serializeProduct),
            total,
            page,
            pages: totalPages,
        });
    } catch (err) {
        console.error('Error en getProducts:', err);
        res.status(500).json({
            error: 'Error al obtener productos',
            code: 'PRODUCTS_LIST_ERROR',
        });
    }
};

// ============================================================
// GET /api/products/:id
// ============================================================
const getProduct = async (req, res) => {
    try {
        const { id } = req.params;

        // Intentar buscar por UUID primero
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

        let result;
        if (isUUID) {
            result = await query(
                `SELECT
                    p.id,
                    p.name,
                    p.slug,
                    p.description,
                    p.price,
                    p.compare_price,
                    p.currency,
                    p.images,
                    p.thumbnail,
                    p.stock,
                    p.sku,
                    p.is_featured,
                    p.is_active,
                    p.specs,
                    p.sales_count,
                    p.created_at,
                    p.updated_at,
                    c.id AS category_id,
                    c.name AS category_name,
                    c.slug AS category_slug
                 FROM products p
                 LEFT JOIN categories c ON c.id = p.category_id
                 WHERE p.id = $1 AND p.is_active = true`,
                [id]
            );
        } else {
            // Buscar por slug
            result = await query(
                `SELECT
                    p.id,
                    p.name,
                    p.slug,
                    p.description,
                    p.price,
                    p.compare_price,
                    p.currency,
                    p.images,
                    p.thumbnail,
                    p.stock,
                    p.sku,
                    p.is_featured,
                    p.is_active,
                    p.specs,
                    p.sales_count,
                    p.created_at,
                    p.updated_at,
                    c.id AS category_id,
                    c.name AS category_name,
                    c.slug AS category_slug
                 FROM products p
                 LEFT JOIN categories c ON c.id = p.category_id
                 WHERE p.slug = $1 AND p.is_active = true`,
                [id]
            );
        }

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Producto no encontrado',
                code: 'PRODUCT_NOT_FOUND',
            });
        }

        res.json({
            product: serializeProduct(result.rows[0]),
        });
    } catch (err) {
        console.error('Error en getProduct:', err);
        res.status(500).json({
            error: 'Error al obtener producto',
            code: 'PRODUCT_GET_ERROR',
        });
    }
};

// ============================================================
// GET /api/products/featured
// ============================================================
const getFeatured = async (req, res) => {
    try {
        const result = await query(
            `SELECT
                p.id,
                p.name,
                p.slug,
                p.description,
                p.price,
                p.compare_price,
                p.currency,
                p.images,
                p.thumbnail,
                p.stock,
                p.sku,
                p.is_featured,
                p.is_active,
                p.specs,
                p.sales_count,
                p.created_at,
                p.updated_at,
                c.id AS category_id,
                c.name AS category_name,
                c.slug AS category_slug
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             WHERE p.is_featured = true AND p.is_active = true
             ORDER BY p.sales_count DESC NULLS LAST, p.created_at DESC
             LIMIT 6`
        );

        res.json({
            products: result.rows.map(serializeProduct),
        });
    } catch (err) {
        console.error('Error en getFeatured:', err);
        res.status(500).json({
            error: 'Error al obtener productos destacados',
            code: 'FEATURED_ERROR',
        });
    }
};

// ============================================================
// GET /api/products/category/:slug
// ============================================================
const getByCategory = async (req, res) => {
    try {
        const { slug } = req.params;

        // Obtener la categoría por slug
        const categoryResult = await query(
            `SELECT id, name, slug, description FROM categories WHERE slug = $1 AND is_active = true`,
            [slug]
        );

        if (categoryResult.rows.length === 0) {
            return res.status(404).json({
                error: 'Categoría no encontrada',
                code: 'CATEGORY_NOT_FOUND',
            });
        }

        const category = categoryResult.rows[0];

        // Obtener productos de esa categoría
        const { page: rawPage, limit: rawLimit, sortBy } = req.query;

        const page = Math.max(1, parseInt(rawPage) || 1);
        const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(rawLimit) || DEFAULT_LIMIT));
        const offset = (page - 1) * limit;
        const orderClause = buildOrderClause(sortBy);

        const countResult = await query(
            `SELECT COUNT(*) as total
             FROM products
             WHERE category_id = $1 AND is_active = true`,
            [category.id]
        );
        const total = parseInt(countResult.rows[0].total);

        const result = await query(
            `SELECT
                p.id,
                p.name,
                p.slug,
                p.description,
                p.price,
                p.compare_price,
                p.currency,
                p.images,
                p.thumbnail,
                p.stock,
                p.sku,
                p.is_featured,
                p.is_active,
                p.specs,
                p.sales_count,
                p.created_at,
                p.updated_at,
                c.id AS category_id,
                c.name AS category_name,
                c.slug AS category_slug
             FROM products p
             JOIN categories c ON c.id = p.category_id
             WHERE p.category_id = $1 AND p.is_active = true
             ORDER BY ${orderClause}
             LIMIT $2 OFFSET $3`,
            [category.id, limit, offset]
        );

        const totalPages = Math.ceil(total / limit);

        res.json({
            category: {
                id: category.id,
                name: category.name,
                slug: category.slug,
                description: category.description,
            },
            products: result.rows.map(serializeProduct),
            total,
            page,
            pages: totalPages,
        });
    } catch (err) {
        console.error('Error en getByCategory:', err);
        res.status(500).json({
            error: 'Error al obtener productos por categoría',
            code: 'CATEGORY_PRODUCTS_ERROR',
        });
    }
};

module.exports = {
    getProducts,
    getProduct,
    getFeatured,
    getByCategory,
};
