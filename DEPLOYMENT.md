# Deployment Guide for KAM SEA FOODS Billing Software

This guide covers multiple deployment options for the MERN stack billing application.

## 🚀 Quick Start (Docker - Easiest)

```bash
# 1. Setup environment
cd backend
cp env.example .env
# Edit .env with your settings (see below)

# 2. Generate secure secrets
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 3. Deploy
cd ..
./deploy.sh production

# 4. Seed admin user (first time)
docker-compose -f docker-compose.prod.yml exec api npm run seed
```

## Prerequisites

- Node.js 20+ installed
- MongoDB (local or cloud)
- Git
- Domain name (for production)
- SSL certificate (for HTTPS)
- Docker & Docker Compose (for Docker deployment)

---

## Option 1: Docker Deployment (Recommended for Quick Setup)

### Step 1: Environment Setup

1. **Backend Environment Variables**
   ```bash
   cd backend
   cp env.example .env
   ```

2. **Edit `.env` file** with your production values:
   ```env
   PORT=4000
   MONGO_URI=mongodb://mongo:27017/billing
   CLIENT_ORIGIN=https://your-domain.com
   ACCESS_TOKEN_SECRET=your-strong-random-secret-here-min-32-chars
   REFRESH_TOKEN_SECRET=your-strong-random-refresh-secret-here-min-32-chars

   # Financial integrity (Atlas replica set required — see backend/docs/receipt-identity-index-production-procedure.md)
   COLLECTION_USE_TRANSACTIONS=true
   COLLECTION_REQUIRE_TRANSACTIONS=true
   ```

   `COLLECTION_REQUIRE_TRANSACTIONS=true` without `COLLECTION_USE_TRANSACTIONS=true` prevents server startup in production.

3. **Generate secure secrets**:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

### Step 2: Update Docker Compose for Production

Create `docker-compose.prod.yml`:
```yaml
version: '3.9'
services:
  mongo:
    image: mongo:6
    restart: unless-stopped
    volumes:
      - mongo-data:/data/db
    environment:
      MONGO_INITDB_DATABASE: billing
    # Remove ports in production or use internal network only
    networks:
      - app-network

  api:
    build:
      context: ./backend
      dockerfile: Dockerfile
    command: npm start
    env_file:
      - ./backend/.env
    restart: unless-stopped
    depends_on:
      - mongo
    networks:
      - app-network
    # Expose only internally, use reverse proxy
    # ports:
    #   - '4000:4000'

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    restart: unless-stopped
    ports:
      - '80:80'
      - '443:443'
    depends_on:
      - api
    networks:
      - app-network

volumes:
  mongo-data:

networks:
  app-network:
    driver: bridge
```

### Step 3: Create Frontend Dockerfile

Create `frontend/Dockerfile`:
```dockerfile
# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Production stage
FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

### Step 4: Create Nginx Configuration

Create `frontend/nginx.conf`:
```nginx
server {
    listen 80;
    server_name your-domain.com;
    
    root /usr/share/nginx/html;
    index index.html;

    # Gzip compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript;

    # SPA routing
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API proxy
    location /api {
        proxy_pass http://api:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Step 5: Update Backend Dockerfile for Production

Update `backend/Dockerfile`:
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 4000
CMD ["npm", "start"]
```

### Step 6: Deploy

```bash
# Build and start services
docker-compose -f docker-compose.prod.yml up -d --build

# Seed admin user (first time only)
docker-compose -f docker-compose.prod.yml exec api npm run seed

# Seed accountant (optional)
docker-compose -f docker-compose.prod.yml exec api npm run seed:accountant

# View logs
docker-compose -f docker-compose.prod.yml logs -f
```

---

## Option 2: Manual Deployment on VPS/Server

### Step 1: Server Setup

1. **Install Node.js 20+**:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt-get install -y nodejs
   ```

2. **Install MongoDB**:
   ```bash
   # Ubuntu/Debian
   wget -qO - https://www.mongodb.org/static/pgp/server-6.0.asc | sudo apt-key add -
   echo "deb [ arch=amd64,arm64 ] https://repo.mongodb.org/apt/ubuntu focal/mongodb-org/6.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-6.0.list
   sudo apt-get update
   sudo apt-get install -y mongodb-org
   sudo systemctl start mongod
   sudo systemctl enable mongod
   ```

3. **Install Nginx**:
   ```bash
   sudo apt-get install -y nginx
   ```

4. **Install PM2** (Process Manager):
   ```bash
   sudo npm install -g pm2
   ```

### Step 2: Deploy Backend

```bash
# Clone or upload your code
cd /var/www/billing-software/backend

# Install dependencies
npm install --production

# Create .env file
nano .env
# Add your environment variables

# Start with PM2
pm2 start src/server.js --name billing-api
pm2 save
pm2 startup
```

### Step 3: Deploy Frontend

```bash
cd /var/www/billing-software/frontend

# Install dependencies
npm install

# Build for production
npm run build

# The dist/ folder contains the production build
```

### Step 4: Configure Nginx

Create `/etc/nginx/sites-available/billing`:
```nginx
server {
    listen 80;
    server_name your-domain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name your-domain.com;

    ssl_certificate /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    root /var/www/billing-software/frontend/dist;
    index index.html;

    # Gzip compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript;

    # SPA routing
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API proxy
    location /api {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable site:
```bash
sudo ln -s /etc/nginx/sites-available/billing /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### Step 5: SSL Certificate (Let's Encrypt)

```bash
sudo apt-get install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

---

## Option 3: Cloud Platform Deployment

### Vercel/Netlify (Frontend) + Railway/Render (Backend)

#### Frontend (Vercel/Netlify)

1. **Build Configuration**:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variables:
     - `VITE_API_URL=https://your-api-domain.com`

2. **Update API Client**:
   Update `frontend/src/api/client.js` to use environment variable:
   ```javascript
   const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
   ```

#### Backend (Railway/Render)

1. **Environment Variables**:
   ```
   PORT=4000
   MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/billing
   CLIENT_ORIGIN=https://your-frontend-domain.com
   ACCESS_TOKEN_SECRET=your-secret
   REFRESH_TOKEN_SECRET=your-refresh-secret
   NODE_ENV=production
   ```

2. **Build Settings**:
   - Build command: `npm install`
   - Start command: `npm start`

---

## Option 4: MongoDB Atlas (Cloud Database)

1. **Create Cluster** at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. **Get Connection String**:
   ```
   mongodb+srv://username:password@cluster.mongodb.net/billing?retryWrites=true&w=majority
   ```
3. **Update `.env`**:
   ```env
   MONGO_URI=mongodb+srv://username:password@cluster.mongodb.net/billing?retryWrites=true&w=majority
   ```
4. **Whitelist IP** in Atlas Network Access

---

## Post-Deployment Checklist

### 1. Initial Setup
- [ ] Create admin user: `npm run seed` (or via API)
- [ ] Create accountant user: `npm run seed:accountant` (optional)
- [ ] Test login with both roles
- [ ] Verify HTTPS is working
- [ ] Check CORS settings match frontend domain

### 2. Security
- [ ] Change default admin password
- [ ] Use strong, unique secrets for tokens
- [ ] Enable MongoDB authentication
- [ ] Set up firewall rules
- [ ] Configure rate limiting appropriately
- [ ] Enable MongoDB backups

### 3. Monitoring
- [ ] Set up log monitoring
- [ ] Configure uptime monitoring
- [ ] Set up error tracking (e.g., Sentry)
- [ ] Monitor database performance

### 4. Backup Strategy
- [ ] Set up automated MongoDB backups
- [ ] Test restore procedure
- [ ] Document backup schedule

---

## Environment Variables Reference

### Backend (.env)
```env
# Server
PORT=4000
NODE_ENV=production

# Database
MONGO_URI=mongodb://localhost:27017/billing
# OR for Atlas: mongodb+srv://user:pass@cluster.mongodb.net/billing

# CORS
CLIENT_ORIGIN=https://your-domain.com

# JWT Secrets (generate strong random strings)
ACCESS_TOKEN_SECRET=your-32-plus-character-secret
REFRESH_TOKEN_SECRET=your-32-plus-character-secret

# Optional: Admin seeding
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_USERNAME=<your-admin-username>
SEED_ADMIN_PASSWORD=<strong-unique-password>
```

### Frontend (Build-time)
```env
VITE_API_URL=https://api.your-domain.com
```

---

## Troubleshooting

### Backend won't start
- Check MongoDB connection
- Verify environment variables
- Check port availability: `netstat -tulpn | grep 4000`

### Frontend can't connect to API
- Verify CORS settings in backend
- Check API URL in frontend
- Verify reverse proxy configuration

### Database connection issues
- Check MongoDB is running
- Verify connection string
- Check network/firewall rules
- For Atlas: verify IP whitelist

---

## Quick Start Commands

### Development
```bash
# Backend
cd backend && npm run dev

# Frontend
cd frontend && npm run dev
```

### Production
```bash
# Build frontend
cd frontend && npm run build

# Start backend
cd backend && npm start

# Or with PM2
pm2 start src/server.js --name billing-api
```

---

## Support

For issues or questions, check:
- Backend logs: `pm2 logs billing-api`
- Nginx logs: `/var/log/nginx/error.log`
- MongoDB logs: `/var/log/mongodb/mongod.log`

