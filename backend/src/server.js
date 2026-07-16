import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import invoiceRoutes from './routes/invoices.js';
import expenseRoutes from './routes/expenses.js';
import purchaseRoutes from './routes/purchases.js';
import reportRoutes from './routes/reports.js';
import customerRoutes from './routes/customers.js';
import productRoutes from './routes/products.js';
import supplierRoutes from './routes/suppliers.js';
import stockRoutes from './routes/stocks.js';
import exportRoutes from './routes/exports.js';
import whatsappRoutes from './routes/whatsapp.js';
import collectionRoutes from './routes/collections.js';
import { authMiddleware } from './middleware/auth.js';
import { initializeReminderCron } from './services/reminderCron.js';

const app = express();

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

const {
  PORT = 4000,
  MONGO_URI = 'mongodb://localhost:27017/billing',
  CLIENT_ORIGIN = 'http://localhost:5173'
} = process.env;

app.use(helmet());
app.use(
  cors({
    origin: CLIENT_ORIGIN,
    credentials: true
  })
);
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Serve static files from uploads directory (for WhatsApp media)
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
app.use('/api/whatsapp/files', express.static(join(__dirname, '../uploads')));

// General rate limiter - increased limits to prevent 429 errors
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // Increased from 100 to 500 requests per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many requests from this IP, please try again later.',
  skip: (req) => {
    // Skip rate limiting for health checks
    return req.path === '/api/health';
  }
});

// More lenient rate limiter for auth routes (especially refresh)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // Increased from 300 to 1000 requests per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many authentication requests, please try again later.'
});

app.use(limiter);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/users', authMiddleware, userRoutes);
app.use('/api/customers', authMiddleware, customerRoutes);
app.use('/api/products', authMiddleware, productRoutes);
app.use('/api/suppliers', authMiddleware, supplierRoutes);
app.use('/api/stocks', authMiddleware, stockRoutes);
app.use('/api/invoices', authMiddleware, invoiceRoutes);
app.use('/api/expenses', authMiddleware, expenseRoutes);
app.use('/api/purchases', authMiddleware, purchaseRoutes);
app.use('/api/reports', authMiddleware, reportRoutes);
app.use('/api/exports', authMiddleware, exportRoutes);
app.use('/api/collections', authMiddleware, collectionRoutes);
// WhatsApp routes - file serving is public, but sending requires auth
app.use('/api/whatsapp', whatsappRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ message: err.message || 'Server error' });
});

async function start() {
  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB');
  
  // Initialize daily payment reminder cron job
  try {
    initializeReminderCron();
  } catch (error) {
    console.error('Error initializing reminder cron job:', error);
  }
  
  app.listen(PORT, () => console.log(`API listening on port ${PORT}`));
}

start().catch((err) => {
  console.error('Failed to start server', err);
  process.exit(1);
});

