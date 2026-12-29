USE varun_erp;

CREATE TABLE IF NOT EXISTS roles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(30) NOT NULL UNIQUE,
  description VARCHAR(255) NULL
);

INSERT INTO roles (name, description) VALUES
  ('admin', 'Full system access'),
  ('manager', 'Event operations management'),
  ('employee', 'Assigned operations and tasks'),
  ('customer', 'Customer website and personal bookings')
ON DUPLICATE KEY UPDATE description = VALUES(description);

ALTER TABLE users ADD COLUMN role_id INT UNSIGNED NULL AFTER password_hash;
UPDATE users u JOIN roles r ON r.name = u.role SET u.role_id = r.id;
ALTER TABLE users MODIFY role_id INT UNSIGNED NOT NULL;
ALTER TABLE users ADD CONSTRAINT fk_user_role FOREIGN KEY (role_id) REFERENCES roles(id);
ALTER TABLE users ADD INDEX idx_users_role_active (role_id, is_active);
ALTER TABLE users DROP COLUMN role;

ALTER TABLE customers ADD COLUMN user_id INT UNSIGNED NULL UNIQUE AFTER id;
ALTER TABLE customers ADD CONSTRAINT fk_customer_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE packages
  ADD COLUMN description TEXT NULL AFTER event_type,
  ADD COLUMN image_url VARCHAR(500) NULL AFTER description,
  ADD COLUMN included_items JSON NULL AFTER config_json,
  ADD COLUMN status ENUM('active','inactive') NOT NULL DEFAULT 'active' AFTER total_price;
