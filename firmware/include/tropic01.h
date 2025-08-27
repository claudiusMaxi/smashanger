#ifndef TROPIC01_H
#define TROPIC01_H

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

// TROPIC01 Command definitions
#define TROPIC_CMD_GET_INFO         0x01
#define TROPIC_CMD_GEN_KEYPAIR      0x10
#define TROPIC_CMD_GET_PUBKEY       0x11
#define TROPIC_CMD_ECDH             0x12
#define TROPIC_CMD_HKDF             0x20
#define TROPIC_CMD_AES_ENCRYPT      0x30
#define TROPIC_CMD_AES_DECRYPT      0x31
#define TROPIC_CMD_GET_RANDOM       0x40
#define TROPIC_CMD_SECURE_STORE     0x50
#define TROPIC_CMD_SECURE_LOAD      0x51

// Status codes
#define TROPIC_STATUS_OK            0x00
#define TROPIC_STATUS_ERROR         0x01
#define TROPIC_STATUS_INVALID_CMD   0x02
#define TROPIC_STATUS_AUTH_REQUIRED 0x03
#define TROPIC_STATUS_BUFFER_FULL   0x04

// Data sizes
#define TROPIC_MAX_DATA_SIZE        512
#define TROPIC_PUBLIC_KEY_SIZE      32
#define TROPIC_PRIVATE_KEY_SIZE     32
#define TROPIC_SHARED_SECRET_SIZE   32
#define TROPIC_AES_KEY_SIZE         32
#define TROPIC_NONCE_SIZE           12
#define TROPIC_TAG_SIZE             16

// Command and response structure
typedef struct __attribute__((packed)) {
    uint8_t cmd;
    uint16_t length;    // Big-endian
    uint8_t data[TROPIC_MAX_DATA_SIZE];
} tropic_command_t;

typedef struct __attribute__((packed)) {
    uint8_t status;
    uint16_t length;    // Big-endian
    uint8_t data[TROPIC_MAX_DATA_SIZE];
} tropic_response_t;

// Device information structure
typedef struct {
    uint8_t firmware_version[4];
    uint8_t hardware_version[4];
    uint8_t device_id[16];
    uint32_t serial_number;
} tropic_device_info_t;

// Key pair structure
typedef struct {
    uint8_t public_key[TROPIC_PUBLIC_KEY_SIZE];
    uint8_t private_key[TROPIC_PRIVATE_KEY_SIZE];
} tropic_keypair_t;

// Encrypted data structure
typedef struct {
    uint8_t nonce[TROPIC_NONCE_SIZE];
    uint8_t tag[TROPIC_TAG_SIZE];
    uint8_t *ciphertext;
    size_t ciphertext_len;
} tropic_encrypted_data_t;

// Error codes
typedef enum {
    TROPIC_OK = 0,
    TROPIC_ERROR_INVALID_PARAM,
    TROPIC_ERROR_COMM_FAILED,
    TROPIC_ERROR_TIMEOUT,
    TROPIC_ERROR_INVALID_RESPONSE,
    TROPIC_ERROR_DEVICE_ERROR,
    TROPIC_ERROR_AUTH_FAILED,
    TROPIC_ERROR_BUFFER_TOO_SMALL,
    TROPIC_ERROR_NOT_INITIALIZED
} tropic_error_t;

// Function prototypes

/**
 * Initialize TROPIC01 driver
 * @return Error code
 */
tropic_error_t tropic01_init(void);

/**
 * Deinitialize TROPIC01 driver
 * @return Error code
 */
tropic_error_t tropic01_deinit(void);

/**
 * Get device information
 * @param info Pointer to device info structure
 * @return Error code
 */
tropic_error_t tropic01_get_info(tropic_device_info_t *info);

/**
 * Generate X25519 keypair
 * @param keypair Pointer to keypair structure
 * @return Error code
 */
tropic_error_t tropic01_generate_keypair(tropic_keypair_t *keypair);

/**
 * Get public key for existing keypair
 * @param key_id Key identifier (0-15)
 * @param public_key Buffer for public key (32 bytes)
 * @return Error code
 */
tropic_error_t tropic01_get_public_key(uint8_t key_id, uint8_t *public_key);

/**
 * Perform ECDH key exchange
 * @param key_id Private key identifier
 * @param peer_public_key Peer's public key (32 bytes)
 * @param shared_secret Buffer for shared secret (32 bytes)
 * @return Error code
 */
tropic_error_t tropic01_ecdh(uint8_t key_id, const uint8_t *peer_public_key, uint8_t *shared_secret);

/**
 * Derive key using HKDF
 * @param input_key Input key material
 * @param input_len Length of input key
 * @param salt Salt value (can be NULL)
 * @param salt_len Length of salt
 * @param info Context information (can be NULL)  
 * @param info_len Length of info
 * @param output_key Buffer for derived key
 * @param output_len Desired output length
 * @return Error code
 */
tropic_error_t tropic01_hkdf(const uint8_t *input_key, size_t input_len,
                             const uint8_t *salt, size_t salt_len,
                             const uint8_t *info, size_t info_len,
                             uint8_t *output_key, size_t output_len);

/**
 * Encrypt data with AES-256-GCM
 * @param key Encryption key (32 bytes)
 * @param nonce Nonce (12 bytes)
 * @param plaintext Plaintext data
 * @param plaintext_len Length of plaintext
 * @param aad Additional authenticated data (can be NULL)
 * @param aad_len Length of AAD
 * @param ciphertext Buffer for ciphertext
 * @param ciphertext_len Buffer size / actual length
 * @param tag Buffer for authentication tag (16 bytes)
 * @return Error code
 */
tropic_error_t tropic01_aes_encrypt(const uint8_t *key, const uint8_t *nonce,
                                    const uint8_t *plaintext, size_t plaintext_len,
                                    const uint8_t *aad, size_t aad_len,
                                    uint8_t *ciphertext, size_t *ciphertext_len,
                                    uint8_t *tag);

/**
 * Decrypt data with AES-256-GCM
 * @param key Decryption key (32 bytes)
 * @param nonce Nonce (12 bytes)
 * @param ciphertext Ciphertext data
 * @param ciphertext_len Length of ciphertext
 * @param aad Additional authenticated data (can be NULL)
 * @param aad_len Length of AAD
 * @param tag Authentication tag (16 bytes)
 * @param plaintext Buffer for plaintext
 * @param plaintext_len Buffer size / actual length
 * @return Error code
 */
tropic_error_t tropic01_aes_decrypt(const uint8_t *key, const uint8_t *nonce,
                                    const uint8_t *ciphertext, size_t ciphertext_len,
                                    const uint8_t *aad, size_t aad_len,
                                    const uint8_t *tag,
                                    uint8_t *plaintext, size_t *plaintext_len);

/**
 * Generate random bytes
 * @param buffer Buffer for random data
 * @param len Number of bytes to generate
 * @return Error code
 */
tropic_error_t tropic01_get_random(uint8_t *buffer, size_t len);

/**
 * Store data in secure memory
 * @param slot_id Slot identifier (0-15)
 * @param data Data to store
 * @param data_len Length of data
 * @return Error code
 */
tropic_error_t tropic01_secure_store(uint8_t slot_id, const uint8_t *data, size_t data_len);

/**
 * Load data from secure memory
 * @param slot_id Slot identifier (0-15)
 * @param data Buffer for loaded data
 * @param data_len Buffer size / actual length
 * @return Error code
 */
tropic_error_t tropic01_secure_load(uint8_t slot_id, uint8_t *data, size_t *data_len);

/**
 * Check if device is initialized and responding
 * @return true if device is ready, false otherwise
 */
bool tropic01_is_ready(void);

/**
 * Get error string for error code
 * @param error Error code
 * @return Error string
 */
const char *tropic01_error_string(tropic_error_t error);

// Utility functions

/**
 * Convert 16-bit value to big-endian bytes
 * @param value 16-bit value
 * @param bytes Buffer for bytes (2 bytes)
 */
void tropic01_uint16_to_be(uint16_t value, uint8_t *bytes);

/**
 * Convert big-endian bytes to 16-bit value
 * @param bytes Big-endian bytes (2 bytes)
 * @return 16-bit value
 */
uint16_t tropic01_be_to_uint16(const uint8_t *bytes);

// Debug support
#if DEBUG_LEVEL >= 2
#define TROPIC_DEBUG_PRINT(fmt, ...) printf("[TROPIC] " fmt "\n", ##__VA_ARGS__)
#define TROPIC_DEBUG_DUMP_HEX(data, len) tropic01_debug_dump_hex(data, len)
void tropic01_debug_dump_hex(const uint8_t *data, size_t len);
#else
#define TROPIC_DEBUG_PRINT(fmt, ...)
#define TROPIC_DEBUG_DUMP_HEX(data, len)
#endif

#endif // TROPIC01_H