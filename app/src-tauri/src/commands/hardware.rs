use tauri::{command, State};
use serde::{Deserialize, Serialize};

use crate::state::AppState;
use crate::hardware::{HardwareStatus, DeviceInfo};

#[derive(Debug, Serialize, Deserialize)]
pub struct HardwareCommandRequest {
    pub command: String,
    pub data: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct HardwareCommandResponse {
    pub success: bool,
    pub data: Option<String>,
    pub error: Option<String>,
}

/// Scan for available hardware devices
#[command]
pub async fn scan_hardware(state: State<'_, AppState>) -> Result<HardwareStatus, String> {
    let mut hardware = state.hardware.lock();
    
    // Perform scan
    hardware.scan_for_devices().await
        .map_err(|e| e.to_string())?;
    
    // Return current status
    Ok(hardware.get_status())
}

/// Send command to hardware device
#[command]
pub async fn hardware_command(
    state: State<'_, AppState>,
    command: String,
    data: Option<Vec<u8>>,
) -> Result<HardwareCommandResponse, String> {
    let hardware = state.hardware.lock();
    
    if !hardware.is_connected() {
        return Err("Hardware not connected".to_string());
    }
    
    let hw_command = crate::hardware::protocol::HardwareCommand {
        cmd: command,
        data: data.unwrap_or_default(),
    };
    
    match hardware.send_command(hw_command).await {
        Ok(response) => {
            Ok(HardwareCommandResponse {
                success: response.success,
                data: response.data.map(|d| base64::encode(d)),
                error: response.error,
            })
        }
        Err(e) => {
            Err(e.to_string())
        }
    }
}

/// Get hardware device information
#[command]
pub async fn get_device_info(state: State<'_, AppState>) -> Result<Option<DeviceInfo>, String> {
    let hardware = state.hardware.lock();
    
    hardware.get_device_info().await
        .map_err(|e| e.to_string())
}

/// Test hardware connectivity
#[command]
pub async fn test_hardware_connectivity(state: State<'_, AppState>) -> Result<bool, String> {
    let mut hardware = state.hardware.lock();
    
    hardware.test_connectivity().await
        .map_err(|e| e.to_string())
}

/// Get hardware statistics
#[command]
pub async fn get_hardware_statistics(state: State<'_, AppState>) -> Result<crate::hardware::commands::HardwareStatistics, String> {
    let hardware = state.hardware.lock();
    
    Ok(hardware.get_statistics())
}