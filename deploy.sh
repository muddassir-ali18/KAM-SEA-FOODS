#!/bin/bash

# Quick Deployment Script for KAM SEA FOODS Billing Software
# Usage: ./deploy.sh [production|development]

set -e

ENV=${1:-production}

echo "🚀 Starting deployment for $ENV environment..."

# Check if .env exists
if [ ! -f "backend/.env" ]; then
    echo "❌ Error: backend/.env file not found!"
    echo "📝 Please copy backend/env.example to backend/.env and configure it."
    exit 1
fi

# Build frontend
echo "📦 Building frontend..."
cd frontend
npm install
npm run build
cd ..

# Deploy based on environment
if [ "$ENV" = "production" ]; then
    echo "🏭 Deploying to production..."
    
    # Check if Docker is available
    if command -v docker &> /dev/null && command -v docker-compose &> /dev/null; then
        echo "🐳 Using Docker Compose..."
        docker-compose -f docker-compose.prod.yml up -d --build
        
        echo "⏳ Waiting for services to start..."
        sleep 10
        
        echo "🌱 Seeding admin user..."
        docker-compose -f docker-compose.prod.yml exec -T api npm run seed || echo "⚠️  Seed may have failed or admin already exists"
        
        echo "✅ Deployment complete!"
        echo "📊 Check logs: docker-compose -f docker-compose.prod.yml logs -f"
    else
        echo "⚠️  Docker not found. Please deploy manually or install Docker."
        echo "📖 See DEPLOYMENT.md for manual deployment instructions."
    fi
else
    echo "🔧 Development deployment..."
    docker-compose up -d --build
fi

echo "✨ Done!"

