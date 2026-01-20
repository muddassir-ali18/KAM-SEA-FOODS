import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import twilio from 'twilio';
import dotenv from 'dotenv';
import { authMiddleware } from '../middleware/auth.js';

dotenv.config();

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configure multer for file uploads
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Initialize Twilio client
let twilioClient = null;
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
  try {
    twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
  } catch (error) {
    console.warn('Failed to initialize Twilio client:', error.message);
  }
}

const TWILIO_WHATSAPP_NUMBER = process.env.TWILIO_WHATSAPP_NUMBER || '';
const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4000}`;

/**
 * Format phone number for Twilio WhatsApp (E.164 format)
 */
function formatPhoneNumberForWhatsApp(phone) {
  if (!phone) return null;
  
  let cleaned = phone.replace(/\D/g, '');
  
  if (cleaned.startsWith('0')) {
    cleaned = cleaned.substring(1);
  }
  
  if (!cleaned.startsWith('91') && cleaned.length === 10) {
    cleaned = '91' + cleaned;
  }
  
  if (!cleaned.startsWith('+')) {
    cleaned = '+' + cleaned;
  }
  
  return cleaned;
}

/**
 * Send WhatsApp message with media files
 * Protected with authMiddleware
 */
router.post('/send-files', authMiddleware, upload.array('files', 5), async (req, res) => {
  try {
    const { phoneNumber, message, invoiceId, customerId } = req.body;
    
    if (!phoneNumber) {
      return res.status(400).json({ error: 'Phone number is required' });
    }
    
    if (!twilioClient) {
      return res.status(500).json({ error: 'Twilio not configured' });
    }
    
    if (!TWILIO_WHATSAPP_NUMBER) {
      return res.status(500).json({ error: 'Twilio WhatsApp number not configured' });
    }
    
    const formattedPhone = formatPhoneNumberForWhatsApp(phoneNumber);
    if (!formattedPhone) {
      return res.status(400).json({ error: 'Invalid phone number' });
    }
    
    const files = req.files || [];
    
    if (files.length === 0) {
      // Send text-only message
      const result = await twilioClient.messages.create({
        body: message || 'Bill details',
        from: `whatsapp:${TWILIO_WHATSAPP_NUMBER}`,
        to: `whatsapp:${formattedPhone}`
      });
      
      // Clean up files if any
      files.forEach(file => {
        if (fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
      });
      
      return res.json({ success: true, sid: result.sid, message: 'Message sent successfully' });
    }
    
    // For files, we need to upload them to a publicly accessible URL
    // Option 1: Use Twilio's media storage (requires hosting files)
    // Option 2: Use a public URL (simpler for now)
    
    // Create public URLs for the files
    const mediaUrls = files.map(file => {
      // In production, you'd upload to S3, Cloudinary, or similar
      // For now, we'll use a public URL if BASE_URL is set correctly
      const publicUrl = `${BASE_URL}/api/whatsapp/files/${path.basename(file.filename)}`;
      return publicUrl;
    });
    
    // Send message with media
    // Twilio WhatsApp supports media via URL
    const messageData = {
      body: message || 'Please find the attached files',
      from: `whatsapp:${TWILIO_WHATSAPP_NUMBER}`,
      to: `whatsapp:${formattedPhone}`
    };
    
    // Add media URLs (Twilio supports up to 10 media items)
    if (mediaUrls.length > 0) {
      messageData.mediaUrl = mediaUrls;
    }
    
    const result = await twilioClient.messages.create(messageData);
    
    // Schedule file cleanup after 1 hour (files are needed for Twilio to fetch)
    setTimeout(() => {
      files.forEach(file => {
        if (fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
      });
    }, 60 * 60 * 1000); // 1 hour
    
    res.json({ 
      success: true, 
      sid: result.sid, 
      message: 'Message with files sent successfully',
      mediaUrls 
    });
    
  } catch (error) {
    console.error('Error sending WhatsApp with files:', error);
    
    // Clean up files on error
    if (req.files) {
      req.files.forEach(file => {
        if (fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
      });
    }
    
    res.status(500).json({ 
      success: false, 
      error: error.message || 'Failed to send WhatsApp message' 
    });
  }
});

/**
 * Serve uploaded files (public endpoint for Twilio to fetch)
 */
router.get('/files/:filename', (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(uploadDir, filename);
  
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  
  // Set appropriate headers
  const ext = path.extname(filename).toLowerCase();
  const contentTypeMap = {
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    '.pdf': 'application/pdf',
    '.html': 'text/html',
    '.txt': 'text/plain',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png'
  };
  
  res.setHeader('Content-Type', contentTypeMap[ext] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  
  res.sendFile(filePath);
});

export default router;

