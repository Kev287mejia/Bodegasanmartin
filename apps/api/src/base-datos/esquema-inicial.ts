/**
 * DDL idempotente para PostgreSQL 17 y PGlite embebido.
 * Incluye secuencia correlativa de folios de remisión y triggers de inmutabilidad
 * a nivel de motor de base de datos sobre audit_logs e inventory_ledger.
 */
export const INIT_SCHEMA_SQL = `
CREATE SEQUENCE IF NOT EXISTS remission_folio_seq START 1 INCREMENT 1;
CREATE SEQUENCE IF NOT EXISTS tool_loan_seq START 1 INCREMENT 1;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(50) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(140),
  password_hash TEXT NOT NULL,
  role VARCHAR(24) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'DESPACHADOR')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  ip_address VARCHAR(64) NOT NULL DEFAULT 'desconocida',
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouse_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  temperature_control VARCHAR(60) NOT NULL DEFAULT 'Ambiente',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouse_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES warehouse_zones(id),
  code VARCHAR(50) NOT NULL UNIQUE,
  aisle VARCHAR(16) NOT NULL,
  rack VARCHAR(16) NOT NULL,
  level VARCHAR(16) NOT NULL,
  bin VARCHAR(16) NOT NULL DEFAULT 'A',
  capacity_note TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS farm_destinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  supervisor VARCHAR(100) NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku VARCHAR(40) NOT NULL UNIQUE,
  barcode VARCHAR(64) UNIQUE,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category VARCHAR(40) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  unit_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
  min_stock NUMERIC(18, 3) NOT NULL DEFAULT 0,
  max_stock NUMERIC(18, 3) NOT NULL DEFAULT 0,
  default_location_id UUID NOT NULL REFERENCES warehouse_locations(id),
  requires_lot_expiry BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id),
  location_id UUID NOT NULL REFERENCES warehouse_locations(id),
  lot_number VARCHAR(60) NOT NULL,
  expiry_date DATE,
  initial_qty NUMERIC(18, 3) NOT NULL,
  current_qty NUMERIC(18, 3) NOT NULL CHECK (current_qty >= 0),
  unit_cost NUMERIC(14, 2),
  supplier VARCHAR(120) NOT NULL DEFAULT '',
  document_ref VARCHAR(80) NOT NULL DEFAULT '',
  received_by UUID REFERENCES users(id),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS remissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folio VARCHAR(40) NOT NULL UNIQUE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVA' CHECK (status IN ('ACTIVA', 'ELIMINADA')),
  destination_id UUID NOT NULL REFERENCES farm_destinations(id),
  destination_label VARCHAR(140) NOT NULL,
  recipient_name VARCHAR(120) NOT NULL,
  recipient_id_doc VARCHAR(40) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  issued_by UUID NOT NULL REFERENCES users(id),
  issued_by_name VARCHAR(120) NOT NULL,
  issued_by_role VARCHAR(24) NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verification_hash VARCHAR(64) NOT NULL,
  deleted_by UUID REFERENCES users(id),
  deleted_by_name VARCHAR(120),
  deleted_at TIMESTAMPTZ,
  deletion_category VARCHAR(40),
  deletion_reason TEXT,
  deleted_snapshot JSONB
);

CREATE TABLE IF NOT EXISTS remission_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  remission_id UUID NOT NULL REFERENCES remissions(id),
  product_id UUID NOT NULL REFERENCES products(id),
  batch_id UUID NOT NULL REFERENCES product_batches(id),
  product_sku_snapshot VARCHAR(40) NOT NULL,
  product_name_snapshot VARCHAR(160) NOT NULL,
  unit_snapshot VARCHAR(20) NOT NULL,
  lot_number_snapshot VARCHAR(60) NOT NULL,
  expiry_date_snapshot DATE,
  location_code_snapshot VARCHAR(50) NOT NULL,
  item_note TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(18, 3) NOT NULL CHECK (quantity > 0),
  stock_before NUMERIC(18, 3) NOT NULL,
  stock_after NUMERIC(18, 3) NOT NULL
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS unit_price NUMERIC(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS presentation_unit VARCHAR(20) NOT NULL DEFAULT 'UND';
ALTER TABLE products ADD COLUMN IF NOT EXISTS presentation_factor NUMERIC(18, 3) NOT NULL DEFAULT 1;

CREATE SEQUENCE IF NOT EXISTS sice_requisition_seq START 1001 INCREMENT 1;

CREATE TABLE IF NOT EXISTS inv_requisitions (
  id SERIAL PRIMARY KEY,
  external_sice_id INTEGER,
  folio VARCHAR(40) NOT NULL UNIQUE,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  requester_code VARCHAR(60) NOT NULL,
  requester_name VARCHAR(120) NOT NULL DEFAULT '',
  area_code VARCHAR(40) NOT NULL,
  area_name VARCHAR(120) NOT NULL DEFAULT '',
  corral_code VARCHAR(40),
  source_system VARCHAR(30) NOT NULL DEFAULT 'SICE_DESKTOP',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (status IN ('PENDIENTE', 'DESPACHADA', 'PARCIAL', 'ANULADA')),
  notes TEXT NOT NULL DEFAULT '',
  dispatched_by_code VARCHAR(60),
  dispatched_by_name VARCHAR(120),
  dispatched_at TIMESTAMPTZ,
  remission_id UUID REFERENCES remissions(id),
  remission_folio VARCHAR(40),
  cancelled_by_code VARCHAR(60),
  cancelled_by_name VARCHAR(120),
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS inv_requisition_items (
  id SERIAL PRIMARY KEY,
  requisition_id INTEGER NOT NULL REFERENCES inv_requisitions(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id),
  product_sku VARCHAR(40) NOT NULL,
  product_name_snapshot VARCHAR(160) NOT NULL,
  base_unit_snapshot VARCHAR(20) NOT NULL,
  presentation_unit_snapshot VARCHAR(20) NOT NULL,
  presentation_factor_snapshot NUMERIC(18, 3) NOT NULL DEFAULT 1,
  requested_qty_base NUMERIC(18, 3) NOT NULL CHECK (requested_qty_base > 0),
  dispatched_qty_base NUMERIC(18, 3) NOT NULL DEFAULT 0 CHECK (dispatched_qty_base >= 0),
  batch_id UUID REFERENCES product_batches(id),
  lot_number_snapshot VARCHAR(60),
  expiry_date_snapshot DATE,
  line_note TEXT NOT NULL DEFAULT '',
  allocations_snapshot JSONB
);

CREATE INDEX IF NOT EXISTS idx_inv_req_status_date ON inv_requisitions(status, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_req_items_req ON inv_requisition_items(requisition_id);
CREATE INDEX IF NOT EXISTS idx_inv_req_items_prod ON inv_requisition_items(product_id);
UPDATE products p
SET unit_price = sub.avg_cost
FROM (
  SELECT product_id, ROUND(AVG(unit_cost), 2) AS avg_cost
  FROM product_batches
  WHERE unit_cost IS NOT NULL AND unit_cost > 0
  GROUP BY product_id
) sub
WHERE p.id = sub.product_id AND p.unit_price = 0;

ALTER TABLE remissions ADD COLUMN IF NOT EXISTS recipient_signature TEXT;
ALTER TABLE remission_items ADD COLUMN IF NOT EXISTS item_note TEXT NOT NULL DEFAULT '';
ALTER TABLE remission_items ADD COLUMN IF NOT EXISTS returned_qty NUMERIC(18, 3) NOT NULL DEFAULT 0;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND data_type = 'numeric'
      AND numeric_scale = 3
      AND numeric_precision < 18
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN %I TYPE NUMERIC(18, 3)', r.table_name, r.column_name);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS remission_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  remission_id UUID NOT NULL REFERENCES remissions(id),
  remission_folio VARCHAR(40) NOT NULL,
  returned_by_name VARCHAR(120) NOT NULL,
  reason TEXT NOT NULL,
  received_by UUID NOT NULL REFERENCES users(id),
  received_by_name VARCHAR(120) NOT NULL,
  returned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  items_snapshot JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS tool_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  tool_name VARCHAR(140) NOT NULL,
  serial_or_tag VARCHAR(60) NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  borrower_name VARCHAR(120) NOT NULL,
  borrower_doc VARCHAR(40) NOT NULL DEFAULT '',
  destination_id UUID REFERENCES farm_destinations(id),
  destination_label VARCHAR(140) NOT NULL DEFAULT '',
  condition_out VARCHAR(200) NOT NULL DEFAULT 'Buen estado',
  condition_in VARCHAR(200),
  status VARCHAR(20) NOT NULL DEFAULT 'PRESTADO' CHECK (status IN ('PRESTADO', 'DEVUELTO')),
  loaned_by UUID NOT NULL REFERENCES users(id),
  loaned_by_name VARCHAR(120) NOT NULL,
  loaned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expected_return_date DATE NOT NULL,
  returned_by UUID REFERENCES users(id),
  returned_by_name VARCHAR(120),
  returned_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_remission_returns_rem ON remission_returns(remission_id, returned_at DESC);
CREATE INDEX IF NOT EXISTS idx_tool_loans_status ON tool_loans(status, expected_return_date ASC);

CREATE TABLE IF NOT EXISTS inventory_ledger (
  id SERIAL PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES products(id),
  batch_id UUID REFERENCES product_batches(id),
  movement_type VARCHAR(30) NOT NULL,
  quantity_delta NUMERIC(18, 3) NOT NULL,
  balance_before NUMERIC(18, 3) NOT NULL,
  balance_after NUMERIC(18, 3) NOT NULL,
  reference_type VARCHAR(30) NOT NULL,
  reference_id VARCHAR(80) NOT NULL,
  reference_folio VARCHAR(60) NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  performed_by UUID NOT NULL REFERENCES users(id),
  performed_by_name VARCHAR(120) NOT NULL,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  action VARCHAR(40) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(80) NOT NULL,
  entity_label VARCHAR(160) NOT NULL DEFAULT '',
  actor_user_id UUID REFERENCES users(id),
  actor_username VARCHAR(50) NOT NULL,
  actor_full_name VARCHAR(120) NOT NULL,
  actor_role VARCHAR(24) NOT NULL,
  ip_address VARCHAR(64) NOT NULL DEFAULT 'desconocida',
  user_agent TEXT NOT NULL DEFAULT '',
  before_data JSONB,
  after_data JSONB,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_locations_zone_id ON warehouse_locations(zone_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
CREATE INDEX IF NOT EXISTS idx_batches_product_fefo ON product_batches(product_id, expiry_date ASC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_remissions_status_issued ON remissions(status, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_remissions_issued_by ON remissions(issued_by);
CREATE INDEX IF NOT EXISTS idx_remission_items_remission ON remission_items(remission_id);
CREATE INDEX IF NOT EXISTS idx_ledger_product_time ON inventory_ledger(product_id, performed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_user_id);

CREATE TABLE IF NOT EXISTS operational_actas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folio VARCHAR(40) NOT NULL UNIQUE,
  format_id VARCHAR(40) NOT NULL,
  acta_date DATE NOT NULL,
  location VARCHAR(140) NOT NULL DEFAULT 'Finca El Paraíso',
  summary TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id),
  created_by_name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operational_actas_date ON operational_actas(acta_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_operational_actas_format ON operational_actas(format_id);

-- Triggers de inmutabilidad forense (append-only) a nivel de motor PostgreSQL
CREATE OR REPLACE FUNCTION sm_prevent_append_only_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Operación prohibida: la tabla % es inmutable para integridad de auditoría (Carnes San Martín).', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION sm_prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_inventory_ledger_immutable ON inventory_ledger;
CREATE TRIGGER trg_inventory_ledger_immutable
  BEFORE UPDATE OR DELETE ON inventory_ledger
  FOR EACH ROW EXECUTE FUNCTION sm_prevent_append_only_mutation();
`;
