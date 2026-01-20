# Automated Messaging Setup Guide

This system automatically sends messages to customers via **WhatsApp (Twilio)** and **SMS (Indian Provider)** for:
1. **Purchase Confirmations**: Sent immediately when a purchase is made
2. **Payment Reminders**: Sent daily at 10:00 AM for unpaid invoices

## Prerequisites

### For WhatsApp (Twilio):
1. **Twilio Account**: Sign up at https://www.twilio.com
2. **Twilio WhatsApp Number**: Set up a WhatsApp Business API number with Twilio
   - You can use Twilio's sandbox for testing (free)
   - For production, you need to register your business with WhatsApp

### For SMS (Indian Provider):
Choose one of the following providers:
- **MSG91**: https://msg91.com (Recommended for India)
- **TextLocal**: https://www.textlocal.in

## Installation

1. Navigate to the `backend` directory:
```bash
cd backend
```

2. Install required packages:
```bash
npm install twilio axios node-cron
```

## Environment Variables

Add the following to your `.env` file (located in the `backend` directory):

```env
# Twilio Configuration for WhatsApp Messaging
TWILIO_ACCOUNT_SID=your_account_sid_here
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886  # Your Twilio WhatsApp number (format: whatsapp:+1234567890)

# SMS Provider Configuration
SMS_PROVIDER=msg91  # Options: 'msg91' or 'textlocal'

# MSG91 Configuration (if using MSG91)
MSG91_AUTH_KEY=your_msg91_auth_key_here
MSG91_SENDER_ID=your_sender_id_here

# TextLocal Configuration (if using TextLocal)
TEXTLOCAL_API_KEY=your_textlocal_api_key_here
TEXTLOCAL_SENDER_ID=your_sender_id_here
```

### How to Get Twilio Credentials:
1. Sign up at https://www.twilio.com
2. Go to Console Dashboard
3. Find your **Account SID** and **Auth Token**
4. For WhatsApp:
   - Go to Messaging > Try it out > Send a WhatsApp message
   - Use the sandbox number provided (format: `whatsapp:+14155238886`)
   - For production, register your business number with WhatsApp

### How to Get MSG91 Credentials:
1. Sign up at https://msg91.com
2. Go to Dashboard
3. Find your **Auth Key** (under API section)
4. Create a **Sender ID** (6 characters, alphanumeric)
5. Verify your sender ID (may take 24-48 hours)

### How to Get TextLocal Credentials:
1. Sign up at https://www.textlocal.in
2. Go to API section
3. Find your **API Key**
4. Create a **Sender ID** (6 characters, alphanumeric)

## How to Access/Edit the `.env` file

The `.env` file is a hidden file. You can access it via:

1. **Terminal**:
   ```bash
   cd /Users/muddassirali/billing\ software/backend
   nano .env
   # or
   code .env
   ```
2. **VS Code/Cursor**:
   - Open the `backend` folder.
   - Press `Cmd+Shift+.` (Mac) or `Ctrl+Shift+.` (Windows/Linux) to show hidden files.
   - Open `.env`.
3. **Finder (Mac)**:
   - Navigate to the `backend` folder.
   - Press `Cmd+Shift+.` to show hidden files.
   - Open `.env`.

## Usage

1. **Start the Backend Server**:
   ```bash
   npm start
   ```
   The server will log warnings if credentials are not found, but it will still start. Messaging features will be disabled until configured.

2. **Automated Messages**:
   - **Purchase Confirmation**: When a new invoice is created, both WhatsApp and SMS will be sent to the customer's registered phone number.
   - **Payment Reminders**: A cron job runs daily at 10:00 AM (Asia/Kolkata timezone by default) to check for unpaid invoices. If an invoice has an outstanding balance and a reminder hasn't been sent today, both WhatsApp and SMS reminders will be sent. Reminders stop automatically once the invoice is fully paid.

## Message Status Tracking

The system tracks the status of both WhatsApp and SMS messages separately:
- **Sent**: Message was successfully sent
- **Error**: Message failed to send (error message is stored)
- **Not Sent**: No phone number available or service not configured

You can view the status in:
- Sales tables (both admin and accountant panels)
- Individual bill detail pages

## Troubleshooting

### WhatsApp Issues:
- **Twilio Client Not Initialized**: Check your `.env` file for correct `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`.
- **WhatsApp Not Sent**: Verify `TWILIO_WHATSAPP_NUMBER` is correctly set in `.env` and is in the format `whatsapp:+1234567890`. Check Twilio logs for errors.
- **Sandbox Testing**: For testing, you need to join Twilio's WhatsApp sandbox by sending a message to the sandbox number with the join code.

### SMS Issues:
- **MSG91 Not Configured**: Check your `.env` file for `MSG91_AUTH_KEY` and `MSG91_SENDER_ID`.
- **TextLocal Not Configured**: Check your `.env` file for `TEXTLOCAL_API_KEY` and `TEXTLOCAL_SENDER_ID`.
- **Invalid Phone Number**: Ensure customer phone numbers are in a valid format (10 digits for India). The system attempts to format to the correct format.
- **Sender ID Not Verified**: MSG91 and TextLocal require sender ID verification, which may take 24-48 hours.

### General Issues:
- **`ERR_MODULE_NOT_FOUND`**: Ensure `twilio`, `axios`, and `node-cron` are installed in the `backend` directory.
- **No Reminders**: Ensure the cron job is running (check backend server logs for "Starting daily payment reminder cron job..."). Verify invoice statuses and balances.

## Customization

- **Reminder Schedule**: Modify the cron schedule in `backend/src/services/reminderCron.js` (e.g., `0 10 * * *` for 10:00 AM daily).
- **Message Templates**: Adjust `generatePurchaseMessage` and `generateReminderMessage` functions in `backend/src/services/messagingService.js`.
- **SMS Provider**: Switch between MSG91 and TextLocal by changing `SMS_PROVIDER` in `.env` file.

## Notes

- Both WhatsApp and SMS are sent simultaneously when a bill is created or a reminder is triggered.
- If one channel fails, the other will still attempt to send.
- Message logs are stored in the database for tracking and debugging.
- Phone numbers are automatically formatted for the respective services.
