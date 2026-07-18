import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './models/User.js';

const { MONGO_URI = 'mongodb+srv://kamseafoods:kamseafoods2026@cluster0.uodwxmd.mongodb.net/?appName=Cluster0' } = process.env;

async function seed() {
  await mongoose.connect(MONGO_URI);
  const username = process.env.SEED_ADMIN_USERNAME || 'KAM';
  const password = process.env.SEED_ADMIN_PASSWORD || 'Kamali@123';
  const email = process.env.SEED_ADMIN_EMAIL || '';
  const existing = await User.findOne({ username });
  const passwordHash = await bcrypt.hash(password, 10);
  
  if (existing) {
    // Update password if provided
    if (process.env.SEED_ADMIN_PASSWORD) {
      existing.passwordHash = passwordHash;
      existing.role = 'admin'; // Ensure role is admin
      if (email) existing.email = email;
      await existing.save();
      console.log('Updated admin user:', username);
    } else {
      console.log('Admin already exists:', username, '(use SEED_ADMIN_PASSWORD to update)');
    }
    return process.exit(0);
  }
  
  await User.create({ username, email, passwordHash, role: 'admin' });
  console.log('Created admin user:', username);
  console.log('Password:', password);
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});

