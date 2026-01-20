import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    email: { type: String, default: '', lowercase: true, trim: true, sparse: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'sub_admin', 'staff'], default: 'admin' },
    mfaEnabled: { type: Boolean, default: false },
    lastLoginAt: { type: Date }
  },
  { timestamps: true }
);

const User = mongoose.model('User', userSchema);
export default User;

