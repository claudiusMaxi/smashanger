#include "spi_driver.h"
#include "config.h"
#include "hardware/gpio.h"
#include "pico/time.h"
#include <string.h>

// Static driver instances
static spi_driver_t spi_drivers[2] = {0};

// Configuration templates for each SPI instance
static const spi_config_t spi_configs[2] = {
    // SPI_TROPIC (SPI0)
    {
        .inst = spi0,
        .baudrate = TROPIC_SPI_FREQ,
        .data_bits = 8,
        .cpol = SPI_CPOL_0,
        .cpha = SPI_CPHA_0,
        .order = SPI_MSB_FIRST,
        .pin_miso = TROPIC_PIN_MISO,
        .pin_cs = TROPIC_PIN_CS,
        .pin_sck = TROPIC_PIN_SCK,
        .pin_mosi = TROPIC_PIN_MOSI
    },
    // SPI_DISPLAY (SPI1)
    {
        .inst = spi1,
        .baudrate = DISPLAY_SPI_FREQ,
        .data_bits = 8,
        .cpol = SPI_CPOL_0,
        .cpha = SPI_CPHA_0,
        .order = SPI_MSB_FIRST,
        .pin_miso = DISPLAY_PIN_MOSI,  // Display is write-only, but need valid pin
        .pin_cs = DISPLAY_PIN_CS,
        .pin_sck = DISPLAY_PIN_SCK,
        .pin_mosi = DISPLAY_PIN_MOSI
    }
};

// Forward declarations
static bool is_valid_instance(spi_instance_t instance);
static void configure_gpio_pins(const spi_config_t *config);

spi_error_t spi_init(spi_instance_t instance) {
    if (!is_valid_instance(instance)) {
        return SPI_ERROR_INVALID_INSTANCE;
    }
    
    spi_driver_t *driver = &spi_drivers[instance];
    
    // Check if already initialized
    if (driver->initialized) {
        SPI_DEBUG_PRINT("SPI%d already initialized", instance);
        return SPI_OK;
    }
    
    // Copy configuration
    memcpy(&driver->config, &spi_configs[instance], sizeof(spi_config_t));
    driver->cs_active_low = true;  // Standard CS behavior
    
    // Initialize SPI hardware
    uint actual_baudrate = spi_init(driver->config.inst, driver->config.baudrate);
    
    SPI_DEBUG_PRINT("SPI%d initialized: requested %u Hz, actual %u Hz", 
                     instance, driver->config.baudrate, actual_baudrate);
    
    // Configure SPI format
    spi_set_format(driver->config.inst,
                   driver->config.data_bits,
                   driver->config.cpol,
                   driver->config.cpha,
                   driver->config.order);
    
    // Configure GPIO pins
    configure_gpio_pins(&driver->config);
    
    // Initialize CS pin to inactive state
    gpio_put(driver->config.pin_cs, driver->cs_active_low ? 1 : 0);
    
    driver->initialized = true;
    
    SPI_DEBUG_PRINT("SPI%d configuration complete", instance);
    return SPI_OK;
}

spi_error_t spi_deinit(spi_instance_t instance) {
    if (!is_valid_instance(instance)) {
        return SPI_ERROR_INVALID_INSTANCE;
    }
    
    spi_driver_t *driver = &spi_drivers[instance];
    
    if (!driver->initialized) {
        return SPI_ERROR_NOT_INITIALIZED;
    }
    
    // Ensure CS is inactive
    gpio_put(driver->config.pin_cs, driver->cs_active_low ? 1 : 0);
    
    // Deinitialize SPI hardware
    spi_deinit(driver->config.inst);
    
    // Reset GPIO pins to default state
    gpio_set_function(driver->config.pin_miso, GPIO_FUNC_NULL);
    gpio_set_function(driver->config.pin_cs, GPIO_FUNC_SIO);
    gpio_set_function(driver->config.pin_sck, GPIO_FUNC_NULL);
    gpio_set_function(driver->config.pin_mosi, GPIO_FUNC_NULL);
    
    driver->initialized = false;
    
    SPI_DEBUG_PRINT("SPI%d deinitialized", instance);
    return SPI_OK;
}

spi_error_t spi_set_cs(spi_instance_t instance, bool active) {
    if (!is_valid_instance(instance)) {
        return SPI_ERROR_INVALID_INSTANCE;
    }
    
    spi_driver_t *driver = &spi_drivers[instance];
    
    if (!driver->initialized) {
        return SPI_ERROR_NOT_INITIALIZED;
    }
    
    bool pin_state = active ? (driver->cs_active_low ? 0 : 1) : (driver->cs_active_low ? 1 : 0);
    gpio_put(driver->config.pin_cs, pin_state);
    
    // Small delay for CS setup/hold time
    busy_wait_us(1);
    
    return SPI_OK;
}

spi_error_t spi_write(spi_instance_t instance, const uint8_t *data, size_t len) {
    if (!is_valid_instance(instance)) {
        return SPI_ERROR_INVALID_INSTANCE;
    }
    
    if (data == NULL || len == 0) {
        return SPI_ERROR_INVALID_PARAM;
    }
    
    spi_driver_t *driver = &spi_drivers[instance];
    
    if (!driver->initialized) {
        return SPI_ERROR_NOT_INITIALIZED;
    }
    
    size_t bytes_written = spi_write_blocking(driver->config.inst, data, len);
    
    if (bytes_written != len) {
        SPI_DEBUG_PRINT("SPI%d write incomplete: %zu/%zu bytes", instance, bytes_written, len);
        return SPI_ERROR_TIMEOUT;
    }
    
    return SPI_OK;
}

spi_error_t spi_read(spi_instance_t instance, uint8_t *data, size_t len) {
    if (!is_valid_instance(instance)) {
        return SPI_ERROR_INVALID_INSTANCE;
    }
    
    if (data == NULL || len == 0) {
        return SPI_ERROR_INVALID_PARAM;
    }
    
    spi_driver_t *driver = &spi_drivers[instance];
    
    if (!driver->initialized) {
        return SPI_ERROR_NOT_INITIALIZED;
    }
    
    size_t bytes_read = spi_read_blocking(driver->config.inst, 0, data, len);
    
    if (bytes_read != len) {
        SPI_DEBUG_PRINT("SPI%d read incomplete: %zu/%zu bytes", instance, bytes_read, len);
        return SPI_ERROR_TIMEOUT;
    }
    
    return SPI_OK;
}

spi_error_t spi_write_read(spi_instance_t instance, const uint8_t *tx_data, uint8_t *rx_data, size_t len) {
    if (!is_valid_instance(instance)) {
        return SPI_ERROR_INVALID_INSTANCE;
    }
    
    if (tx_data == NULL || rx_data == NULL || len == 0) {
        return SPI_ERROR_INVALID_PARAM;
    }
    
    spi_driver_t *driver = &spi_drivers[instance];
    
    if (!driver->initialized) {
        return SPI_ERROR_NOT_INITIALIZED;
    }
    
    size_t bytes_transferred = spi_write_read_blocking(driver->config.inst, tx_data, rx_data, len);
    
    if (bytes_transferred != len) {
        SPI_DEBUG_PRINT("SPI%d write_read incomplete: %zu/%zu bytes", instance, bytes_transferred, len);
        return SPI_ERROR_TIMEOUT;
    }
    
    return SPI_OK;
}

spi_error_t spi_write_with_cs(spi_instance_t instance, const uint8_t *data, size_t len) {
    spi_error_t result;
    
    result = spi_set_cs(instance, SPI_CS_ACTIVE);
    if (result != SPI_OK) {
        return result;
    }
    
    result = spi_write(instance, data, len);
    
    spi_set_cs(instance, SPI_CS_INACTIVE);
    
    return result;
}

spi_error_t spi_read_with_cs(spi_instance_t instance, uint8_t *data, size_t len) {
    spi_error_t result;
    
    result = spi_set_cs(instance, SPI_CS_ACTIVE);
    if (result != SPI_OK) {
        return result;
    }
    
    result = spi_read(instance, data, len);
    
    spi_set_cs(instance, SPI_CS_INACTIVE);
    
    return result;
}

spi_error_t spi_write_read_with_cs(spi_instance_t instance, const uint8_t *tx_data, uint8_t *rx_data, size_t len) {
    spi_error_t result;
    
    result = spi_set_cs(instance, SPI_CS_ACTIVE);
    if (result != SPI_OK) {
        return result;
    }
    
    result = spi_write_read(instance, tx_data, rx_data, len);
    
    spi_set_cs(instance, SPI_CS_INACTIVE);
    
    return result;
}

bool spi_is_initialized(spi_instance_t instance) {
    if (!is_valid_instance(instance)) {
        return false;
    }
    
    return spi_drivers[instance].initialized;
}

const char *spi_error_string(spi_error_t error) {
    switch (error) {
        case SPI_OK:
            return "No error";
        case SPI_ERROR_INVALID_INSTANCE:
            return "Invalid SPI instance";
        case SPI_ERROR_NOT_INITIALIZED:
            return "SPI not initialized";
        case SPI_ERROR_TIMEOUT:
            return "SPI operation timeout";
        case SPI_ERROR_INVALID_PARAM:
            return "Invalid parameter";
        case SPI_ERROR_BUSY:
            return "SPI busy";
        default:
            return "Unknown error";
    }
}

// Private helper functions

static bool is_valid_instance(spi_instance_t instance) {
    return (instance == SPI_TROPIC || instance == SPI_DISPLAY);
}

static void configure_gpio_pins(const spi_config_t *config) {
    // Configure MISO pin (input)
    gpio_set_function(config->pin_miso, GPIO_FUNC_SPI);
    gpio_set_dir(config->pin_miso, GPIO_IN);
    
    // Configure CS pin (output, manual control)
    gpio_init(config->pin_cs);
    gpio_set_dir(config->pin_cs, GPIO_OUT);
    gpio_put(config->pin_cs, 1); // Start inactive (high for active-low CS)
    
    // Configure SCK pin (output)
    gpio_set_function(config->pin_sck, GPIO_FUNC_SPI);
    
    // Configure MOSI pin (output)
    gpio_set_function(config->pin_mosi, GPIO_FUNC_SPI);
    
    SPI_DEBUG_PRINT("GPIO pins configured - MISO:%u CS:%u SCK:%u MOSI:%u",
                     config->pin_miso, config->pin_cs, config->pin_sck, config->pin_mosi);
}