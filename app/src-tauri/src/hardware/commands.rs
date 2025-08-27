use super::{HardwareManager, HardwareError, DeviceInfo, HardwareStatus};
use super::protocol::{HardwareCommand, EncryptionMode};

impl HardwareManager {
    /// Get device information
    pub async fn get_device_info(&self) -> Result<Option<DeviceInfo>, HardwareError> {
        if !self.is_connected() {
            return Ok(None);
        }

        let command = HardwareCommand::get_info();
        let response = self.send_command(command).await?;

        if !response.success {
            return Err(HardwareError::Protocol(
                response.error.unwrap_or_else(|| "Failed to get device info".to_string())
            ));
        }

        Ok(self.current_device.clone())
    }

    /// Get public key from hardware
    pub async fn get_public_key(&self) -> Result<Vec<u8>, HardwareError> {
        let command = HardwareCommand::generate_keypair();
        let response = self.send_command(command).await?;

        if !response.success {
            return Err(HardwareError::Protocol(
                response.error.unwrap_or_else(|| "Failed to get public key".to_string())
            ));
        }

        response.get_public_key()
            .ok_or_else(|| HardwareError::InvalidResponse("No public key in response".to_string()))
    }

    /// Set encryption mode on hardware
    pub async fn set_encryption_mode(&self, mode: EncryptionMode) -> Result<(), HardwareError> {
        let command = HardwareCommand::set_mode(mode);
        let response = self.send_command(command).await?;

        if !response.success {
            return Err(HardwareError::Protocol(
                response.error.unwrap_or_else(|| "Failed to set mode".to_string())
            ));
        }

        Ok(())
    }

    /// Test hardware connectivity
    pub async fn test_connectivity(&mut self) -> Result<bool, HardwareError> {
        if let Some(comm) = &self.communication {
            let mut comm_guard = comm.lock();
            return comm_guard.test_communication().await;
        }
        
        Ok(false)
    }

    /// Get hardware statistics
    pub fn get_statistics(&self) -> HardwareStatistics {
        HardwareStatistics {
            connected: self.is_connected(),
            device_count: self.device_cache.len(),
            last_scan: self.last_scan.map(|t| t.elapsed().as_secs()),
            current_device: self.current_device.as_ref().map(|d| d.device_id.clone()),
        }
    }
}

/// Hardware statistics for monitoring
#[derive(Debug, serde::Serialize)]
pub struct HardwareStatistics {
    pub connected: bool,
    pub device_count: usize,
    pub last_scan: Option<u64>,
    pub current_device: Option<String>,
}