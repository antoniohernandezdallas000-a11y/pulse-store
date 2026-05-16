// ============================================================
// PULSE - Configuración de Base de Datos (PostgreSQL)
// ============================================================
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'pulse_store',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
    console.error('Error inesperado en el pool de BD:', err);
});

// Helper para queries
const query = (text, params) => pool.query(text, params);

// Test de conexión
const testConnection = async () => {
    try {
        const res = await query('SELECT NOW()');
        console.log('✅ BD conectada:', res.rows[0].now);
        return true;
    } catch (err) {
        console.error('❌ Error conectando a BD:', err.message);
        return false;
    }
};

module.exports = { pool, query, testConnection };
