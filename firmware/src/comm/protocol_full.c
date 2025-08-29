#include "protocol.h"
#include "config.h"
#include "tropic01.h"
#include "gc9a01.h"
#include "pico/time.h"
#include "tusb.h"
#include <string.h>
#include <stdio.h>
#include <cJSON/cJSON.h>

// Protocol constants
#define PROTOCOL_VERSION        "1.0.0"
#define MAX_COMMAND_SIZE        1024
#define MAX_RESPONSE_SIZE       2048
#define COMMAND_TIMEOUT_MS      5000

// Command types
#define CMD_GET_INFO            "get_info"
#define CMD_GET_STATUS          "get_status"
#define CMD_GENERATE_KEYPAIR    "generate_keypair"
#define CMD_GET_PUBKEY          "get_public_key"
#define CMD_ENCRYPT             "encrypt"
#define CMD_DECRYPT             "decrypt"
#define CMD_GET_RANDOM          "get_random"
#define CMD_DISPLAY_MESSAGE     "display_message"
#define CMD_CLEAR_DISPLAY       "clear_display"
#define CMD_SET_SECURITY_MODE   "set_security_mode"

// Security modes
typedef enum {
    SECURITY_MODE_STRICT,       // No plaintext over USB
    SECURITY_MODE_TEMPORARY,    // Allow temporary plaintext display
    SECURITY_MODE_DEVELOPMENT   // Allow full plaintext (dev only)
} security_mode_t;

// Static variables
static bool protocol_initialized = false;
static security_mode_t current_security_mode = SECURITY_MODE_STRICT;
static char rx_buffer[MAX_COMMAND_SIZE];
static char tx_buffer[MAX_RESPONSE_SIZE];
static size_t rx_len = 0;
static bool command_pending = false;

// Forward declarations
static int handle_get_info(const cJSON *params, cJSON *response);
static int handle_get_status(const cJSON *params, cJSON *response);
static int handle_generate_keypair(const cJSON *params, cJSON *response);
static int handle_encrypt(const cJSON *params, cJSON *response);
static int handle_decrypt(const cJSON *params, cJSON *response);
static int handle_get_random(const cJSON *params, cJSON *response);
static int handle_display_message(const cJSON *params, cJSON *response);
static int handle_clear_display(const cJSON *params, cJSON *response);
static int send_error_response(const char *error_code, const char *message);
static int send_success_response(const cJSON *data);
static void bytes_to_hex_string(const uint8_t *bytes, size_t len, char *hex_str);
static int hex_string_to_bytes(const char *hex_str, uint8_t *bytes, size_t max_len);

int protocol_init(void) {
    if (protocol_initialized) {
        return 0;
    }
    
    // Initialize USB CDC
    tusb_init();
    
    // Clear buffers
    memset(rx_buffer, 0, sizeof(rx_buffer));
    memset(tx_buffer, 0, sizeof(tx_buffer));
    rx_len = 0;
    command_pending = false;
    
    protocol_initialized = true;
    
    printf("Protocol initialized (version %s)\n", PROTOCOL_VERSION);
    return 0;
}

int protocol_handle_command(const uint8_t *cmd, size_t len, uint8_t *response) {
    if (!protocol_initialized) {
        return -1;
    }
    
    // Handle USB CDC communication
    tud_task();
    
    if (!tud_cdc_connected()) {
        return 0; // No USB connection
    }
    
    // Read incoming data
    if (tud_cdc_available() && !command_pending) {
        size_t bytes_read = tud_cdc_read(rx_buffer + rx_len, sizeof(rx_buffer) - rx_len - 1);
        rx_len += bytes_read;
        rx_buffer[rx_len] = '\0';
        
        // Check for complete JSON command (look for newline)
        char *newline = strchr(rx_buffer, '\n');
        if (newline) {
            *newline = '\0';
            command_pending = true;
            
            printf("Received command: %s\n", rx_buffer);
            
            // Parse and handle JSON command
            cJSON *json = cJSON_Parse(rx_buffer);
            if (!json) {
                send_error_response("PARSE_ERROR", "Invalid JSON");
                command_pending = false;
                rx_len = 0;
                return -1;
            }
            
            // Extract command and parameters
            cJSON *cmd_json = cJSON_GetObjectItem(json, "command");
            cJSON *params = cJSON_GetObjectItem(json, "params");
            cJSON *id = cJSON_GetObjectItem(json, "id");
            
            if (!cmd_json || !cJSON_IsString(cmd_json)) {
                send_error_response("INVALID_COMMAND", "Missing or invalid command");
                cJSON_Delete(json);
                command_pending = false;
                rx_len = 0;
                return -1;
            }
            
            const char *command = cmd_json->valuestring;
            
            // Create response object
            cJSON *response_json = cJSON_CreateObject();
            
            // Add ID if present (for request/response matching)
            if (id) {
                cJSON_AddItemToObject(response_json, "id", cJSON_Duplicate(id, true));
            }
            
            // Handle different commands
            int result = 0;
            if (strcmp(command, CMD_GET_INFO) == 0) {
                result = handle_get_info(params, response_json);
            } else if (strcmp(command, CMD_GET_STATUS) == 0) {
                result = handle_get_status(params, response_json);
            } else if (strcmp(command, CMD_GENERATE_KEYPAIR) == 0) {
                result = handle_generate_keypair(params, response_json);
            } else if (strcmp(command, CMD_ENCRYPT) == 0) {
                result = handle_encrypt(params, response_json);
            } else if (strcmp(command, CMD_DECRYPT) == 0) {
                result = handle_decrypt(params, response_json);
            } else if (strcmp(command, CMD_GET_RANDOM) == 0) {
                result = handle_get_random(params, response_json);
            } else if (strcmp(command, CMD_DISPLAY_MESSAGE) == 0) {
                result = handle_display_message(params, response_json);
            } else if (strcmp(command, CMD_CLEAR_DISPLAY) == 0) {
                result = handle_clear_display(params, response_json);
            } else {
                cJSON_AddStringToObject(response_json, "status", "error");
                cJSON_AddStringToObject(response_json, "error", "UNKNOWN_COMMAND");
                cJSON_AddStringToObject(response_json, "message", "Unknown command");
                result = -1;
            }
            
            // Send response
            if (result == 0) {
                char *response_str = cJSON_Print(response_json);
                if (response_str) {
                    tud_cdc_write(response_str, strlen(response_str));
                    tud_cdc_write("\n", 1);
                    tud_cdc_write_flush();
                    free(response_str);
                }
            }
            
            // Cleanup
            cJSON_Delete(json);
            cJSON_Delete(response_json);
            command_pending = false;
            rx_len = 0;
        }
    }
    
    return 0;
}

static int handle_get_info(const cJSON *params, cJSON *response) {
    (void)params; // Unused
    
    cJSON_AddStringToObject(response, "status", "success");
    
    cJSON *data = cJSON_CreateObject();
    cJSON_AddStringToObject(data, "device_type", "smashanger");
    cJSON_AddStringToObject(data, "firmware_version", PROTOCOL_VERSION);
    cJSON_AddStringToObject(data, "hardware_version", "1.0");
    cJSON_AddBoolToObject(data, "tropic_ready", tropic01_is_ready());
    cJSON_AddBoolToObject(data, "display_ready", gc9a01_is_initialized());
    
    // Get TROPIC01 device info if available
    if (tropic01_is_ready()) {
        tropic_device_info_t tropic_info;
        if (tropic01_get_info(&tropic_info) == TROPIC_OK) {
            char version_str[32];
            snprintf(version_str, sizeof(version_str), "%d.%d.%d.%d",
                    tropic_info.firmware_version[0], tropic_info.firmware_version[1],
                    tropic_info.firmware_version[2], tropic_info.firmware_version[3]);
            cJSON_AddStringToObject(data, "tropic_firmware", version_str);
            
            char serial_str[16];
            snprintf(serial_str, sizeof(serial_str), "%08lX", tropic_info.serial_number);
            cJSON_AddStringToObject(data, "tropic_serial", serial_str);
        }
    }
    
    cJSON_AddItemToObject(response, "data", data);
    return 0;
}

static int handle_get_status(const cJSON *params, cJSON *response) {
    (void)params; // Unused
    
    cJSON_AddStringToObject(response, "status", "success");
    
    cJSON *data = cJSON_CreateObject();
    cJSON_AddBoolToObject(data, "initialized", protocol_initialized);
    cJSON_AddBoolToObject(data, "usb_connected", tud_cdc_connected());
    cJSON_AddBoolToObject(data, "tropic_ready", tropic01_is_ready());
    cJSON_AddBoolToObject(data, "display_ready", gc9a01_is_initialized());
    
    const char *mode_str;
    switch (current_security_mode) {
        case SECURITY_MODE_STRICT:
            mode_str = "strict";
            break;
        case SECURITY_MODE_TEMPORARY:
            mode_str = "temporary";
            break;
        case SECURITY_MODE_DEVELOPMENT:
            mode_str = "development";
            break;
        default:
            mode_str = "unknown";
    }
    cJSON_AddStringToObject(data, "security_mode", mode_str);
    
    cJSON_AddItemToObject(response, "data", data);
    return 0;
}

static int handle_generate_keypair(const cJSON *params, cJSON *response) {
    (void)params; // Unused
    
    if (!tropic01_is_ready()) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "TROPIC_NOT_READY");
        cJSON_AddStringToObject(response, "message", "TROPIC01 not initialized");
        return -1;
    }
    
    tropic_keypair_t keypair;
    tropic_error_t result = tropic01_generate_keypair(&keypair);
    
    if (result != TROPIC_OK) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "KEYGEN_FAILED");
        cJSON_AddStringToObject(response, "message", tropic01_error_string(result));
        return -1;
    }
    
    cJSON_AddStringToObject(response, "status", "success");
    
    cJSON *data = cJSON_CreateObject();
    
    // Convert public key to hex string
    char pub_key_hex[TROPIC_PUBLIC_KEY_SIZE * 2 + 1];
    bytes_to_hex_string(keypair.public_key, TROPIC_PUBLIC_KEY_SIZE, pub_key_hex);
    cJSON_AddStringToObject(data, "public_key", pub_key_hex);
    
    // Only include private key in development mode
    if (current_security_mode == SECURITY_MODE_DEVELOPMENT) {
        char priv_key_hex[TROPIC_PRIVATE_KEY_SIZE * 2 + 1];
        bytes_to_hex_string(keypair.private_key, TROPIC_PRIVATE_KEY_SIZE, priv_key_hex);
        cJSON_AddStringToObject(data, "private_key", priv_key_hex);
    }
    
    cJSON_AddItemToObject(response, "data", data);
    
    // Clear sensitive data
    memset(&keypair, 0, sizeof(keypair));
    
    return 0;
}

static int handle_get_random(const cJSON *params, cJSON *response) {
    if (!tropic01_is_ready()) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "TROPIC_NOT_READY");
        cJSON_AddStringToObject(response, "message", "TROPIC01 not initialized");
        return -1;
    }
    
    // Get length parameter
    cJSON *length_json = cJSON_GetObjectItem(params, "length");
    int length = 32; // Default
    
    if (length_json && cJSON_IsNumber(length_json)) {
        length = length_json->valueint;
    }
    
    if (length <= 0 || length > 256) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "INVALID_LENGTH");
        cJSON_AddStringToObject(response, "message", "Length must be 1-256");
        return -1;
    }
    
    uint8_t random_data[256];
    tropic_error_t result = tropic01_get_random(random_data, length);
    
    if (result != TROPIC_OK) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "RANDOM_FAILED");
        cJSON_AddStringToObject(response, "message", tropic01_error_string(result));
        return -1;
    }
    
    cJSON_AddStringToObject(response, "status", "success");
    
    cJSON *data = cJSON_CreateObject();
    char hex_str[513]; // Max 256 bytes * 2 + null
    bytes_to_hex_string(random_data, length, hex_str);
    cJSON_AddStringToObject(data, "random", hex_str);
    cJSON_AddNumberToObject(data, "length", length);
    
    cJSON_AddItemToObject(response, "data", data);
    
    // Clear sensitive data
    memset(random_data, 0, sizeof(random_data));
    
    return 0;
}

static int handle_display_message(const cJSON *params, cJSON *response) {
    if (!gc9a01_is_initialized()) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "DISPLAY_NOT_READY");
        cJSON_AddStringToObject(response, "message", "Display not initialized");
        return -1;
    }
    
    cJSON *message_json = cJSON_GetObjectItem(params, "message");
    cJSON *secure_json = cJSON_GetObjectItem(params, "secure");
    
    if (!message_json || !cJSON_IsString(message_json)) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "INVALID_MESSAGE");
        cJSON_AddStringToObject(response, "message", "Message parameter required");
        return -1;
    }
    
    const char *message = message_json->valuestring;
    bool is_secure = secure_json && cJSON_IsTrue(secure_json);
    
    gc9a01_error_t result = gc9a01_display_security_message(message, is_secure);
    
    if (result != GC9A01_OK) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "DISPLAY_FAILED");
        cJSON_AddStringToObject(response, "message", gc9a01_error_string(result));
        return -1;
    }
    
    cJSON_AddStringToObject(response, "status", "success");
    cJSON *data = cJSON_CreateObject();
    cJSON_AddStringToObject(data, "message", "Message displayed");
    cJSON_AddBoolToObject(data, "secure", is_secure);
    cJSON_AddItemToObject(response, "data", data);
    
    return 0;
}

static int handle_clear_display(const cJSON *params, cJSON *response) {
    (void)params; // Unused
    
    if (!gc9a01_is_initialized()) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "DISPLAY_NOT_READY");
        cJSON_AddStringToObject(response, "message", "Display not initialized");
        return -1;
    }
    
    gc9a01_error_t result = gc9a01_clear(GC9A01_COLOR_BLACK);
    
    if (result != GC9A01_OK) {
        cJSON_AddStringToObject(response, "status", "error");
        cJSON_AddStringToObject(response, "error", "CLEAR_FAILED");
        cJSON_AddStringToObject(response, "message", gc9a01_error_string(result));
        return -1;
    }
    
    cJSON_AddStringToObject(response, "status", "success");
    cJSON *data = cJSON_CreateObject();
    cJSON_AddStringToObject(data, "message", "Display cleared");
    cJSON_AddItemToObject(response, "data", data);
    
    return 0;
}

// Utility functions
static void bytes_to_hex_string(const uint8_t *bytes, size_t len, char *hex_str) {
    for (size_t i = 0; i < len; i++) {
        sprintf(&hex_str[i * 2], "%02X", bytes[i]);
    }
    hex_str[len * 2] = '\0';
}

static int hex_string_to_bytes(const char *hex_str, uint8_t *bytes, size_t max_len) {
    size_t hex_len = strlen(hex_str);
    if (hex_len % 2 != 0 || hex_len / 2 > max_len) {
        return -1;
    }
    
    for (size_t i = 0; i < hex_len / 2; i++) {
        unsigned int byte;
        if (sscanf(&hex_str[i * 2], "%2x", &byte) != 1) {
            return -1;
        }
        bytes[i] = (uint8_t)byte;
    }
    
    return hex_len / 2;
}