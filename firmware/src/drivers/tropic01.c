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
    sleep_ms(10);
    
    // Get device information to verify communication
    tropic_error_t result = tropic01_get_info(&device_info);
    if (result != TROPIC_OK) {
        TROPIC_DEBUG_PRINT("Failed to get device info");
        return result;
    }
    
    tropic01_initialized = true;
    
    TROPIC_DEBUG_PRINT("TROPIC01 initialized successfully");
    TROPIC_DEBUG_PRINT("FW: %d.%d.%d.%d, HW: %d.%d.%d.%d, SN: %08lX",
                       device_info.firmware_version[0], device_info.firmware_version[1],
                       device_info.firmware_version[2], device_info.firmware_version[3],
                       device_info.hardware_version[0], device_info.hardware_version[1],
                       device_info.hardware_version[2], device_info.hardware_version[3],
                       device_info.serial_number);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_deinit(void) {
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    // Clear sensitive data
    clear_sensitive_data(&device_info, sizeof(device_info));
    
    // Deinitialize SPI
    spi_deinit(SPI_TROPIC);
    
    tropic01_initialized = false;
    
    TROPIC_DEBUG_PRINT("TROPIC01 deinitialized");
    return TROPIC_OK;
}

tropic_error_t tropic01_get_info(tropic_device_info_t *info) {
    if (info == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    tropic_error_t result = build_command(TROPIC_CMD_GET_INFO, NULL, 0, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    uint16_t data_len = tropic01_be_to_uint16((uint8_t*)&resp.length);
    if (data_len < sizeof(tropic_device_info_t)) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    memcpy(info, resp.data, sizeof(tropic_device_info_t));
    
    return TROPIC_OK;
}

tropic_error_t tropic01_generate_keypair(tropic_keypair_t *keypair) {
    if (keypair == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    tropic_error_t result = build_command(TROPIC_CMD_GEN_KEYPAIR, NULL, 0, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    uint16_t data_len = tropic01_be_to_uint16((uint8_t*)&resp.length);
    if (data_len < sizeof(tropic_keypair_t)) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    memcpy(keypair, resp.data, sizeof(tropic_keypair_t));
    
    TROPIC_DEBUG_PRINT("Keypair generated successfully");
    TROPIC_DEBUG_DUMP_HEX(keypair->public_key, TROPIC_PUBLIC_KEY_SIZE);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_get_public_key(uint8_t key_id, uint8_t *public_key) {
    if (public_key == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    tropic_error_t result = build_command(TROPIC_CMD_GET_PUBKEY, &key_id, 1, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    uint16_t data_len = tropic01_be_to_uint16((uint8_t*)&resp.length);
    if (data_len < TROPIC_PUBLIC_KEY_SIZE) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    memcpy(public_key, resp.data, TROPIC_PUBLIC_KEY_SIZE);
    
    TROPIC_DEBUG_PRINT("Public key retrieved for key_id %d", key_id);
    TROPIC_DEBUG_DUMP_HEX(public_key, TROPIC_PUBLIC_KEY_SIZE);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_ecdh(uint8_t key_id, const uint8_t *peer_public_key, uint8_t *shared_secret) {
    if (peer_public_key == NULL || shared_secret == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    // Prepare command data: key_id + peer_public_key
    uint8_t cmd_data[1 + TROPIC_PUBLIC_KEY_SIZE];
    cmd_data[0] = key_id;
    memcpy(&cmd_data[1], peer_public_key, TROPIC_PUBLIC_KEY_SIZE);
    
    tropic_error_t result = build_command(TROPIC_CMD_ECDH, cmd_data, sizeof(cmd_data), &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    uint16_t data_len = tropic01_be_to_uint16((uint8_t*)&resp.length);
    if (data_len < TROPIC_SHARED_SECRET_SIZE) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    memcpy(shared_secret, resp.data, TROPIC_SHARED_SECRET_SIZE);
    
    TROPIC_DEBUG_PRINT("ECDH completed for key_id %d", key_id);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_aes_encrypt(const uint8_t *key, const uint8_t *nonce,
                                    const uint8_t *plaintext, size_t plaintext_len,
                                    const uint8_t *aad, size_t aad_len,
                                    uint8_t *ciphertext, size_t *ciphertext_len,
                                    uint8_t *tag) {
    if (key == NULL || nonce == NULL || plaintext == NULL || 
        ciphertext == NULL || ciphertext_len == NULL || tag == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    // Check buffer size
    if (*ciphertext_len < plaintext_len) {
        return TROPIC_ERROR_BUFFER_TOO_SMALL;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    // Build command data: key(32) + nonce(12) + aad_len(2) + aad + plaintext_len(2) + plaintext
    size_t cmd_data_len = 32 + 12 + 2 + aad_len + 2 + plaintext_len;
    if (cmd_data_len > TROPIC_MAX_DATA_SIZE) {
        return TROPIC_ERROR_BUFFER_TOO_SMALL;
    }
    
    uint8_t *cmd_data = cmd.data;
    size_t offset = 0;
    
    // Copy key
    memcpy(cmd_data + offset, key, 32);
    offset += 32;
    
    // Copy nonce
    memcpy(cmd_data + offset, nonce, 12);
    offset += 12;
    
    // Copy AAD length and data
    tropic01_uint16_to_be((uint16_t)aad_len, cmd_data + offset);
    offset += 2;
    if (aad != NULL && aad_len > 0) {
        memcpy(cmd_data + offset, aad, aad_len);
        offset += aad_len;
    }
    
    // Copy plaintext length and data
    tropic01_uint16_to_be((uint16_t)plaintext_len, cmd_data + offset);
    offset += 2;
    memcpy(cmd_data + offset, plaintext, plaintext_len);
    offset += plaintext_len;
    
    tropic_error_t result = build_command(TROPIC_CMD_AES_ENCRYPT, cmd_data, offset, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    uint16_t resp_len = tropic01_be_to_uint16((uint8_t*)&resp.length);
    if (resp_len < (plaintext_len + TROPIC_TAG_SIZE)) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    // Extract ciphertext and tag
    memcpy(ciphertext, resp.data, plaintext_len);
    memcpy(tag, resp.data + plaintext_len, TROPIC_TAG_SIZE);
    *ciphertext_len = plaintext_len;
    
    TROPIC_DEBUG_PRINT("AES encryption completed, %zu bytes", plaintext_len);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_aes_decrypt(const uint8_t *key, const uint8_t *nonce,
                                    const uint8_t *ciphertext, size_t ciphertext_len,
                                    const uint8_t *aad, size_t aad_len,
                                    const uint8_t *tag,
                                    uint8_t *plaintext, size_t *plaintext_len) {
    if (key == NULL || nonce == NULL || ciphertext == NULL || tag == NULL ||
        plaintext == NULL || plaintext_len == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    // Check buffer size
    if (*plaintext_len < ciphertext_len) {
        return TROPIC_ERROR_BUFFER_TOO_SMALL;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    // Build command data: key(32) + nonce(12) + tag(16) + aad_len(2) + aad + ciphertext_len(2) + ciphertext
    size_t cmd_data_len = 32 + 12 + 16 + 2 + aad_len + 2 + ciphertext_len;
    if (cmd_data_len > TROPIC_MAX_DATA_SIZE) {
        return TROPIC_ERROR_BUFFER_TOO_SMALL;
    }
    
    uint8_t *cmd_data = cmd.data;
    size_t offset = 0;
    
    // Copy key
    memcpy(cmd_data + offset, key, 32);
    offset += 32;
    
    // Copy nonce
    memcpy(cmd_data + offset, nonce, 12);
    offset += 12;
    
    // Copy tag
    memcpy(cmd_data + offset, tag, 16);
    offset += 16;
    
    // Copy AAD length and data
    tropic01_uint16_to_be((uint16_t)aad_len, cmd_data + offset);
    offset += 2;
    if (aad != NULL && aad_len > 0) {
        memcpy(cmd_data + offset, aad, aad_len);
        offset += aad_len;
    }
    
    // Copy ciphertext length and data
    tropic01_uint16_to_be((uint16_t)ciphertext_len, cmd_data + offset);
    offset += 2;
    memcpy(cmd_data + offset, ciphertext, ciphertext_len);
    offset += ciphertext_len;
    
    tropic_error_t result = build_command(TROPIC_CMD_AES_DECRYPT, cmd_data, offset, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    uint16_t resp_len = tropic01_be_to_uint16((uint8_t*)&resp.length);
    if (resp_len != ciphertext_len) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    // Extract plaintext
    memcpy(plaintext, resp.data, ciphertext_len);
    *plaintext_len = ciphertext_len;
    
    TROPIC_DEBUG_PRINT("AES decryption completed, %zu bytes", ciphertext_len);
    
    return TROPIC_OK;
}

tropic_error_t tropic01_get_random(uint8_t *buffer, size_t len) {
    if (buffer == NULL || len == 0) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (!tropic01_initialized) {
        return TROPIC_ERROR_NOT_INITIALIZED;
    }
    
    tropic_command_t cmd = {0};
    tropic_response_t resp = {0};
    
    uint8_t len_byte = (uint8_t)len;
    tropic_error_t result = build_command(TROPIC_CMD_GET_RANDOM, &len_byte, 1, &cmd);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = send_command(&cmd, &resp);
    if (result != TROPIC_OK) {
        return result;
    }
    
    result = validate_response(&resp, TROPIC_STATUS_OK);
    if (result != TROPIC_OK) {
        return result;
    }
    
    uint16_t resp_len = tropic01_be_to_uint16((uint8_t*)&resp.length);
    if (resp_len < len) {
        return TROPIC_ERROR_INVALID_RESPONSE;
    }
    
    memcpy(buffer, resp.data, len);
    
    TROPIC_DEBUG_PRINT("Generated %zu random bytes", len);
    
    return TROPIC_OK;
}

bool tropic01_is_ready(void) {
    return tropic01_initialized;
}

const char *tropic01_error_string(tropic_error_t error) {
    switch (error) {
        case TROPIC_OK:
            return "No error";
        case TROPIC_ERROR_INVALID_PARAM:
            return "Invalid parameter";
        case TROPIC_ERROR_COMM_FAILED:
            return "Communication failed";
        case TROPIC_ERROR_TIMEOUT:
            return "Operation timeout";
        case TROPIC_ERROR_INVALID_RESPONSE:
            return "Invalid response";
        case TROPIC_ERROR_DEVICE_ERROR:
            return "Device error";
        case TROPIC_ERROR_AUTH_FAILED:
            return "Authentication failed";
        case TROPIC_ERROR_BUFFER_TOO_SMALL:
            return "Buffer too small";
        case TROPIC_ERROR_NOT_INITIALIZED:
            return "Device not initialized";
        default:
            return "Unknown error";
    }
}

// Private helper functions

static tropic_error_t send_command(const tropic_command_t *cmd, tropic_response_t *resp) {
    if (cmd == NULL || resp == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    // Calculate total command size
    uint16_t data_len = tropic01_be_to_uint16((uint8_t*)&cmd->length);
    size_t total_len = 3 + data_len;  // cmd(1) + length(2) + data
    
    TROPIC_DEBUG_PRINT("Sending command 0x%02X, data_len=%d", cmd->cmd, data_len);
    TROPIC_DEBUG_DUMP_HEX((uint8_t*)cmd, total_len);
    
    // Send command
    spi_error_t spi_err = spi_write_with_cs(SPI_TROPIC, (uint8_t*)cmd, total_len);
    if (spi_err != SPI_OK) {
        TROPIC_DEBUG_PRINT("SPI write failed: %s", spi_error_string(spi_err));
        return TROPIC_ERROR_COMM_FAILED;
    }
    
    // Small delay for processing
    busy_wait_us(100);
    
    // Read response header (status + length)
    uint8_t resp_header[3];
    spi_err = spi_read_with_cs(SPI_TROPIC, resp_header, 3);
    if (spi_err != SPI_OK) {
        TROPIC_DEBUG_PRINT("SPI read header failed: %s", spi_error_string(spi_err));
        return TROPIC_ERROR_COMM_FAILED;
    }
    
    resp->status = resp_header[0];
    resp->length = (resp_header[1] << 8) | resp_header[2];
    
    uint16_t resp_data_len = tropic01_be_to_uint16((uint8_t*)&resp->length);
    
    TROPIC_DEBUG_PRINT("Response: status=0x%02X, data_len=%d", resp->status, resp_data_len);
    
    // Read response data if present
    if (resp_data_len > 0) {
        if (resp_data_len > TROPIC_MAX_DATA_SIZE) {
            return TROPIC_ERROR_INVALID_RESPONSE;
        }
        
        spi_err = spi_read_with_cs(SPI_TROPIC, resp->data, resp_data_len);
        if (spi_err != SPI_OK) {
            TROPIC_DEBUG_PRINT("SPI read data failed: %s", spi_error_string(spi_err));
            return TROPIC_ERROR_COMM_FAILED;
        }
        
        TROPIC_DEBUG_DUMP_HEX(resp->data, resp_data_len);
    }
    
    return TROPIC_OK;
}

static tropic_error_t build_command(uint8_t cmd_id, const uint8_t *data, size_t data_len, tropic_command_t *cmd) {
    if (cmd == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (data_len > TROPIC_MAX_DATA_SIZE) {
        return TROPIC_ERROR_BUFFER_TOO_SMALL;
    }
    
    cmd->cmd = cmd_id;
    tropic01_uint16_to_be((uint16_t)data_len, (uint8_t*)&cmd->length);
    
    if (data != NULL && data_len > 0) {
        memcpy(cmd->data, data, data_len);
    }
    
    return TROPIC_OK;
}

static tropic_error_t validate_response(const tropic_response_t *resp, uint8_t expected_status) {
    if (resp == NULL) {
        return TROPIC_ERROR_INVALID_PARAM;
    }
    
    if (resp->status != expected_status) {
        TROPIC_DEBUG_PRINT("Unexpected status: 0x%02X (expected 0x%02X)", resp->status, expected_status);
        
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
    if (ptr != NULL) {
        volatile uint8_t *p = (volatile uint8_t*)ptr;
        for (size_t i = 0; i < len; i++) {
            p[i] = 0;
        }
    }
}

// Utility functions

void tropic01_uint16_to_be(uint16_t value, uint8_t *bytes) {
    bytes[0] = (value >> 8) & 0xFF;
    bytes[1] = value & 0xFF;
}

uint16_t tropic01_be_to_uint16(const uint8_t *bytes) {
    return ((uint16_t)bytes[0] << 8) | bytes[1];
}

#if DEBUG_LEVEL >= 2
void tropic01_debug_dump_hex(const uint8_t *data, size_t len) {
    printf("[TROPIC] Hex dump (%zu bytes): ", len);
    for (size_t i = 0; i < len; i++) {
        printf("%02X", data[i]);
        if (i < len - 1) printf(" ");
    }
    printf("\n");
}
#endif