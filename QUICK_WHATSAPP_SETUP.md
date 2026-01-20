# Quick WhatsApp Setup - 5 Minutes

## ✅ Step 1: Get Twilio Credentials (2 minutes)

1. **Sign up/Login**: https://www.twilio.com
2. **Get Credentials**:
   - Go to Console Dashboard
   - Copy **Account SID** (starts with `AC...`)
   - Copy **Auth Token** (click "View" to reveal)

3. **Set Up WhatsApp Sandbox**:
   - Go to: https://console.twilio.com/us1/develop/sms/try-it-out/whatsapp-learn
   - Note the sandbox number (e.g., `+14155238886`)
   - Send the join code to the sandbox number from your WhatsApp
   - Format: `whatsapp:+14155238886`

## ✅ Step 2: Configure Backend (1 minute)

1. **Open `.env` file**:
   ```bash
   cd "/Users/muddassirali/billing software/backend"
   code .env
   # or: nano .env
   ```

2. **Add these lines**:
   ```env
   TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   TWILIO_AUTH_TOKEN=your_auth_token_here
   TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
   BASE_URL=http://localhost:4000
   ```

3. **Replace with your actual values** from Step 1

## ✅ Step 3: Restart Backend (1 minute)

```bash
# Stop the current backend (Ctrl+C)
# Then restart:
cd "/Users/muddassirali/billing software/backend"
npm run dev
```

Look for: `Twilio client initialized successfully` ✅

## ✅ Step 4: Test (1 minute)

1. Create a new invoice/sale in your app
2. Make sure customer has a phone number
3. Check "WhatsApp Status" column - should show "Sent"
4. Check your WhatsApp - you should receive the message!

---

## 🎯 That's it!

Your WhatsApp API is now set up! The system will automatically:
- ✅ Send WhatsApp when bills are created
- ✅ Send daily payment reminders
- ✅ Attach files automatically (on desktop)

---

## ❌ Troubleshooting

**"Twilio client not initialized"**
→ Check `.env` file has correct values

**"WhatsApp not sent"**
→ For sandbox: Make sure recipient joined the sandbox
→ Check phone number format

**"Module not found"**
→ Already installed! ✅ (check package.json)

---

**📖 For detailed guide, see: `WHATSAPP_API_SETUP_GUIDE.md`**

