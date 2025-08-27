#!/bin/bash
# Development server script for Smashanger

set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}🚀 Starting Smashanger development server...${NC}"

# Function to cleanup on exit
cleanup() {
    echo -e "\n${YELLOW}🛑 Stopping development server...${NC}"
    # Kill all background processes
    jobs -p | xargs -r kill
    exit
}

# Trap cleanup function on script exit
trap cleanup SIGINT SIGTERM EXIT

# Check if we're in the right directory
if [ ! -f "app/package.json" ]; then
    echo -e "${RED}❌ Run this script from the project root directory${NC}"
    exit 1
fi

# Navigate to app directory
cd app

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}📦 Installing dependencies...${NC}"
    npm install
fi

# Start Tauri development server
echo -e "${GREEN}🎯 Starting Tauri dev server...${NC}"
npm run tauri:dev