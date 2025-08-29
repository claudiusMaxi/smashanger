#include "tropic01.h"
#include "config.h"
#include "pico/time.h"
#include "hardware/spi.h"
#include "hardware/gpio.h"
#include <string.h>
#include <stdio.h>

// Static variables
static bool tropic01_initialized = false;
static tropic_device_info_t device_info = {0};

// Forward declarations
static tropic_error_t send_command(const tropic_command_t *cmd, tropic_response_t *resp);
static tropic_error_t build_command(uint8_t cmd_id, const uint8_t *data, size_t data_len, tropic_command_t *cmd);
static tropic_error_t validate_response(const tropic_response_t *resp, uint8_t expected_status);
static void clear_sensitive_data(void *ptr, size_t len);
static tropic_error_t spi_transaction(const uint8_t *tx_data, uint8_t *rx_data, size_t len);

// SPI transaction helper
static tropic_error_t spi_transaction(const uint8_t *tx_data, uint8_t *rx_data, size_t len) {
    gpio_put(TROPIC_PIN_CS, 0); // Select device
    sleep_us(1);
    
    int bytes = spi_write_read_blocking(TROPIC_SPI_PORT, tx_data, rx_data, len);
    
    sleep_us(1);
    gpio_put(TROPIC_PIN_CS, 1); // Deselect device
    
    if (bytes != (int)len) {
        TROPIC_DEBUG_PRINT("SPI transaction failed: expected %zu, got %d", len, bytes);
        return TROPIC_ERROR_COMM_FAILED;
    }
    
    return TROPIC_OK;
}

tropic_error_t tropic01_init(void) {
    if (tropic01_initialized) {
        TROPIC_DEBUG_PRINT("Already initialized");
        return TROPIC_OK;
    }
    
    // Initialize SPI0 for TROPIC01
    spi_init(TROPIC_SPI_PORT, TROPIC_SPI_FREQ);
    
    // Configure SPI pins
    gpio_set_function(TROPIC_PIN_SCK, GPIO_FUNC_SPI);
    gpio_set_function(TROPIC_PIN_MOSI, GPIO_FUNC_SPI);
    gpio_set_function(TROPIC_PIN_MISO, GPIO_FUNC_SPI);
    
    // Configure CS pin
    gpio_init(TROPIC_PIN_CS);
    gpio_set_dir(TROPIC_PIN_CS, GPIO_OUT);
    gpio_put(TROPIC_PIN_CS, 1); // Deselect
    
    // Small delay for device to be ready
    sleep_ms(50);
    
    // Get device information to verify communication
    tropic_error_t result = tropic01_get_info(&device_info);
    if (result != TROPIC_OK) {
        TROPIC_DEBUG_PRINT("Failed to get device info, error: %d", result);
        return result;
    }
    
    tropic01_initialized = true;
    
    TROPIC_DEBUG_PRINT("TROPIC01 initialized successfully");
    TROPIC_DEBUG_PRINT("FW: %d.%d.%d.%d, SN: %08lX",
                       device_info.firmware_version[0], device_info.firmware_version[1],
                       device_info.firmware_version[2], device_info.firmware_version[3],
                       device_info.serial_number);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_deinit(void) {
    if (!tropic01_initialized) {
        return TROPIC_OK;
    }
    
    // Clear sensitive data
    clear_sensitive_data(&device_info, sizeof(device_info));
    
    // Deinitialize SPI
    spi_deinit(TROPIC_SPI_PORT);
    
    tropic01_initialized = false;
    
    TROPIC_DEBUG_PRINT("TROPIC01 deinitialized");
    return TROPIC_OK;
}

tropic_error_t tropic01_get_info(tropic_device_info_t *info) {
    if (!info) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    // Build GET_INFO command
    tropic_error_t result = build_command(TROPIC_CMD_GET_INFO, NULL, 0, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Send command
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Validate response
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Parse device info from response
    if (tropic01_be_to_uint16(resp.data) < sizeof(tropic_device_info_t)) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    // Copy device info (response format: [length][device_info])
    memcpy(info, &resp.data[2], sizeof(tropic_device_info_t));
    
    TROPIC_DEBUG_PRINT("Device info retrieved successfully");
    return TROPIC_OK;
}

tropic_error_t tropic01_generate_keypair(tropic_keypair_t *keypair) {
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    if (!keypair) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    // Build GENERATE_KEYPAIR command
    tropic_error_t result = build_command(TROPIC_CMD_GEN_KEYPAIR, NULL, 0, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Send command
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Validate response
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Parse keypair from response
    uint16_t resp_len = tropic01_be_to_uint16(resp.data);
    if (resp_len < (TROPIC_PUBLIC_KEY_SIZE + TROPIC_PRIVATE_KEY_SIZE)) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    // Copy public and private keys
    memcpy(keypair->public_key, &resp.data[2], TROPIC_PUBLIC_KEY_SIZE);
    memcpy(keypair->private_key, &resp.data[2 + TROPIC_PUBLIC_KEY_SIZE], TROPIC_PRIVATE_KEY_SIZE);
    
    TROPIC_DEBUG_PRINT("Keypair generated successfully");
    TROPIC_DEBUG_DUMP_HEX(keypair->public_key, TROPIC_PUBLIC_KEY_SIZE);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_get_random(uint8_t *buffer, size_t len) {
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    if (!buffer || len == 0 || len > TROPIC_MAX_DATA_SIZE - 2) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    // Build GET_RANDOM command with requested length
    uint8_t len_bytes[2];
    tropic01_uint16_to_be((uint16_t)len, len_bytes);
    
    tropic_error_t result = build_command(TROPIC_CMD_GET_RANDOM, len_bytes, 2, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Send command
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Validate response
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Parse random data from response
    uint16_t resp_len = tropic01_be_to_uint16(resp.data);
    if (resp_len < len) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    // Copy random data
    memcpy(buffer, &resp.data[2], len);
    
    TROPIC_DEBUG_PRINT("Generated %zu random bytes", len);
    
    return TROPIC_OK;
}

// Internal helper functions

static tropic_error_t build_command(uint8_t cmd_id, const uint8_t *data, size_t data_len, tropic_command_t *cmd) {
    if (!cmd) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (data_len > TROPIC_MAX_DATA_SIZE) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    cmd->cmd = cmd_id;
    tropic01_uint16_to_be((uint16_t)data_len, (uint8_t*)&cmd->length);
    
    if (data && data_len > 0) {
        memcpy(cmd->data, data, data_len);
    }
    
    return TROPIC_OK;
}

static tropic_error_t send_command(const tropic_command_t *cmd, tropic_response_t *resp) {
    if (!cmd || !resp) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    // Calculate command size
    uint16_t data_len = tropic01_be_to_uint16((uint8_t*)&cmd->length);
    size_t cmd_size = 3 + data_len; // cmd + length + data
    
    // Prepare buffers
    uint8_t tx_buffer[TROPIC_MAX_DATA_SIZE + 10] = {0};
    uint8_t rx_buffer[TROPIC_MAX_DATA_SIZE + 10] = {0};
    
    // Copy command to tx buffer
    tx_buffer[0] = cmd->cmd;
    memcpy(&tx_buffer[1], &cmd->length, 2);
    if (data_len > 0) {
        memcpy(&tx_buffer[3], cmd->data, data_len);
    }
    
    // Send command and receive response
    tropic_error_t result = spi_transaction(tx_buffer, rx_buffer, cmd_size + 3); // +3 for response header
    if (result != TROPIC_OK) {
        return result;
    }
    
    // Parse response
    resp->status = rx_buffer[cmd_size];
    memcpy(&resp->length, &rx_buffer[cmd_size + 1], 2);
    
    uint16_t resp_data_len = tropic01_be_to_uint16((uint8_t*)&resp->length);
    if (resp_data_len > 0 && resp_data_len <= TROPIC_MAX_DATA_SIZE) {
        memcpy(resp->data, &rx_buffer[cmd_size + 3], resp_data_len);
    }
    
    TROPIC_DEBUG_PRINT("Command 0x%02X sent, status: 0x%02X, data_len: %u", 
                       cmd->cmd, resp->status, resp_data_len);
    
    return TROPIC_OK;
}

static tropic_error_t validate_response(const tropic_response_t *resp, uint8_t expected_status) {
    if (!resp) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (resp->status != expected_status) {
        TROPIC_DEBUG_PRINT("Unexpected response status: 0x%02X (expected 0x%02X)", 
                           resp->status, expected_status);
        
        switch (resp->status) {
            case TROPIC_STATUS_ERROR:
                return TROPIC_ERROR_DEVICE_ERROR;
            case TROPIC_STATUS_INVALID_CMD:
                return TROPIC_ERROR_INVALID_PARAM;
            case TROPIC_STATUS_AUTH_REQUIRED:
                return TROPIC_ERROR_AUTH_FAILED;
            case TROPIC_STATUS_BUFFER_FULL:
                return TROPIC_ERROR_BUFFER_TOO_SMALL;
            default:
                return TROPIC_ERROR_DEVICE_ERROR;
        }
    }
    
    return TROPIC_OK;
}

static void clear_sensitive_data(void *ptr, size_t len) {
    if (!ptr || len == 0) {
        return;
    }
    
    volatile uint8_t *p = (volatile uint8_t*)ptr;
    for (size_t i = 0; i < len; i++) {
        p[i] = 0;
    }
}

// Utility functions
void tropic01_uint16_to_be(uint16_t value, uint8_t *bytes) {
    bytes[0] = (uint8_t)(value >> 8);
    bytes[1] = (uint8_t)(value & 0xFF);
}

uint16_t tropic01_be_to_uint16(const uint8_t *bytes) {
    return ((uint16_t)bytes[0] << 8) | bytes[1];
}

bool tropic01_is_ready(void) {
    return tropic01_initialized;
}

const char *tropic01_error_string(tropic_error_t error) {
    switch (error) {
        case TROPIC_OK:
            return "Success";
        case TROPIC_ERROR_INVALID_PARAM:
            return "Invalid parameter";
        case TROPIC_ERROR_COMM_FAILED:
            return "Communication failed";
        case TROPIC_ERROR_TIMEOUT:
            return "Timeout";
        case TROPIC_ERROR_INVALID_RESPONSE:
            return "Invalid response";
        case TROPIC_ERROR_DEVICE_ERROR:
            return "Device error";
        case TROPIC_ERROR_AUTH_FAILED:
            return "Authentication failed";
        case TROPIC_ERROR_BUFFER_TOO_SMALL:
            return "Buffer too small";
        case TROPIC_ERROR_NOT_INITIALIZED:
            return "Not initialized";
        default:
            return "Unknown error";
    }
}

#if DEBUG_LEVEL >= 2
void tropic01_debug_dump_hex(const uint8_t *data, size_t len) {
    printf("[TROPIC] HEX DUMP (%zu bytes): ", len);
    for (size_t i = 0; i < len; i++) {
        printf("%02X ", data[i]);
        if (i > 0 && (i + 1) % 16 == 0) {
            printf("\n[TROPIC]                         ");
        }
    }
    printf("\n");
}
#endif