use serde::{Deserialize, Serialize};

/// Hardware command structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareCommand {
    pub cmd: String,
    pub data: Vec<u8>,
}

/// Hardware response structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareResponse {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Vec<u8>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Encryption mode for the hardware
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum EncryptionMode {
    Strict,    // Display on hardware only
    Temporary, // Allow temporary plaintext in app
}

/// Hardware command types
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum CommandType {
    GetInfo,
    GenerateKeypair,
    GetPublicKey,
    Encrypt,
    Decrypt,
    SetMode,
    GetStatus,
}

impl CommandType {
    pub fn as_str(&self) -> &'static str {
        match self {
            CommandType::GetInfo => "GET_INFO",
            CommandType::GenerateKeypair => "GEN_KEY",
            CommandType::GetPublicKey => "GET_PUBKEY",
            CommandType::Encrypt => "ENCRYPT",
            CommandType::Decrypt => "DECRYPT",
            CommandType::SetMode => "SET_MODE",
            CommandType::GetStatus => "GET_STATUS",
        }
    }
}

impl From<CommandType> for String {
    fn from(cmd: CommandType) -> String {
        cmd.as_str().to_string()
    }
}

/// Encryption request structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptRequest {
    pub plaintext: Vec<u8>,
    pub recipient_pubkey: Vec<u8>,
}

/// Decryption request structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecryptRequest {
    pub ciphertext: Vec<u8>,
    pub nonce: Vec<u8>,
    pub sender_pubkey: Vec<u8>,
}

/// Encrypted message structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptedMessage {
    pub ciphertext: Vec<u8>,
    pub nonce: Vec<u8>,
    pub ephemeral_pubkey: Vec<u8>,
    pub tag: Vec<u8>,
}

/// Hardware status structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareDeviceStatus {
    pub connected: bool,
    pub firmware_version: String,
    pub secure_element_status: String,
    pub encryption_mode: EncryptionMode,
}

impl HardwareCommand {
    /// Create a new GET_INFO command
    pub fn get_info() -> Self {
        Self {
            cmd: CommandType::GetInfo.into(),
            data: Vec::new(),
        }
    }

    /// Create a new GENERATE_KEYPAIR command
    pub fn generate_keypair() -> Self {
        Self {
            cmd: CommandType::GenerateKeypair.into(),
            data: Vec::new(),
        }
    }

    /// Create a new ENCRYPT command
    pub fn encrypt(plaintext: &[u8], recipient_pubkey: &[u8]) -> Self {
        let request = EncryptRequest {
            plaintext: plaintext.to_vec(),
            recipient_pubkey: recipient_pubkey.to_vec(),
        };
        
        Self {
            cmd: CommandType::Encrypt.into(),
            data: bincode::serialize(&request).unwrap_or_default(),
        }
    }

    /// Create a new DECRYPT command
    pub fn decrypt(ciphertext: &[u8], nonce: &[u8], sender_pubkey: &[u8]) -> Self {
        let request = DecryptRequest {
            ciphertext: ciphertext.to_vec(),
            nonce: nonce.to_vec(),
            sender_pubkey: sender_pubkey.to_vec(),
        };
        
        Self {
            cmd: CommandType::Decrypt.into(),
            data: bincode::serialize(&request).unwrap_or_default(),
        }
    }

    /// Create a new SET_MODE command
    pub fn set_mode(mode: EncryptionMode) -> Self {
        Self {
            cmd: CommandType::SetMode.into(),
            data: bincode::serialize(&mode).unwrap_or_default(),
        }
    }

    /// Create a new GET_STATUS command
    pub fn get_status() -> Self {
        Self {
            cmd: CommandType::GetStatus.into(),
            data: Vec::new(),
        }
    }
}

impl HardwareResponse {
    /// Create a success response
    pub fn success(data: Option<Vec<u8>>) -> Self {
        Self {
            success: true,
            data,
            error: None,
        }
    }

    /// Create an error response
    pub fn error(message: String) -> Self {
        Self {
            success: false,
            data: None,
            error: Some(message),
        }
    }

    /// Check if response contains encrypted message
    pub fn get_encrypted_message(&self) -> Option<EncryptedMessage> {
        self.data.as_ref()
            .and_then(|data| bincode::deserialize(data).ok())
    }

    /// Check if response contains public key
    pub fn get_public_key(&self) -> Option<Vec<u8>> {
        self.data.as_ref()
            .map(|data| data.clone())
    }

    /// Check if response contains device status
    pub fn get_device_status(&self) -> Option<HardwareDeviceStatus> {
        self.data.as_ref()
            .and_then(|data| bincode::deserialize(data).ok())
    }
}