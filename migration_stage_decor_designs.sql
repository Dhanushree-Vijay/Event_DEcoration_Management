USE varun_erp;

CREATE TABLE IF NOT EXISTS decor_designs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  category ENUM('Stage','Entrance','Mandap','Aisle','Table','Ceiling','Photo Booth') NOT NULL,
  slot_type VARCHAR(80) NOT NULL,
  model_url VARCHAR(500) NULL,
  image_url VARCHAR(500) NULL,
  thumbnail VARCHAR(500) NULL,
  price DECIMAL(12,2) NOT NULL DEFAULT 0,
  colors JSON NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_decor_designs_status_category (status, category)
);

CREATE TABLE IF NOT EXISTS studio_uploads (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_id INT UNSIGNED NOT NULL,
  original_image_url VARCHAR(500) NOT NULL,
  processed_image_url VARCHAR(500) NULL,
  generated_model_url VARCHAR(500) NULL,
  mode ENUM('billboard','ai3d') NOT NULL DEFAULT 'billboard',
  status ENUM('uploaded','processing','ready','failed') NOT NULL DEFAULT 'ready',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_studio_upload_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  INDEX idx_studio_upload_customer_created (customer_id, created_at)
);
