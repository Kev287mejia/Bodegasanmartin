/**
 * DDL idempotente para MySQL 8.4 LTS / MySQL 9.x (InnoDB, utf8mb4).
 * Espejo de ejecución automática en servidor cuando DB_DRIVER=mysql.
 */
export const INIT_MYSQL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS folio_sequences (
    seq_name VARCHAR(50) NOT NULL PRIMARY KEY,
    current_val BIGINT UNSIGNED NOT NULL DEFAULT 0
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `INSERT IGNORE INTO folio_sequences (seq_name, current_val) VALUES
    ('remission_folio_seq', 0),
    ('tool_loan_seq', 0),
    ('sice_requisition_seq', 1000)`,

  `CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(140) NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(24) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT chk_users_role CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'DESPACHADOR'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    ip_address VARCHAR(64) NOT NULL DEFAULT 'desconocida',
    user_agent TEXT NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    revoked_at DATETIME(3) NULL,
    revoked_by CHAR(36) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_sessions_user_id (user_id),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_sessions_revoked_by FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS warehouse_zones (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    temperature_control VARCHAR(60) NOT NULL DEFAULT 'Ambiente',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS warehouse_locations (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    zone_id CHAR(36) NOT NULL,
    code VARCHAR(50) NOT NULL UNIQUE,
    aisle VARCHAR(16) NOT NULL,
    rack VARCHAR(16) NOT NULL,
    level VARCHAR(16) NOT NULL,
    bin VARCHAR(16) NOT NULL DEFAULT 'A',
    capacity_note TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_locations_zone_id (zone_id),
    CONSTRAINT fk_locations_zone FOREIGN KEY (zone_id) REFERENCES warehouse_zones(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS farm_destinations (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    code VARCHAR(24) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    supervisor VARCHAR(100) NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS products (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    sku VARCHAR(40) NOT NULL UNIQUE,
    barcode VARCHAR(64) NULL UNIQUE,
    name VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(40) NOT NULL,
    unit VARCHAR(20) NOT NULL,
    presentation_unit VARCHAR(20) NOT NULL DEFAULT 'UND',
    presentation_factor DECIMAL(18, 3) NOT NULL DEFAULT 1.000,
    unit_price DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    min_stock DECIMAL(18, 3) NOT NULL DEFAULT 0.000,
    max_stock DECIMAL(18, 3) NOT NULL DEFAULT 0.000,
    default_location_id CHAR(36) NOT NULL,
    requires_lot_expiry BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by CHAR(36) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    KEY idx_products_category (category),
    KEY idx_products_name (name),
    CONSTRAINT fk_products_default_location FOREIGN KEY (default_location_id) REFERENCES warehouse_locations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_products_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS product_batches (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    product_id CHAR(36) NOT NULL,
    location_id CHAR(36) NOT NULL,
    lot_number VARCHAR(60) NOT NULL,
    expiry_date DATE NULL,
    initial_qty DECIMAL(18, 3) NOT NULL,
    current_qty DECIMAL(18, 3) NOT NULL,
    unit_cost DECIMAL(14, 2) NULL,
    supplier VARCHAR(120) NOT NULL DEFAULT '',
    document_ref VARCHAR(80) NOT NULL DEFAULT '',
    received_by CHAR(36) NULL,
    received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_batches_product_fefo (product_id, expiry_date, received_at),
    CONSTRAINT fk_batches_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT fk_batches_location FOREIGN KEY (location_id) REFERENCES warehouse_locations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_batches_received_by FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT chk_batches_current_qty CHECK (current_qty >= 0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS remissions (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    folio VARCHAR(40) NOT NULL UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVA',
    destination_id CHAR(36) NOT NULL,
    destination_label VARCHAR(140) NOT NULL,
    recipient_name VARCHAR(120) NOT NULL,
    recipient_id_doc VARCHAR(40) NOT NULL DEFAULT '',
    recipient_signature LONGTEXT NULL,
    notes TEXT NOT NULL,
    issued_by CHAR(36) NOT NULL,
    issued_by_name VARCHAR(120) NOT NULL,
    issued_by_role VARCHAR(24) NOT NULL,
    issued_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    verification_hash VARCHAR(64) NOT NULL,
    deleted_by CHAR(36) NULL,
    deleted_by_name VARCHAR(120) NULL,
    deleted_at DATETIME(3) NULL,
    deletion_category VARCHAR(40) NULL,
    deletion_reason TEXT NULL,
    deleted_snapshot JSON NULL,
    KEY idx_remissions_status_issued (status, issued_at),
    KEY idx_remissions_issued_by (issued_by),
    CONSTRAINT fk_remissions_destination FOREIGN KEY (destination_id) REFERENCES farm_destinations(id) ON DELETE RESTRICT,
    CONSTRAINT fk_remissions_issued_by FOREIGN KEY (issued_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_remissions_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT chk_remissions_status CHECK (status IN ('ACTIVA', 'ELIMINADA'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS remission_items (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    remission_id CHAR(36) NOT NULL,
    product_id CHAR(36) NOT NULL,
    batch_id CHAR(36) NOT NULL,
    product_sku_snapshot VARCHAR(40) NOT NULL,
    product_name_snapshot VARCHAR(160) NOT NULL,
    unit_snapshot VARCHAR(20) NOT NULL,
    lot_number_snapshot VARCHAR(60) NOT NULL,
    expiry_date_snapshot DATE NULL,
    location_code_snapshot VARCHAR(50) NOT NULL,
    item_note TEXT NOT NULL,
    quantity DECIMAL(18, 3) NOT NULL,
    returned_qty DECIMAL(18, 3) NOT NULL DEFAULT 0.000,
    stock_before DECIMAL(18, 3) NOT NULL,
    stock_after DECIMAL(18, 3) NOT NULL,
    KEY idx_remission_items_remission (remission_id),
    CONSTRAINT fk_rem_items_remission FOREIGN KEY (remission_id) REFERENCES remissions(id) ON DELETE RESTRICT,
    CONSTRAINT fk_rem_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT fk_rem_items_batch FOREIGN KEY (batch_id) REFERENCES product_batches(id) ON DELETE RESTRICT,
    CONSTRAINT chk_rem_items_quantity CHECK (quantity > 0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS remission_returns (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    remission_id CHAR(36) NOT NULL,
    remission_folio VARCHAR(40) NOT NULL,
    returned_by_name VARCHAR(120) NOT NULL,
    reason TEXT NOT NULL,
    received_by CHAR(36) NOT NULL,
    received_by_name VARCHAR(120) NOT NULL,
    returned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    items_snapshot JSON NOT NULL,
    KEY idx_remission_returns_rem (remission_id, returned_at),
    CONSTRAINT fk_rem_returns_remission FOREIGN KEY (remission_id) REFERENCES remissions(id) ON DELETE RESTRICT,
    CONSTRAINT fk_rem_returns_received_by FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS tool_loans (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    tool_name VARCHAR(140) NOT NULL,
    serial_or_tag VARCHAR(60) NOT NULL DEFAULT '',
    quantity INT NOT NULL DEFAULT 1,
    borrower_name VARCHAR(120) NOT NULL,
    borrower_doc VARCHAR(40) NOT NULL DEFAULT '',
    destination_id CHAR(36) NULL,
    destination_label VARCHAR(140) NOT NULL DEFAULT '',
    condition_out VARCHAR(200) NOT NULL DEFAULT 'Buen estado',
    condition_in VARCHAR(200) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PRESTADO',
    loaned_by CHAR(36) NOT NULL,
    loaned_by_name VARCHAR(120) NOT NULL,
    loaned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    expected_return_date DATE NOT NULL,
    returned_by CHAR(36) NULL,
    returned_by_name VARCHAR(120) NULL,
    returned_at DATETIME(3) NULL,
    notes TEXT NOT NULL,
    KEY idx_tool_loans_status (status, expected_return_date),
    CONSTRAINT fk_tool_loans_destination FOREIGN KEY (destination_id) REFERENCES farm_destinations(id) ON DELETE SET NULL,
    CONSTRAINT fk_tool_loans_loaned_by FOREIGN KEY (loaned_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_tool_loans_returned_by FOREIGN KEY (returned_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT chk_tool_loans_qty CHECK (quantity > 0),
    CONSTRAINT chk_tool_loans_status CHECK (status IN ('PRESTADO', 'DEVUELTO'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS inv_requisitions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    external_sice_id INT NULL,
    folio VARCHAR(40) NOT NULL UNIQUE,
    requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    requester_code VARCHAR(60) NOT NULL,
    requester_name VARCHAR(120) NOT NULL DEFAULT '',
    area_code VARCHAR(40) NOT NULL,
    area_name VARCHAR(120) NOT NULL DEFAULT '',
    corral_code VARCHAR(40) NULL,
    source_system VARCHAR(30) NOT NULL DEFAULT 'SICE_DESKTOP',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    notes TEXT NOT NULL,
    dispatched_by_code VARCHAR(60) NULL,
    dispatched_by_name VARCHAR(120) NULL,
    dispatched_at DATETIME(3) NULL,
    remission_id CHAR(36) NULL,
    remission_folio VARCHAR(40) NULL,
    cancelled_by_code VARCHAR(60) NULL,
    cancelled_by_name VARCHAR(120) NULL,
    cancel_reason TEXT NULL,
    cancelled_at DATETIME(3) NULL,
    KEY idx_inv_req_status_date (status, requested_at),
    CONSTRAINT fk_inv_req_remission FOREIGN KEY (remission_id) REFERENCES remissions(id) ON DELETE SET NULL,
    CONSTRAINT chk_inv_req_status CHECK (status IN ('PENDIENTE', 'DESPACHADA', 'PARCIAL', 'ANULADA'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS inv_requisition_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    requisition_id BIGINT UNSIGNED NOT NULL,
    product_id CHAR(36) NOT NULL,
    product_sku VARCHAR(40) NOT NULL,
    product_name_snapshot VARCHAR(160) NOT NULL,
    base_unit_snapshot VARCHAR(20) NOT NULL,
    presentation_unit_snapshot VARCHAR(20) NOT NULL,
    presentation_factor_snapshot DECIMAL(18, 3) NOT NULL DEFAULT 1.000,
    requested_qty_base DECIMAL(18, 3) NOT NULL,
    dispatched_qty_base DECIMAL(18, 3) NOT NULL DEFAULT 0.000,
    batch_id CHAR(36) NULL,
    lot_number_snapshot VARCHAR(60) NULL,
    expiry_date_snapshot DATE NULL,
    line_note TEXT NOT NULL,
    allocations_snapshot JSON NULL,
    KEY idx_inv_req_items_req (requisition_id),
    KEY idx_inv_req_items_prod (product_id),
    CONSTRAINT fk_inv_req_items_req FOREIGN KEY (requisition_id) REFERENCES inv_requisitions(id) ON DELETE CASCADE,
    CONSTRAINT fk_inv_req_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT fk_inv_req_items_batch FOREIGN KEY (batch_id) REFERENCES product_batches(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS inventory_ledger (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    product_id CHAR(36) NOT NULL,
    batch_id CHAR(36) NULL,
    movement_type VARCHAR(30) NOT NULL,
    quantity_delta DECIMAL(18, 3) NOT NULL,
    balance_before DECIMAL(18, 3) NOT NULL,
    balance_after DECIMAL(18, 3) NOT NULL,
    reference_type VARCHAR(30) NOT NULL,
    reference_id VARCHAR(80) NOT NULL,
    reference_folio VARCHAR(60) NOT NULL DEFAULT '',
    reason TEXT NOT NULL,
    performed_by CHAR(36) NOT NULL,
    performed_by_name VARCHAR(120) NOT NULL,
    performed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ledger_product_time (product_id, performed_at),
    CONSTRAINT fk_ledger_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT fk_ledger_batch FOREIGN KEY (batch_id) REFERENCES product_batches(id) ON DELETE RESTRICT,
    CONSTRAINT fk_ledger_performed_by FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    action VARCHAR(40) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id VARCHAR(80) NOT NULL,
    entity_label VARCHAR(160) NOT NULL DEFAULT '',
    actor_user_id CHAR(36) NULL,
    actor_username VARCHAR(50) NOT NULL,
    actor_full_name VARCHAR(120) NOT NULL,
    actor_role VARCHAR(24) NOT NULL,
    ip_address VARCHAR(64) NOT NULL DEFAULT 'desconocida',
    user_agent TEXT NOT NULL,
    before_data JSON NULL,
    after_data JSON NULL,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_audit_created_at (created_at),
    KEY idx_audit_action (action),
    KEY idx_audit_actor (actor_user_id),
    CONSTRAINT fk_audit_actor_user FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS operational_actas (
    id CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
    folio VARCHAR(40) NOT NULL UNIQUE,
    format_id VARCHAR(40) NOT NULL,
    acta_date DATE NOT NULL,
    location VARCHAR(140) NOT NULL DEFAULT 'Finca El Paraíso',
    summary TEXT NOT NULL,
    payload JSON NOT NULL,
    created_by CHAR(36) NOT NULL,
    created_by_name VARCHAR(120) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_operational_actas_date (acta_date, created_at),
    KEY idx_operational_actas_format (format_id),
    CONSTRAINT fk_operational_actas_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

export const INIT_MYSQL_TRIGGERS: string[] = [
  `DROP TRIGGER IF EXISTS trg_audit_logs_no_update`,
  `CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW
   BEGIN
     SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Operación prohibida: la tabla audit_logs es inmutable (Carnes San Martín).';
   END`,
  `DROP TRIGGER IF EXISTS trg_audit_logs_no_delete`,
  `CREATE TRIGGER trg_audit_logs_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW
   BEGIN
     SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Operación prohibida: la tabla audit_logs es inmutable (Carnes San Martín).';
   END`,
  `DROP TRIGGER IF EXISTS trg_inventory_ledger_no_update`,
  `CREATE TRIGGER trg_inventory_ledger_no_update BEFORE UPDATE ON inventory_ledger FOR EACH ROW
   BEGIN
     SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Operación prohibida: la tabla inventory_ledger es inmutable (Carnes San Martín).';
   END`,
  `DROP TRIGGER IF EXISTS trg_inventory_ledger_no_delete`,
  `CREATE TRIGGER trg_inventory_ledger_no_delete BEFORE DELETE ON inventory_ledger FOR EACH ROW
   BEGIN
     SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Operación prohibida: la tabla inventory_ledger es inmutable (Carnes San Martín).';
   END`,
];
