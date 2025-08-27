#!/bin/bash
# Setup script for Smashanger development environment

set -e

echo "🔧 Setting up Smashanger development environment..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if running on supported OS
if [[ "$OSTYPE" == "linux-gnu"* ]]; then
    OS="linux"
elif [[ "$OSTYPE" == "darwin"* ]]; then
    OS="macos"
else
    echo -e "${RED}❌ Unsupported OS: $OSTYPE${NC}"
    exit 1
fi

echo -e "${BLUE}📋 Detected OS: $OS${NC}"

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to install packages based on OS
install_package() {
    local package=$1
    if [[ "$OS" == "linux" ]]; then
        if command_exists apt; then
            sudo apt update && sudo apt install -y "$package"
        elif command_exists pacman; then
            sudo pacman -S --noconfirm "$package"
        elif command_exists dnf; then
            sudo dnf install -y "$package"
        else
            echo -e "${RED}❌ Package manager not found${NC}"
            exit 1
        fi
    elif [[ "$OS" == "macos" ]]; then
        if command_exists brew; then
            brew install "$package"
        else
            echo -e "${RED}❌ Homebrew not found. Please install: https://brew.sh${NC}"
            exit 1
        fi
    fi
}

echo -e "${YELLOW}1. Checking system dependencies...${NC}"

# Check for required tools
REQUIRED_TOOLS=("git" "cmake" "python3" "node" "npm")
MISSING_TOOLS=()

for tool in "${REQUIRED_TOOLS[@]}"; do
    if command_exists "$tool"; then
        echo -e "${GREEN}✅ $tool found${NC}"
    else
        echo -e "${RED}❌ $tool not found${NC}"
        MISSING_TOOLS+=("$tool")
    fi
done

# Install missing tools
if [ ${#MISSING_TOOLS[@]} -ne 0 ]; then
    echo -e "${YELLOW}Installing missing tools: ${MISSING_TOOLS[*]}${NC}"
    for tool in "${MISSING_TOOLS[@]}"; do
        install_package "$tool"
    done
fi

echo -e "${YELLOW}2. Setting up ARM toolchain...${NC}"

if [[ "$OS" == "linux" ]]; then
    if ! command_exists arm-none-eabi-gcc; then
        echo -e "${BLUE}Installing ARM toolchain...${NC}"
        install_package "gcc-arm-none-eabi"
        install_package "libnewlib-arm-none-eabi"
        install_package "libstdc++-arm-none-eabi-newlib"
    else
        echo -e "${GREEN}✅ ARM toolchain found${NC}"
    fi
elif [[ "$OS" == "macos" ]]; then
    if ! command_exists arm-none-eabi-gcc; then
        echo -e "${BLUE}Installing ARM toolchain...${NC}"
        brew tap ArmMbed/homebrew-formulae
        brew install arm-none-eabi-gcc
    else
        echo -e "${GREEN}✅ ARM toolchain found${NC}"
    fi
fi

echo -e "${YELLOW}3. Setting up Pico SDK...${NC}"

if [ ! -d "pico-sdk" ]; then
    echo -e "${BLUE}Cloning Pico SDK...${NC}"
    git clone https://github.com/raspberrypi/pico-sdk.git
    cd pico-sdk
    git submodule update --init
    cd ..
    echo -e "${GREEN}✅ Pico SDK downloaded${NC}"
else
    echo -e "${GREEN}✅ Pico SDK already exists${NC}"
fi

# Set PICO_SDK_PATH
export PICO_SDK_PATH="$(pwd)/pico-sdk"
echo "export PICO_SDK_PATH=\"$(pwd)/pico-sdk\"" >> ~/.bashrc

echo -e "${YELLOW}4. Installing Rust and Tauri CLI...${NC}"

if ! command_exists rustc; then
    echo -e "${BLUE}Installing Rust...${NC}"
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
    source ~/.cargo/env
else
    echo -e "${GREEN}✅ Rust found${NC}"
fi

if ! command_exists cargo-tauri; then
    echo -e "${BLUE}Installing Tauri CLI...${NC}"
    cargo install tauri-cli
else
    echo -e "${GREEN}✅ Tauri CLI found${NC}"
fi

echo -e "${YELLOW}5. Installing Node.js dependencies...${NC}"

cd app
if [ ! -d "node_modules" ]; then
    echo -e "${BLUE}Installing npm dependencies...${NC}"
    npm install
else
    echo -e "${GREEN}✅ Node modules already installed${NC}"
fi
cd ..

echo -e "${YELLOW}6. Setting up development tools...${NC}"

# Install additional Python tools for testing
if ! command_exists pyserial; then
    pip3 install pyserial pytest
fi

# Create build directories
mkdir -p firmware/build
mkdir -p app/dist
mkdir -p logs

echo -e "${GREEN}🎉 Setup complete!${NC}"
echo -e "${BLUE}📝 Next steps:${NC}"
echo -e "   1. Run ${YELLOW}'source ~/.bashrc'${NC} to load environment variables"
echo -e "   2. Build firmware: ${YELLOW}'./scripts/build-firmware.sh'${NC}"
echo -e "   3. Start development: ${YELLOW}'./scripts/dev.sh'${NC}"
echo -e "   4. Run tests: ${YELLOW}'./scripts/test.sh'${NC}"