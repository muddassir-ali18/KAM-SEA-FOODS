import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './models/User.js';

const {
  MONGO_URI,
  SEED_ACCOUNTANT_USERNAME,
  SEED_ACCOUNTANT_PASSWORD,
  SEED_ACCOUNTANT_EMAIL
} = process.env;

async function seed() {
  if (!MONGO_URI) {
    console.error('MONGO_URI is required');
    process.exit(1);
  }
  if (!SEED_ACCOUNTANT_USERNAME || !SEED_ACCOUNTANT_PASSWORD) {
    console.error('SEED_ACCOUNTANT_USERNAME and SEED_ACCOUNTANT_PASSWORD are required');
    process.exit(1);
  }
  if (SEED_ACCOUNTANT_PASSWORD.length < 8) {
    console.error('SEED_ACCOUNTANT_PASSWORD must be at least 8 characters');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI);
  const username = SEED_ACCOUNTANT_USERNAME.trim();
  const password = SEED_ACCOUNTANT_PASSWORD;
  const email = SEED_ACCOUNTANT_EMAIL?.trim() || '';
  const existing = await User.findOne({ username });
  const passwordHash = await bcrypt.hash(password, 10);

  if (existing) {
    existing.passwordHash = passwordHash;
    existing.role = 'sub_admin';
    if (email) existing.email = email;
    await existing.save();
    console.log('Updated sub admin user:', username);
    return process.exit(0);
  }

  await User.create({ username, email, passwordHash, role: 'sub_admin' });
  console.log('Created sub admin user:', username);
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
