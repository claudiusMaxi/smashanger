#!/bin/bash
# Build script for Smashanger firmware

set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}🔨 Building Smashanger firmware...${NC}"

# Check if PICO_SDK_PATH is set
if [ -z "$PICO_SDK_PATH" ]; then
    echo -e "${RED}❌ PICO_SDK_PATH not set${NC}"
    echo -e "${YELLOW}Run: export PICO_SDK_PATH=/path/to/pico-sdk${NC}"
    exit 1
fi

# Navigate to firmware directory
cd firmware

# Create build directory if it doesn't exist
mkdir -p build
cd build

# Default build type
BUILD_TYPE=${1:-Release}

echo -e "${YELLOW}Build type: $BUILD_TYPE${NC}"

# Configure with CMake
echo -e "${YELLOW}⚙️  Configuring CMake...${NC}"
cmake -DCMAKE_BUILD_TYPE=$BUILD_TYPE -DPICO_BOARD=seeed_xiao_rp2350 ..

# Build
echo -e "${YELLOW}🏗️  Building firmware...${NC}"
make -j$(nproc)

# Check if build was successful
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Firmware build successful!${NC}"
    echo -e "${BLUE}📄 Generated files:${NC}"
    ls -la *.uf2 *.elf *.bin 2>/dev/null || echo "No output files found"
    
    # Copy UF2 to output directory
    mkdir -p ../../output
    cp *.uf2 ../../output/ 2>/dev/null || true
    
    echo -e "${GREEN}🎉 Firmware ready for flashing!${NC}"
    echo -e "${BLUE}💡 To flash:${NC}"
    echo -e "   1. Hold BOOTSEL button while connecting USB"
    echo -e "   2. Copy smashanger.uf2 to the mounted drive"
    echo -e "   3. Device will reboot automatically"
else
    echo -e "${RED}❌ Build failed${NC}"
    exit 1
fi