const jwt = require('jsonwebtoken');
const db = require('./db');
const { getAllowedModules } = require('./permissions');

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ message: 'Authentication required.' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ message: 'Your session is invalid or has expired.' });
  }

  try {
    const [rows] = await db.execute(
      `SELECT u.id, u.email, u.is_active, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? LIMIT 1`,
      [payload.id]
    );
    const user = rows[0];
    if (!user || !user.is_active) {
      return res.status(401).json({ message: 'Your account is unavailable.' });
    }
    req.user = { id: user.id, email: user.email, role: user.role };
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

function requireModule(moduleKey) {
  return (req, res, next) => {
    if (!req.user || !getAllowedModules(req.user.role).includes(moduleKey)) {
      return res.status(403).json({ message: 'You do not have access to this module.' });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole, requireModule };
