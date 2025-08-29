// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Arc;
use parking_lot::Mutex;
use tauri::{Manager, State};
use tracing::{info, error};

mod hardware;
mod crypto;
mod storage;
mod network;
mod commands;
mod state;

use hardware::HardwareManager;
use crypto::CryptoManager;
use storage::StorageManager;
use network::NetworkManager;
use state::AppState;

#[tokio::main]
async fn main() {
    // Initialize logging
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    info!("Starting Smashanger application");

    // Initialize application state
    let hardware_manager = Arc::new(Mutex::new(HardwareManager::new()));
    let crypto_manager = Arc::new(Mutex::new(CryptoManager::new()));
    let storage_manager = Arc::new(Mutex::new(StorageManager::new().await));
    let network_manager = Arc::new(Mutex::new(NetworkManager::new()));

    let app_state = AppState {
        hardware: hardware_manager,
        crypto: crypto_manager,
        storage: storage_manager,
        network: network_manager,
    };

    tauri::Builder::default()
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            commands::hardware::scan_hardware,
            commands::hardware::hardware_command,
            commands::messaging::send_message,
            commands::messaging::decrypt_message,
            commands::messaging::get_messages,
            commands::messaging::store_message,
            commands::contacts::add_contact,
            commands::contacts::get_contacts,
            commands::contacts::remove_contact,
            commands::settings::get_settings,
            commands::settings::update_settings,
        ])
        .setup(|app| {
            let app_handle = app.handle();
            
            // Start hardware scanning in background
            tokio::spawn(async move {
                let state: State<AppState> = app_handle.state();
                let mut hardware = state.hardware.lock();
                
                loop {
                    if let Err(e) = hardware.scan_for_devices().await {
                        error!("Hardware scan error: {}", e);
                    }
                    tokio::time::sleep(tokio::time::Duration::from_secs(5)).await;
                }
            });
            
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}