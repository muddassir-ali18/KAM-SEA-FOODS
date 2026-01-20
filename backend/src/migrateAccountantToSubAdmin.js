import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';
import User from './models/User.js';

const { MONGO_URI = 'mongodb://localhost:27017/billing' } = process.env;

async function migrate() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to database');

    // Update all users with role='accountant' to role='sub_admin'
    const result = await User.updateMany(
      { role: 'accountant' },
      { $set: { role: 'sub_admin' } }
    );

    console.log(`Migration complete! Updated ${result.modifiedCount} user(s) from 'accountant' to 'sub_admin' role.`);

    // List all users with sub_admin role for verification
    const subAdminUsers = await User.find({ role: 'sub_admin' }).select('username email role').lean();
    if (subAdminUsers.length > 0) {
      console.log('\nUsers with sub_admin role:');
      subAdminUsers.forEach(user => {
        console.log(`  - ${user.username} (${user.email || 'no email'})`);
      });
    }

    process.exit(0);
  } catch (err) {
    console.error('Migration error:', err);
    process.exit(1);
  }
}

migrate();

