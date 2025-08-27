use std::sync::Arc;
use parking_lot::Mutex;

use crate::hardware::HardwareManager;
use crate::crypto::CryptoManager;
use crate::storage::StorageManager;
use crate::network::NetworkManager;

/// Global application state
pub struct AppState {
    pub hardware: Arc<Mutex<HardwareManager>>,
    pub crypto: Arc<Mutex<CryptoManager>>,
    pub storage: Arc<Mutex<StorageManager>>,
    pub network: Arc<Mutex<NetworkManager>>,
}