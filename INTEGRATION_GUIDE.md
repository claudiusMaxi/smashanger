# 🔗 Smashanger Integration Guide

Complete integration of smartphone app, device firmware, crypto operations, and interfaces.

## 🚀 Quick Start

### Prerequisites

- **Node.js 18+** (for backend server)
- **npm** (for dependency management)
- **ARM GCC Toolchain** (for firmware - already installed)
- **Hardware**: Seeed XIAO RP2350 + TROPIC01 + Round Display

### 1. Start Backend Server

```bash
cd backend
./start.sh
```

The backend will start on `http://localhost:8081` with:
- REST API endpoints
- WebSocket real-time communication
- Mock hardware mode (if no physical device)

### 2. Start Frontend App

```bash
cd app
npm install   # if not already done
npm run dev   # or npm start
```

The app will start on `http://localhost:5173` (Vite) or `http://localhost:3000` (Create React App)

### 3. Flash Firmware (Optional)

If you have the hardware device:

```bash
cd firmware/build
# Copy smashanger_test.uf2 to your device in BOOTSEL mode
```

## 🏗️ Architecture Overview

### Component Integration

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   React App     │◄──►│ Backend Server  │◄──►│    Hardware     │
│                 │    │                 │    │                 │
│ • UI Components │    │ • REST API      │    │ • RP2350 MCU    │
│ • WebSocket     │    │ • WebSocket     │    │ • TROPIC01 SE   │
│ • State Mgmt    │    │ • Hardware Comm │    │ • GC9A01 Display │
└─────────────────┘    └─────────────────┘    └─────────────────┘
        ↑                        ↑                        ↑
    Port 5173              Port 8081               /dev/ttyACM0
```

### Data Flow

1. **Frontend** → REST/WebSocket → **Backend**
2. **Backend** → USB CDC Protocol → **Hardware** 
3. **Hardware** → JSON Responses → **Backend**
4. **Backend** → WebSocket Events → **Frontend**

## 📡 API Integration

### Backend Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Server health check |
| GET | `/api/hardware/status` | Hardware connection status |
| GET | `/api/hardware/scan` | Scan for hardware devices |
| POST | `/api/hardware/command` | Send hardware command |
| POST | `/api/crypto/generate-keypair` | Generate X25519 keypair |
| POST | `/api/crypto/encrypt` | Encrypt message |
| POST | `/api/crypto/decrypt` | Decrypt message |
| POST | `/api/crypto/security-mode` | Set security mode |
| POST | `/api/messaging/send` | Send encrypted message |
| POST | `/api/messaging/decrypt` | Decrypt incoming message |
| GET | `/api/stats` | Server statistics |
| WS | `/ws` | WebSocket connection |

### Hardware Commands

| Command | Description | Response |
|---------|-------------|----------|
| `GET_INFO` | Device information | Device ID, firmware version, etc. |
| `GET_STATUS` | Current status | Connection, security mode, etc. |
| `GEN_KEY` | Generate keypair | Public key (hex) |
| `ENCRYPT` | Encrypt message | Encrypted data structure |
| `DECRYPT` | Decrypt message | Plaintext or hardware display |
| `SET_SECURITY_MODE` | Change security mode | Confirmation |
| `DISPLAY_MESSAGE` | Show on hardware display | Success/error |
| `CLEAR_DISPLAY` | Clear hardware display | Success/error |
| `GET_RANDOM` | Get secure random bytes | Random data (hex) |

## 🔐 Security Modes

### Strict Mode (Default)
- **Plaintext**: Only displayed on secure hardware
- **USB Transfer**: No plaintext over USB
- **Memory**: No plaintext in software memory
- **Auto-clear**: 30 seconds on hardware display

### Temporary Mode
- **Plaintext**: Briefly shown in app (10 seconds)
- **USB Transfer**: Encrypted plaintext over USB
- **Memory**: Auto-cleared after timeout
- **Audit**: All temporary displays logged

### Development Mode
- **Plaintext**: Full access for debugging
- **USB Transfer**: All data accessible
- **Memory**: Persistent until cleared
- **Warning**: Not for production use

## 🖥️ User Interface

### Hardware Status Component
- Real-time connection status
- Device information display
- Hardware controls (scan, generate key, etc.)
- WebSocket connection indicator

### Security Controls
- Radio buttons for security mode selection
- Visual indicators for active mode
- Mode descriptions and warnings

### Messaging Interface
- Recipient email input
- Public key management
- Message composition
- Encryption/decryption controls

### Activity Log
- Real-time operation logging
- Error messages and status updates
- Scrollable history
- Clear log functionality

## 🔧 Development

### Backend Development

```bash
cd backend
npm run dev  # Start with nodemon for auto-reload
```

Environment variables:
- `NODE_ENV=development` - Development mode
- `PORT=8081` - Server port
- `MOCK_HARDWARE=true` - Use hardware simulator
- `LOG_LEVEL=debug` - Verbose logging

### Frontend Development

```bash
cd app
npm run dev  # Start development server
```

Features:
- Hot reload for instant updates
- TypeScript support
- React hooks for hardware communication
- Component-based architecture

### Firmware Development

```bash
cd firmware/build
make -j4  # Build firmware
```

Features:
- Complete USB CDC protocol
- JSON command/response handling
- Hardware abstraction layer
- Security mode implementation

## 🧪 Testing

### Backend Testing

1. **Health Check**: `curl http://localhost:8081/health`
2. **Hardware Status**: `curl http://localhost:8081/api/hardware/status`
3. **Generate Key**: 
   ```bash
   curl -X POST http://localhost:8081/api/crypto/generate-keypair \
        -H "Content-Type: application/json"
   ```

### Frontend Testing

1. Open `http://localhost:5173` in browser
2. Check WebSocket connection (green indicator)
3. Click "Scan Hardware" - should show mock device
4. Try "Generate Keypair" - should show public key
5. Test message encryption/decryption

### Hardware Testing

1. Flash `smashanger_test.uf2` to device
2. Connect via USB (`/dev/ttyACM0`)
3. Set `MOCK_HARDWARE=false` in backend
4. Restart backend server
5. Test real hardware communication

## 📊 Monitoring

### Server Logs

```bash
tail -f backend/logs/smashanger.log
```

### WebSocket Events

Browser DevTools → Network → WS → Messages:
- `hardware_status` - Connection updates
- `device_info` - Hardware information
- `message_decrypted` - Decryption events
- `security_mode_changed` - Mode changes

### Hardware Communication

Serial monitor (if needed):
```bash
# Linux/macOS
cat /dev/ttyACM0

# Or use hardware simulator logs
cd scripts
python3 hardware-simulator.py --interactive
```

## 🔍 Troubleshooting

### Common Issues

| Issue | Cause | Solution |
|-------|-------|---------|
| Backend won't start | Missing Node.js | Install Node.js 18+ |
| Hardware not detected | USB disconnected | Check cable, try different port |
| WebSocket disconnected | CORS issue | Check allowed origins in config |
| Commands timeout | Hardware busy | Wait, then retry |
| Display blank | Pin connection | Check wiring, try firmware flash |

### Debug Mode

Enable verbose logging:

```bash
export DEBUG_LEVEL=3
export LOG_LEVEL=debug
export VERBOSE=true
./start.sh
```

### Reset Everything

```bash
# Stop servers
pkill -f "node server.js"
pkill -f "npm run dev"

# Clear logs
rm -rf backend/logs/*

# Restart fresh
cd backend && ./start.sh
cd app && npm run dev
```

## 🚀 Production Deployment

### Backend

```bash
cd backend
export NODE_ENV=production
export MOCK_HARDWARE=false
export HARDWARE_PORT=/dev/ttyACM0
npm start
```

### Frontend

```bash
cd app
npm run build
# Serve build/ directory with nginx/apache
```

### Hardware

Flash production firmware with:
- Debug logging disabled
- Optimized build settings
- Production security configuration

## 🤝 Next Steps

1. **Mobile App**: Create React Native wrapper
2. **Relay Server**: Implement message routing
3. **Key Management**: Add key storage and rotation
4. **Testing**: Comprehensive test suite
5. **Documentation**: API documentation and guides

The integration is now complete with all components connected and communicating! 🎉