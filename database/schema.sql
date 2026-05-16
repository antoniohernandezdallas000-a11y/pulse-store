-- ============================================================
-- PULSE - Schema de Base de Datos
-- Motor: PostgreSQL (adaptable a MySQL)
-- ============================================================

-- Extensiones
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. USUARIOS
-- ============================================================
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    cedula VARCHAR(15),
    -- Direccion de facturacion por defecto
    billing_address_line1 VARCHAR(255),
    billing_address_line2 VARCHAR(255),
    billing_city VARCHAR(100),
    billing_state VARCHAR(100),
    billing_zip VARCHAR(20),
    billing_country VARCHAR(100) DEFAULT 'Venezuela',
    -- Meta
    email_verified_at TIMESTAMP,
    locale VARCHAR(5) DEFAULT 'es',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);

-- ============================================================
-- 2. CATEGORIAS
-- ============================================================
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    description TEXT,
    icon VARCHAR(50),
    parent_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    sort_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 3. PRODUCTOS
-- ============================================================
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(280) UNIQUE NOT NULL,
    description TEXT,
    short_description VARCHAR(300),
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    -- Precios
    price_usd DECIMAL(12, 2) NOT NULL,
    price_ves DECIMAL(14, 2), -- Precio sugerido en bolivares (se actualiza via API BCV)
    compare_at_price DECIMAL(12, 2), -- Precio tachado (oferta)
    -- Inventario
    stock INTEGER NOT NULL DEFAULT 0,
    sku VARCHAR(50) UNIQUE,
    -- Media
    image_url VARCHAR(500),
    image_gallery JSONB DEFAULT '[]'::jsonb, -- Array de URLs
    -- Especificaciones tecnicas (JSON)
    specs JSONB DEFAULT '{}'::jsonb,
    -- Flags
    is_featured BOOLEAN DEFAULT false,
    is_new BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    -- Metadatos
    weight_kg DECIMAL(8, 2),
    brand VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_featured ON products(is_featured) WHERE is_featured = true;
CREATE INDEX idx_products_active ON products(is_active) WHERE is_active = true;
CREATE INDEX idx_products_price ON products(price_usd);

-- ============================================================
-- 4. CARRITO DE COMPRAS
-- ============================================================
CREATE TABLE cart_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price_usd DECIMAL(12, 2) NOT NULL, -- Precio al momento de agregar
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, product_id)
);

CREATE INDEX idx_cart_user ON cart_items(user_id);

-- ============================================================
-- 5. ORDENES (FACTURACION)
-- ============================================================
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_number VARCHAR(20) UNIQUE NOT NULL, -- Ej: PULSE-20260515-0001
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    -- Estado
    status VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','confirmed','processing','shipped','delivered','cancelled','refunded')),
    payment_status VARCHAR(30) NOT NULL DEFAULT 'unpaid'
        CHECK (payment_status IN ('unpaid','paid','partial_refund','refunded','failed')),
    payment_method VARCHAR(20) -- 'c2p', 'stripe'
        CHECK (payment_method IN ('c2p','stripe')),
    -- Totales
    subtotal_usd DECIMAL(12, 2) NOT NULL,
    shipping_usd DECIMAL(12, 2) DEFAULT 0,
    tax_usd DECIMAL(12, 2) DEFAULT 0,
    discount_usd DECIMAL(12, 2) DEFAULT 0,
    total_usd DECIMAL(12, 2) NOT NULL,
    -- Moneda local (VES) para factura venezolana
    total_ves DECIMAL(14, 2),
    tasa_bcv DECIMAL(12, 4), -- Tasa del dia al momento de la orden
    -- Factura
    invoice_number VARCHAR(30),
    invoice_url VARCHAR(500),
    notes TEXT,
    -- Direccion de envio
    shipping_address JSONB,
    billing_address JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_payment ON orders(payment_status);
CREATE INDEX idx_orders_number ON orders(order_number);

-- ============================================================
-- 6. DETALLE DE ORDEN
-- ============================================================
CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    product_name VARCHAR(255) NOT NULL, -- Snapshot del nombre
    product_sku VARCHAR(50),
    quantity INTEGER NOT NULL,
    unit_price_usd DECIMAL(12, 2) NOT NULL,
    total_price_usd DECIMAL(12, 2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_order_items_order ON order_items(order_id);

-- ============================================================
-- 7. TRANSACCIONES DE PAGO
-- ============================================================
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    -- Metodo
    payment_method VARCHAR(20) NOT NULL CHECK (payment_method IN ('c2p','stripe')),
    gateway VARCHAR(50), -- Nombre del banco para C2P, 'stripe' para internacional
    -- Estados
    status VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','processing','completed','failed','refunded','expired')),
    -- Montos
    amount_usd DECIMAL(12, 2),
    amount_ves DECIMAL(14, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    -- Datos de la transaccion (varia por gateway)
    gateway_transaction_id VARCHAR(255), -- ID devuelto por Stripe/banco
    gateway_reference VARCHAR(255), -- Numero de referencia / OTP ref
    gateway_response JSONB, -- Respuesta completa del gateway
    -- C2P specific
    c2p_cedula VARCHAR(15),
    c2p_phone VARCHAR(20),
    c2p_bank_code VARCHAR(10),
    c2p_bank_name VARCHAR(100),
    c2p_otp_hash VARCHAR(255), -- Hash de la OTP (por seguridad, no se guarda en texto plano)
    -- Temporal
    c2p_session_id VARCHAR(100),
    -- Stripe specific
    stripe_payment_intent_id VARCHAR(100),
    stripe_client_secret VARCHAR(255),
    -- Metadata
    error_message TEXT,
    error_code VARCHAR(50),
    ip_address VARCHAR(45),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP
);

CREATE INDEX idx_transactions_order ON transactions(order_id);
CREATE INDEX idx_transactions_user ON transactions(user_id);
CREATE INDEX idx_transactions_status ON transactions(status);
CREATE INDEX idx_transactions_gateway ON transactions(gateway_transaction_id);
CREATE INDEX idx_transactions_c2p_session ON transactions(c2p_session_id);
CREATE INDEX idx_transactions_stripe_intent ON transactions(stripe_payment_intent_id);

-- ============================================================
-- 8. FACTURAS (Para generacion PDF)
-- ============================================================
CREATE TABLE invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    invoice_number VARCHAR(30) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    -- Datos de factura (RIF, razon social, direccion fiscal)
    fiscal_id VARCHAR(20), -- RIF / CI
    business_name VARCHAR(255),
    fiscal_address TEXT,
    -- Totales desglosados
    subtotal_usd DECIMAL(12, 2) NOT NULL,
    tax_percentage DECIMAL(5, 2) DEFAULT 0,
    tax_amount_usd DECIMAL(12, 2) DEFAULT 0,
    total_usd DECIMAL(12, 2) NOT NULL,
    total_ves DECIMAL(14, 2),
    tasa_bcv DECIMAL(12, 4),
    -- PDF generado
    pdf_url VARCHAR(500),
    is_electronic BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_invoices_order ON invoices(order_id);
CREATE INDEX idx_invoices_number ON invoices(invoice_number);

-- ============================================================
-- 9. SESIONES / TOKENS (Refresh tokens)
-- ============================================================
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_hash ON refresh_tokens(token_hash);

-- ============================================================
-- 10. TASA BCV (Historial de tasas de cambio)
-- ============================================================
CREATE TABLE bcv_rates (
    id SERIAL PRIMARY KEY,
    rate_usd_ves DECIMAL(12, 4) NOT NULL,
    source VARCHAR(50) DEFAULT 'BCV',
    date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(date)
);

CREATE INDEX idx_bcv_rates_date ON bcv_rates(date);

-- ============================================================
-- SEED DATA - Categorias iniciales
-- ============================================================
INSERT INTO categories (name, slug, description, icon, sort_order) VALUES
('Laptops y Computadoras', 'laptops', 'Laptops, desktops y workstations de alto rendimiento', 'laptop', 1),
('Smartphones y Tablets', 'smartphones', 'Teléfonos inteligentes y tablets de última generación', 'smartphone', 2),
('Audio y Sonido', 'audio', 'Audífonos, parlantes y equipos de sonido', 'headphones', 3),
('Accesorios', 'accesorios', 'Cables, cargadores, fundas y más', 'cable', 4),
('Gaming', 'gaming', 'Sillas, teclados, mouse y periféricos gaming', 'gamepad', 5),
('Almacenamiento', 'almacenamiento', 'Discos duros, SSD y memorias USB', 'hard-drive', 6),
('Redes y Conectividad', 'redes', 'Routers, switches, antenas y adaptadores', 'wifi', 7),
('Monitores y Video', 'monitores', 'Monitores, proyectores y accesorios de video', 'monitor', 8);

-- ============================================================
-- NOTAS:
-- 1. Para MySQL reemplazar UUID por CHAR(36) y uuid_generate_v4() por UUID()
-- 2. JSONB por JSON en MySQL
-- 3. Los CHECK constraints son de PostgreSQL; en MySQL se usan ENUM
-- ============================================================
