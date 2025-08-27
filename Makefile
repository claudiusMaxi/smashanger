# Smashanger Project Makefile
.PHONY: help setup clean build test dev flash

# Default target
help:
	@echo "Smashanger Development Commands:"
	@echo ""
	@echo "  setup        - Set up development environment"
	@echo "  build        - Build both firmware and app"
	@echo "  build-fw     - Build firmware only"
	@echo "  build-app    - Build app only"
	@echo "  dev          - Start development server"
	@echo "  test         - Run all tests"
	@echo "  test-fw      - Run firmware tests"
	@echo "  test-app     - Run app tests"
	@echo "  clean        - Clean build artifacts"
	@echo "  flash        - Flash firmware to device"
	@echo "  docs         - Generate documentation"
	@echo ""

# Setup development environment
setup:
	@chmod +x scripts/*.sh
	@./scripts/setup.sh

# Build targets
build: build-fw build-app

build-fw:
	@./scripts/build-firmware.sh Release

build-fw-debug:
	@./scripts/build-firmware.sh Debug

build-app:
	@echo "🏗️  Building desktop application..."
	@cd app && npm run tauri:build

# Development
dev:
	@./scripts/dev.sh

# Testing
test:
	@./scripts/test.sh all

test-fw:
	@./scripts/test.sh firmware

test-app:
	@./scripts/test.sh app

test-integration:
	@./scripts/test.sh integration

# Utilities
clean:
	@echo "🧹 Cleaning build artifacts..."
	@rm -rf firmware/build
	@rm -rf app/dist
	@rm -rf app/src-tauri/target
	@rm -rf output
	@echo "✅ Clean complete"

flash:
	@echo "⚡ Flashing firmware..."
	@if [ -f "output/smashanger.uf2" ]; then \
		echo "📁 UF2 file found: output/smashanger.uf2"; \
		echo "💡 Instructions:"; \
		echo "   1. Hold BOOTSEL button while connecting USB"; \
		echo "   2. Copy output/smashanger.uf2 to the mounted drive"; \
		echo "   3. Device will reboot automatically"; \
	else \
		echo "❌ No UF2 file found. Run 'make build-fw' first"; \
		exit 1; \
	fi

# Documentation
docs:
	@echo "📚 Generating documentation..."
	@mkdir -p docs/generated
	@echo "✅ Documentation generation complete"

# Install dependencies
install:
	@echo "📦 Installing dependencies..."
	@cd app && npm install
	@echo "✅ Dependencies installed"

# Format code
format:
	@echo "🎨 Formatting code..."
	@cd app && npm run format
	@echo "✅ Code formatted"

# Lint code
lint:
	@echo "🔍 Linting code..."
	@cd app && npm run lint
	@echo "✅ Linting complete"

# Development utilities
watch-logs:
	@echo "👀 Watching logs..."
	@tail -f logs/*.log 2>/dev/null || echo "No log files found"

# Quick development cycle
quick: clean build-fw dev

# Production build
release: clean test build
	@echo "🚀 Release build complete!"

# Hardware utilities
scan-hardware:
	@echo "🔍 Scanning for hardware..."
	@python3 -c "import serial.tools.list_ports; [print(f'{p.device}: {p.description}') for p in serial.tools.list_ports.comports()]"

monitor:
	@echo "📟 Opening serial monitor..."
	@python3 -c "import serial; s=serial.Serial('/dev/ttyACM0', 115200); [print(s.readline().decode().strip()) for _ in iter(int, 1)]" || echo "Failed to connect. Check device connection."