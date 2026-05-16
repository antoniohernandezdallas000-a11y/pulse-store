// ============================================================
// PULSE - Configuración PagoMóvil C2P (Venezuela)
// ============================================================

// Lista oficial de bancos venezolanos soportados
const BANKS = [
    { code: '0171', name: 'Bancamiga' },
    { code: '0102', name: 'BDV (Banco de Venezuela)' },
    { code: '0105', name: 'Mercantil' },
    { code: '0108', name: 'Provincial (BBVA)' },
    { code: '0114', name: 'Bancaribe' },
    { code: '0115', name: 'Banco Exterior' },
    { code: '0134', name: 'Banesco' },
    { code: '0156', name: '100% Banco' },
    { code: '0166', name: 'Banco Activo' },
    { code: '0168', name: 'Bancrecer' },
    { code: '0172', name: 'Bancaribe C2P' },
    { code: '0174', name: 'Banplus' },
    { code: '0175', name: 'Banco del Tesoro' },
    { code: '0137', name: 'Sofitasa' },
    { code: '0138', name: 'Banco Plaza' },
    { code: '0146', name: 'Banco de Venezuela' },
    { code: '0149', name: 'Banco del Pueblo Soberano' },
    { code: '0151', name: 'BFC Banco Fondo Común' },
    { code: '0157', name: 'Del Sur Banco' },
    { code: '0163', name: 'Banco del Tesoro' },
    { code: '0169', name: 'Mi Banco' },
    { code: '0190', name: 'Citibank' },
    { code: '0191', name: 'Banco Nacional de Crédito' },
];

// Validación de teléfono venezolano
const VENEZUELA_PHONE_REGEX = /^(0412|0414|0424|0416|0426|0212|0241|0261|0276)\d{7}$/;

// Validación de cédula venezolana
const VENEZUELA_ID_REGEX = /^(V|E|J|G)[-\s]?\d{5,10}$/;

// Merchant info desde variables de entorno
const MERCHANT = {
    id: process.env.MERCHANT_ID || '',
    phone: process.env.MERCHANT_PHONE || '',
    cedula: process.env.MERCHANT_CEDULA || '',
    bankCode: process.env.MERCHANT_BANK_CODE || '0171',
};

const BANK_API_URL = process.env.BANK_API_URL || 'https://api.bancovenlinea.com/v1';
const BANK_API_KEY = process.env.BANK_API_KEY || '';

const isValidVenezuelanPhone = (phone) => VENEZUELA_PHONE_REGEX.test(phone.replace(/[\s-]/g, ''));
const isValidVenezuelanId = (id) => VENEZUELA_ID_REGEX.test(id.toUpperCase());

module.exports = {
    BANKS,
    MERCHANT,
    BANK_API_URL,
    BANK_API_KEY,
    isValidVenezuelanPhone,
    isValidVenezuelanId,
};
