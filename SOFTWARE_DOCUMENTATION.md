# Secure Messaging Software Documentation

## Application Overview
Cross-platform desktop application built with Tauri (Rust backend) and React (TypeScript frontend) for secure messaging with hardware-backed encryption via the Secure Hardware Module.

## Architecture Overview

### Technology Stack

| Layer | Technology | Purpose |
|-------|------------|---------|
| Frontend | React 18 + TypeScript | User interface |
| State Management | Zustand | Global state management |
| Styling | Tailwind CSS | Utility-first CSS |
| Backend | Tauri 2.0 (Rust) | Native API access |
| Database | SQLCipher | Encrypted local storage |
| Networking | tokio + tungstenite | Async WebSocket client |
| Hardware Comm | serialport-rs | USB serial communication |
| Cryptography | ring + x25519-dalek | Fallback crypto operations |

### System Architecture

```mermaid
graph TB
    subgraph "Desktop Application"
        UI[React UI]
        TauriCore[Tauri Core]
        HWComm[Hardware Communication]
        LocalDB[SQLCipher DB]
        Network[Network Module]
    end
    
    subgraph "External Systems"
        Hardware[Secure Hardware Module]
        RelayServer[WSS Relay Server]
        OtherClients[Other Clients]
    end
    
    UI <--> TauriCore
    TauriCore <--> HWComm
    TauriCore <--> LocalDB
    TauriCore <--> Network
    HWComm <--> Hardware
    Network <--> RelayServer
    RelayServer <--> OtherClients
```

## Project Structure

```
secure-messaging-app/
├── src/                        # React frontend
│   ├── components/
│   │   ├── chat/
│   │   │   ├── ChatWindow.tsx
│   │   │   ├── MessageList.tsx
│   │   │   ├── MessageInput.tsx
│   │   │   └── MessageBubble.tsx
│   │   ├── contacts/
│   │   │   ├── ContactList.tsx
│   │   │   ├── ContactCard.tsx
│   │   │   └── AddContact.tsx
│   │   ├── settings/
│   │   │   ├── SettingsPanel.tsx
│   │   │   ├── SecuritySettings.tsx
│   │   │   └── HardwareStatus.tsx
│   │   └── common/
│   │       ├── SecureDisplay.tsx
│   │       ├── LoadingSpinner.tsx
│   │       └── ErrorBoundary.tsx
│   ├── hooks/
│   │   ├── useHardware.ts
│   │   ├── useEncryption.ts
│   │   ├── useWebSocket.ts
│   │   └── useSecureStorage.ts
│   ├── stores/
│   │   ├── messageStore.ts
│   │   ├── contactStore.ts
│   │   ├── settingsStore.ts
│   │   └── hardwareStore.ts
│   ├── services/
│   │   ├── api.ts
│   │   ├── crypto.ts
│   │   └── storage.ts
│   ├── types/
│   │   └── index.ts
│   ├── utils/
│   │   ├── validation.ts
│   │   ├── formatting.ts
│   │   └── security.ts
│   ├── App.tsx
│   └── main.tsx
├── src-tauri/              # Rust backend
│   ├── src/
│   │   ├── main.rs
│   │   ├── hardware/
│   │   │   ├── mod.rs
│   │   │   ├── communication.rs
│   │   │   ├── protocol.rs
│   │   │   └── commands.rs
│   │   ├── crypto/
│   │   │   ├── mod.rs
│   │   │   ├── fallback.rs
│   │   │   └── operations.rs
│   │   ├── storage/
│   │   │   ├── mod.rs
│   │   │   ├── database.rs
│   │   │   ├── encryption.rs
│   │   │   └── models.rs
│   │   ├── network/
│   │   │   ├── mod.rs
│   │   │   ├── websocket.rs
│   │   │   ├── relay_client.rs
│   │   │   └── protocol.rs
│   │   ├── commands/
│   │   │   ├── mod.rs
│   │   │   ├── messaging.rs
│   │   │   ├── contacts.rs
│   │   │   └── settings.rs
│   │   └── state/
│   │       ├── mod.rs
│   │       └── app_state.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── package.json
├── tsconfig.json
├── vite.config.ts
└── tailwind.config.js
```

## Frontend Implementation

### React Components

#### Core Components

```typescript
// MessageInput.tsx
interface MessageInputProps {
  onSend: (message: string) => void;
  isHardwareConnected: boolean;
  encryptionMode: 'STRICT' | 'TEMPORARY';
}

const MessageInput: React.FC<MessageInputProps> = ({
  onSend,
  isHardwareConnected,
  encryptionMode
}) => {
  const [message, setMessage] = useState('');
  const [isEncrypting, setIsEncrypting] = useState(false);
  
  const handleSend = async () => {
    if (!isHardwareConnected) {
      showError('Hardware module not connected');
      return;
    }
    
    setIsEncrypting(true);
    try {
      await onSend(message);
      setMessage('');
    } finally {
      setIsEncrypting(false);
    }
  };
  
  return (
    <div className="flex gap-2 p-4 border-t">
      <input
        type="text"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyPress={(e) => e.key === 'Enter' && handleSend()}
        disabled={isEncrypting}
        className="flex-1 px-4 py-2 rounded-lg border"
        placeholder="Type a secure message..."
      />
      <button
        onClick={handleSend}
        disabled={!message || isEncrypting}
        className="px-6 py-2 bg-blue-500 text-white rounded-lg"
      >
        {isEncrypting ? <Spinner /> : 'Send'}
      </button>
    </div>
  );
};
```

### State Management (Zustand)

```typescript
// stores/messageStore.ts
interface Message {
  id: string;
  conversationId: string;
  content: string;  // Always encrypted
  plaintext?: string;  // Temporary, only in TEMPORARY mode
  sender: string;
  recipient: string;
  timestamp: number;
  nonce: string;
  isDecrypted: boolean;
}

interface MessageStore {
  messages: Map<string, Message>;
  activeConversation: string | null;
  
  addMessage: (message: Message) => void;
  decryptMessage: (id: string) => Promise<void>;
  clearPlaintext: (id: string) => void;
  setActiveConversation: (id: string) => void;
}

const useMessageStore = create<MessageStore>((set, get) => ({
  messages: new Map(),
  activeConversation: null,
  
  addMessage: (message) => {
    set((state) => {
      const newMessages = new Map(state.messages);
      newMessages.set(message.id, message);
      return { messages: newMessages };
    });
  },
  
  decryptMessage: async (id) => {
    const message = get().messages.get(id);
    if (!message) return;
    
    try {
      const plaintext = await invoke('decrypt_message', {
        ciphertext: message.content,
        nonce: message.nonce,
        sender: message.sender
      });
      
      set((state) => {
        const newMessages = new Map(state.messages);
        newMessages.set(id, {
          ...message,
          plaintext,
          isDecrypted: true
        });
        return { messages: newMessages };
      });
      
      // Auto-clear plaintext in TEMPORARY mode
      if (getSettings().encryptionMode === 'TEMPORARY') {
        setTimeout(() => {
          get().clearPlaintext(id);
        }, 10000);  // Clear after 10 seconds
      }
    } catch (error) {
      console.error('Decryption failed:', error);
    }
  },
  
  clearPlaintext: (id) => {
    set((state) => {
      const newMessages = new Map(state.messages);
      const message = newMessages.get(id);
      if (message) {
        const { plaintext, ...rest } = message;
        newMessages.set(id, { ...rest, isDecrypted: false });
      }
      return { messages: newMessages };
    });
  }
}));
```

### Custom Hooks

```typescript
// hooks/useHardware.ts
interface HardwareStatus {
  connected: boolean;
  deviceInfo?: {
    firmwareVersion: string;
    publicKey: string;
    secureElementStatus: 'OK' | 'ERROR';
  };
}

export const useHardware = () => {
  const [status, setStatus] = useState<HardwareStatus>({
    connected: false
  });
  const [isScanning, setIsScanning] = useState(false);
  
  useEffect(() => {
    // Listen for hardware events
    const unlisten = listen('hardware-status', (event) => {
      setStatus(event.payload as HardwareStatus);
    });
    
    // Initial scan
    scanForHardware();
    
    // Periodic scanning
    const interval = setInterval(scanForHardware, 5000);
    
    return () => {
      unlisten.then(fn => fn());
      clearInterval(interval);
    };
  }, []);
  
  const scanForHardware = async () => {
    if (isScanning) return;
    
    setIsScanning(true);
    try {
      const result = await invoke('scan_hardware');
      setStatus(result as HardwareStatus);
    } finally {
      setIsScanning(false);
    }
  };
  
  const sendCommand = async (command: string, data: any) => {
    if (!status.connected) {
      throw new Error('Hardware not connected');
    }
    
    return await invoke('hardware_command', { command, data });
  };
  
  return {
    status,
    isScanning,
    scanForHardware,
    sendCommand
  };
};
```

## Backend Implementation (Rust/Tauri)

### Hardware Communication Module

```rust
// src-tauri/src/hardware/communication.rs
use serialport::{SerialPort, SerialPortInfo};
use std::time::Duration;
use std::sync::{Arc, Mutex};
use serde::{Serialize, Deserialize};

#[derive(Debug, Serialize, Deserialize)]
pub struct HardwareCommand {
    pub cmd: String,
    pub data: Vec<u8>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct HardwareResponse {
    pub success: bool,
    pub data: Option<Vec<u8>>,
    pub error: Option<String>,
}

pub struct HardwareInterface {
    port: Arc<Mutex<Option<Box<dyn SerialPort>>>>,
    device_info: Arc<Mutex<Option<DeviceInfo>>>,
}

impl HardwareInterface {
    pub fn new() -> Self {
        Self {
            port: Arc::new(Mutex::new(None)),
            device_info: Arc::new(Mutex::new(None)),
        }
    }
    
    pub fn scan_and_connect(&self) -> Result<DeviceInfo, String> {
        let ports = serialport::available_ports()
            .map_err(|e| e.to_string())?;
        
        for port_info in ports {
            if self.is_secure_device(&port_info) {
                match self.connect(&port_info.port_name) {
                    Ok(info) => return Ok(info),
                    Err(_) => continue,
                }
            }
        }
        
        Err("No secure hardware device found".to_string())
    }
    
    fn is_secure_device(&self, port_info: &SerialPortInfo) -> bool {
        match &port_info.port_type {
            serialport::SerialPortType::UsbPort(info) => {
                info.vid == 0x2E8A && info.pid == 0x000A
            }
            _ => false,
        }
    }
    
    fn connect(&self, port_name: &str) -> Result<DeviceInfo, String> {
        let port = serialport::new(port_name, 115200)
            .timeout(Duration::from_millis(1000))
            .open()
            .map_err(|e| e.to_string())?;
        
        *self.port.lock().unwrap() = Some(port);
        
        // Get device info
        let info = self.get_device_info()?;
        *self.device_info.lock().unwrap() = Some(info.clone());
        
        Ok(info)
    }
    
    pub fn send_command(&self, cmd: HardwareCommand) -> Result<HardwareResponse, String> {
        let mut port_guard = self.port.lock().unwrap();
        let port = port_guard.as_mut()
            .ok_or("Hardware not connected")?;
        
        // Send command
        let cmd_bytes = self.serialize_command(&cmd)?;
        port.write_all(&cmd_bytes)
            .map_err(|e| e.to_string())?;
        
        // Read response
        let mut response_buf = vec![0u8; 1024];
        let bytes_read = port.read(&mut response_buf)
            .map_err(|e| e.to_string())?;
        
        response_buf.truncate(bytes_read);
        self.parse_response(&response_buf)
    }
}
```

### Cryptographic Operations

```rust
// src-tauri/src/crypto/operations.rs
use x25519_dalek::{EphemeralSecret, PublicKey};
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use ring::rand::{SecureRandom, SystemRandom};

pub struct CryptoManager {
    hardware: Arc<HardwareInterface>,
    fallback_enabled: bool,
}

impl CryptoManager {
    pub async fn encrypt_message(
        &self,
        plaintext: &[u8],
        recipient_pubkey: &[u8; 32],
    ) -> Result<EncryptedMessage, CryptoError> {
        if self.hardware.is_connected() {
            // Use hardware encryption
            self.hardware_encrypt(plaintext, recipient_pubkey).await
        } else if self.fallback_enabled {
            // Use software fallback
            self.software_encrypt(plaintext, recipient_pubkey)
        } else {
            Err(CryptoError::HardwareRequired)
        }
    }
    
    async fn hardware_encrypt(
        &self,
        plaintext: &[u8],
        recipient_pubkey: &[u8; 32],
    ) -> Result<EncryptedMessage, CryptoError> {
        let cmd = HardwareCommand {
            cmd: "ENCRYPT".to_string(),
            data: [plaintext, recipient_pubkey].concat(),
        };
        
        let response = self.hardware.send_command(cmd)
            .map_err(|e| CryptoError::Hardware(e))?;
        
        if !response.success {
            return Err(CryptoError::Hardware(
                response.error.unwrap_or_else(|| "Unknown error".to_string())
            ));
        }
        
        // Parse encrypted message from response
        let data = response.data.ok_or(CryptoError::InvalidResponse)?;
        EncryptedMessage::deserialize(&data)
    }
    
    fn software_encrypt(
        &self,
        plaintext: &[u8],
        recipient_pubkey: &[u8; 32],
    ) -> Result<EncryptedMessage, CryptoError> {
        // Generate ephemeral keypair
        let rng = SystemRandom::new();
        let ephemeral_secret = EphemeralSecret::new(&mut OsRng);
        let ephemeral_public = PublicKey::from(&ephemeral_secret);
        
        // Perform ECDH
        let recipient_public = PublicKey::from(*recipient_pubkey);
        let shared_secret = ephemeral_secret.diffie_hellman(&recipient_public);
        
        // Derive encryption key using HKDF
        let key = self.derive_key(shared_secret.as_bytes())?;
        
        // Generate nonce
        let mut nonce_bytes = [0u8; 12];
        rng.fill(&mut nonce_bytes)
            .map_err(|_| CryptoError::RngFailure)?;
        
        // Encrypt with AES-256-GCM
        let key = LessSafeKey::new(
            UnboundKey::new(&AES_256_GCM, &key)
                .map_err(|_| CryptoError::InvalidKey)?
        );
        
        let nonce = Nonce::assume_unique_for_key(nonce_bytes);
        let mut ciphertext = plaintext.to_vec();
        
        key.seal_in_place_append_tag(
            nonce,
            Aad::empty(),
            &mut ciphertext,
        ).map_err(|_| CryptoError::EncryptionFailed)?;
        
        Ok(EncryptedMessage {
            ephemeral_public: ephemeral_public.as_bytes().to_vec(),
            nonce: nonce_bytes.to_vec(),
            ciphertext,
        })
    }
}
```

### Database Schema (SQLCipher)

```sql
-- schema.sql
CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    public_key BLOB NOT NULL UNIQUE,
    added_at INTEGER NOT NULL,
    trusted BOOLEAN DEFAULT 0,
    fingerprint TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    contact_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_message_at INTEGER,
    unread_count INTEGER DEFAULT 0,
    FOREIGN KEY (contact_id) REFERENCES contacts(id)
);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    ciphertext BLOB NOT NULL,
    nonce BLOB NOT NULL,
    ephemeral_pubkey BLOB NOT NULL,
    timestamp INTEGER NOT NULL,
    delivered BOOLEAN DEFAULT 0,
    read BOOLEAN DEFAULT 0,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX idx_messages_conversation ON messages(conversation_id);
CREATE INDEX idx_messages_timestamp ON messages(timestamp);
CREATE INDEX idx_conversations_last_message ON conversations(last_message_at);
```

### Tauri Commands

```rust
// src-tauri/src/commands/messaging.rs
use tauri::{command, State, Window};
use crate::state::AppState;

#[command]
pub async fn send_message(
    state: State<'_, AppState>,
    recipient: String,
    message: String,
) -> Result<MessageId, String> {
    let crypto = state.crypto_manager.lock().await;
    let storage = state.storage.lock().await;
    let network = state.network.lock().await;
    
    // Get recipient's public key
    let recipient_key = storage
        .get_contact_public_key(&recipient)
        .map_err(|e| e.to_string())?;
    
    // Encrypt message
    let encrypted = crypto
        .encrypt_message(message.as_bytes(), &recipient_key)
        .await
        .map_err(|e| e.to_string())?;
    
    // Store locally
    let msg_id = storage
        .store_message(&encrypted, &recipient)
        .map_err(|e| e.to_string())?;
    
    // Send via network
    network
        .send_encrypted_message(&recipient, &encrypted)
        .await
        .map_err(|e| e.to_string())?;
    
    Ok(msg_id)
}

#[command]
pub async fn decrypt_message(
    state: State<'_, AppState>,
    window: Window,
    message_id: String,
) -> Result<String, String> {
    let settings = state.settings.lock().await;
    let mode = settings.encryption_mode;
    
    match mode {
        EncryptionMode::Strict => {
            // Send to hardware display only
            let hardware = state.hardware.lock().await;
            hardware
                .display_on_device(&message_id)
                .await
                .map_err(|e| e.to_string())?;
            
            Err("Message displayed on secure device only".to_string())
        }
        EncryptionMode::Temporary => {
            // Decrypt and return plaintext
            let crypto = state.crypto_manager.lock().await;
            let storage = state.storage.lock().await;
            
            let encrypted = storage
                .get_message(&message_id)
                .map_err(|e| e.to_string())?;
            
            let plaintext = crypto
                .decrypt_message(&encrypted)
                .await
                .map_err(|e| e.to_string())?;
            
            // Schedule plaintext clearing
            let window_clone = window.clone();
            let msg_id_clone = message_id.clone();
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_secs(10)).await;
                window_clone.emit("clear-plaintext", msg_id_clone).ok();
            });
            
            Ok(String::from_utf8_lossy(&plaintext).to_string())
        }
    }
}
```

## Network Protocol

### WebSocket Relay Protocol

```typescript
// Protocol Definition
interface RelayProtocol {
  // Client -> Server
  CLIENT_HELLO: {
    type: 'CLIENT_HELLO';
    version: number;
    publicKey: string;
    signature: string;
  };
  
  SEND_MESSAGE: {
    type: 'SEND_MESSAGE';
    recipient: string;
    payload: string;  // Base64 encrypted message
    messageId: string;
  };
  
  REQUEST_MESSAGES: {
    type: 'REQUEST_MESSAGES';
    since?: number;  // Timestamp
  };
  
  // Server -> Client
  SERVER_HELLO: {
    type: 'SERVER_HELLO';
    serverId: string;
    timestamp: number;
  };
  
  MESSAGE_RECEIVED: {
    type: 'MESSAGE_RECEIVED';
    from: string;
    payload: string;
    timestamp: number;
    messageId: string;
  };
  
  DELIVERY_CONFIRMATION: {
    type: 'DELIVERY_CONFIRMATION';
    messageId: string;
    deliveredAt: number;
  };
  
  ERROR: {
    type: 'ERROR';
    code: string;
    message: string;
  };
}
```

### WebSocket Client Implementation

```rust
// src-tauri/src/network/websocket.rs
use tokio_tungstenite::{connect_async, WebSocketStream};
use futures_util::{StreamExt, SinkExt};

pub struct SecureWebSocketClient {
    url: String,
    connection: Option<WebSocketStream<MaybeTlsStream<TcpStream>>>,
    message_queue: Arc<Mutex<VecDeque<QueuedMessage>>>,
}

impl SecureWebSocketClient {
    pub async fn connect(&mut self) -> Result<(), NetworkError> {
        let (ws_stream, _) = connect_async(&self.url)
            .await
            .map_err(|e| NetworkError::Connection(e.to_string()))?;
        
        self.connection = Some(ws_stream);
        
        // Start message handler
        self.start_message_handler().await;
        
        // Send CLIENT_HELLO
        self.authenticate().await?;
        
        // Process queued messages
        self.process_queue().await;
        
        Ok(())
    }
    
    async fn authenticate(&mut self) -> Result<(), NetworkError> {
        let public_key = self.get_public_key()?;
        let signature = self.sign_challenge(&public_key)?;
        
        let hello = ClientHello {
            r#type: "CLIENT_HELLO".to_string(),
            version: 1,
            public_key: base64::encode(&public_key),
            signature: base64::encode(&signature),
        };
        
        self.send_message(&hello).await
    }
    
    async fn start_message_handler(&mut self) {
        let connection = self.connection.take().unwrap();
        let (mut write, mut read) = connection.split();
        
        // Spawn read handler
        tokio::spawn(async move {
            while let Some(msg) = read.next().await {
                match msg {
                    Ok(Message::Text(text)) => {
                        self.handle_server_message(&text).await;
                    }
                    Ok(Message::Close(_)) => {
                        self.handle_disconnect().await;
                        break;
                    }
                    Err(e) => {
                        log::error!("WebSocket error: {}", e);
                        self.handle_error(e).await;
                    }
                    _ => {}
                }
            }
        });
    }
}
```

## Security Implementation

### Memory Security

```rust
// src-tauri/src/crypto/secure_memory.rs
use zeroize::{Zeroize, ZeroizeOnDrop};
use std::ops::{Deref, DerefMut};

#[derive(ZeroizeOnDrop)]
pub struct SecureBuffer {
    data: Vec<u8>,
}

impl SecureBuffer {
    pub fn new(size: usize) -> Self {
        Self {
            data: vec![0u8; size],
        }
    }
    
    pub fn from_slice(slice: &[u8]) -> Self {
        let mut buffer = Self::new(slice.len());
        buffer.data.copy_from_slice(slice);
        buffer
    }
}

impl Drop for SecureBuffer {
    fn drop(&mut self) {
        self.data.zeroize();
    }
}

// Secure string for temporary plaintext
#[derive(ZeroizeOnDrop)]
pub struct SecureString {
    inner: String,
}

impl SecureString {
    pub fn new(s: String) -> Self {
        Self { inner: s }
    }
    
    pub fn as_str(&self) -> &str {
        &self.inner
    }
}
```

### Authentication Flow

```mermaid
sequenceDiagram
    participant App
    participant Hardware
    participant RelayServer
    participant OtherClient
    
    App->>Hardware: Request public key
    Hardware-->>App: Public key + signature
    App->>RelayServer: CLIENT_HELLO (pubkey, signature)
    RelayServer-->>App: SERVER_HELLO
    App->>Hardware: Encrypt message
    Hardware-->>App: Encrypted payload
    App->>RelayServer: SEND_MESSAGE
    RelayServer->>OtherClient: MESSAGE_RECEIVED
    OtherClient->>Hardware: Decrypt message
    Hardware-->>OtherClient: Plaintext (per mode)
```

## Configuration Files

### Tauri Configuration

```json
// tauri.conf.json
{
  "build": {
    "beforeBuildCommand": "npm run build",
    "beforeDevCommand": "npm run dev",
    "devPath": "http://localhost:5173",
    "distDir": "../dist"
  },
  "package": {
    "productName": "SecureMessenger",
    "version": "1.0.0"
  },
  "tauri": {
    "allowlist": {
      "all": false,
      "fs": {
        "all": false,
        "readFile": true,
        "writeFile": true,
        "exists": true,
        "scope": ["$APPDATA/*", "$APPLOCAL/*"]
      },
      "protocol": {
        "all": false,
        "asset": true
      },
      "window": {
        "all": false,
        "create": true,
        "close": true,
        "minimize": true,
        "maximize": true
      }
    },
    "bundle": {
      "active": true,
      "category": "Communication",
      "copyright": "© 2025 SecureMessenger",
      "deb": {
        "depends": []
      },
      "icon": [
        "icons/32x32.png",
        "icons/128x128.png",
        "icons/128x128@2x.png",
        "icons/icon.icns",
        "icons/icon.ico"
      ],
      "identifier": "com.securemessenger.app",
      "longDescription": "Hardware-backed secure messaging application",
      "macOS": {
        "entitlements": null,
        "exceptionDomain": "",
        "frameworks": [],
        "providerShortName": null,
        "signingIdentity": null
      },
      "resources": [],
      "shortDescription": "Secure Messenger",
      "targets": "all",
      "windows": {
        "certificateThumbprint": null,
        "digestAlgorithm": "sha256",
        "timestampUrl": ""
      }
    },
    "security": {
      "csp": "default-src 'self'; script-src 'self' 'unsafe-inline'"
    },
    "updater": {
      "active": true,
      "endpoints": [
        "https://updates.securemessenger.com/{{target}}/{{current_version}}"
      ],
      "dialog": true,
      "pubkey": "YOUR_UPDATER_PUBLIC_KEY"
    },
    "windows": [
      {
        "fullscreen": false,
        "height": 800,
        "resizable": true,
        "title": "Secure Messenger",
        "width": 1200,
        "minWidth": 800,
        "minHeight": 600
      }
    ]
  }
}
```

### Environment Configuration

```typescript
// .env.example
VITE_WS_RELAY_URL=wss://relay.securemessenger.com
VITE_ENABLE_FALLBACK_CRYPTO=false
VITE_DEBUG_MODE=false
VITE_AUTO_CONNECT_HARDWARE=true
VITE_MESSAGE_RETENTION_DAYS=30
VITE_MAX_FILE_SIZE_MB=10
```

## Build and Deployment

### Development Setup

```bash
# Install dependencies
npm install
cd src-tauri && cargo build

# Install Tauri CLI
cargo install tauri-cli

# Development server
npm run tauri dev

# Build for production
npm run tauri build
```

### Platform-Specific Builds

```bash
# Windows
npm run tauri build -- --target x86_64-pc-windows-msvc

# macOS (Intel)
npm run tauri build -- --target x86_64-apple-darwin

# macOS (Apple Silicon)
npm run tauri build -- --target aarch64-apple-darwin

# Linux (AppImage)
npm run tauri build -- --target x86_64-unknown-linux-gnu
```

### Code Signing

```bash
# macOS
codesign --deep --force --verify --verbose \
  --sign "Developer ID Application: YOUR_NAME" \
  --options runtime \
  target/release/bundle/macos/SecureMessenger.app

# Windows (using signtool)
signtool sign /tr http://timestamp.digicert.com /td sha256 \
  /fd sha256 /a target/release/SecureMessenger.exe
```

## Testing Strategy

### Unit Tests

```rust
// src-tauri/src/crypto/operations.rs
#[cfg(test)]
mod tests {
    use super::*;
    
    #[tokio::test]
    async fn test_message_encryption() {
        let crypto = CryptoManager::new_mock();
        let plaintext = b"Hello, World!";
        let recipient_key = [0u8; 32];
        
        let encrypted = crypto
            .encrypt_message(plaintext, &recipient_key)
            .await
            .unwrap();
        
        assert!(!encrypted.ciphertext.is_empty());
        assert_eq!(encrypted.nonce.len(), 12);
        assert_eq!(encrypted.ephemeral_public.len(), 32);
    }
}
```

### Integration Tests

```typescript
// tests/integration/messaging.test.ts
import { test, expect } from '@playwright/test';

test('send and receive encrypted message', async ({ page }) => {
  // Setup
  await page.goto('/');
  await page.waitForSelector('[data-testid="hardware-connected"]');
  
  // Send message
  await page.fill('[data-testid="message-input"]', 'Test message');
  await page.click('[data-testid="send-button"]');
  
  // Verify encryption indicator
  await expect(page.locator('[data-testid="encrypting"]')).toBeVisible();
  
  // Verify message sent
  await expect(page.locator('[data-testid="message-sent"]')).toBeVisible();
});
```

## Performance Optimization

### Message Batching

```rust
// Batch multiple messages for efficient processing
pub struct MessageBatcher {
    batch_size: usize,
    timeout: Duration,
    pending: Vec<PendingMessage>,
}

impl MessageBatcher {
    pub async fn add(&mut self, message: PendingMessage) {
        self.pending.push(message);
        
        if self.pending.len() >= self.batch_size {
            self.process_batch().await;
        }
    }
    
    async fn process_batch(&mut self) {
        let batch = std::mem::take(&mut self.pending);
        
        // Process all messages in parallel
        let futures: Vec<_> = batch
            .into_iter()
            .map(|msg| self.process_single(msg))
            .collect();
        
        futures::future::join_all(futures).await;
    }
}
```

### Caching Strategy

```typescript
// Frontend caching with IndexedDB
class MessageCache {
  private db: IDBDatabase;
  
  async cacheMessage(message: EncryptedMessage) {
    const tx = this.db.transaction(['messages'], 'readwrite');
    const store = tx.objectStore('messages');
    
    await store.put({
      id: message.id,
      data: message.ciphertext,
      timestamp: Date.now(),
      expires: Date.now() + (30 * 24 * 60 * 60 * 1000) // 30 days
    });
  }
  
  async getMessages(conversationId: string): Promise<EncryptedMessage[]> {
    const tx = this.db.transaction(['messages'], 'readonly');
    const store = tx.objectStore('messages');
    const index = store.index('conversation');
    
    return await index.getAll(conversationId);
  }
  
  async pruneExpired() {
    const tx = this.db.transaction(['messages'], 'readwrite');
    const store = tx.objectStore('messages');
    const now = Date.now();
    
    const cursor = await store.openCursor();
    while (cursor) {
      if (cursor.value.expires < now) {
        await cursor.delete();
      }
      await cursor.continue();
    }
  }
}
```

## Error Handling

### Error Types and Recovery

```rust
// src-tauri/src/error.rs
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Hardware not connected")]
    HardwareNotConnected,
    
    #[error("Encryption failed: {0}")]
    EncryptionFailed(String),
    
    #[error("Network error: {0}")]
    NetworkError(#[from] NetworkError),
    
    #[error("Storage error: {0}")]
    StorageError(#[from] StorageError),
    
    #[error("Invalid message format")]
    InvalidMessageFormat,
}

impl AppError {
    pub fn is_recoverable(&self) -> bool {
        matches!(
            self,
            AppError::HardwareNotConnected | AppError::NetworkError(_)
        )
    }
    
    pub fn recovery_action(&self) -> RecoveryAction {
        match self {
            AppError::HardwareNotConnected => RecoveryAction::ScanHardware,
            AppError::NetworkError(_) => RecoveryAction::Reconnect,
            _ => RecoveryAction::None,
        }
    }
}
```

## Monitoring and Logging

### Application Telemetry

```rust
// src-tauri/src/telemetry.rs
use tracing::{info, warn, error, instrument};

#[instrument(skip(plaintext))]
pub async fn track_encryption(
    message_size: usize,
    duration: Duration,
    success: bool,
) {
    if success {
        info!(
            message_size = message_size,
            duration_ms = duration.as_millis() as u64,
            "Message encrypted successfully"
        );
        
        metrics::counter!("messages_encrypted").increment(1);
        metrics::histogram!("encryption_duration_ms")
            .record(duration.as_millis() as f64);
    } else {
        error!("Encryption failed");
        metrics::counter!("encryption_failures").increment(1);
    }
}
```

## Migration Guide

### Database Migrations

```rust
// src-tauri/src/storage/migrations.rs
pub struct Migration {
    version: u32,
    up: fn(&Connection) -> Result<()>,
    down: fn(&Connection) -> Result<()>,
}

pub const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        up: |conn| {
            conn.execute_batch(include_str!("../../migrations/001_initial.sql"))
        },
        down: |conn| {
            conn.execute_batch("DROP TABLE IF EXISTS messages; ...")
        },
    },
    Migration {
        version: 2,
        up: |conn| {
            conn.execute_batch(include_str!("../../migrations/002_add_reactions.sql"))
        },
        down: |conn| {
            conn.execute_batch("ALTER TABLE messages DROP COLUMN reactions;")
        },
    },
];
```

## License and Legal

```
Copyright (c) 2025 SecureMessenger

This software is provided under [LICENSE_TYPE].

Third-party dependencies:
- Tauri: MIT License
- React: MIT License
- SQLCipher: BSD-style license
- Ring: ISC-style license
- Various Rust crates: See Cargo.toml for details

Export Notice:
This software contains cryptographic functionality and may be
subject to export controls in various jurisdictions.
```
