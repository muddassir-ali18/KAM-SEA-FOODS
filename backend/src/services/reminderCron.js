import cron from 'node-cron';
import Invoice from '../models/Invoice.js';
import Customer from '../models/Customer.js';
import MessageLog from '../models/MessageLog.js';
import { sendPaymentReminder } from './messagingService.js';

/**
 * Check if a reminder was already sent today for this invoice
 */
async function wasReminderSentToday(invoiceId) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const reminder = await MessageLog.findOne({
    invoiceId,
    messageType: 'payment_reminder',
    sentAt: {
      $gte: today,
      $lt: tomorrow
    },
    status: 'sent'
  });

  return !!reminder;
}

/**
 * Send daily payment reminders for unpaid invoices
 */
async function sendDailyReminders() {
  try {
    console.log('Starting daily payment reminder job...');
    
    // Find all invoices with outstanding balance
    const unpaidInvoices = await Invoice.find({
      'totals.balance': { $gt: 0 },
      status: { $in: ['sent', 'partial', 'overdue'] }
    })
      .populate('customerId')
      .lean();

    console.log(`Found ${unpaidInvoices.length} invoices with outstanding balance`);

    let sentCount = 0;
    let skippedCount = 0;

    for (const invoice of unpaidInvoices) {
      // Skip if customer doesn't have phone number
      if (!invoice.customerId?.contacts?.phone) {
        skippedCount++;
        continue;
      }

      // Skip if reminder was already sent today
      const alreadySent = await wasReminderSentToday(invoice._id);
      if (alreadySent) {
        skippedCount++;
        continue;
      }

      // Send reminders
      try {
        await sendPaymentReminder(invoice, invoice.customerId);
        sentCount++;
        console.log(`Sent reminder for invoice ${invoice.billNumber || invoice._id} to ${invoice.customerId.name}`);
      } catch (error) {
        console.error(`Error sending reminder for invoice ${invoice._id}:`, error);
      }
    }

    console.log(`Daily reminder job completed. Sent: ${sentCount}, Skipped: ${skippedCount}`);
  } catch (error) {
    console.error('Error in daily reminder job:', error);
  }
}

/**
 * Initialize the cron job
 * Runs daily at 10:00 AM
 */
export function initializeReminderCron() {
  // Schedule: Every day at 10:00 AM
  // Format: minute hour day month dayOfWeek
  cron.schedule('0 10 * * *', async () => {
    await sendDailyReminders();
  }, {
    scheduled: true,
    timezone: 'Asia/Kolkata' // Adjust timezone as needed
  });

  console.log('Daily payment reminder cron job initialized (runs daily at 10:00 AM)');
  
  // Optionally run immediately for testing (comment out in production)
  // sendDailyReminders();
}




