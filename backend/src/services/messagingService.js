import twilio from 'twilio';
import axios from 'axios';
import dotenv from 'dotenv';
import MessageLog from '../models/MessageLog.js';

dotenv.config();

// Initialize Twilio client (only if credentials are available)
let twilioClient = null;
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
  try {
    twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
    console.log('Twilio client initialized successfully');
  } catch (error) {
    console.warn('Failed to initialize Twilio client:', error.message);
  }
} else {
  console.warn('Twilio credentials not found. WhatsApp features will be disabled.');
  console.warn('Please set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in your .env file');
}

const TWILIO_WHATSAPP_NUMBER = process.env.TWILIO_WHATSAPP_NUMBER || '';
const SMS_PROVIDER = process.env.SMS_PROVIDER || 'msg91'; // 'msg91' or 'textlocal'
const MSG91_AUTH_KEY = process.env.MSG91_AUTH_KEY || '';
const MSG91_SENDER_ID = process.env.MSG91_SENDER_ID || '';
const TEXTLOCAL_API_KEY = process.env.TEXTLOCAL_API_KEY || '';
const TEXTLOCAL_SENDER_ID = process.env.TEXTLOCAL_SENDER_ID || '';

/**
 * Format phone number for Twilio WhatsApp (E.164 format)
 */
function formatPhoneNumberForWhatsApp(phone) {
  if (!phone) return null;
  
  // Remove all non-digit characters
  let cleaned = phone.replace(/\D/g, '');
  
  // If it starts with 0, remove it
  if (cleaned.startsWith('0')) {
    cleaned = cleaned.substring(1);
  }
  
  // If it doesn't start with country code, assume India (+91)
  if (!cleaned.startsWith('91') && cleaned.length === 10) {
    cleaned = '91' + cleaned;
  }
  
  // Add + prefix for WhatsApp
  return '+' + cleaned;
}

/**
 * Format phone number for Indian SMS (10 digits)
 */
function formatPhoneNumberForSMS(phone) {
  if (!phone) return null;
  
  // Remove all non-digit characters
  let cleaned = phone.replace(/\D/g, '');
  
  // If it starts with 0, remove it
  if (cleaned.startsWith('0')) {
    cleaned = cleaned.substring(1);
  }
  
  // If it starts with 91, remove it (Indian country code)
  if (cleaned.startsWith('91') && cleaned.length === 12) {
    cleaned = cleaned.substring(2);
  }
  
  // Return 10 digit number
  return cleaned.length === 10 ? cleaned : null;
}

/**
 * Format currency for messages
 */
function formatCurrency(amount) {
  return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Generate purchase confirmation message
 */
function generatePurchaseMessage(invoice, customer) {
  const items = invoice.items || [];
  const itemsList = items.map((item, idx) => {
    const productName = item.description || (typeof item.productId === 'object' ? item.productId?.name : '') || 'Item';
    return `${idx + 1}. ${productName} - Qty: ${item.qty} × ${formatCurrency(item.price)} = ${formatCurrency(item.qty * item.price)}`;
  }).join('\n');
  
  const message = `Dear ${customer.name},

Thank you for your purchase!

📋 Bill No: ${invoice.billNumber || 'N/A'}
📅 Date: ${new Date(invoice.issuedAt).toLocaleDateString('en-IN')}

Items:
${itemsList}

💰 Subtotal: ${formatCurrency(invoice.totals?.subtotal || 0)}
💸 Expense: ${formatCurrency(invoice.totals?.expense || 0)}
💵 Total: ${formatCurrency(invoice.totals?.total || 0)}
💳 Paid: ${formatCurrency(invoice.totals?.paid || 0)}
⚖️ Balance: ${formatCurrency(invoice.totals?.balance || 0)}

${invoice.totals?.balance > 0 ? `⚠️ Please pay the remaining balance of ${formatCurrency(invoice.totals?.balance)}` : '✅ Payment completed!'}

Thank you for your business!`;

  return message;
}

/**
 * Generate payment reminder message
 */
function generateReminderMessage(invoice, customer) {
  const balance = invoice.totals?.balance || 0;
  const dueDate = invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : 'N/A';
  
  const message = `Dear ${customer.name},

🔔 Payment Reminder

📋 Bill No: ${invoice.billNumber || 'N/A'}
💰 Outstanding Amount: ${formatCurrency(balance)}
📅 Due Date: ${dueDate}

Please clear your outstanding payment at your earliest convenience.

Thank you!`;

  return message;
}

/**
 * Send WhatsApp message via Twilio
 */
async function sendWhatsApp(phoneNumber, message, invoiceId, customerId, messageType) {
  if (!twilioClient) {
    console.warn('Twilio client not initialized. WhatsApp not sent.');
    return { success: false, error: 'Twilio not configured' };
  }
  if (!TWILIO_WHATSAPP_NUMBER) {
    console.warn('TWILIO_WHATSAPP_NUMBER not set. WhatsApp not sent.');
    return { success: false, error: 'Twilio WhatsApp number not configured' };
  }

  try {
    const formattedPhone = formatPhoneNumberForWhatsApp(phoneNumber);
    if (!formattedPhone) {
      throw new Error('Invalid phone number');
    }

    const result = await twilioClient.messages.create({
      body: message,
      from: `whatsapp:${TWILIO_WHATSAPP_NUMBER}`,
      to: `whatsapp:${formattedPhone}`
    });

    // Log the message
    await MessageLog.create({
      invoiceId,
      customerId,
      messageType,
      channel: 'whatsapp',
      phoneNumber: formattedPhone,
      message,
      status: result.status === 'queued' || result.status === 'sent' || result.status === 'delivered' ? 'sent' : 'failed',
      sentAt: new Date(),
      error: result.errorMessage || null
    });

    return { success: true, sid: result.sid };
  } catch (error) {
    // Log the error
    await MessageLog.create({
      invoiceId,
      customerId,
      messageType,
      channel: 'whatsapp',
      phoneNumber: phoneNumber,
      message,
      status: 'failed',
      sentAt: new Date(),
      error: error.message
    });

    console.error('WhatsApp sending error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Send SMS via MSG91
 */
async function sendSMSViaMSG91(phoneNumber, message, invoiceId, customerId, messageType) {
  if (!MSG91_AUTH_KEY || !MSG91_SENDER_ID) {
    console.warn('MSG91 credentials not configured. SMS not sent.');
    return { success: false, error: 'MSG91 not configured' };
  }

  try {
    const formattedPhone = formatPhoneNumberForSMS(phoneNumber);
    if (!formattedPhone) {
      throw new Error('Invalid phone number');
    }

    // Use MSG91 SendSMS API (HTTP GET method)
    const encodedMessage = encodeURIComponent(message);
    const url = `https://control.msg91.com/api/sendhttp.php?authkey=${MSG91_AUTH_KEY}&mobiles=91${formattedPhone}&message=${encodedMessage}&sender=${MSG91_SENDER_ID}&route=4&country=91`;

    const response = await axios.get(url);

    // MSG91 returns a request ID if successful (numeric string), error message if failed
    const responseText = response.data?.toString() || '';
    const isNumeric = /^\d+$/.test(responseText.trim());
    const success = isNumeric;

    // Log the message
    await MessageLog.create({
      invoiceId,
      customerId,
      messageType,
      channel: 'sms',
      phoneNumber: `91${formattedPhone}`,
      message,
      status: success ? 'sent' : 'failed',
      sentAt: new Date(),
      error: success ? null : (responseText || 'Unknown error')
    });

    return { success, requestId: success ? responseText.trim() : null, error: success ? null : responseText };
  } catch (error) {
    // Log the error
    await MessageLog.create({
      invoiceId,
      customerId,
      messageType,
      channel: 'sms',
      phoneNumber: phoneNumber,
      message,
      status: 'failed',
      sentAt: new Date(),
      error: error.response?.data?.toString() || error.message
    });

    console.error('MSG91 SMS sending error:', error);
    return { success: false, error: error.response?.data?.toString() || error.message };
  }
}

/**
 * Send SMS via TextLocal
 */
async function sendSMSViaTextLocal(phoneNumber, message, invoiceId, customerId, messageType) {
  if (!TEXTLOCAL_API_KEY || !TEXTLOCAL_SENDER_ID) {
    console.warn('TextLocal credentials not configured. SMS not sent.');
    return { success: false, error: 'TextLocal not configured' };
  }

  try {
    const formattedPhone = formatPhoneNumberForSMS(phoneNumber);
    if (!formattedPhone) {
      throw new Error('Invalid phone number');
    }

    const response = await axios.post('https://api.textlocal.in/send/', null, {
      params: {
        apikey: TEXTLOCAL_API_KEY,
        numbers: `91${formattedPhone}`,
        message: message,
        sender: TEXTLOCAL_SENDER_ID
      }
    });

    const success = response.data && response.data.status === 'success';

    // Log the message
    await MessageLog.create({
      invoiceId,
      customerId,
      messageType,
      channel: 'sms',
      phoneNumber: `91${formattedPhone}`,
      message,
      status: success ? 'sent' : 'failed',
      sentAt: new Date(),
      error: success ? null : (response.data?.errors?.[0]?.message || 'Unknown error')
    });

    return { success, response: response.data };
  } catch (error) {
    // Log the error
    await MessageLog.create({
      invoiceId,
      customerId,
      messageType,
      channel: 'sms',
      phoneNumber: phoneNumber,
      message,
      status: 'failed',
      sentAt: new Date(),
      error: error.response?.data?.errors?.[0]?.message || error.message
    });

    console.error('TextLocal SMS sending error:', error);
    return { success: false, error: error.response?.data?.errors?.[0]?.message || error.message };
  }
}

/**
 * Send SMS message (using Indian provider)
 */
async function sendSMS(phoneNumber, message, invoiceId, customerId, messageType) {
  if (SMS_PROVIDER === 'msg91') {
    return await sendSMSViaMSG91(phoneNumber, message, invoiceId, customerId, messageType);
  } else if (SMS_PROVIDER === 'textlocal') {
    return await sendSMSViaTextLocal(phoneNumber, message, invoiceId, customerId, messageType);
  } else {
    console.warn(`Unknown SMS provider: ${SMS_PROVIDER}. SMS not sent.`);
    return { success: false, error: `Unknown SMS provider: ${SMS_PROVIDER}` };
  }
}

/**
 * Send purchase confirmation message (WhatsApp via Twilio + SMS via Indian provider)
 */
export async function sendPurchaseConfirmation(invoice, customer) {
  const phoneNumber = customer.contacts?.phone;
  
  if (!phoneNumber) {
    console.log(`No phone number for customer ${customer.name}`);
    return { whatsapp: null, sms: null };
  }

  const message = generatePurchaseMessage(invoice, customer);
  const results = {
    whatsapp: null,
    sms: null
  };

  // Send WhatsApp via Twilio
  try {
    results.whatsapp = await sendWhatsApp(
      phoneNumber,
      message,
      invoice._id,
      customer._id,
      'purchase_confirmation'
    );
  } catch (error) {
    console.error('Error sending WhatsApp:', error);
    results.whatsapp = { success: false, error: error.message };
  }

  // Send SMS via Indian provider
  try {
    results.sms = await sendSMS(
      phoneNumber,
      message,
      invoice._id,
      customer._id,
      'purchase_confirmation'
    );
  } catch (error) {
    console.error('Error sending SMS:', error);
    results.sms = { success: false, error: error.message };
  }

  return results;
}

/**
 * Send payment reminder message (WhatsApp via Twilio + SMS via Indian provider)
 */
export async function sendPaymentReminder(invoice, customer) {
  const phoneNumber = customer.contacts?.phone;
  
  if (!phoneNumber) {
    return { whatsapp: null, sms: null };
  }

  const message = generateReminderMessage(invoice, customer);
  const results = {
    whatsapp: null,
    sms: null
  };

  // Send WhatsApp via Twilio
  try {
    results.whatsapp = await sendWhatsApp(
      phoneNumber,
      message,
      invoice._id,
      customer._id,
      'payment_reminder'
    );
  } catch (error) {
    console.error('Error sending WhatsApp reminder:', error);
    results.whatsapp = { success: false, error: error.message };
  }

  // Send SMS via Indian provider
  try {
    results.sms = await sendSMS(
      phoneNumber,
      message,
      invoice._id,
      customer._id,
      'payment_reminder'
    );
  } catch (error) {
    console.error('Error sending SMS reminder:', error);
    results.sms = { success: false, error: error.message };
  }

  return results;
}
