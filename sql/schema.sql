-- Web Inventory Management System: database schema
-- Works on MySQL 5.7+ and MariaDB 10.3+. Run automatically by install.php.
--
-- Sync design: every synced table is keyed by a client-generated UUID, so rows can be
-- created offline on any device without ID clashes. `updated_at` (microsecond precision,
-- set by the server) is the cursor devices use to download only what changed.
-- Deletes are soft (`deleted` = 1) so other devices learn about them.
-- Stock levels and customer balances are only ever changed by applying deltas
-- (stock movements, sales, payments), so two devices selling the same item offline
-- never overwrite each other.

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `username` VARCHAR(50) NOT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `role` ENUM('admin','manager','cashier') NOT NULL DEFAULT 'cashier',
  `password_hash` VARCHAR(255) NOT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `settings` (
  `uuid` VARCHAR(64) NOT NULL PRIMARY KEY,
  `value` MEDIUMTEXT NULL,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `categories` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL DEFAULT '',
  `sort_order` INT NOT NULL DEFAULT 0,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `products` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `sku` VARCHAR(60) NOT NULL DEFAULT '',
  `barcode` VARCHAR(60) NOT NULL DEFAULT '',
  `name` VARCHAR(200) NOT NULL DEFAULT '',
  `description` VARCHAR(500) NOT NULL DEFAULT '',
  `category_uuid` CHAR(36) NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT '',
  `cost_price` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `sell_price` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `stock_qty` DECIMAL(14,3) NOT NULL DEFAULT 0,
  `reorder_level` DECIMAL(14,3) NOT NULL DEFAULT 0,
  `track_stock` TINYINT(1) NOT NULL DEFAULT 1,
  `expiry_date` DATE NULL,
  `batch_no` VARCHAR(60) NOT NULL DEFAULT '',
  `requires_rx` TINYINT(1) NOT NULL DEFAULT 0,
  `extra` TEXT NULL,
  `image` MEDIUMTEXT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`),
  KEY `idx_barcode` (`barcode`),
  KEY `idx_sku` (`sku`),
  KEY `idx_category` (`category_uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `customers` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `name` VARCHAR(150) NOT NULL DEFAULT '',
  `phone` VARCHAR(40) NOT NULL DEFAULT '',
  `email` VARCHAR(150) NOT NULL DEFAULT '',
  `address` VARCHAR(300) NOT NULL DEFAULT '',
  `notes` VARCHAR(500) NOT NULL DEFAULT '',
  `credit_balance` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `suppliers` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `name` VARCHAR(150) NOT NULL DEFAULT '',
  `phone` VARCHAR(40) NOT NULL DEFAULT '',
  `email` VARCHAR(150) NOT NULL DEFAULT '',
  `address` VARCHAR(300) NOT NULL DEFAULT '',
  `notes` VARCHAR(500) NOT NULL DEFAULT '',
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `sales` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `receipt_no` VARCHAR(40) NOT NULL DEFAULT '',
  `sale_time` DATETIME NOT NULL,
  `customer_uuid` CHAR(36) NULL,
  `user_id` INT UNSIGNED NULL,
  `user_name` VARCHAR(100) NOT NULL DEFAULT '',
  `table_no` VARCHAR(30) NOT NULL DEFAULT '',
  `subtotal` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `discount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `tax` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `total` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `paid` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `payment_method` VARCHAR(20) NOT NULL DEFAULT 'cash',
  `status` VARCHAR(10) NOT NULL DEFAULT 'completed',
  `void_reason` VARCHAR(300) NOT NULL DEFAULT '',
  `rx_verified` TINYINT(1) NOT NULL DEFAULT 0,
  `note` VARCHAR(500) NOT NULL DEFAULT '',
  `device_id` VARCHAR(40) NOT NULL DEFAULT '',
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`),
  KEY `idx_sale_time` (`sale_time`),
  KEY `idx_receipt` (`receipt_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `sale_items` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `sale_uuid` CHAR(36) NOT NULL,
  `product_uuid` CHAR(36) NULL,
  `name` VARCHAR(200) NOT NULL DEFAULT '',
  `qty` DECIMAL(14,3) NOT NULL DEFAULT 0,
  `unit_price` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `cost_price` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `line_total` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `track_stock` TINYINT(1) NOT NULL DEFAULT 1,
  KEY `idx_sale` (`sale_uuid`),
  KEY `idx_product` (`product_uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `stock_movements` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `product_uuid` CHAR(36) NOT NULL,
  `qty_change` DECIMAL(14,3) NOT NULL DEFAULT 0,
  `type` VARCHAR(20) NOT NULL DEFAULT 'adjustment',
  `ref` VARCHAR(64) NOT NULL DEFAULT '',
  `note` VARCHAR(500) NOT NULL DEFAULT '',
  `user_name` VARCHAR(100) NOT NULL DEFAULT '',
  `moved_at` DATETIME NOT NULL,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`),
  KEY `idx_product` (`product_uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `customer_payments` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `customer_uuid` CHAR(36) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `method` VARCHAR(20) NOT NULL DEFAULT 'cash',
  `note` VARCHAR(300) NOT NULL DEFAULT '',
  `user_name` VARCHAR(100) NOT NULL DEFAULT '',
  `paid_at` DATETIME NOT NULL,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`),
  KEY `idx_customer` (`customer_uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `expenses` (
  `uuid` CHAR(36) NOT NULL PRIMARY KEY,
  `expense_date` DATE NOT NULL,
  `category` VARCHAR(80) NOT NULL DEFAULT '',
  `description` VARCHAR(300) NOT NULL DEFAULT '',
  `amount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `user_name` VARCHAR(100) NOT NULL DEFAULT '',
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY `idx_updated` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
