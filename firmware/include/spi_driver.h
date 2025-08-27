#ifndef SPI_DRIVER_H
#define SPI_DRIVER_H

#include <stdint.h>
#include <stdbool.h>
#include "hardware/spi.h"
#include "pico/stdlib.h"

// SPI instance identifiers
typedef enum {
    SPI_TROPIC = 0,     // SPI0 for TROPIC01
    SPI_DISPLAY = 1     // SPI1 for Display
} spi_instance_t;

// SPI configuration structure
typedef struct {
    spi_inst_t *inst;
    uint baudrate;
    uint8_t data_bits;
    spi_cpol_t cpol;
    spi_cpha_t cpha;
    spi_order_t order;
    
    // Pin assignments
    uint pin_miso;
    uint pin_cs;
    uint pin_sck;
    uint pin_mosi;
} spi_config_t;

// SPI driver state
typedef struct {
    spi_config_t config;
    bool initialized;
    bool cs_active_low;
} spi_driver_t;

// Error codes
typedef enum {
    SPI_OK = 0,
    SPI_ERROR_INVALID_INSTANCE,
    SPI_ERROR_NOT_INITIALIZED,
    SPI_ERROR_TIMEOUT,
    SPI_ERROR_INVALID_PARAM,
    SPI_ERROR_BUSY
} spi_error_t;

// Function prototypes

/**
 * Initialize SPI driver for specific instance
 * @param instance SPI instance (TROPIC or DISPLAY)
 * @return Error code
 */
spi_error_t spi_init(spi_instance_t instance);

/**
 * Deinitialize SPI driver
 * @param instance SPI instance
 * @return Error code  
 */
spi_error_t spi_deinit(spi_instance_t instance);

/**
 * Set CS pin state
 * @param instance SPI instance
 * @param active true to activate CS (pull low), false to deactivate
 * @return Error code
 */
spi_error_t spi_set_cs(spi_instance_t instance, bool active);

/**
 * Write data to SPI bus
 * @param instance SPI instance
 * @param data Pointer to data buffer
 * @param len Number of bytes to write
 * @return Error code
 */
spi_error_t spi_write(spi_instance_t instance, const uint8_t *data, size_t len);

/**
 * Read data from SPI bus
 * @param instance SPI instance
 * @param data Pointer to receive buffer
 * @param len Number of bytes to read
 * @return Error code
 */
spi_error_t spi_read(spi_instance_t instance, uint8_t *data, size_t len);

/**
 * Write then read data (full duplex)
 * @param instance SPI instance
 * @param tx_data Pointer to transmit buffer
 * @param rx_data Pointer to receive buffer
 * @param len Number of bytes to transfer
 * @return Error code
 */
spi_error_t spi_write_read(spi_instance_t instance, const uint8_t *tx_data, uint8_t *rx_data, size_t len);

/**
 * Write data with automatic CS control
 * @param instance SPI instance
 * @param data Pointer to data buffer
 * @param len Number of bytes to write
 * @return Error code
 */
spi_error_t spi_write_with_cs(spi_instance_t instance, const uint8_t *data, size_t len);

/**
 * Read data with automatic CS control
 * @param instance SPI instance
 * @param data Pointer to receive buffer  
 * @param len Number of bytes to read
 * @return Error code
 */
spi_error_t spi_read_with_cs(spi_instance_t instance, uint8_t *data, size_t len);

/**
 * Write then read with automatic CS control
 * @param instance SPI instance
 * @param tx_data Pointer to transmit buffer
 * @param rx_data Pointer to receive buffer
 * @param len Number of bytes to transfer
 * @return Error code
 */
spi_error_t spi_write_read_with_cs(spi_instance_t instance, const uint8_t *tx_data, uint8_t *rx_data, size_t len);

/**
 * Check if SPI instance is initialized
 * @param instance SPI instance
 * @return true if initialized, false otherwise
 */
bool spi_is_initialized(spi_instance_t instance);

/**
 * Get error string for error code
 * @param error Error code
 * @return Error string
 */
const char *spi_error_string(spi_error_t error);

// Utility macros
#define SPI_CS_ACTIVE   true
#define SPI_CS_INACTIVE false

// Debugging support
#if DEBUG_LEVEL >= 2
#define SPI_DEBUG_PRINT(fmt, ...) printf("[SPI] " fmt "\n", ##__VA_ARGS__)
#else
#define SPI_DEBUG_PRINT(fmt, ...)
#endif

#endif // SPI_DRIVER_H