use tauri::{command, State};
use serde::{Deserialize, Serialize};
use reqwest;
use tracing::{info, error};

use crate::state::AppState;

const BACKEND_URL: &str = "http://localhost:8081/api";

#[derive(Debug, Serialize, Deserialize)]
pub struct AddContactRequest {
    pub user_id: String,
    pub contact_user_id: String,
    pub display_name: String,
    pub public_key: String, // Hex encoded
    pub notes: Option<String>,
}

/// Add a new contact via backend API
#[command]
pub async fn add_contact(
    _state: State<'_, AppState>,
    request: AddContactRequest,
) -> Result<serde_json::Value, String> {
    info!("Adding contact: {} for user: {}", request.contact_user_id, request.user_id);
    
    let client = reqwest::Client::new();
    
    #[derive(Serialize)]
    struct BackendRequest {
        #[serde(rename = "contactUserId")]
        contact_user_id: String,
        #[serde(rename = "displayName")]
        display_name: String,
        #[serde(rename = "publicKey")]
        public_key: String,
        notes: Option<String>,
    }
    
    let backend_request = BackendRequest {
        contact_user_id: request.contact_user_id,
        display_name: request.display_name,
        public_key: request.public_key,
        notes: request.notes,
    };
    
    match client
        .post(&format!("{}/users/{}/contacts", BACKEND_URL, request.user_id))
        .json(&backend_request)
        .send()
        .await
    {
        Ok(response) => {
            if response.status().is_success() {
                match response.json::<serde_json::Value>().await {
                    Ok(json) => Ok(json),
                    Err(e) => {
                        error!("Failed to parse add contact response: {}", e);
                        Err(format!("Failed to parse response: {}", e))
                    }
                }
            } else {
                error!("Backend add contact error: {}", response.status());
                Err(format!("Backend error: {}", response.status()))
            }
        }
        Err(e) => {
            error!("Failed to add contact: {}", e);
            Err(format!("Network error: {}", e))
        }
    }
}

/// Get all contacts for a user via backend API
#[command]
pub async fn get_contacts(
    _state: State<'_, AppState>,
    user_id: String,
) -> Result<serde_json::Value, String> {
    info!("Getting contacts for user: {}", user_id);
    
    let client = reqwest::Client::new();
    
    match client
        .get(&format!("{}/users/{}/contacts", BACKEND_URL, user_id))
        .send()
        .await
    {
        Ok(response) => {
            if response.status().is_success() {
                match response.json::<serde_json::Value>().await {
                    Ok(json) => Ok(json),
                    Err(e) => {
                        error!("Failed to parse contacts response: {}", e);
                        Err(format!("Failed to parse response: {}", e))
                    }
                }
            } else {
                error!("Backend get contacts error: {}", response.status());
                Err(format!("Backend error: {}", response.status()))
            }
        }
        Err(e) => {
            error!("Failed to get contacts: {}", e);
            Err(format!("Network error: {}", e))
        }
    }
}

/// Remove a contact via backend API
#[command]
pub async fn remove_contact(
    _state: State<'_, AppState>,
    user_id: String,
    contact_user_id: String,
) -> Result<serde_json::Value, String> {
    info!("Removing contact: {} for user: {}", contact_user_id, user_id);
    
    let client = reqwest::Client::new();
    
    match client
        .delete(&format!("{}/users/{}/contacts/{}", BACKEND_URL, user_id, contact_user_id))
        .send()
        .await
    {
        Ok(response) => {
            if response.status().is_success() {
                match response.json::<serde_json::Value>().await {
                    Ok(json) => Ok(json),
                    Err(e) => {
                        error!("Failed to parse remove contact response: {}", e);
                        Err(format!("Failed to parse response: {}", e))
                    }
                }
            } else {
                error!("Backend remove contact error: {}", response.status());
                Err(format!("Backend error: {}", response.status()))
            }
        }
        Err(e) => {
            error!("Failed to remove contact: {}", e);
            Err(format!("Network error: {}", e))
        }
    }
}