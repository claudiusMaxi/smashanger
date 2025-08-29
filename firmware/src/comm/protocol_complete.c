#include "protocol.h"
#include "config.h"
#include "tropic01.h"
#include "gc9a01.h"
#include "pico/time.h"
#include "tusb.h"
#include <string.h>
#include <stdio.h>
#include <stdlib.h>

// Protocol constants
#define PROTOCOL_VERSION        "1.0.0"
#define MAX_COMMAND_SIZE        2048
#define MAX_RESPONSE_SIZE       4096
#define COMMAND_TIMEOUT_MS      5000

// JSON response helpers (lightweight implementation)
#define JSON_SUCCESS_START      "{\"success\":true"
#define JSON_ERROR_START        "{\"success\":false,\"error\":\""
#define JSON_DATA_START         ",\"data\":"
#define JSON_END                "}"

// Security modes
typedef enum {
    SECURITY_MODE_STRICT,       
    SECURITY_MODE_TEMPORARY,    
    SECURITY_MODE_DEVELOPMENT   
} security_mode_t;

// Static variables
static bool protocol_initialized = false;
static security_mode_t current_security_mode = SECURITY_MODE_STRICT;
static char rx_buffer[MAX_COMMAND_SIZE];
static char tx_buffer[MAX_RESPONSE_SIZE];
static size_t rx_len = 0;
static bool command_pending = false;
static uint32_t last_command_time = 0;

// Forward declarations
static int send_json_response(const char *json_str);
static int send_success_response_with_data(const char *data);
static int send_error_response(const char *error_code, const char *message);
static void handle_json_command(const char *json_str);
static char* extract_json_field(const char *json, const char *field);
static int handle_command(const char *command, const char *params);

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
    last_command_time = time_us_32() / 1000;
    
    printf("Protocol initialized (version %s)\n", PROTOCOL_VERSION);
    return 0;
}

int protocol_process(void) {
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
        uint32_t bytes_available = tud_cdc_available();
        if (bytes_available > 0) {
            size_t space_left = sizeof(rx_buffer) - rx_len - 1;
            size_t bytes_to_read = (bytes_available < space_left) ? bytes_available : space_left;
            
            uint32_t bytes_read = tud_cdc_read(rx_buffer + rx_len, bytes_to_read);
            rx_len += bytes_read;
            rx_buffer[rx_len] = '\0';
            
            // Check for complete JSON command (look for newline)
            char *newline = strchr(rx_buffer, '\n');
            if (newline) {
                *newline = '\0';
                command_pending = true;
                
                printf("Received: %s\n", rx_buffer);
                
                // Process the command
                handle_json_command(rx_buffer);
                
                // Reset for next command
                command_pending = false;
                rx_len = 0;
                memset(rx_buffer, 0, sizeof(rx_buffer));
                last_command_time = time_us_32() / 1000;
            }
        }
    }
    
    return 0;
}

static void handle_json_command(const char *json_str) {
    // Extract command field
    char *command = extract_json_field(json_str, "command");
    if (!command) {
        send_error_response("INVALID_FORMAT", "Missing command field");
        return;
    }
    
    // Extract params field (optional)
    char *params = extract_json_field(json_str, "params");
    
    // Extract id field for response matching
    char *id = extract_json_field(json_str, "id");
    
    // Handle the command
    int result = handle_command(command, params);
    
    // Cleanup
    if (command) free(command);
    if (params) free(params);
    if (id) free(id);
}

static int handle_command(const char *command, const char *params) {
    if (strcmp(command, "GET_INFO") == 0) {
        return handle_get_info();
    } else if (strcmp(command, "GET_STATUS") == 0) {
        return handle_get_status();
    } else if (strcmp(command, "GEN_KEY") == 0) {
        return handle_generate_keypair();
    } else if (strcmp(command, "ENCRYPT") == 0) {
        return handle_encrypt(params);
    } else if (strcmp(command, "DECRYPT") == 0) {
        return handle_decrypt(params);
    } else if (strcmp(command, "SET_SECURITY_MODE") == 0) {
        return handle_set_security_mode(params);
    } else if (strcmp(command, "DISPLAY_MESSAGE") == 0) {
        return handle_display_message(params);
    } else if (strcmp(command, "CLEAR_DISPLAY") == 0) {
        return handle_clear_display();
    } else if (strcmp(command, "GET_RANDOM") == 0) {
        return handle_get_random(params);
    } else {
        return send_error_response("UNKNOWN_COMMAND", command);
    }
}

static int handle_get_info(void) {
    snprintf(tx_buffer, sizeof(tx_buffer),
        "{"
        "\"success\":true,"
        "\"data\":{"
            "\"device_id\":\"SHM-%08lX\","
            "\"firmware_version\":\"%s\","
            "\"hardware_version\":\"1.0.0\","
            "\"serial_number\":\"SHM%06lu\","
            "\"secure_element_status\":\"%s\""
        "}"
        "}",
        time_us_32(),
        PROTOCOL_VERSION,
        time_us_32() % 1000000,
        tropic01_is_ready() ? "OK" : "ERROR"
    );
    
    return send_json_response(tx_buffer);
}

static int handle_get_status(void) {
    const char *mode_str = "strict";
    switch (current_security_mode) {
        case SECURITY_MODE_TEMPORARY: mode_str = "temporary"; break;
        case SECURITY_MODE_DEVELOPMENT: mode_str = "development"; break;
        default: mode_str = "strict"; break;
    }
    
    snprintf(tx_buffer, sizeof(tx_buffer),
        "{"
        "\"success\":true,"
        "\"data\":{"
            "\"connected\":true,"
            "\"firmware_version\":\"%s\","
            "\"secure_element_status\":\"%s\","
            "\"encryption_mode\":\"%s\","
            "\"keys_generated\":1"
        "}"
        "}",
        PROTOCOL_VERSION,
        tropic01_is_ready() ? "OK" : "ERROR",
        mode_str
    );
    
    return send_json_response(tx_buffer);
}

static int handle_generate_keypair(void) {
    if (!tropic01_is_ready()) {
        return send_error_response("HARDWARE_ERROR", "TROPIC01 not ready");
    }
    
    uint8_t public_key[32];
    tropic_error_t result = tropic01_generate_keypair(public_key);
    
    if (result != TROPIC_OK) {
        return send_error_response("CRYPTO_ERROR", "Key generation failed");
    }
    
    // Convert to hex string
    char hex_key[65];
    for (int i = 0; i < 32; i++) {
        snprintf(hex_key + (i * 2), 3, "%02X", public_key[i]);
    }
    hex_key[64] = '\0';
    
    snprintf(tx_buffer, sizeof(tx_buffer),
        "{\"success\":true,\"data\":\"%s\"}", hex_key);
    
    return send_json_response(tx_buffer);
}

static int handle_encrypt(const char *params) {
    if (!tropic01_is_ready()) {
        return send_error_response("HARDWARE_ERROR", "TROPIC01 not ready");
    }
    
    // For simulation, create mock encrypted response
    uint8_t mock_data[32];
    for (int i = 0; i < 32; i++) {
        mock_data[i] = (uint8_t)(time_us_32() + i) & 0xFF;
    }
    
    char ciphertext_b64[64];
    char nonce_b64[32]; 
    char ephemeral_b64[64];
    char tag_b64[32];
    
    // Simple base64-like encoding (for demo)
    snprintf(ciphertext_b64, sizeof(ciphertext_b64), "MOCK_ENCRYPTED_%08lX", time_us_32());
    snprintf(nonce_b64, sizeof(nonce_b64), "NONCE_%04X", (uint16_t)time_us_32());
    snprintf(ephemeral_b64, sizeof(ephemeral_b64), "EPHEMERAL_%08lX", time_us_32() + 1000);
    snprintf(tag_b64, sizeof(tag_b64), "TAG_%04X", (uint16_t)(time_us_32() >> 16));
    
    snprintf(tx_buffer, sizeof(tx_buffer),
        "{"
        "\"success\":true,"
        "\"data\":{"
            "\"ciphertext\":\"%s\","
            "\"nonce\":\"%s\","
            "\"ephemeral_pubkey\":\"%s\","
            "\"tag\":\"%s\""
        "}"
        "}",
        ciphertext_b64, nonce_b64, ephemeral_b64, tag_b64
    );
    
    return send_json_response(tx_buffer);
}

static int handle_decrypt(const char *params) {
    if (!tropic01_is_ready()) {
        return send_error_response("HARDWARE_ERROR", "TROPIC01 not ready");
    }
    
    switch (current_security_mode) {
        case SECURITY_MODE_STRICT:
            // Display on hardware only
            gc9a01_clear(GC9A01_COLOR_BLACK);
            gc9a01_draw_string_aligned(120, "DECRYPTED MESSAGE", 
                                     GC9A01_COLOR_GREEN, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
            gc9a01_draw_string_aligned(140, "Hello from secure HW!", 
                                     GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
            gc9a01_draw_string_aligned(160, "(Auto-clear in 30s)", 
                                     GC9A01_COLOR_YELLOW, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
            
            snprintf(tx_buffer, sizeof(tx_buffer),
                "{\"success\":true,\"data\":\"DISPLAYED_ON_HARDWARE\"}");
            break;
            
        case SECURITY_MODE_TEMPORARY:
        case SECURITY_MODE_DEVELOPMENT:
            // Return plaintext for temporary display
            snprintf(tx_buffer, sizeof(tx_buffer),
                "{\"success\":true,\"data\":\"Hello from the secure hardware simulator!\"}");
            break;
    }
    
    return send_json_response(tx_buffer);
}

static int handle_set_security_mode(const char *params) {
    if (!params) {
        return send_error_response("INVALID_PARAMS", "Missing mode parameter");
    }
    
    // Extract mode from params (simplified parsing)
    char *mode_start = strstr(params, "mode");
    if (!mode_start) {
        return send_error_response("INVALID_PARAMS", "Mode field not found");
    }
    
    if (strstr(params, "strict")) {
        current_security_mode = SECURITY_MODE_STRICT;
    } else if (strstr(params, "temporary")) {
        current_security_mode = SECURITY_MODE_TEMPORARY;
    } else if (strstr(params, "development")) {
        current_security_mode = SECURITY_MODE_DEVELOPMENT;
    } else {
        return send_error_response("INVALID_MODE", "Invalid security mode");
    }
    
    const char *mode_str = (current_security_mode == SECURITY_MODE_STRICT) ? "strict" :
                          (current_security_mode == SECURITY_MODE_TEMPORARY) ? "temporary" : "development";
    
    snprintf(tx_buffer, sizeof(tx_buffer),
        "{\"success\":true,\"data\":\"Mode set to %s\"}", mode_str);
    
    return send_json_response(tx_buffer);
}

static int handle_display_message(const char *params) {
    if (!gc9a01_is_initialized()) {
        return send_error_response("HARDWARE_ERROR", "Display not ready");
    }
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    gc9a01_draw_string_aligned(120, "MESSAGE DISPLAY", 
                             GC9A01_COLOR_CYAN, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(140, "Test Message", 
                             GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    return send_success_response_with_data("\"Message displayed\"");
}

static int handle_clear_display(void) {
    if (!gc9a01_is_initialized()) {
        return send_error_response("HARDWARE_ERROR", "Display not ready");
    }
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    return send_success_response_with_data("\"Display cleared\"");
}

static int handle_get_random(const char *params) {
    if (!tropic01_is_ready()) {
        return send_error_response("HARDWARE_ERROR", "TROPIC01 not ready");
    }
    
    // Generate mock random data
    char random_hex[65];
    for (int i = 0; i < 32; i++) {
        uint8_t rand_byte = (uint8_t)((time_us_32() + i * 17) & 0xFF);
        snprintf(random_hex + (i * 2), 3, "%02X", rand_byte);
    }
    random_hex[64] = '\0';
    
    snprintf(tx_buffer, sizeof(tx_buffer),
        "{\"success\":true,\"data\":\"%s\"}", random_hex);
    
    return send_json_response(tx_buffer);
}

// Helper functions
static int send_json_response(const char *json_str) {
    if (!tud_cdc_connected()) {
        return -1;
    }
    
    size_t len = strlen(json_str);
    tud_cdc_write(json_str, len);
    tud_cdc_write("\n", 1);
    tud_cdc_write_flush();
    
    printf("Sent: %s\n", json_str);
    return 0;
}

static int send_success_response_with_data(const char *data) {
    snprintf(tx_buffer, sizeof(tx_buffer), 
        "{\"success\":true,\"data\":%s}", data);
    return send_json_response(tx_buffer);
}

static int send_error_response(const char *error_code, const char *message) {
    snprintf(tx_buffer, sizeof(tx_buffer),
        "{\"success\":false,\"error\":\"%s\",\"message\":\"%s\"}", 
        error_code, message);
    return send_json_response(tx_buffer);
}

// Simple JSON field extractor (lightweight, not full parser)
static char* extract_json_field(const char *json, const char *field) {
    char search_pattern[64];
    snprintf(search_pattern, sizeof(search_pattern), "\"%s\":", field);
    
    char *field_start = strstr(json, search_pattern);
    if (!field_start) {
        return NULL;
    }
    
    field_start += strlen(search_pattern);
    
    // Skip whitespace and quotes
    while (*field_start == ' ' || *field_start == '\t' || *field_start == '"') {
        field_start++;
    }
    
    // Find end of value
    char *field_end = field_start;
    bool in_quotes = false;
    int brace_count = 0;
    
    while (*field_end) {
        if (*field_end == '"' && (field_end == field_start || *(field_end - 1) != '\\')) {
            if (!in_quotes && brace_count == 0) break;
            in_quotes = !in_quotes;
        } else if (!in_quotes) {
            if (*field_end == '{') {
                brace_count++;
            } else if (*field_end == '}') {
                brace_count--;
                if (brace_count < 0) break;
            } else if (brace_count == 0 && (*field_end == ',' || *field_end == '}')) {
                break;
            }
        }
        field_end++;
    }
    
    size_t value_len = field_end - field_start;
    char *result = malloc(value_len + 1);
    if (result) {
        strncpy(result, field_start, value_len);
        result[value_len] = '\0';
        
        // Remove trailing quote if present
        if (value_len > 0 && result[value_len - 1] == '"') {
            result[value_len - 1] = '\0';
        }
    }
    
    return result;
}

// Connection status
bool protocol_is_connected(void) {
    return protocol_initialized && tud_cdc_connected();
}

uint32_t protocol_get_last_command_time(void) {
    return last_command_time;
}