require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('./db');
const { requireAuth, requireRole } = require('./middleware');
const { getAllowedModules } = require('./permissions');
const createCustomerRouter = require('./customerRoutes');
const authRoutes = require('./routes/authRoutes');
const packageRoutes = require('./routes/packageRoutes');
const billingRoutes = require('./routes/billingRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const wasteRoutes = require('./routes/wasteRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const payrollRoutes = require('./routes/payrollRoutes');
const taskRoutes = require('./routes/taskRoutes');
const performanceRoutes = require('./routes/performanceRoutes');
const publicWebsiteRoutes = require('./routes/publicWebsiteRoutes');
const customerPortalRoutes = require('./routes/customerPortalRoutes');
const reportsRoutes = require('./routes/reportsRoutes');
const hallRoutes = require('./routes/hallRoutes');
const decorationItemRoutes = require('./routes/decorationItemRoutes');
const designRoutes = require('./routes/designRoutes');
const decorDesignRoutes = require('./routes/decorDesignRoutes');
const studioRoutes = require('./routes/studioRoutes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: process.env.CLIENT_URL || 'http://localhost:5173', methods: ['GET', 'POST'] }
});
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { dotfiles: 'deny', index: false, maxAge: '1d' }));

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication required'));
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (_error) {
    return next(new Error('Invalid or expired token'));
  }
  try {
    const [rows] = await db.execute(
      `SELECT u.id, u.email, u.is_active, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? LIMIT 1`,
      [payload.id]
    );
    if (!rows.length || !rows[0].is_active) return next(new Error('This account is unavailable'));
    socket.user = { id: rows[0].id, email: rows[0].email, role: rows[0].role };
    return next();
  } catch (error) {
    console.error('Unable to verify realtime session.', error);
    return next(new Error('Unable to verify realtime session'));
  }
});

io.on('connection', (socket) => {
  for (const moduleKey of getAllowedModules(socket.user.role)) {
    socket.join(`module:${moduleKey}`);
  }
  socket.join(`role:${socket.user.role}`);
});

app.use('/api/auth', authRoutes);
app.use('/api/public', publicWebsiteRoutes);
app.use('/api/customer-portal', customerPortalRoutes);
app.use('/api/reports', reportsRoutes);

app.get('/api/dashboard/summary', requireAuth, async (req, res, next) => {
  try {
    let employeeId = null;
    if (req.user.role === 'employee') {
      const [employees] = await db.execute('SELECT id FROM employees WHERE user_id = ? LIMIT 1', [req.user.id]);
      employeeId = employees[0]?.id || 0;
    }
    const taskScope = req.user.role === 'employee' ? ' AND assigned_to = ?' : '';
    const taskParams = req.user.role === 'employee' ? [employeeId] : [];
    const [[counts]] = await db.execute(
      `SELECT
         (SELECT COUNT(*) FROM bookings
          WHERE event_date = CURDATE() AND status IN ('confirmed', 'completed')) AS today_events,
         (SELECT COUNT(*) FROM tasks WHERE status = 'todo'${taskScope}) AS pending_tasks,
         (SELECT COUNT(*) FROM tasks WHERE status = 'in_progress'${taskScope}) AS in_progress_tasks,
         (SELECT COUNT(*) FROM tasks
          WHERE status = 'done' AND completed_at >= CURDATE()
            AND completed_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)${taskScope}) AS done_today`,
      [...taskParams, ...taskParams, ...taskParams]
    );
    const [activity] = req.user.role === 'employee'
      ? await db.execute(
        `SELECT id, CONCAT('Task updated: ', title) AS message, 'task' AS type, updated_at AS createdAt
         FROM tasks WHERE assigned_to = ? ORDER BY updated_at DESC LIMIT 8`,
        [employeeId]
      )
      : await db.execute(
        `SELECT id, message, type, createdAt FROM (
           SELECT b.id, CONCAT('Booking updated: ', b.event_type, ' for ', c.full_name) AS message,
                  'booking' AS type, b.updated_at AS createdAt
           FROM bookings b JOIN customers c ON c.id = b.customer_id
           UNION ALL
           SELECT t.id, CONCAT('Task updated: ', t.title) AS message,
                  'task' AS type, t.updated_at AS createdAt
           FROM tasks t
         ) AS recent_activity ORDER BY createdAt DESC LIMIT 8`
      );
    res.json({
      todayEvents: Number(counts.today_events),
      pendingTasks: Number(counts.pending_tasks),
      inProgressTasks: Number(counts.in_progress_tasks),
      doneToday: Number(counts.done_today),
      activity
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/notifications/unread-count', requireAuth, async (req, res, next) => {
  try {
    const [[result]] = await db.execute(
      `SELECT COUNT(*) AS unread
       FROM notifications
       WHERE user_id = ? AND channel = 'in_app' AND read_at IS NULL`,
      [req.user.id]
    );
    res.json({ unread: Number(result.unread) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/users', requireAuth, requireRole('admin'), async (req, res) => {
  const [users] = await db.execute(
    `SELECT u.id, u.full_name, u.email, r.name AS role, u.is_active,
            u.failed_attempts, u.locked_until, u.last_login, u.created_at
     FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.created_at DESC`
  );
  res.json({ users });
});

app.post('/api/users', requireAuth, requireRole('admin'), async (req, res) => {
  const fullName = String(req.body.full_name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const role = String(req.body.role || 'employee');

  if (!fullName || !email || !password) {
    return res.status(400).json({ message: 'Full name, email and password are required.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters.' });
  }
  if (!['admin', 'manager', 'employee', 'customer'].includes(role)) {
    return res.status(400).json({ message: 'Invalid role.' });
  }

  try {
    const [existing] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) {
      return res.status(409).json({ message: 'A user with this email already exists.' });
    }
    const [roleRows] = await db.execute('SELECT id FROM roles WHERE name = ?', [role]);
    if (!roleRows.length) return res.status(400).json({ message: 'Invalid role.' });
    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await db.execute(
      'INSERT INTO users (full_name, email, password_hash, role_id, is_active) VALUES (?, ?, ?, ?, TRUE)',
      [fullName, email, passwordHash, roleRows[0].id]
    );
    res.status(201).json({
      user: { id: result.insertId, full_name: fullName, email, role, is_active: true }
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to create the user.' });
  }
});

app.patch('/api/users/:id/status', requireAuth, requireRole('admin'), async (req, res) => {
  const isActive = req.body.is_active;
  if (typeof isActive !== 'boolean') {
    return res.status(400).json({ message: 'is_active must be true or false.' });
  }

  try {
    const [result] = await db.execute('UPDATE users SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }
    res.json({ id: Number(req.params.id), is_active: isActive });
  } catch (error) {
    res.status(500).json({ message: 'Unable to update the user.' });
  }
});

app.use('/api/packages', packageRoutes);
app.use('/api/halls', hallRoutes);
app.use('/api/decoration-items', decorationItemRoutes);
app.use('/api/decor-designs', decorDesignRoutes);
app.use('/api/studio', studioRoutes);
app.use('/api/designs', designRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/waste', wasteRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/performance', performanceRoutes);
app.use('/api/billing', billingRoutes());
app.use('/api/customers', createCustomerRouter(io));
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.PORT || 5000);
httpServer.listen(port, () => console.log(`Varun ERP backend running on port ${port}`));
