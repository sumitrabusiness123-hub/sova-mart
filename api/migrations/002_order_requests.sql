-- Order requests: lists that customers send from the catalogue before a price or delivery is agreed.
-- Kept apart from `orders`, so stock, sales reports and existing orders are not affected.
-- To undo: DROP TABLE order_request_history, order_request_items, order_requests; then DELETE FROM schema_migrations WHERE version = '002_order_requests'.

CREATE TABLE IF NOT EXISTS order_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_no VARCHAR(20) NOT NULL UNIQUE,
  submit_hash CHAR(64) NOT NULL UNIQUE,
  customer_name VARCHAR(120) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  area VARCHAR(120) NULL,
  customer_note VARCHAR(500) NULL,
  status ENUM('new','contacted','confirmed','cancelled') NOT NULL DEFAULT 'new',
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  unpriced INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_oreq_status (status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_request_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NULL,
  name VARCHAR(200) NOT NULL,
  sku VARCHAR(64) NULL,
  qty INT UNSIGNED NOT NULL,
  unit_price DECIMAL(12,2) NULL,
  note VARCHAR(200) NULL,
  INDEX idx_oreqi_request (request_id),
  CONSTRAINT fk_oreqi_request FOREIGN KEY (request_id) REFERENCES order_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_oreqi_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_request_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  to_status VARCHAR(20) NOT NULL,
  note VARCHAR(500) NULL,
  admin_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_oreqh_request (request_id),
  CONSTRAINT fk_oreqh_request FOREIGN KEY (request_id) REFERENCES order_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
