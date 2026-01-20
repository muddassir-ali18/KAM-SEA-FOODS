# WhatsApp File Attachment Setup

This guide explains how to set up automatic file attachment for WhatsApp on desktop.

## Overview

The system now supports automatic file attachment via:
1. **Web Share API** (Mobile browsers) - Files auto-attach natively
2. **Backend API with Twilio** (Desktop) - Files are sent automatically via Twilio WhatsApp Business API

## Prerequisites

1. **Twilio Account** with WhatsApp Business API access
2. **Multer package** installed in backend
3. **Backend server** accessible via public URL (for file serving)

## Installation

### 1. Install Multer

```bash
cd backend
npm install multer
```

### 2. Environment Variables

Add to your `.env` file:

```env
# Backend base URL (for serving files to Twilio)
BASE_URL=http://localhost:4000
# Or for production:
# BASE_URL=https://your-domain.com

# Twilio Configuration (already required)
TWILIO_ACCOUNT_SID=your_account_sid_here
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
```

### 3. Create Uploads Directory

The backend will automatically create the `uploads` directory, but ensure it has write permissions:

```bash
mkdir -p backend/uploads
chmod 755 backend/uploads
```

## How It Works

### Mobile (Web Share API)
- Uses native browser Web Share API
- Files are automatically attached when sharing to WhatsApp
- No backend required

### Desktop (Backend API)
1. Frontend generates Excel and PDF files
2. Files are uploaded to backend via `/api/whatsapp/send-files`
3. Backend stores files temporarily in `uploads/` directory
4. Backend creates public URLs for the files
5. Backend sends files via Twilio WhatsApp API with media URLs
6. Twilio fetches files from public URLs and sends to customer
7. Files are cleaned up after 1 hour

## Important Notes

### Production Setup

For production, you need:

1. **Public File Hosting**: The backend must be accessible via a public URL so Twilio can fetch the files. Options:
   - Deploy backend to a public server (Heroku, AWS, etc.)
   - Use cloud storage (S3, Cloudinary) and upload files there
   - Use a CDN for file serving

2. **File Cleanup**: Files are automatically deleted after 1 hour. For production, consider:
   - Using a job scheduler to clean up old files
   - Uploading to cloud storage with expiration policies

3. **Security**: The `/api/whatsapp/send-files` endpoint is protected with `authMiddleware`. The file serving endpoint (`/api/whatsapp/files/:filename`) is public (required for Twilio to fetch files).

### Current Limitations

- Files are served from the backend server, so the backend must be publicly accessible
- Files are stored temporarily (1 hour) before cleanup
- Maximum file size: 10MB per file
- Maximum files per request: 5 files

### Future Improvements

- Upload files to cloud storage (S3, Cloudinary) instead of local storage
- Use Twilio Content API for media storage
- Add file expiration and cleanup jobs
- Support for more file types

## Testing

1. Ensure Twilio is configured in `.env`
2. Start the backend server
3. Try sharing a bill from the frontend
4. On mobile: Files should auto-attach via Web Share API
5. On desktop: Files should be sent automatically via backend API (if customer has phone number)

## Troubleshooting

### Files not sending on desktop

1. Check Twilio configuration in `.env`
2. Verify backend is accessible (check `BASE_URL`)
3. Check browser console for API errors
4. Verify customer has a phone number stored
5. Check backend logs for Twilio errors

### Files not accessible

1. Ensure `uploads/` directory exists and is writable
2. Check `BASE_URL` matches your backend URL
3. Verify file serving route is working: `GET /api/whatsapp/files/:filename`

