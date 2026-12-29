const express = require('express');
const db = require('./db');
const { requireAuth, requireModule, requireRole } = require('./middleware');

function validIndianPhone(phone) { return /^\d{10}$/.test(String(phone || '').trim()); }
function validEmail(email) { return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }

module.exports = function createCustomerRouter(io) {
  const router = express.Router();
  router.use(requireAuth, requireModule('customer'));

  router.get('/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ customers: [] });
    try {
      const search = `%${q}%`;
      const [rows] = await db.execute(
        `SELECT id, customer_code AS code, full_name AS name, phone, email
         FROM customers
         WHERE is_active = 1 AND (full_name LIKE ? OR phone LIKE ? OR email LIKE ? OR customer_code LIKE ?)
         ORDER BY full_name LIMIT 10`,
        [search, search, search, search]
      );
      res.json({ customers: rows });
    } catch (_error) { res.status(500).json({ message: 'Unable to search customers.' }); }
  });

  router.get('/', async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = 10;
    const offset = (page - 1) * limit;
    const search = String(req.query.q || '').trim();
    const type = String(req.query.type || '').trim();
    const city = String(req.query.city || '').trim();

    const where = ['c.is_active = 1'];
    const params = [];
    if (search) { where.push('(c.full_name LIKE ? OR c.phone LIKE ? OR c.email LIKE ? OR c.customer_code LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`); }
    if (type) { where.push('c.customer_type = ?'); params.push(type); }
    if (city) { where.push('c.city LIKE ?'); params.push(`%${city}%`); }

    const allowedSort = { name: 'c.full_name ASC', code: 'c.customer_code ASC', newest: 'c.updated_at DESC' };
    const orderBy = allowedSort[String(req.query.sort || 'newest')] || allowedSort.newest;

    try {
      const [countRows] = await db.execute(`SELECT COUNT(*) AS total FROM customers c WHERE ${where.join(' AND ')}`, params);
      const [rows] = await db.execute(
        `SELECT c.id, c.customer_code, c.full_name, c.phone, c.email, c.city, c.customer_type,
                c.updated_at, c.created_at,
                (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id) AS total_bookings,
                (SELECT h.description FROM customer_history h WHERE h.customer_id = c.id ORDER BY h.created_at DESC LIMIT 1) AS last_activity
         FROM customers c WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );
      res.json({ customers: rows, page, limit, total: countRows[0].total, pages: Math.ceil(countRows[0].total / limit) });
    } catch (error) { res.status(500).json({ message: 'Unable to load customers.' }); }
  });

  router.get('/:id/history', async (req, res) => {
    try {
      const [rows] = await db.execute(
        'SELECT id, action_type, description, created_at FROM customer_history WHERE customer_id = ? ORDER BY created_at DESC, id DESC',
        [req.params.id]
      );
      res.json({ history: rows });
    } catch (_error) { res.status(500).json({ message: 'Unable to load customer history.' }); }
  });

  router.get('/:id', async (req, res) => {
    try {
      const [customerRows] = await db.execute('SELECT * FROM customers WHERE id = ? AND is_active = 1', [req.params.id]);
      if (!customerRows.length) return res.status(404).json({ message: 'Customer not found.' });
      const [preferenceRows] = await db.execute('SELECT * FROM customer_preferences WHERE customer_id = ?', [req.params.id]);
      const [historyRows] = await db.execute(
        'SELECT id, action_type, description, created_at FROM customer_history WHERE customer_id = ? ORDER BY created_at DESC, id DESC',
        [req.params.id]
      );
      const [bookingRows] = await db.execute(
        `SELECT b.id, b.event_type, DATE_FORMAT(b.event_date, '%Y-%m-%d') AS event_date,
                b.venue, b.status, b.estimated_amount, p.name AS package_name
         FROM bookings b
         LEFT JOIN packages p ON p.id = b.package_id
         WHERE b.customer_id = ?
         ORDER BY b.event_date DESC, b.id DESC`,
        [req.params.id]
      );
      const preference = preferenceRows[0] || null;
      if (preference) {
        preference.preferred_event_types = typeof preference.preferred_event_types === 'string' ? JSON.parse(preference.preferred_event_types) : (preference.preferred_event_types || []);
        preference.preferred_colors = typeof preference.preferred_colors === 'string' ? JSON.parse(preference.preferred_colors) : (preference.preferred_colors || []);
      }
      res.json({ customer: customerRows[0], preferences: preference, history: historyRows, bookings: bookingRows });
    } catch (_error) { res.status(500).json({ message: 'Unable to load customer details.' }); }
  });

  async function insertHistory(connection, customerId, actionType, description) {
    await connection.execute(
      'INSERT INTO customer_history (customer_id, action_type, description) VALUES (?, ?, ?)',
      [customerId, actionType, description]
    );
  }

  function validateBody(body) {
    const errors = {};
    if (!String(body.full_name || '').trim()) errors.full_name = 'Customer name is required.';
    if (!validIndianPhone(body.phone)) errors.phone = 'Enter a valid 10-digit Indian phone number.';
    if (body.alt_phone && !validIndianPhone(body.alt_phone)) errors.alt_phone = 'Enter a valid 10-digit Indian phone number.';
    if (!validEmail(String(body.email || '').trim())) errors.email = 'Enter a valid email address.';
    if (body.customer_type === 'corporate' && !String(body.company_name || '').trim()) errors.company_name = 'Company name is required for corporate customers.';
    return errors;
  }

  router.post('/', requireRole('admin', 'manager'), async (req, res) => {
    const errors = validateBody(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [dup] = await connection.execute('SELECT id FROM customers WHERE phone = ?', [String(req.body.phone).trim()]);
      if (dup.length) { await connection.rollback(); return res.status(409).json({ message: 'A customer with this phone number already exists.', errors: { phone: 'This phone number already exists.' } }); }

      const [codeRows] = await connection.execute('SELECT customer_code FROM customers ORDER BY id DESC LIMIT 1');
      let nextNumber = 1;
      if (codeRows.length) {
        const match = /^CUS-(\d+)$/.exec(codeRows[0].customer_code);
        if (match) nextNumber = Number(match[1]) + 1;
      }
      const customerCode = `CUS-${String(nextNumber).padStart(4, '0')}`;
      const [result] = await connection.execute(
        `INSERT INTO customers (customer_code, full_name, phone, alt_phone, email, address, city, pincode, customer_type, company_name, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [customerCode, String(req.body.full_name).trim(), String(req.body.phone).trim(), req.body.alt_phone || null,
         req.body.email || null, req.body.address || null, req.body.city || null, req.body.pincode || null,
         req.body.customer_type || 'individual', req.body.customer_type === 'corporate' ? req.body.company_name : null,
         req.body.notes || null, req.user.id]
      );
      const customerId = result.insertId;
      await connection.execute(
        `INSERT INTO customer_preferences (customer_id, preferred_event_types, preferred_colors, preferred_themes, budget_min, budget_max, special_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [customerId, JSON.stringify(req.body.preferred_event_types || []), JSON.stringify(req.body.preferred_colors || []),
         req.body.preferred_themes || null, req.body.budget_min || null, req.body.budget_max || null, req.body.special_notes || null]
      );
      await insertHistory(connection, customerId, 'created', `Customer ${String(req.body.full_name).trim()} was created (${customerCode}).`);
      await connection.commit();

      io.to('module:customer').emit('customer:created', { id: customerId, customer_code: customerCode, full_name: req.body.full_name, phone: req.body.phone });
      res.status(201).json({ message: 'Customer added', customer: { id: customerId, customer_code: customerCode } });
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'A customer with this phone number already exists.' });
      res.status(500).json({ message: 'Unable to create customer.' });
    } finally { connection.release(); }
  });

  router.put('/:id', requireRole('admin', 'manager'), async (req, res) => {
    const errors = validateBody(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ message: 'Please correct the highlighted fields.', errors });

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [existingRows] = await connection.execute('SELECT id, full_name FROM customers WHERE id = ? AND is_active = 1', [req.params.id]);
      if (!existingRows.length) { await connection.rollback(); return res.status(404).json({ message: 'Customer not found.' }); }
      const [dup] = await connection.execute('SELECT id FROM customers WHERE phone = ? AND id <> ?', [String(req.body.phone).trim(), req.params.id]);
      if (dup.length) { await connection.rollback(); return res.status(409).json({ message: 'A customer with this phone number already exists.', errors: { phone: 'This phone number already exists.' } }); }

      await connection.execute(
        `UPDATE customers SET full_name=?, phone=?, alt_phone=?, email=?, address=?, city=?, pincode=?, customer_type=?, company_name=?, notes=? WHERE id=? AND is_active=1`,
        [String(req.body.full_name).trim(), String(req.body.phone).trim(), req.body.alt_phone || null, req.body.email || null,
         req.body.address || null, req.body.city || null, req.body.pincode || null, req.body.customer_type || 'individual',
         req.body.customer_type === 'corporate' ? req.body.company_name : null, req.body.notes || null, req.params.id]
      );
      await connection.execute(
        `INSERT INTO customer_preferences (customer_id, preferred_event_types, preferred_colors, preferred_themes, budget_min, budget_max, special_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE preferred_event_types=VALUES(preferred_event_types), preferred_colors=VALUES(preferred_colors), preferred_themes=VALUES(preferred_themes), budget_min=VALUES(budget_min), budget_max=VALUES(budget_max), special_notes=VALUES(special_notes)`,
        [req.params.id, JSON.stringify(req.body.preferred_event_types || []), JSON.stringify(req.body.preferred_colors || []),
         req.body.preferred_themes || null, req.body.budget_min || null, req.body.budget_max || null, req.body.special_notes || null]
      );
      await insertHistory(connection, req.params.id, 'updated', `Customer ${String(req.body.full_name).trim()} details were updated.`);
      await connection.commit();

      io.to('module:customer').emit('customer:updated', { id: Number(req.params.id), full_name: req.body.full_name });
      res.json({ message: 'Customer updated' });
    } catch (_error) {
      await connection.rollback();
      res.status(500).json({ message: 'Unable to update customer.' });
    } finally { connection.release(); }
  });

  router.delete('/:id', requireRole('admin'), async (req, res) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute('SELECT id, full_name FROM customers WHERE id=? AND is_active=1', [req.params.id]);
      if (!rows.length) { await connection.rollback(); return res.status(404).json({ message: 'Customer not found.' }); }
      await connection.execute('UPDATE customers SET is_active=0 WHERE id=?', [req.params.id]);
      await insertHistory(connection, req.params.id, 'deleted', `Customer ${rows[0].full_name} was deleted.`);
      await connection.commit();
      io.to('module:customer').emit('customer:updated', { id: Number(req.params.id), deleted: true });
      res.json({ message: 'Customer deleted' });
    } catch (_error) {
      await connection.rollback();
      res.status(500).json({ message: 'Unable to delete customer.' });
    } finally { connection.release(); }
  });

  return router;
};
