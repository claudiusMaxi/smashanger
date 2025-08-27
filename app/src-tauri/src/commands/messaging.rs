use tauri::{command, State, Window};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::state::AppState;

#[derive(Debug, Serialize, Deserialize)]
pub struct SendMessageRequest {
    pub recipient: String,
    pub message: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MessageResponse {
    pub message_id: String,
    pub success: bool,
    pub error: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DecryptMessageRequest {
    pub message_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DecryptMessageResponse {
    pub success: bool,
    pub plaintext: Option<String>,
    pub displayed_on_hardware: bool,
    pub error: Option<String>,
}

/// Send an encrypted message
#[command]
pub async fn send_message(
    state: State<'_, AppState>,
    request: SendMessageRequest,
) -> Result<MessageResponse, String> {
    let hardware = state.hardware.lock();
    let storage = state.storage.lock();
    let network = state.network.lock();
    
    // Check if hardware is connected
    if !hardware.is_connected() {
        return Ok(MessageResponse {
            message_id: String::new(),
            success: false,
            error: Some("Hardware not connected".to_string()),
        });
    }
    
    // Get recipient's public key from storage
    let recipient_pubkey = match storage.get_contact_public_key(&request.recipient).await {
        Ok(Some(key)) => key,
        Ok(None) => {
            return Ok(MessageResponse {
                message_id: String::new(),
                success: false,
                error: Some("Recipient not found".to_string()),
            });
        }
        Err(e) => {
            return Ok(MessageResponse {
                message_id: String::new(),
                success: false,
                error: Some(format!("Storage error: {}", e)),
            });
        }
    };
    
    // Encrypt message using hardware
    match hardware.encrypt_data(request.message.as_bytes(), &recipient_pubkey).await {
        Ok(encrypted_data) => {
            // Generate message ID
            let message_id = Uuid::new_v4().to_string();
            
            // Store message locally
            if let Err(e) = storage.store_encrypted_message(&message_id, &request.recipient, &encrypted_data).await {
                return Ok(MessageResponse {
                    message_id: String::new(),
                    success: false,
                    error: Some(format!("Failed to store message: {}", e)),
                });
            }
            
            // Send via network (if connected)
            // This would be implemented when the network module is complete
            
            Ok(MessageResponse {
                message_id,
                success: true,
                error: None,
            })
        }
        Err(e) => {
            Ok(MessageResponse {
                message_id: String::new(),
                success: false,
                error: Some(format!("Encryption failed: {}", e)),
            })
        }
    }
}

/// Decrypt and display a message
#[command]
pub async fn decrypt_message(
    state: State<'_, AppState>,
    window: Window,
    request: DecryptMessageRequest,
) -> Result<DecryptMessageResponse, String> {
    let hardware = state.hardware.lock();
    let storage = state.storage.lock();
    let settings = state.storage.lock(); // Settings are stored in storage
    
    // Check if hardware is connected
    if !hardware.is_connected() {
        return Ok(DecryptMessageResponse {
            success: false,
            plaintext: None,
            displayed_on_hardware: false,
            error: Some("Hardware not connected".to_string()),
        });
    }
    
    // Get message from storage
    let encrypted_message = match storage.get_encrypted_message(&request.message_id).await {
        Ok(Some(msg)) => msg,
        Ok(None) => {
            return Ok(DecryptMessageResponse {
                success: false,
                plaintext: None,
                displayed_on_hardware: false,
                error: Some("Message not found".to_string()),
            });
        }
        Err(e) => {
            return Ok(DecryptMessageResponse {
                success: false,
                plaintext: None,
                displayed_on_hardware: false,
                error: Some(format!("Storage error: {}", e)),
            });
        }
    };
    
    // Get encryption mode from settings
    let encryption_mode = settings.get_encryption_mode().await
        .unwrap_or(crate::hardware::protocol::EncryptionMode::Strict);
    
    match encryption_mode {
        crate::hardware::protocol::EncryptionMode::Strict => {
            // Send to hardware display only
            match hardware.decrypt_data(
                &encrypted_message.ciphertext,
                &encrypted_message.nonce,
                &encrypted_message.sender_pubkey
            ).await {
                Ok(_) => {
                    // In strict mode, decrypted data stays on hardware
                    Ok(DecryptMessageResponse {
                        success: true,
                        plaintext: None,
                        displayed_on_hardware: true,
                        error: None,
                    })
                }
                Err(e) => {
                    Ok(DecryptMessageResponse {
                        success: false,
                        plaintext: None,
                        displayed_on_hardware: false,
                        error: Some(format!("Decryption failed: {}", e)),
                    })
                }
            }
        }
        crate::hardware::protocol::EncryptionMode::Temporary => {
            // Decrypt and return plaintext for temporary display
            match hardware.decrypt_data(
                &encrypted_message.ciphertext,
                &encrypted_message.nonce,
                &encrypted_message.sender_pubkey
            ).await {
                Ok(plaintext_data) => {
                    let plaintext = String::from_utf8_lossy(&plaintext_data).to_string();
                    
                    // Schedule automatic clearing
                    let window_clone = window.clone();
                    let message_id_clone = request.message_id.clone();
                    tokio::spawn(async move {
                        tokio::time::sleep(tokio::time::Duration::from_secs(10)).await;
                        let _ = window_clone.emit("clear-plaintext", message_id_clone);
                    });
                    
                    Ok(DecryptMessageResponse {
                        success: true,
                        plaintext: Some(plaintext),
                        displayed_on_hardware: false,
                        error: None,
                    })
                }
                Err(e) => {
                    Ok(DecryptMessageResponse {
                        success: false,
                        plaintext: None,
                        displayed_on_hardware: false,
                        error: Some(format!("Decryption failed: {}", e)),
                    })
                }
            }
        }
    }
}

/// Get message history for a conversation
#[command]
pub async fn get_messages(
    state: State<'_, AppState>,
    contact_id: String,
    limit: Option<u32>,
) -> Result<Vec<crate::storage::Message>, String> {
    let storage = state.storage.lock();
    
    storage.get_messages_for_contact(&contact_id, limit.unwrap_or(50)).await
        .map_err(|e| e.to_string())
}

/// Mark message as read
#[command]
pub async fn mark_message_read(
    state: State<'_, AppState>,
    message_id: String,
) -> Result<bool, String> {
    let storage = state.storage.lock();
    
    storage.mark_message_read(&message_id).await
        .map_err(|e| e.to_string())
}