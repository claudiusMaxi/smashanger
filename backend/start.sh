#!/bin/bash

# Smashanger Backend Startup Script

set -e  # Exit on any error

echo "🚀 Starting Smashanger Backend Server"
echo "===================================="

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Error: Node.js is not installed"
    echo "Please install Node.js 18+ and try again"
    exit 1
fi

# Check Node.js version
NODE_VERSION=$(node --version | sed 's/v//')
REQUIRED_VERSION="18.0.0"

if [ "$(printf '%s\n' "$REQUIRED_VERSION" "$NODE_VERSION" | sort -V | head -n1)" != "$REQUIRED_VERSION" ]; then
    echo "❌ Error: Node.js version $NODE_VERSION is too old"
    echo "Please upgrade to Node.js 18+ and try again"
    exit 1
fi

echo "✅ Node.js version: $NODE_VERSION"

# Check if package.json exists
if [ ! -f "package.json" ]; then
    echo "❌ Error: package.json not found"
    echo "Make sure you're running this script from the backend directory"
    exit 1
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
    if [ $? -ne 0 ]; then
        echo "❌ Failed to install dependencies"
        exit 1
    fi
    echo "✅ Dependencies installed"
else
    echo "✅ Dependencies already installed"
fi

# Create logs directory
mkdir -p logs

# Set environment variables if not already set
export NODE_ENV=${NODE_ENV:-development}
export PORT=${PORT:-8081}
export HOST=${HOST:-localhost}
export LOG_LEVEL=${LOG_LEVEL:-info}
export MOCK_HARDWARE=${MOCK_HARDWARE:-true}

echo ""
echo "🔧 Configuration:"
echo "   Node Environment: $NODE_ENV"
echo "   Server Port: $PORT"
echo "   Server Host: $HOST"
echo "   Log Level: $LOG_LEVEL"
echo "   Mock Hardware: $MOCK_HARDWARE"
echo ""

# Check if hardware port exists (if not using mock)
if [ "$MOCK_HARDWARE" != "true" ]; then
    HARDWARE_PORT=${HARDWARE_PORT:-/dev/ttyACM0}
    if [ ! -e "$HARDWARE_PORT" ]; then
        echo "⚠️  Warning: Hardware port $HARDWARE_PORT not found"
        echo "   Switching to mock hardware mode for now"
        export MOCK_HARDWARE=true
    else
        echo "✅ Hardware port found: $HARDWARE_PORT"
    fi
fi

echo "🎬 Starting server..."
echo ""

# Start the server
if [ "$NODE_ENV" = "development" ]; then
    # Use nodemon for development if available
    if command -v nodemon &> /dev/null; then
        exec nodemon server.js
    else
        exec node server.js
    fi
else
    exec node server.js
fi