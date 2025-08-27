use tauri::{command, State};
use serde::{Deserialize, Serialize};

use crate::state::AppState;
use crate::storage::Contact;

#[derive(Debug, Serialize, Deserialize)]
pub struct AddContactRequest {
    pub name: String,
    pub public_key: String, // Base64 encoded
}

/// Add a new contact
#[command]
pub async fn add_contact(
    state: State<'_, AppState>,
    request: AddContactRequest,
) -> Result<String, String> {
    let storage = state.storage.lock();
    
    // Decode public key from base64
    let public_key = base64::decode(&request.public_key)
        .map_err(|e| format!("Invalid public key: {}", e))?;
    
    let contact = Contact {
        id: uuid::Uuid::new_v4().to_string(),
        name: request.name,
        public_key,
        added_at: chrono::Utc::now().timestamp(),
        trusted: false,
    };
    
    storage.add_contact(contact).await
        .map_err(|e| e.to_string())
}

/// Get all contacts
#[command]
pub async fn get_contacts(state: State<'_, AppState>) -> Result<Vec<Contact>, String> {
    let storage = state.storage.lock();
    
    storage.get_contacts().await
        .map_err(|e| e.to_string())
}