import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './models/User.js';

const { MONGO_URI = 'mongodb://localhost:27017/billing' } = process.env;

async function seed() {
  await mongoose.connect(MONGO_URI);
  const username = process.env.SEED_ACCOUNTANT_USERNAME || 'LAFFIR';
  const password = process.env.SEED_ACCOUNTANT_PASSWORD || 'Laffir@123';
  const email = process.env.SEED_ACCOUNTANT_EMAIL || '';
  const existing = await User.findOne({ username });
  const passwordHash = await bcrypt.hash(password, 10);
  
  if (existing) {
    // Update password if provided
    if (process.env.SEED_ACCOUNTANT_PASSWORD) {
      existing.passwordHash = passwordHash;
      existing.role = 'accountant'; // Ensure role is accountant
      if (email) existing.email = email;
      await existing.save();
      console.log('Updated accountant user:', username);
    } else {
      console.log('Accountant already exists:', username, '(use SEED_ACCOUNTANT_PASSWORD to update)');
    }
    return process.exit(0);
  }
  
  await User.create({ username, email, passwordHash, role: 'accountant' });
  console.log('Created accountant user:', username);
  console.log('Password:', password);
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});

