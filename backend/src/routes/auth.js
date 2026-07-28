import express from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const router = express.Router();
const ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || 'dev-access-secret';
const REFRESH_TOKEN_SECRET = process.env.REFRESH_TOKEN_SECRET || 'dev-refresh-secret';
const ACCESS_EXPIRES = '15m';
const REFRESH_EXPIRES_DAYS = 7;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many login attempts. Please try again later.'
});

function signAccess(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, ACCESS_TOKEN_SECRET, {
    expiresIn: ACCESS_EXPIRES
  });
}

function signRefresh(user) {
  return jwt.sign({ sub: user._id.toString() }, REFRESH_TOKEN_SECRET, {
    expiresIn: `${REFRESH_EXPIRES_DAYS}d`
  });
}

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000
  };
}

function readRefreshToken(req) {
  return req.cookies.refreshToken || req.body?.refreshToken;
}

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password are required' });
    }
    
    const user = await User.findOne({ username: username.trim() });
    if (!user) {
      return res.status(401).json({ message: 'Invalid username or password' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid username or password' });
    }

  const accessToken = signAccess(user);
  const refreshToken = signRefresh(user);
  user.lastLoginAt = new Date();
  await user.save();

    res
      .cookie('refreshToken', refreshToken, refreshCookieOptions())
      .json({
        accessToken,
        refreshToken,
        user: { id: user._id, username: user.username, email: user.email, role: user.role }
      });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/refresh', async (req, res) => {
  const token = readRefreshToken(req);
  if (!token) return res.status(401).json({ message: 'Missing refresh token' });
  try {
    const payload = jwt.verify(token, REFRESH_TOKEN_SECRET);
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ message: 'User not found' });
    const accessToken = signAccess(user);
    return res.json({ accessToken, user: { id: user._id, username: user.username, email: user.email, role: user.role } });
  } catch (err) {
    return res.status(401).json({ message: 'Invalid refresh token' });
  }
});

router.post('/logout', (_req, res) => {
  res.clearCookie('refreshToken', refreshCookieOptions()).json({ ok: true });
});

export default router;

