use serde::{Deserialize, Serialize};
use serialport::{SerialPort, SerialPortBuilder};
use std::io::{Read, Write};
use std::time::{Duration, Instant};
use tracing::{debug, error, warn};

use super::protocol::{HardwareCommand, HardwareResponse};
use super::HardwareError;

/// Serial communication manager
pub struct SerialCommunication {
    port: Box<dyn SerialPort>,
    timeout: Duration,
    buffer: Vec<u8>,
}

impl SerialCommunication {
    /// Create new serial communication instance
    pub fn new(port_name: &str, baud_rate: u32) -> Result<Self, HardwareError> {
        debug!("Opening serial port: {} at {} baud", port_name, baud_rate);
        
        let port = serialport::new(port_name, baud_rate)
            .timeout(Duration::from_millis(1000))
            .open()
            .map_err(HardwareError::Communication)?;
        
        Ok(Self {
            port,
            timeout: Duration::from_millis(5000), // 5 second timeout for commands
            buffer: Vec::with_capacity(4096),
        })
    }

    /// Send command and wait for response
    pub async fn send_command(&mut self, command: HardwareCommand) -> Result<HardwareResponse, HardwareError> {
        // Serialize command to JSON
        let command_json = serde_json::to_string(&command)
            .map_err(|e| HardwareError::Protocol(format!("Failed to serialize command: {}", e)))?;
        
        debug!("Sending command: {}", command_json);
        
        // Send command
        self.port.write_all(command_json.as_bytes())
            .map_err(HardwareError::Communication)?;
        self.port.write_all(b"\n")
            .map_err(HardwareError::Communication)?;
        self.port.flush()
            .map_err(HardwareError::Communication)?;
        
        // Wait for response
        let response = self.read_response().await?;
        
        debug!("Received response");
        Ok(response)
    }

    /// Read response from hardware with timeout
    async fn read_response(&mut self) -> Result<HardwareResponse, HardwareError> {
        let start_time = Instant::now();
        self.buffer.clear();
        
        while start_time.elapsed() < self.timeout {
            // Try to read more data
            let mut temp_buffer = [0u8; 256];
            match self.port.read(&mut temp_buffer) {
                Ok(bytes_read) => {
                    self.buffer.extend_from_slice(&temp_buffer[..bytes_read]);
                    
                    // Look for complete JSON message (ending with newline)
                    if let Some(newline_pos) = self.buffer.iter().position(|&b| b == b'\n') {
                        let message = &self.buffer[..newline_pos];
                        let message_str = String::from_utf8_lossy(message);
                        
                        debug!("Raw response: {}", message_str);
                        
                        // Parse JSON response
                        match serde_json::from_str::<HardwareResponse>(&message_str) {
                            Ok(response) => {
                                // Remove processed data from buffer
                                self.buffer.drain(..=newline_pos);
                                return Ok(response);
                            }
                            Err(e) => {
                                // Try parsing as simple format for backward compatibility
                                warn!("JSON parse error: {}, trying simple format", e);
                                return self.parse_simple_response(&message_str);
                            }
                        }
                    }
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::TimedOut => {
                    // Continue waiting
                    tokio::time::sleep(Duration::from_millis(10)).await;
                    continue;
                }
                Err(e) => {
                    error!("Serial read error: {}", e);
                    return Err(HardwareError::Communication(e.into()));
                }
            }
        }
        
        Err(HardwareError::Timeout)
    }

    /// Parse simple response format (for basic compatibility)
    fn parse_simple_response(&self, response: &str) -> Result<HardwareResponse, HardwareError> {
        let response = response.trim();
        
        if response.starts_with("{\"status\":\"OK\"") {
            Ok(HardwareResponse {
                success: true,
                data: None,
                error: None,
            })
        } else if response.starts_with("{\"status\":\"ERROR\"") {
            // Try to extract error message
            let error_msg = if let Some(start) = response.find("\"message\":\"") {
                let start = start + 11; // length of "\"message\":\""
                if let Some(end) = response[start..].find("\"") {
                    response[start..start + end].to_string()
                } else {
                    "Unknown error".to_string()
                }
            } else {
                "Unknown error".to_string()
            };
            
            Ok(HardwareResponse {
                success: false,
                data: None,
                error: Some(error_msg),
            })
        } else {
            // Assume it's data if it doesn't match error patterns
            Ok(HardwareResponse {
                success: true,
                data: Some(response.as_bytes().to_vec()),
                error: None,
            })
        }
    }

    /// Test communication with hardware
    pub async fn test_communication(&mut self) -> Result<bool, HardwareError> {
        let ping_command = HardwareCommand {
            cmd: "GET_INFO".to_string(),
            data: Vec::new(),
        };
        
        match self.send_command(ping_command).await {
            Ok(response) => Ok(response.success),
            Err(_) => Ok(false),
        }
    }

    /// Get serial port information
    pub fn get_port_info(&self) -> String {
        format!("Serial port: timeout={}ms", self.timeout.as_millis())
    }
}

impl Drop for SerialCommunication {
    fn drop(&mut self) {
        debug!("Closing serial communication");
        // Port will be automatically closed when dropped
    }
}