# WhatsApp API Setup Guide - Complete Step-by-Step

This guide will walk you through setting up WhatsApp messaging for your billing software using Twilio.

## 📋 Table of Contents
1. [Prerequisites](#prerequisites)
2. [Step 1: Create Twilio Account](#step-1-create-twilio-account)
3. [Step 2: Get Twilio Credentials](#step-2-get-twilio-credentials)
4. [Step 3: Set Up WhatsApp Sandbox (Testing)](#step-3-set-up-whatsapp-sandbox-testing)
5. [Step 4: Configure Backend](#step-4-configure-backend)
6. [Step 5: Install Required Packages](#step-5-install-required-packages)
7. [Step 6: Test the Setup](#step-6-test-the-setup)
8. [Step 7: Production Setup (Optional)](#step-7-production-setup-optional)
9. [Troubleshooting](#troubleshooting)

---

## Prerequisites

- A Twilio account (free trial available)
- Backend server running
- Customer phone numbers stored in the system

---

## Step 1: Create Twilio Account

1. **Go to Twilio Website**
   - Visit: https://www.twilio.com
   - Click "Sign Up" or "Get Started"

2. **Sign Up**
   - Enter your email address
   - Create a password
   - Verify your email
   - Complete the signup process

3. **Verify Your Phone Number**
   - Twilio will ask you to verify your phone number
   - Enter your phone number and verify via SMS/call

4. **Complete Account Setup**
   - Fill in your account details
   - You'll get a free trial account with credits

---

## Step 2: Get Twilio Credentials

1. **Log in to Twilio Console**
   - Go to: https://console.twilio.com
   - You'll see your Dashboard

2. **Find Your Account SID and Auth Token**
   - On the Dashboard, you'll see:
     - **Account SID**: Starts with `AC...` (e.g., `ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`)
     - **Auth Token**: Click "View" to reveal it (starts with letters/numbers)
   - **⚠️ Important**: Keep these credentials secret!

3. **Copy Your Credentials**
   - Copy the Account SID
   - Copy the Auth Token (click "View" to see it)

---

## Step 3: Set Up WhatsApp Sandbox (Testing)

For testing, you can use Twilio's WhatsApp Sandbox (free, no approval needed).

1. **Navigate to WhatsApp in Twilio Console**
   - Go to: https://console.twilio.com/us1/develop/sms/try-it-out/whatsapp-learn
   - Or: Console → Messaging → Try it out → Send a WhatsApp message

2. **Join the Sandbox**
   - You'll see a sandbox number (e.g., `+14155238886`)
   - You'll see a join code (e.g., `join <code>`)
   - **Send this join code to the sandbox number from your WhatsApp**
   - Example: Send `join example-code` to `+1 415 523 8886` from your WhatsApp

3. **Verify You're Connected**
   - You should receive a confirmation message from Twilio
   - Your WhatsApp number is now connected to the sandbox

4. **Note the Sandbox Number Format**
   - Format: `whatsapp:+14155238886`
   - This is what you'll use in your `.env` file

---

## Step 4: Configure Backend

1. **Navigate to Backend Directory**
   ```bash
   cd "/Users/muddassirali/billing software/backend"
   ```

2. **Create or Edit `.env` File**
   - The `.env` file is hidden (starts with a dot)
   - **Option A: Using Terminal**
     ```bash
     nano .env
     # or
     code .env
     ```
   - **Option B: Using VS Code/Cursor**
     - Open the `backend` folder
     - Press `Cmd+Shift+.` (Mac) or `Ctrl+Shift+.` (Windows) to show hidden files
     - Open `.env` file

3. **Add Twilio Configuration**
   Add these lines to your `.env` file:
   ```env
   # Twilio Configuration for WhatsApp
   TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   TWILIO_AUTH_TOKEN=your_auth_token_here
   TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
   
   # Backend URL (for file attachments)
   BASE_URL=http://localhost:4000
   ```

4. **Replace with Your Actual Values**
   - Replace `ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` with your Account SID
   - Replace `your_auth_token_here` with your Auth Token
   - Replace `whatsapp:+14155238886` with your sandbox number (format: `whatsapp:+1234567890`)

5. **Save the File**
   - Save and close the `.env` file

---

## Step 5: Install Required Packages

1. **Install Twilio Package** (if not already installed)
   ```bash
   cd "/Users/muddassirali/billing software/backend"
   npm install twilio
   ```

2. **Install Multer** (for file attachments)
   ```bash
   npm install multer
   ```

3. **Verify Installation**
   - Check `package.json` to see if `twilio` and `multer` are listed in dependencies

---

## Step 6: Test the Setup

1. **Start the Backend Server**
   ```bash
   cd "/Users/muddassirali/billing software/backend"
   npm run dev
   ```

2. **Check for Success Messages**
   - You should see: `Twilio client initialized successfully`
   - If you see warnings, check your `.env` file

3. **Test by Creating a Bill**
   - Go to your frontend application
   - Create a new invoice/sale
   - Make sure the customer has a phone number
   - The system should automatically send a WhatsApp message

4. **Check Message Status**
   - Go to the Sales page
   - Look at the "WhatsApp Status" column
   - It should show "Sent" if successful

5. **Check Your WhatsApp**
   - The customer (or you, if testing) should receive a WhatsApp message
   - The message will contain bill details

---

## Step 7: Production Setup (Optional)

For production use, you need to register your business number with WhatsApp.

### Option A: Use Your Own Number (Recommended for Production)

1. **Request WhatsApp Business API Access**
   - Go to: https://www.twilio.com/whatsapp
   - Click "Get Started"
   - Fill out the business verification form
   - Wait for approval (can take a few days)

2. **Once Approved**
   - You'll get a WhatsApp Business number
   - Update `TWILIO_WHATSAPP_NUMBER` in `.env` with your new number
   - Format: `whatsapp:+1234567890`

### Option B: Continue Using Sandbox (Limited)

- Sandbox is for testing only
- You can only send to numbers that have joined the sandbox
- Good for development and testing
- Not suitable for production

---

## Troubleshooting

### ❌ "Twilio client not initialized"
**Solution:**
- Check your `.env` file exists and has correct values
- Make sure `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` are set
- Restart the backend server after changing `.env`

### ❌ "WhatsApp not sent" or "Error" status
**Solution:**
- Verify `TWILIO_WHATSAPP_NUMBER` format: `whatsapp:+1234567890` (must start with `whatsapp:`)
- For sandbox: Make sure the recipient has joined the sandbox
- Check Twilio Console → Monitor → Logs for error details
- Verify customer phone number is correct

### ❌ "Module not found: twilio"
**Solution:**
```bash
cd backend
npm install twilio
```

### ❌ "Module not found: multer"
**Solution:**
```bash
cd backend
npm install multer
```

### ❌ Files not attaching on desktop
**Solution:**
- Make sure `BASE_URL` is set in `.env`
- For production, backend must be publicly accessible
- Check backend logs for errors
- Verify Twilio is configured correctly

### ❌ "Connection refused" errors
**Solution:**
- Make sure backend server is running: `npm run dev`
- Check if port 4000 is available
- Verify backend is accessible

### ❌ Messages not sending to customers
**Solution:**
- Check if customer has a phone number in the system
- For sandbox: Customer must join the sandbox first
- Check phone number format (should be valid)
- Check Twilio Console logs for detailed errors

---

## Quick Reference

### Environment Variables Checklist
```env
✅ TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
✅ TWILIO_AUTH_TOKEN=your_auth_token_here
✅ TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
✅ BASE_URL=http://localhost:4000
```

### Package Installation Checklist
```bash
✅ npm install twilio
✅ npm install multer
✅ npm install axios
✅ npm install node-cron
```

### Testing Checklist
- [ ] Backend server running
- [ ] `.env` file configured
- [ ] Packages installed
- [ ] Customer has phone number
- [ ] For sandbox: Customer joined sandbox
- [ ] Test by creating a bill

---

## Additional Resources

- **Twilio Console**: https://console.twilio.com
- **Twilio WhatsApp Docs**: https://www.twilio.com/docs/whatsapp
- **Twilio Support**: https://support.twilio.com

---

## Need Help?

If you encounter issues:
1. Check the Troubleshooting section above
2. Check Twilio Console → Monitor → Logs for detailed errors
3. Verify all environment variables are set correctly
4. Make sure backend server is running and accessible

---

**🎉 Once set up, your system will automatically:**
- Send WhatsApp messages when bills are created
- Send daily payment reminders for unpaid bills
- Attach Excel and PDF files automatically (on desktop via backend API)
- Track message status (sent/error/not sent)

