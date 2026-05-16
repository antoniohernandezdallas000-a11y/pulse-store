// ============================================================
// PULSE API - Servidor Express
// ============================================================
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// MIDDLEWARE GLOBAL
// ============================================================
app.use(helmet());
app.use(cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*',
    credentials: true,
}));
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting global
const limiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
    message: { error: 'Demasiadas solicitudes, intentá de nuevo más tarde.' },
});
app.use('/api/', limiter);

// ============================================================
// RUTAS
// ============================================================
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/products', require('./routes/product.routes'));
app.use('/api/cart', require('./routes/cart.routes'));
app.use('/api/orders', require('./routes/order.routes'));
app.use('/api/payment', require('./routes/payment.routes'));

// ============================================================
// HEALTH CHECK
// ============================================================
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        app: 'PULSE API',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
    });
});

// ============================================================
// MANEJO DE ERRORES GLOBAL
// ============================================================
app.use((err, req, res, next) => {
    console.error('Error no manejado:', err);
    res.status(err.status || 500).json({
        error: err.message || 'Error interno del servidor',
        code: err.code || 'INTERNAL_ERROR',
    });
});

// 404
app.use((req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada', code: 'NOT_FOUND' });
});

// ============================================================
// INICIO DEL SERVIDOR
// ============================================================
if (process.env.NODE_ENV !== 'test') {
    app.listen(PORT, () => {
        console.log(`⚡ PULSE API corriendo en puerto ${PORT}`);
        console.log(`   Health: http://localhost:${PORT}/api/health`);
    });
}

module.exports = app;
