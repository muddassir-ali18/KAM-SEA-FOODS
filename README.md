# KAM SEA FOODS - Billing Software

A comprehensive billing and invoicing system built with MERN stack (MongoDB, Express.js, React, Node.js) for KAM SEA FOODS.

## Features

- 🔐 **Role-Based Access Control** - Separate admin and accountant roles
- 📊 **Sales Management** - Create, edit, and track invoices
- 💰 **Customer Management** - Track customer balances and payment history
- 📦 **Product/Service Management** - Manage inventory and pricing
- 💸 **Expense Tracking** - Record and categorize business expenses
- 🛒 **Purchase Management** - Track supplier purchases
- 📈 **Analytics & Reports** - Sales analytics, profit & loss reports
- 📄 **Export Options** - Export data to CSV, Excel, and PDF
- 📱 **Excel Integration** - Import/export data via Excel sheets
- 🎨 **Modern UI** - Dark theme with responsive design

## Tech Stack

- **Frontend**: React, Vite, React Router, Axios, Recharts, XLSX
- **Backend**: Node.js, Express.js, MongoDB, Mongoose, JWT, Bcrypt
- **Security**: Helmet, CORS, Rate Limiting, Input Validation (Joi)
- **Deployment**: Docker, Docker Compose, Nginx

## Quick Start

### Prerequisites

- Node.js 20+
- MongoDB (local or cloud)
- Docker & Docker Compose (optional)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/billing-software.git
   cd billing-software
   ```

2. **Backend Setup**
   ```bash
   cd backend
   cp env.example .env
   # Edit .env with your configuration
   npm install
   ```

3. **Frontend Setup**
   ```bash
   cd frontend
   npm install
   ```

4. **Start Development Servers**
   ```bash
   # Backend (from backend directory)
   npm run dev

   # Frontend (from frontend directory)
   npm run dev
   ```

5. **Seed Admin User**
   ```bash
   cd backend
   npm run seed
   ```

### Seed Credentials

Set strong, unique seed credentials in `backend/.env` before running the seed scripts:

```env
SEED_ADMIN_USERNAME=<your-admin-username>
SEED_ADMIN_EMAIL=<your-admin-email>
SEED_ADMIN_PASSWORD=<strong-unique-password>
SEED_ACCOUNTANT_USERNAME=<your-accountant-username>
SEED_ACCOUNTANT_EMAIL=<your-accountant-email>
SEED_ACCOUNTANT_PASSWORD=<strong-unique-password>
```

Never commit real passwords or reuse example values in production. If any previously published/default password was ever used on a live system, rotate it immediately.

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for detailed deployment instructions.

### Quick Docker Deployment

```bash
# Setup environment
cd backend
cp env.example .env
# Edit .env with production values

# Deploy
cd ..
./deploy.sh production
```

## Project Structure

```
billing-software/
├── backend/
│   ├── src/
│   │   ├── models/          # MongoDB models
│   │   ├── routes/          # API routes
│   │   ├── middleware/     # Auth middleware
│   │   └── utils/           # Utility functions
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── pages/           # React pages
│   │   ├── components/      # React components
│   │   ├── hooks/           # Custom hooks
│   │   ├── api/             # API client
│   │   └── utils/           # Utility functions
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml        # Development
├── docker-compose.prod.yml  # Production
└── DEPLOYMENT.md            # Deployment guide
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/refresh` - Refresh access token
- `POST /api/auth/logout` - User logout

### Invoices
- `GET /api/invoices` - List all invoices
- `POST /api/invoices` - Create invoice
- `PUT /api/invoices/:id` - Update invoice
- `DELETE /api/invoices/:id` - Delete invoice

### Customers
- `GET /api/customers` - List customers
- `POST /api/customers` - Create customer
- `PUT /api/customers/:id` - Update customer
- `DELETE /api/customers/:id` - Delete customer

### Products
- `GET /api/products` - List products
- `POST /api/products` - Create product
- `PUT /api/products/:id` - Update product
- `DELETE /api/products/:id` - Delete product

### Expenses
- `GET /api/expenses` - List expenses
- `POST /api/expenses` - Create expense
- `PUT /api/expenses/:id` - Update expense
- `DELETE /api/expenses/:id` - Delete expense

### Reports
- `GET /api/reports/summary` - Get summary statistics
- `GET /api/reports/profit-loss` - Profit & Loss report

### Exports
- `GET /api/exports/:type?format=csv` - Export CSV
- `GET /api/exports/:type?format=pdf` - Export PDF

## Environment Variables

### Backend (.env)
```env
PORT=4000
MONGO_URI=mongodb://localhost:27017/billing
CLIENT_ORIGIN=http://localhost:5173
ACCESS_TOKEN_SECRET=your-secret-here
REFRESH_TOKEN_SECRET=your-refresh-secret-here
```

## Scripts

### Backend
- `npm run dev` - Start development server
- `npm start` - Start production server
- `npm run seed` - Seed admin user
- `npm run seed:accountant` - Seed accountant user
- `npm run reset` - Reset all data (use with caution!)

### Frontend
- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build

## Security Features

- JWT-based authentication with refresh tokens
- Password hashing with bcrypt
- Rate limiting on API endpoints
- Input validation with Joi
- CORS protection
- Helmet security headers
- Role-based access control (RBAC)

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is proprietary software for KAM SEA FOODS.

## Support

For issues or questions, please contact the development team.

---

**Built with ❤️ for KAM SEA FOODS**

