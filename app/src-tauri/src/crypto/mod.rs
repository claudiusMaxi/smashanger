use serde::{Deserialize, Serialize};

/// Crypto manager for fallback operations
pub struct CryptoManager {
    fallback_enabled: bool,
}

impl CryptoManager {
    pub fn new() -> Self {
        Self {
            fallback_enabled: false, // Default to hardware-only
        }
    }

    /// Enable or disable software fallback crypto
    pub fn set_fallback_enabled(&mut self, enabled: bool) {
        self.fallback_enabled = enabled;
    }

    /// Check if fallback is enabled
    pub fn is_fallback_enabled(&self) -> bool {
        self.fallback_enabled
    }
}

#[derive(Debug, thiserror::Error)]
pub enum CryptoError {
    #[error("Hardware required but not available")]
    HardwareRequired,
    #[error("Fallback not enabled")]
    FallbackDisabled,
    #[error("Encryption failed: {0}")]
    EncryptionFailed(String),
    #[error("Decryption failed: {0}")]
    DecryptionFailed(String),
}

pub type Result<T> = std::result::Result<T, CryptoError>;