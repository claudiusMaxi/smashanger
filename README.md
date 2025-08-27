# Smashanger - Hardware-Backed Secure Messaging

A secure messaging system using the Seeed Studio XIAO RP2350 with TROPIC01 secure element and round display for hardware-backed encryption.

## 🚀 Quick Start

```bash
# Setup development environment
make setup

# Build firmware and app
make build

# Start development server
make dev

# Run tests
make test
```

## 🏗️ Architecture

### Hardware Components
- **Seeed Studio XIAO RP2350** - Dual-core ARM Cortex-M33 @ 150MHz
- **Mikroe Secure Tropic Click** - TROPIC01 secure element with X25519/AES-256-GCM
- **Round Display (GC9A01)** - 1.28" 240x240 pixel display

### Software Stack
- **Firmware**: C/C++ with Pico SDK
- **Desktop App**: Tauri (Rust) + React (TypeScript)
- **Database**: SQLCipher for encrypted local storage
- **Networking**: WebSocket relay server

## 📁 Project Structure

```
smashanger/
├── firmware/           # RP2350 firmware (C/C++)
│   ├── src/
│   │   ├── hal/        # Hardware abstraction layer
│   │   ├── drivers/    # Hardware drivers (TROPIC01, GC9A01)
│   │   ├── crypto/     # Cryptographic operations
│   │   ├── ui/         # Display and menu system
│   │   └── comm/       # USB communication protocol
│   ├── include/        # Header files
│   └── tests/          # Hardware tests
├── app/                # Desktop application
│   ├── src/            # React frontend
│   └── src-tauri/      # Rust backend
├── docs/               # Documentation
├── tests/              # Integration tests
└── scripts/            # Build and utility scripts
```

## 🛠️ Development

### Prerequisites
- ARM GCC toolchain
- CMake
- Rust + Cargo
- Node.js + npm
- Python 3 (for testing)

### Building

```bash
# Build firmware
make build-fw

# Build desktop app
make build-app

# Build everything
make build
```

### Testing

```bash
# Run all tests
make test

# Test specific components
make test-fw        # Firmware tests
make test-app       # App tests
make test-integration # Integration tests
```

### Development Server

```bash
# Start development server with hot reload
make dev
```

## 🔐 Security Features

### Hardware Security
- **Secure Element**: TROPIC01 for key generation and crypto operations
- **Hardware Display**: Plaintext only shown on secure hardware display
- **Secure Boot**: Firmware integrity verification
- **Side-Channel Protection**: Constant-time crypto operations

### Security Modes

#### Strict Security Mode
- Plaintext **only** displayed on hardware device
- No plaintext transmitted over USB
- Display auto-clears after 30 seconds
- Requires physical button press to view

#### Temporary Display Mode  
- Plaintext sent to app for immediate display
- Data held only in volatile memory
- Automatic clearing after 10 seconds
- Audit log of temporary displays

### Cryptographic Operations
- **X25519 ECDH** - Key exchange
- **AES-256-GCM** - Message encryption
- **HKDF** - Key derivation
- **SHA-256/SHA-512** - Hashing
- **TRNG** - True random number generation

## 🔌 Hardware Setup

### Pin Connections

#### TROPIC01 (SPI0)
| Function | XIAO Pin | GPIO | Tropic Pin |
|----------|----------|------|------------|
| CS       | D18      | 9    | 3          |
| SCK      | D17      | 10   | 4          |
| MISO     | D16      | 12   | 5          |
| MOSI     | D15      | 11   | 6          |

#### Display (SPI1)
| Function | XIAO Pin | GPIO | Display Pin |
|----------|----------|------|-------------|
| CS       | D7       | 7    | CS          |
| SCK      | D8       | 6    | SCL         |
| MOSI     | D10      | 3    | SDA         |
| DC       | D6       | 4    | DC          |
| RST      | D5       | 5    | RST         |
| BL       | D4       | 2    | BL          |

### Flashing Firmware

```bash
# Build firmware
make build-fw

# Flash instructions
make flash
```

1. Hold BOOTSEL button while connecting USB
2. Copy `output/smashanger.uf2` to mounted drive  
3. Device reboots automatically

## 📡 Network Protocol

### WebSocket Relay
- **Authentication**: X25519 public key + signature
- **Message Format**: JSON with base64 encrypted payload
- **Delivery Confirmation**: Message acknowledgments
- **Connection Recovery**: Automatic reconnection

### Message Flow
1. Client generates ephemeral keypair
2. Performs ECDH with recipient's public key
3. Encrypts message with AES-256-GCM
4. Sends via WebSocket relay to recipient
5. Recipient decrypts and displays per security mode

## 🧪 Testing

### Hardware Tests
```bash
# Test hardware communication
python3 tests/hardware/test_communication.py --port /dev/ttyACM0

# Test cryptographic operations  
python3 tests/hardware/test_crypto.py --device /dev/ttyACM0
```

### Integration Tests
```bash
# End-to-end message flow
python3 tests/integration/test_messaging.py

# Security mode validation
python3 tests/integration/test_security_modes.py
```

## 📊 Performance

| Operation | Typical Time | Max Time |
|-----------|-------------|----------|
| X25519 key generation | 15ms | 25ms |
| ECDH computation | 18ms | 30ms |
| AES-256-GCM encrypt (1KB) | 5ms | 10ms |
| AES-256-GCM decrypt (1KB) | 5ms | 10ms |
| Display update (full) | 40ms | 50ms |
| USB transfer (1KB) | 2ms | 5ms |

## 🔧 Troubleshooting

### Common Issues

| Issue | Cause | Solution |
|-------|-------|---------|
| No USB detection | Incorrect wiring | Check D+/D- connections |
| SPI timeout | Wrong CS pin | Verify GPIO9 connection |
| Display blank | RST not connected | Check GPIO5 connection |
| Crypto timeout | Clock too fast | Reduce SPI to 4MHz |

### Debug Output
Enable debug output by building with:
```bash
make build-fw-debug
```

Monitor serial output:
```bash
make monitor
```

## 📚 Documentation

- [Hardware Documentation](HARDWARE_DOCUMENTAION.md)
- [Software Documentation](SOFTWARE_DOCUMENTATION.md)
- [API Reference](docs/api/)
- [Security Architecture](docs/security/)

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/new-feature`)
3. Commit changes (`git commit -am 'Add new feature'`)
4. Push to branch (`git push origin feature/new-feature`)
5. Create Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🛡️ Security

For security-related issues, please email: security@smashanger.dev

## 🙏 Acknowledgments

- Raspberry Pi Foundation for Pico SDK
- Tropic Square for TROPIC01 secure element  
- Tauri team for cross-platform framework
- React team for UI framework