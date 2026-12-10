import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';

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
import { requireBusinessAccess } from './middleware/roles.js';
import { validateProductionEnv } from './utils/validateEnv.js';
import { logProductionFinancialTransactionConfiguration } from './utils/collectionTransactionConfig.js';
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

// General rate limiter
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

// More lenient rate limiter for auth refresh/logout
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many authentication requests, please try again later.'
});

app.use(limiter);

app.get('/api/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'starting',
    db: dbReady,
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/users', authMiddleware, userRoutes);
app.use('/api/customers', authMiddleware, customerRoutes);
app.use('/api/collections', authMiddleware, collectionRoutes);
app.use('/api/products', authMiddleware, requireBusinessAccess, productRoutes);
app.use('/api/suppliers', authMiddleware, requireBusinessAccess, supplierRoutes);
app.use('/api/stocks', authMiddleware, requireBusinessAccess, stockRoutes);
app.use('/api/invoices', authMiddleware, requireBusinessAccess, invoiceRoutes);
app.use('/api/expenses', authMiddleware, requireBusinessAccess, expenseRoutes);
app.use('/api/purchases', authMiddleware, requireBusinessAccess, purchaseRoutes);
app.use('/api/reports', authMiddleware, requireBusinessAccess, reportRoutes);
app.use('/api/exports', authMiddleware, requireBusinessAccess, exportRoutes);
app.use('/api/whatsapp', whatsappRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ message: err.message || 'Server error' });
});

async function start() {
  try {
    validateProductionEnv();
    logProductionFinancialTransactionConfiguration();
  } catch (err) {
    console.error('Invalid production configuration', err);
    process.exit(1);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`API listening on 0.0.0.0:${PORT}`);
  });

  try {
    await mongoose.connect(MONGO_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 30000,
      autoIndex: false,
      autoCreate: false
    });
    console.log('Connected to MongoDB');

    try {
      initializeReminderCron();
    } catch (error) {
      console.error('Error initializing reminder cron job:', error);
    }
  } catch (err) {
    console.error('MongoDB connection failed', err);
  }
}

start();

