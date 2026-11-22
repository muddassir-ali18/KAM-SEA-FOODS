import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { getAuthUserById } from './authUserCache.js';

const ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || 'dev-access-secret';

/** Exported for security regression tests. */
export function isTokenRoleMismatch(payload, user) {
  return Boolean(payload?.role && user?.role && payload.role !== user.role);
}

export async function authMiddleware(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Missing token' });

    const payload = jwt.verify(token, ACCESS_TOKEN_SECRET);
    const user = await getAuthUserById(payload.sub, (id) => User.findById(id).lean());
    if (!user) return res.status(401).json({ message: 'User not found' });

    if (isTokenRoleMismatch(payload, user)) {
      return res.status(401).json({ message: 'Token role mismatch — refresh session' });
    }

    req.user = { id: user._id.toString(), role: user.role, username: user.username, email: user.email };
    next();
  } catch (err) {
    console.error(err);
    res.status(401).json({ message: 'Unauthorized' });
  }
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    next();
  };
}

