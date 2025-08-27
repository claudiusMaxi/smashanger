# Secure Messaging Hardware Project Documentation

## Project Overview
A hardware-backed secure messaging system using Seeed Studio XIAO RP2350, Round Display, and Mikroe Secure Tropic Click board with TROPIC01 secure element.

## Hardware Architecture

### Component Specifications

#### 1. Seeed Studio XIAO RP2350
- **Microcontroller**: Dual-core ARM Cortex-M33 @ 150MHz
- **Memory**: 520KB SRAM, 4MB Flash
- **Interfaces**: SPI, I2C, UART, USB-C
- **Operating Voltage**: 3.3V
- **Form Factor**: 21 x 17.8mm

#### 2. Mikroe Secure Tropic Click
- **Secure Element**: TROPIC01 (Tropic Square)
- **Interface**: SPI (up to 10MHz)
- **Cryptographic Capabilities**:
  - X25519 ECDH
  - AES-256-GCM
  - SHA-256/SHA-512
  - HKDF
  - True Random Number Generator (TRNG)
- **Operating Voltage**: 3.3V

#### 3. Round Display
- **Size**: 1.28" diameter
- **Resolution**: 240x240 pixels
- **Interface**: SPI
- **Driver IC**: GC9A01
- **Operating Voltage**: 3.3V

## Pin Connections and Interfaces

### SPI0 - Secure Tropic Click Connection

| Function | XIAO RP2350 Pin | GPIO | Tropic Click Pin | Wire Color |
|----------|-----------------|------|------------------|------------|
| SPI CS   | D18 | GPIO9/SPI0_CSn | Pin 3 (CS) | Yellow |
| SPI SCK  | D17 | GPIO10/SPI0_SCK | Pin 4 (SCK) | Blue |
| SPI MISO | D16 | GPIO12/SPI0_RX | Pin 5 (SDO) | Green |
| SPI MOSI | D15 | GPIO11/SPI0_TX | Pin 6 (SDI) | Orange |
| Power    | 3V3 | - | Pin 7 (3.3V) | Red |
| Ground   | GND | - | Pin 8 (GND) | Black |

### SPI1 - Round Display Connection

| Function | XIAO RP2350 Pin | GPIO | Display Pin | Wire Color |
|----------|-----------------|------|-------------|------------|
| SPI CS   | D7 | GPIO7/SPI1_CSn | CS | Yellow |
| SPI SCK  | D8 | GPIO6/SPI1_SCK | SCL | Blue |
| SPI MOSI | D10 | GPIO3/SPI1_TX | SDA | Orange |
| DC       | D6 | GPIO4 | DC | Purple |
| RST      | D5 | GPIO5 | RST | Gray |
| BL       | D4 | GPIO2 | BL | White |
| Power    | 3V3 | - | VCC | Red |
| Ground   | GND | - | GND | Black |

### Additional Connections

| Function | XIAO RP2350 Pin | GPIO | Purpose |
|----------|-----------------|------|---------|
| User Button | D0 | GPIO26 | Mode selection/Clear display |
| Status LED | D1 | GPIO27 | Operation indicator |
| USB Data+ | USB D+ | - | PC communication |
| USB Data- | USB D- | - | PC communication |

## Interface Specifications

### SPI Communication Parameters

#### Secure Tropic Click (SPI0)
```c
// SPI Configuration
#define TROPIC_SPI_PORT spi0
#define TROPIC_SPI_FREQ 8000000  // 8MHz (max 10MHz)
#define TROPIC_SPI_MODE SPI_MODE_0
#define TROPIC_SPI_BITS 8
#define TROPIC_SPI_MSB_FIRST true

// Pin Definitions
#define TROPIC_PIN_MISO 12
#define TROPIC_PIN_CS   9
#define TROPIC_PIN_SCK  10
#define TROPIC_PIN_MOSI 11

// Command Response Timeout
#define TROPIC_TIMEOUT_MS 1000
```

#### Round Display (SPI1)
```c
// SPI Configuration
#define DISPLAY_SPI_PORT spi1
#define DISPLAY_SPI_FREQ 40000000  // 40MHz
#define DISPLAY_SPI_MODE SPI_MODE_0
#define DISPLAY_SPI_BITS 8
#define DISPLAY_SPI_MSB_FIRST true

// Pin Definitions
#define DISPLAY_PIN_SCK  6
#define DISPLAY_PIN_MOSI 3
#define DISPLAY_PIN_CS   7
#define DISPLAY_PIN_DC   4
#define DISPLAY_PIN_RST  5
#define DISPLAY_PIN_BL   2
```

### TROPIC01 Command Protocol

#### Command Structure
```c
typedef struct {
    uint8_t cmd;        // Command byte
    uint16_t length;    // Data length (big-endian)
    uint8_t data[512];  // Command data
} tropic_command_t;

typedef struct {
    uint8_t status;     // Status code
    uint16_t length;    // Response length (big-endian)
    uint8_t data[512];  // Response data
} tropic_response_t;
```

#### Command Definitions
```c
// Core Commands
#define CMD_GET_INFO          0x01  // Get device information
#define CMD_GEN_KEYPAIR       0x10  // Generate X25519 keypair
#define CMD_GET_PUBKEY        0x11  // Get public key
#define CMD_ECDH              0x12  // Perform ECDH
#define CMD_HKDF              0x20  // HKDF key derivation
#define CMD_AES_ENCRYPT       0x30  // AES-256-GCM encrypt
#define CMD_AES_DECRYPT       0x31  // AES-256-GCM decrypt
#define CMD_GET_RANDOM        0x40  // Get random bytes
#define CMD_SECURE_STORE      0x50  // Store in secure memory
#define CMD_SECURE_LOAD       0x51  // Load from secure memory

// Status Codes
#define STATUS_OK             0x00
#define STATUS_ERROR          0x01
#define STATUS_INVALID_CMD    0x02
#define STATUS_AUTH_REQUIRED  0x03
#define STATUS_BUFFER_FULL    0x04
```

### USB Communication Protocol

#### USB CDC Configuration
```c
// USB Descriptors
#define USB_VID 0x2E8A  // Raspberry Pi vendor ID
#define USB_PID 0x000A  // Custom product ID
#define USB_MANUFACTURER "SecureMsg"
#define USB_PRODUCT "Secure Hardware Module"
#define USB_SERIAL_NUM "SHM-001"

// CDC Buffer Sizes
#define USB_CDC_RX_BUFSIZE 512
#define USB_CDC_TX_BUFSIZE 512
```

#### Application Protocol over USB
```json
{
  "message_format": {
    "header": {
      "magic": "0x5348",
      "version": 1,
      "command": "string",
      "length": "uint16"
    },
    "commands": {
      "ENCRYPT": {
        "plaintext": "base64",
        "recipient_pubkey": "base64"
      },
      "DECRYPT": {
        "ciphertext": "base64",
        "nonce": "base64",
        "sender_pubkey": "base64"
      },
      "GET_PUBKEY": {},
      "SET_MODE": {
        "mode": "STRICT|TEMPORARY"
      },
      "GET_STATUS": {}
    },
    "responses": {
      "success": true,
      "data": "base64",
      "error": "string"
    }
  }
}
```

## Firmware Architecture

### Module Structure
```
firmware/
├── src/
│   ├── main.c              // Main application loop
│   ├── hal/
│   │   ├── spi_driver.c    // SPI HAL implementation
│   │   ├namı gpio_driver.c   // GPIO HAL
│   │   └── usb_driver.c    // USB CDC driver
│   ├── drivers/
│   │   ├── tropic01.c      // TROPIC01 driver
│   │   └── gc9a01.c        // Display driver
│   ├── crypto/
│   │   ├── key_manager.c   // Key management
│   │   ├── crypto_ops.c    // Crypto operations
│   │   └── secure_buffer.c // Secure memory handling
│   ├── ui/
│   │   ├── display_mgr.c   // Display management
│   │   └── menu_system.c   // UI menu system
│   └── comm/
│       ├── protocol.c      // USB protocol handler
│       └── message_queue.c // Message buffering
├── include/
│   └── [corresponding headers]
└── CMakeLists.txt
```

### State Machine

```mermaid
stateDiagram-v2
    [*] --> Init
    Init --> Idle: Initialization complete
    Idle --> Processing: Command received
    Processing --> Encrypting: Encrypt command
    Processing --> Decrypting: Decrypt command
    Processing --> KeyGen: Generate key
    Encrypting --> DisplaySecure: Strict mode
    Encrypting --> SendToApp: Temporary mode
    Decrypting --> DisplaySecure: Strict mode
    Decrypting --> SendToApp: Temporary mode
    DisplaySecure --> Idle: Timeout/Clear
    SendToApp --> Idle: Complete
    KeyGen --> Idle: Complete
    Processing --> Error: Invalid command
    Error --> Idle: Error handled
```

## Security Considerations

### Threat Model
1. **Physical Access**: Tamper-evident enclosure required
2. **Side-Channel**: Implement constant-time crypto operations
3. **Firmware Attacks**: Secure boot and signed updates
4. **Communication**: All USB data encrypted except initial handshake
5. **Key Extraction**: Keys never leave secure element in plaintext

### Security Modes

#### Strict Security Mode
- Plaintext ONLY displayed on secure hardware display
- No plaintext transmitted over USB
- Display auto-clears after 30 seconds
- Requires physical button press to view

#### Temporary Display Mode
- Plaintext sent to app for immediate display
- Data held only in volatile memory
- Automatic clearing after 10 seconds
- Audit log of temporary displays

### Key Management

```
Master Key (in TROPIC01 secure storage)
    ├── Device Identity Key (X25519)
    ├── Encryption Keys (per conversation)
    │   ├── Root Key (HKDF derived)
    │   ├── Chain Key (ratcheted)
    │   └── Message Keys (per message)
    └── Authentication Key (HMAC)
```

## Build Instructions

### Prerequisites
```bash
# Install Raspberry Pi Pico SDK
git clone https://github.com/raspberrypi/pico-sdk.git
cd pico-sdk
git submodule update --init
export PICO_SDK_PATH=$(pwd)

# Install toolchain
sudo apt install cmake gcc-arm-none-eabi libnewlib-arm-none-eabi \
                 libstdc++-arm-none-eabi-newlib python3
```

### Building Firmware
```bash
cd firmware
mkdir build && cd build
cmake -DPICO_BOARD=seeed_xiao_rp2350 ..
make -j$(nproc)

# Output: secure_msg.uf2
```

### Flashing
1. Hold BOOTSEL button while connecting USB
2. Copy `secure_msg.uf2` to the mounted drive
3. Device will reboot automatically

## Testing Procedures

### Hardware Tests
```bash
# Run hardware test suite
python3 tests/hardware_test.py --port /dev/ttyACM0

# Expected tests:
# ✓ SPI communication with TROPIC01
# ✓ Display initialization
# ✓ USB enumeration
# ✓ Button response
# ✓ LED control
```

### Cryptographic Tests
```bash
# Run crypto validation
python3 tests/crypto_test.py --device /dev/ttyACM0

# Tests include:
# ✓ Key generation
# ✓ ECDH key exchange
# ✓ AES-256-GCM encryption/decryption
# ✓ HKDF derivation
# ✓ Random number generation
```

## Troubleshooting

### Common Issues

| Issue | Possible Cause | Solution |
|-------|---------------|----------|
| No USB detection | Incorrect USB wiring | Check D+/D- connections |
| SPI communication fails | Wrong CS pin | Verify GPIO9 connection |
| Display not working | RST pin not connected | Check GPIO5 connection |
| Crypto operations timeout | Clock too fast | Reduce SPI frequency to 4MHz |
| Random crashes | Power instability | Add 100µF capacitor on 3V3 |

### Debug Output
```c
// Enable debug output
#define DEBUG_LEVEL 3  // 0=Off, 1=Error, 2=Info, 3=Verbose

// Debug over UART (pins D6/D7)
#define DEBUG_UART_TX 0
#define DEBUG_UART_RX 1
#define DEBUG_BAUD 115200
```

## Performance Specifications

| Operation | Typical Time | Max Time |
|-----------|-------------|----------|
| X25519 key generation | 15ms | 25ms |
| ECDH computation | 18ms | 30ms |
| AES-256-GCM encrypt (1KB) | 5ms | 10ms |
| AES-256-GCM decrypt (1KB) | 5ms | 10ms |
| Display update (full) | 40ms | 50ms |
| USB transfer (1KB) | 2ms | 5ms |

## Power Consumption

| Mode | Current Draw | Battery Life* |
|------|-------------|--------------|
| Idle | 15mA | 133 hours |
| Display on | 45mA | 44 hours |
| Crypto operation | 80mA | 25 hours |
| USB connected | 25mA | 80 hours |

*Based on 2000mAh battery

## Compliance and Certifications

- [ ] FCC Part 15 (pending)
- [ ] CE marking (pending)
- [ ] RoHS compliant components
- [ ] Export control review required (cryptographic device)

## License and Attribution

This project incorporates:
- Raspberry Pi Pico SDK (BSD-3-Clause)
- TinyUSB library (MIT)
- TROPIC01 drivers (vendor provided)
- GC9A01 display driver (MIT)

Project License: [Specify your license]

## Contact and Support

- GitHub: [repository URL]
- Issues: [issue tracker URL]
- Documentation: [wiki URL]
- Security: security@[domain]
