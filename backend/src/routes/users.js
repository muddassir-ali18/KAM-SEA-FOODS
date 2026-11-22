import express from 'express';
import bcrypt from 'bcryptjs';
import Joi from 'joi';
import User from '../models/User.js';
import { requireRole } from '../middleware/auth.js';
import { clearAuthUserCache } from '../middleware/authUserCache.js';

const router = express.Router();

const userSchema = Joi.object({
  username: Joi.string().min(3).max(50).required(),
  email: Joi.string().email().allow('', null).optional(),
  password: Joi.string().min(8).required(),
  role: Joi.string().valid('admin', 'sub_admin', 'staff').required()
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
  const { error, value } = userSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.message });
  const existing = await User.findOne({ username: value.username.trim() });
  if (existing) return res.status(400).json({ message: 'Username already exists' });
  const passwordHash = await bcrypt.hash(value.password, 10);
  const user = await User.create({ 
    username: value.username.trim(), 
    email: value.email ? value.email.toLowerCase() : '', 
    passwordHash, 
    role: value.role 
  });
  res.status(201).json({ id: user._id, username: user.username, email: user.email, role: user.role });
});

router.delete('/:id', async (req, res) => {
  await User.findByIdAndDelete(req.params.id);
  clearAuthUserCache(req.params.id);
  res.json({ ok: true });
});

// Admin user role/username/email updates are not exposed via API today.
// When adding PUT/PATCH routes, call clearAuthUserCache(userId) after successful updates.

export default router;

