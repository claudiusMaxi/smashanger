use tauri::{command, State, Window};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use reqwest;
use tracing::{info, error};

use crate::state::AppState;

const BACKEND_URL: &str = "http://localhost:8081/api";

#[derive(Debug, Serialize, Deserialize)]
pub struct SendMessageRequest {
    pub recipient: String,
    pub message: String,
    pub recipient_public_key: String,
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
    pub encrypted_data: serde_json::Value,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DecryptMessageResponse {
    pub success: bool,
    pub plaintext: Option<String>,
    pub displayed_on_hardware: bool,
    pub error: Option<String>,
}

/// Send an encrypted message via backend API
#[command]
pub async fn send_message(
    _state: State<'_, AppState>,
    request: SendMessageRequest,
) -> Result<MessageResponse, String> {
    info!("Sending message to: {}", request.recipient);
    
    let client = reqwest::Client::new();
    
    #[derive(Serialize)]
    struct BackendRequest {
        recipient: String,
        message: String,
        #[serde(rename = "recipientPublicKey")]
        recipient_public_key: String,
    }
    
    let backend_request = BackendRequest {
        recipient: request.recipient,
        message: request.message,
        recipient_public_key: request.recipient_public_key,
    };
    
    match client
        .post(&format!("{}/messaging/send", BACKEND_URL))
        .json(&backend_request)
        .send()
        .await
    {
        Ok(response) => {
            if response.status().is_success() {
                match response.json::<serde_json::Value>().await {
                    Ok(json) => {
                        let success = json["success"].as_bool().unwrap_or(false);
                        if success {
                            Ok(MessageResponse {
                                message_id: json["message_id"].as_str().unwrap_or("").to_string(),
                                success: true,
                                error: None,
                            })
                        } else {
                            Ok(MessageResponse {
                                message_id: String::new(),
                                success: false,
                                error: json["error"].as_str().map(|s| s.to_string()),
                            })
                        }
                    }
                    Err(e) => {
                        error!("Failed to parse backend response: {}", e);
                        Err(format!("Failed to parse response: {}", e))
                    }
                }
            } else {
                error!("Backend returned error: {}", response.status());
                Ok(MessageResponse {
                    message_id: String::new(),
                    success: false,
                    error: Some(format!("Backend error: {}", response.status())),
                })
            }
        }
        Err(e) => {
            error!("Failed to send message to backend: {}", e);
            Ok(MessageResponse {
                message_id: String::new(),
                success: false,
                error: Some(format!("Network error: {}", e)),
            })
        }
    }
}

/// Decrypt and display a message via backend API
#[command]
pub async fn decrypt_message(
    _state: State<'_, AppState>,
    window: Window,
    request: DecryptMessageRequest,
) -> Result<DecryptMessageResponse, String> {
    info!("Decrypting message: {}", request.message_id);
    
    let client = reqwest::Client::new();
    
    #[derive(Serialize)]
    struct BackendRequest {
        message_id: String,
        #[serde(rename = "encryptedData")]
        encrypted_data: serde_json::Value,
    }
    
    let backend_request = BackendRequest {
        message_id: request.message_id.clone(),
        encrypted_data: request.encrypted_data,
    };
    
    match client
        .post(&format!("{}/messaging/decrypt", BACKEND_URL))
        .json(&backend_request)
        .send()
        .await
    {
        Ok(response) => {
            if response.status().is_success() {
                match response.json::<serde_json::Value>().await {
                    Ok(json) => {
                        let success = json["success"].as_bool().unwrap_or(false);
                        let displayed_on_hardware = json["displayed_on_hardware"].as_bool().unwrap_or(false);
                        let plaintext = json["plaintext"].as_str().map(|s| s.to_string());
                        
                        // If plaintext is returned for temporary display, schedule clearing
                        if let Some(ref text) = plaintext {
                            if !displayed_on_hardware {
                                let window_clone = window.clone();
                                let message_id_clone = request.message_id.clone();
                                tokio::spawn(async move {
                                    tokio::time::sleep(tokio::time::Duration::from_secs(10)).await;
                                    let _ = window_clone.emit("clear-plaintext", message_id_clone);
                                });
                            }
                        }
                        
                        Ok(DecryptMessageResponse {
                            success,
                            plaintext,
                            displayed_on_hardware,
                            error: json["error"].as_str().map(|s| s.to_string()),
                        })
                    }
                    Err(e) => {
                        error!("Failed to parse decrypt response: {}", e);
                        Ok(DecryptMessageResponse {
                            success: false,
                            plaintext: None,
                            displayed_on_hardware: false,
                            error: Some(format!("Failed to parse response: {}", e)),
                        })
                    }
                }
            } else {
                error!("Backend decrypt error: {}", response.status());
                Ok(DecryptMessageResponse {
                    success: false,
                    plaintext: None,
                    displayed_on_hardware: false,
                    error: Some(format!("Backend error: {}", response.status())),
                })
            }
        }
        Err(e) => {
            error!("Failed to decrypt message via backend: {}", e);
            Ok(DecryptMessageResponse {
                success: false,
                plaintext: None,
                displayed_on_hardware: false,
                error: Some(format!("Network error: {}", e)),
            })
        }
    }
}

/// Get message history for a conversation via backend API
#[command]
pub async fn get_messages(
    _state: State<'_, AppState>,
    conversation_id: String,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<serde_json::Value, String> {
    info!("Getting message history for conversation: {}", conversation_id);
    
    let client = reqwest::Client::new();
    let limit = limit.unwrap_or(50);
    let offset = offset.unwrap_or(0);
    
    match client
        .get(&format!("{}/conversations/{}/messages", BACKEND_URL, conversation_id))
        .query(&[("limit", limit.to_string()), ("offset", offset.to_string())])
        .send()
        .await
    {
        Ok(response) => {
            if response.status().is_success() {
                match response.json::<serde_json::Value>().await {
                    Ok(json) => Ok(json),
                    Err(e) => {
                        error!("Failed to parse message history response: {}", e);
                        Err(format!("Failed to parse response: {}", e))
                    }
                }
            } else {
                error!("Backend message history error: {}", response.status());
                Err(format!("Backend error: {}", response.status()))
            }
        }
        Err(e) => {
            error!("Failed to get message history: {}", e);
            Err(format!("Network error: {}", e))
        }
    }
}

/// Store a message in the backend
#[command]
pub async fn store_message(
    _state: State<'_, AppState>,
    conversation_id: String,
    message_id: String,
    sender_id: String,
    content: String,
    message_type: Option<String>,
    metadata: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    info!("Storing message {} in conversation {}", message_id, conversation_id);
    
    let client = reqwest::Client::new();
    
    #[derive(Serialize)]
    struct StoreMessageRequest {
        #[serde(rename = "messageId")]
        message_id: String,
        #[serde(rename = "senderId")]
        sender_id: String,
        content: String,
        #[serde(rename = "messageType")]
        message_type: String,
        metadata: serde_json::Value,
    }
    
    let request_body = StoreMessageRequest {
        message_id,
        sender_id,
        content,
        message_type: message_type.unwrap_or_else(|| "text".to_string()),
        metadata: metadata.unwrap_or_else(|| serde_json::json!({})),
    };
    
    match client
        .post(&format!("{}/conversations/{}/messages", BACKEND_URL, conversation_id))
        .json(&request_body)
        .send()
        .await
    {
        Ok(response) => {
            if response.status().is_success() {
                match response.json::<serde_json::Value>().await {
                    Ok(json) => Ok(json),
                    Err(e) => {
                        error!("Failed to parse store message response: {}", e);
                        Err(format!("Failed to parse response: {}", e))
                    }
                }
            } else {
                error!("Backend store message error: {}", response.status());
                Err(format!("Backend error: {}", response.status()))
            }
        }
        Err(e) => {
            error!("Failed to store message: {}", e);
            Err(format!("Network error: {}", e))
        }
    }
}