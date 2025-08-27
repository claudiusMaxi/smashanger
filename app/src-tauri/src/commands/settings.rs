use tauri::{command, State};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use crate::state::AppState;

#[derive(Debug, Serialize, Deserialize)]
pub struct UpdateSettingRequest {
    pub key: String,
    pub value: String,
}

/// Get all settings
#[command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    let storage = state.storage.lock();
    
    storage.get_settings().await
        .map_err(|e| e.to_string())
}

/// Update a specific setting
#[command]
pub async fn update_settings(
    state: State<'_, AppState>,
    request: UpdateSettingRequest,
) -> Result<bool, String> {
    let storage = state.storage.lock();
    
    storage.update_setting(&request.key, &request.value).await
        .map_err(|e| e.to_string())?;
    
    Ok(true)
}