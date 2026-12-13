import express from 'express';
import bcrypt from 'bcryptjs';
import Joi from 'joi';
import User from '../models/User.js';
import { requireRole } from '../middleware/auth.js';
import { clearAuthUserCache } from '../middleware/authUserCache.js';

const router = express.Router();

const userSchema = Joi.object({
  username: Joi.string().trim().min(3).max(50).required().messages({
    'string.empty': 'Username is required',
    'string.min': 'Username must be at least 3 characters long',
    'string.max': 'Username must be at most 50 characters long',
    'any.required': 'Username is required'
  }),
  email: Joi.string().trim().email().allow('', null).optional().messages({
    'string.email': 'Please enter a valid email address'
  }),
  password: Joi.string().min(8).required().messages({
    'string.empty': 'Password is required',
    'string.min': 'Password must be at least 8 characters long',
    'any.required': 'Password is required'
  }),
  role: Joi.string().valid('admin', 'sub_admin', 'staff').required().messages({
    'any.only': 'Role must be one of: admin, sub_admin, staff',
    'any.required': 'Role is required',
    'string.empty': 'Role is required'
  })
});

// Change password endpoint - accessible to all authenticated users (must be before requireRole('admin'))
const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required(),
  newPassword: Joi.string().min(8).required()
});

router.put('/change-password', async (req, res) => {
  try {
    const { error, value } = changePasswordSchema.validate(req.body);
    if (error) return res.status(400).json({ message: error.message });
    
    // Get current user from token (set by authMiddleware)
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    // Verify current password
    const valid = await bcrypt.compare(value.currentPassword, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }
    
    // Hash new password
    const newPasswordHash = await bcrypt.hash(value.newPassword, 10);
    user.passwordHash = newPasswordHash;
    await user.save();
    clearAuthUserCache(userId);

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ message: 'Failed to change password' });
  }
});

// All other routes require admin role
router.use(requireRole('admin'));

router.get('/', async (_req, res) => {
  const users = await User.find({}, '-passwordHash').lean();
  res.json(users);
});

router.post('/', async (req, res) => {
  try {
    const { error, value } = userSchema.validate(req.body);
    if (error) return res.status(400).json({ message: error.message });

    const username = value.username;
    const email = value.email ? value.email.toLowerCase() : '';

    if (await User.exists({ username })) {
      return res.status(409).json({ message: 'Username already exists' });
    }
    if (email && (await User.exists({ email }))) {
      return res.status(409).json({ message: 'Email already exists' });
    }

    const passwordHash = await bcrypt.hash(value.password, 10);
    const user = await User.create({ username, email, passwordHash, role: value.role });
    res.status(201).json({ id: user._id, username: user.username, email: user.email, role: user.role });
  } catch (err) {
    // Concurrent duplicate submissions can pass the checks above and hit the unique index.
    if (err?.code === 11000) {
      const field = err.keyPattern ? Object.keys(err.keyPattern)[0] : 'username';
      return res.status(409).json({ message: field === 'email' ? 'Email already exists' : 'Username already exists' });
    }
    if (err?.name === 'ValidationError') {
      return res.status(400).json({ message: 'Invalid user details' });
    }
    console.error('Create user error:', err);
    res.status(500).json({ message: 'Failed to create user' });
  }
});

router.delete('/:id', async (req, res) => {
  await User.findByIdAndDelete(req.params.id);
  clearAuthUserCache(req.params.id);
  res.json({ ok: true });
});

// Admin user role/username/email updates are not exposed via API today.
// When adding PUT/PATCH routes, call clearAuthUserCache(userId) after successful updates.

export default router;

