USE varun_erp;

CREATE TABLE IF NOT EXISTS halls (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  location VARCHAR(255) NOT NULL,
  capacity INT UNSIGNED NOT NULL,
  price DECIMAL(12,2) NOT NULL DEFAULT 0,
  description TEXT NULL,
  model_url VARCHAR(500) NULL,
  photos JSON NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_halls_status_name (status, name)
);

CREATE TABLE IF NOT EXISTS hall_slots (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  hall_id INT UNSIGNED NOT NULL,
  slot_type VARCHAR(80) NOT NULL,
  pos_x DECIMAL(10,4) NOT NULL DEFAULT 0,
  pos_y DECIMAL(10,4) NOT NULL DEFAULT 0,
  pos_z DECIMAL(10,4) NOT NULL DEFAULT 0,
  rot_x DECIMAL(10,4) NOT NULL DEFAULT 0,
  rot_y DECIMAL(10,4) NOT NULL DEFAULT 0,
  rot_z DECIMAL(10,4) NOT NULL DEFAULT 0,
  scale DECIMAL(10,4) NOT NULL DEFAULT 1,
  CONSTRAINT fk_hall_slot_hall FOREIGN KEY (hall_id) REFERENCES halls(id) ON DELETE CASCADE,
  INDEX idx_hall_slots_type (hall_id, slot_type)
);

CREATE TABLE IF NOT EXISTS decoration_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(100) NOT NULL,
  slot_type VARCHAR(80) NOT NULL,
  model_url VARCHAR(500) NULL,
  thumbnail VARCHAR(500) NULL,
  price DECIMAL(12,2) NOT NULL DEFAULT 0,
  default_color VARCHAR(32) NOT NULL DEFAULT '#ffffff',
  customizable_colors JSON NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_decoration_items_status_type (status, slot_type)
);

CREATE TABLE IF NOT EXISTS package_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  package_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  slot_type VARCHAR(80) NOT NULL,
  pos_x DECIMAL(10,4) NOT NULL DEFAULT 0,
  pos_y DECIMAL(10,4) NOT NULL DEFAULT 0,
  pos_z DECIMAL(10,4) NOT NULL DEFAULT 0,
  rot_x DECIMAL(10,4) NOT NULL DEFAULT 0,
  rot_y DECIMAL(10,4) NOT NULL DEFAULT 0,
  rot_z DECIMAL(10,4) NOT NULL DEFAULT 0,
  scale DECIMAL(10,4) NOT NULL DEFAULT 1,
  CONSTRAINT fk_package_item_package FOREIGN KEY (package_id) REFERENCES packages(id) ON DELETE CASCADE,
  CONSTRAINT fk_package_item_decoration FOREIGN KEY (item_id) REFERENCES decoration_items(id) ON DELETE CASCADE,
  INDEX idx_package_items_package (package_id)
);

CREATE TABLE IF NOT EXISTS saved_designs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_id INT UNSIGNED NOT NULL,
  hall_id INT UNSIGNED NOT NULL,
  package_id INT UNSIGNED NULL,
  design_json JSON NOT NULL,
  screenshot_url VARCHAR(500) NULL,
  share_token CHAR(64) NOT NULL UNIQUE,
  total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_saved_design_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  CONSTRAINT fk_saved_design_hall FOREIGN KEY (hall_id) REFERENCES halls(id),
  CONSTRAINT fk_saved_design_package FOREIGN KEY (package_id) REFERENCES packages(id) ON DELETE SET NULL,
  INDEX idx_saved_designs_customer_created (customer_id, created_at)
);

ALTER TABLE bookings
  ADD COLUMN saved_design_id INT UNSIGNED NULL AFTER package_id,
  ADD CONSTRAINT fk_booking_saved_design FOREIGN KEY (saved_design_id) REFERENCES saved_designs(id) ON DELETE SET NULL;
