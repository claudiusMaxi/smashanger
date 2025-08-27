pub mod communication;
pub mod protocol;
pub mod commands;

use serde::{Deserialize, Serialize};
use serialport::{SerialPortInfo, SerialPort};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};
use parking_lot::Mutex;
use tracing::{info, warn, error, debug};

use communication::SerialCommunication;
use protocol::{HardwareCommand, HardwareResponse};

// Re-export for convenience
pub use commands::*;

/// Hardware device information
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceInfo {
    pub device_id: String,
    pub firmware_version: String,
    pub hardware_version: String,
    pub serial_number: String,
    pub secure_element_status: String,
}

/// Hardware connection status
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareStatus {
    pub connected: bool,
    pub port: Option<String>,
    pub device_info: Option<DeviceInfo>,
    pub last_seen: Option<u64>,
}

/// Hardware manager error types
#[derive(Debug, thiserror::Error)]
pub enum HardwareError {
    #[error("No hardware device found")]
    DeviceNotFound,
    #[error("Communication error: {0}")]
    Communication(#[from] serialport::Error),
    #[error("Protocol error: {0}")]
    Protocol(String),
    #[error("Timeout waiting for response")]
    Timeout,
    #[error("Device not ready")]
    DeviceNotReady,
    #[error("Invalid response: {0}")]
    InvalidResponse(String),
}

pub type Result<T> = std::result::Result<T, HardwareError>;

/// Main hardware manager
pub struct HardwareManager {
    communication: Option<Arc<Mutex<SerialCommunication>>>,
    current_device: Option<DeviceInfo>,
    last_scan: Option<Instant>,
    connection_status: HardwareStatus,
    device_cache: HashMap<String, DeviceInfo>,
}

impl HardwareManager {
    pub fn new() -> Self {
        Self {
            communication: None,
            current_device: None,
            last_scan: None,
            connection_status: HardwareStatus {
                connected: false,
                port: None,
                device_info: None,
                last_seen: None,
            },
            device_cache: HashMap::new(),
        }
    }

    /// Scan for available hardware devices
    pub async fn scan_for_devices(&mut self) -> Result<Vec<String>> {
        let now = Instant::now();
        
        // Rate limit scanning
        if let Some(last_scan) = self.last_scan {
            if now.duration_since(last_scan) < Duration::from_secs(1) {
                return Ok(vec![]);
            }
        }
        
        self.last_scan = Some(now);
        
        debug!("Scanning for hardware devices...");
        
        let ports = serialport::available_ports()
            .map_err(HardwareError::Communication)?;
        
        let mut found_devices = Vec::new();
        
        for port in ports {
            if self.is_smashanger_device(&port) {
                info!("Found potential Smashanger device: {}", port.port_name);
                
                // Try to connect and identify
                if let Ok(device_info) = self.connect_and_identify(&port.port_name).await {
                    self.device_cache.insert(port.port_name.clone(), device_info.clone());
                    found_devices.push(port.port_name.clone());
                    
                    // If we don't have a current connection, connect to this device
                    if !self.connection_status.connected {
                        if let Err(e) = self.connect_to_device(&port.port_name).await {
                            warn!("Failed to connect to device {}: {}", port.port_name, e);
                        }
                    }
                }
            }
        }
        
        debug!("Scan complete, found {} devices", found_devices.len());
        Ok(found_devices)
    }

    /// Connect to a specific device
    pub async fn connect_to_device(&mut self, port_name: &str) -> Result<DeviceInfo> {
        info!("Connecting to device: {}", port_name);
        
        // Create serial communication
        let comm = SerialCommunication::new(port_name, 115200)?;
        let comm_arc = Arc::new(Mutex::new(comm));
        
        // Test communication with GET_INFO command
        let device_info = self.get_device_info_via_comm(&comm_arc).await?;
        
        // Update state
        self.communication = Some(comm_arc);
        self.current_device = Some(device_info.clone());
        self.connection_status = HardwareStatus {
            connected: true,
            port: Some(port_name.to_string()),
            device_info: Some(device_info.clone()),
            last_seen: Some(chrono::Utc::now().timestamp() as u64),
        };
        
        info!("Successfully connected to device: {}", device_info.device_id);
        Ok(device_info)
    }

    /// Disconnect from current device
    pub fn disconnect(&mut self) {
        if let Some(device) = &self.current_device {
            info!("Disconnecting from device: {}", device.device_id);
        }
        
        self.communication = None;
        self.current_device = None;
        self.connection_status = HardwareStatus {
            connected: false,
            port: None,
            device_info: None,
            last_seen: None,
        };
    }

    /// Get current connection status
    pub fn get_status(&self) -> HardwareStatus {
        self.connection_status.clone()
    }

    /// Check if currently connected to a device
    pub fn is_connected(&self) -> bool {
        self.communication.is_some() && self.current_device.is_some()
    }

    /// Send command to hardware device
    pub async fn send_command(&self, command: HardwareCommand) -> Result<HardwareResponse> {
        let comm = self.communication.as_ref()
            .ok_or(HardwareError::DeviceNotReady)?;
        
        debug!("Sending command: {:?}", command.cmd);
        
        let mut comm_guard = comm.lock();
        let response = comm_guard.send_command(command).await?;
        
        debug!("Received response: success={}", response.success);
        Ok(response)
    }

    /// Generate keypair on hardware
    pub async fn generate_keypair(&self) -> Result<Vec<u8>> {
        let command = HardwareCommand {
            cmd: "GEN_KEY".to_string(),
            data: Vec::new(),
        };
        
        let response = self.send_command(command).await?;
        
        if !response.success {
            return Err(HardwareError::Protocol(
                response.error.unwrap_or_else(|| "Unknown error".to_string())
            ));
        }
        
        response.data.ok_or_else(|| HardwareError::InvalidResponse("No data in response".to_string()))
    }

    /// Encrypt data using hardware
    pub async fn encrypt_data(&self, plaintext: &[u8], recipient_pubkey: &[u8]) -> Result<Vec<u8>> {
        let mut data = Vec::new();
        data.extend_from_slice(plaintext);
        data.extend_from_slice(recipient_pubkey);
        
        let command = HardwareCommand {
            cmd: "ENCRYPT".to_string(),
            data,
        };
        
        let response = self.send_command(command).await?;
        
        if !response.success {
            return Err(HardwareError::Protocol(
                response.error.unwrap_or_else(|| "Encryption failed".to_string())
            ));
        }
        
        response.data.ok_or_else(|| HardwareError::InvalidResponse("No encrypted data".to_string()))
    }

    /// Decrypt data using hardware
    pub async fn decrypt_data(&self, ciphertext: &[u8], nonce: &[u8], sender_pubkey: &[u8]) -> Result<Vec<u8>> {
        let mut data = Vec::new();
        data.extend_from_slice(ciphertext);
        data.extend_from_slice(nonce);
        data.extend_from_slice(sender_pubkey);
        
        let command = HardwareCommand {
            cmd: "DECRYPT".to_string(),
            data,
        };
        
        let response = self.send_command(command).await?;
        
        if !response.success {
            return Err(HardwareError::Protocol(
                response.error.unwrap_or_else(|| "Decryption failed".to_string())
            ));
        }
        
        response.data.ok_or_else(|| HardwareError::InvalidResponse("No decrypted data".to_string()))
    }

    // Private helper methods

    /// Check if a serial port might be a Smashanger device
    fn is_smashanger_device(&self, port_info: &SerialPortInfo) -> bool {
        match &port_info.port_type {
            serialport::SerialPortType::UsbPort(usb_info) => {
                // Check for Raspberry Pi vendor ID and our custom PID
                usb_info.vid == 0x2E8A && usb_info.pid == 0x000A
            }
            _ => false,
        }
    }

    /// Connect to device and try to identify it
    async fn connect_and_identify(&self, port_name: &str) -> Result<DeviceInfo> {
        let comm = SerialCommunication::new(port_name, 115200)?;
        let comm_arc = Arc::new(Mutex::new(comm));
        
        self.get_device_info_via_comm(&comm_arc).await
    }

    /// Get device information via communication channel
    async fn get_device_info_via_comm(&self, comm: &Arc<Mutex<SerialCommunication>>) -> Result<DeviceInfo> {
        let command = HardwareCommand {
            cmd: "GET_INFO".to_string(),
            data: Vec::new(),
        };
        
        let response = {
            let mut comm_guard = comm.lock();
            comm_guard.send_command(command).await?
        };
        
        if !response.success {
            return Err(HardwareError::Protocol(
                response.error.unwrap_or_else(|| "Failed to get device info".to_string())
            ));
        }
        
        let data = response.data.ok_or_else(|| {
            HardwareError::InvalidResponse("No data in GET_INFO response".to_string())
        })?;
        
        // Parse device info (simplified - real implementation would use proper JSON parsing)
        let info_str = String::from_utf8_lossy(&data);
        debug!("Device info response: {}", info_str);
        
        // For now, create a basic device info structure
        Ok(DeviceInfo {
            device_id: format!("SHM-{}", chrono::Utc::now().timestamp()),
            firmware_version: "1.0.0".to_string(),
            hardware_version: "1.0.0".to_string(),
            serial_number: "000001".to_string(),
            secure_element_status: "OK".to_string(),
        })
    }
}