#!/bin/bash
# Test script for Smashanger

set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}🧪 Running Smashanger tests...${NC}"

# Parse command line arguments
TEST_TYPE=${1:-all}

run_firmware_tests() {
    echo -e "${YELLOW}🔧 Running firmware tests...${NC}"
    
    if [ ! -d "firmware/build" ]; then
        echo -e "${YELLOW}Building firmware first...${NC}"
        ./scripts/build-firmware.sh Debug
    fi
    
    cd firmware/build
    
    if [ -f "smashanger_test.uf2" ]; then
        echo -e "${GREEN}✅ Firmware test build successful${NC}"
        # Note: Actual hardware testing requires the device to be connected
        echo -e "${BLUE}💡 To run hardware tests:${NC}"
        echo -e "   1. Flash smashanger_test.uf2 to the device"
        echo -e "   2. Connect serial monitor"
        echo -e "   3. Check test output"
    else
        echo -e "${RED}❌ Firmware test build failed${NC}"
        return 1
    fi
    
    cd ../..
}

run_app_tests() {
    echo -e "${YELLOW}⚛️  Running React/TypeScript tests...${NC}"
    
    cd app
    
    # Type checking
    echo -e "${BLUE}🔍 Running type checks...${NC}"
    npm run type-check
    
    # Linting
    echo -e "${BLUE}🧹 Running linter...${NC}"
    npm run lint
    
    # Unit tests (when we have them)
    if [ -f "package.json" ] && grep -q '"test"' package.json; then
        echo -e "${BLUE}🧪 Running unit tests...${NC}"
        npm test
    fi
    
    cd ..
}

run_integration_tests() {
    echo -e "${YELLOW}🔗 Running integration tests...${NC}"
    
    if [ -f "tests/integration/test_hardware.py" ]; then
        echo -e "${BLUE}🔌 Running hardware integration tests...${NC}"
        python3 tests/integration/test_hardware.py
    fi
    
    if [ -f "tests/integration/test_crypto.py" ]; then
        echo -e "${BLUE}🔐 Running crypto integration tests...${NC}"
        python3 tests/integration/test_crypto.py
    fi
}

# Main test execution
case $TEST_TYPE in
    "firmware")
        run_firmware_tests
        ;;
    "app")
        run_app_tests
        ;;
    "integration")
        run_integration_tests
        ;;
    "all")
        run_firmware_tests
        run_app_tests
        run_integration_tests
        ;;
    *)
        echo -e "${RED}❌ Unknown test type: $TEST_TYPE${NC}"
        echo -e "${BLUE}Usage: $0 [firmware|app|integration|all]${NC}"
        exit 1
        ;;
esac

echo -e "${GREEN}🎉 All tests completed!${NC}"