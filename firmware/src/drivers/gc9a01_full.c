#include "gc9a01.h"
#include "config.h"
#include "pico/time.h"
#include "hardware/spi.h"
#include "hardware/gpio.h"
#include "hardware/pwm.h"
#include <string.h>
#include <stdio.h>
#include <stdarg.h>

// GC9A01 Commands
#define GC9A01_CMD_SWRESET      0x01
#define GC9A01_CMD_RDDID        0x04
#define GC9A01_CMD_RDDST        0x09
#define GC9A01_CMD_SLPIN        0x10
#define GC9A01_CMD_SLPOUT       0x11
#define GC9A01_CMD_PTLON        0x12
#define GC9A01_CMD_NORON        0x13
#define GC9A01_CMD_INVOFF       0x20
#define GC9A01_CMD_INVON        0x21
#define GC9A01_CMD_DISPOFF      0x28
#define GC9A01_CMD_DISPON       0x29
#define GC9A01_CMD_CASET        0x2A
#define GC9A01_CMD_PASET        0x2B
#define GC9A01_CMD_RAMWR        0x2C
#define GC9A01_CMD_RAMRD        0x2E
#define GC9A01_CMD_PTLAR        0x30
#define GC9A01_CMD_MADCTL       0x36
#define GC9A01_CMD_PIXFMT       0x3A
#define GC9A01_CMD_FRMCTR1      0xB1
#define GC9A01_CMD_FRMCTR2      0xB2
#define GC9A01_CMD_FRMCTR3      0xB3
#define GC9A01_CMD_INVCTR       0xB4
#define GC9A01_CMD_DISSET5      0xB6
#define GC9A01_CMD_PWCTR1       0xC0
#define GC9A01_CMD_PWCTR2       0xC1
#define GC9A01_CMD_PWCTR3       0xC2
#define GC9A01_CMD_PWCTR4       0xC3
#define GC9A01_CMD_PWCTR5       0xC4
#define GC9A01_CMD_VMCTR1       0xC5
#define GC9A01_CMD_PWCTR6       0xFC
#define GC9A01_CMD_GMCTRP1      0xE0
#define GC9A01_CMD_GMCTRN1      0xE1
#define GC9A01_CMD_FEATUREN     0xDF
#define GC9A01_CMD_VREG1A       0xC3
#define GC9A01_CMD_VREG1B       0xC4
#define GC9A01_CMD_VREG2A       0xC9
#define GC9A01_CMD_INREGEN2     0xEF
#define GC9A01_CMD_GAMMA1       0xF0
#define GC9A01_CMD_GAMMA2       0xF1
#define GC9A01_CMD_GAMMA3       0xF2
#define GC9A01_CMD_GAMMA4       0xF3

// Static variables
static bool gc9a01_initialized = false;
static gc9a01_rotation_t current_rotation = GC9A01_ROTATION_0;
static uint16_t display_width = GC9A01_WIDTH;
static uint16_t display_height = GC9A01_HEIGHT;
static uint32_t auto_clear_timeout = 0;
static uint32_t auto_clear_start = 0;

// Font data (8x16 simple font)
static const uint8_t font_8x16[] = {
    // Space (0x20)
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    // ! (0x21)
    0x00, 0x00, 0x18, 0x3C, 0x3C, 0x18, 0x18, 0x00,
    0x18, 0x18, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    // Add more characters as needed...
};

// Forward declarations
static gc9a01_error_t spi_write_cmd(uint8_t cmd);
static gc9a01_error_t spi_write_data(const uint8_t *data, size_t len);
static gc9a01_error_t spi_write_data_byte(uint8_t data);
static gc9a01_error_t set_address_window(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1);
static gc9a01_error_t hardware_reset(void);
static gc9a01_error_t init_sequence(void);

// SPI helper functions
static gc9a01_error_t spi_write_cmd(uint8_t cmd) {
    gpio_put(DISPLAY_PIN_DC, 0); // Command mode
    gpio_put(DISPLAY_PIN_CS, 0); // Select
    
    spi_write_blocking(DISPLAY_SPI_PORT, &cmd, 1);
    
    gpio_put(DISPLAY_PIN_CS, 1); // Deselect
    return GC9A01_OK;
}

static gc9a01_error_t spi_write_data(const uint8_t *data, size_t len) {
    if (!data || len == 0) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    gpio_put(DISPLAY_PIN_DC, 1); // Data mode
    gpio_put(DISPLAY_PIN_CS, 0); // Select
    
    spi_write_blocking(DISPLAY_SPI_PORT, data, len);
    
    gpio_put(DISPLAY_PIN_CS, 1); // Deselect
    return GC9A01_OK;
}

static gc9a01_error_t spi_write_data_byte(uint8_t data) {
    return spi_write_data(&data, 1);
}

gc9a01_error_t gc9a01_init(void) {
    if (gc9a01_initialized) {
        GC9A01_DEBUG_PRINT("Already initialized");
        return GC9A01_OK;
    }
    
    // Initialize SPI1 for display
    spi_init(DISPLAY_SPI_PORT, DISPLAY_SPI_FREQ);
    
    // Configure SPI pins for Seeed Studio Round Display
    gpio_set_function(DISPLAY_PIN_SCK, GPIO_FUNC_SPI);  // D8 -> GPIO6 (SCK)
    gpio_set_function(DISPLAY_PIN_MOSI, GPIO_FUNC_SPI); // D10 -> GPIO3 (MOSI)
    
    // Configure control pins
    gpio_init(DISPLAY_PIN_CS);
    gpio_set_dir(DISPLAY_PIN_CS, GPIO_OUT);
    gpio_put(DISPLAY_PIN_CS, 1); // Deselect
    
    gpio_init(DISPLAY_PIN_DC);
    gpio_set_dir(DISPLAY_PIN_DC, GPIO_OUT);
    gpio_put(DISPLAY_PIN_DC, 0); // Command mode
    
    gpio_init(DISPLAY_PIN_RST);
    gpio_set_dir(DISPLAY_PIN_RST, GPIO_OUT);
    gpio_put(DISPLAY_PIN_RST, 1);
    
    // Initialize backlight (PWM)
    gpio_init(DISPLAY_PIN_BL);
    gpio_set_dir(DISPLAY_PIN_BL, GPIO_OUT);
    gpio_put(DISPLAY_PIN_BL, 1); // Full brightness initially
    
    GC9A01_DEBUG_PRINT("GPIO pins configured");
    
    // Hardware reset
    gc9a01_error_t result = hardware_reset();
    if (result != GC9A01_OK) {
        return result;
    }
    
    // Initialize display with command sequence
    result = init_sequence();
    if (result != GC9A01_OK) {
        return result;
    }
    
    // Set default rotation - skip for now
    
    gc9a01_initialized = true;
    
    GC9A01_DEBUG_PRINT("GC9A01 initialized successfully");
    
    // Test display with color fill
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    return GC9A01_OK;
}

static gc9a01_error_t hardware_reset(void) {
    GC9A01_DEBUG_PRINT("Performing hardware reset");
    
    gpio_put(DISPLAY_PIN_RST, 0);
    sleep_ms(10);
    gpio_put(DISPLAY_PIN_RST, 1);
    sleep_ms(120);
    
    return GC9A01_OK;
}

static gc9a01_error_t init_sequence(void) {
    GC9A01_DEBUG_PRINT("Starting initialization sequence");
    
    // Software reset
    spi_write_cmd(GC9A01_CMD_SWRESET);
    sleep_ms(120);
    
    // Sleep out
    spi_write_cmd(GC9A01_CMD_SLPOUT);
    sleep_ms(120);
    
    // Memory access control
    spi_write_cmd(GC9A01_CMD_MADCTL);
    spi_write_data_byte(0x00);
    
    // Pixel format
    spi_write_cmd(GC9A01_CMD_PIXFMT);
    spi_write_data_byte(0x55); // 16-bit RGB565
    
    // Frame rate control
    spi_write_cmd(GC9A01_CMD_FRMCTR1);
    spi_write_data_byte(0x18);
    
    // Power control settings
    spi_write_cmd(GC9A01_CMD_PWCTR1);
    spi_write_data_byte(0xA4);
    spi_write_data_byte(0xA1);
    
    spi_write_cmd(GC9A01_CMD_PWCTR2);
    spi_write_data_byte(0x12);
    
    spi_write_cmd(GC9A01_CMD_PWCTR3);
    spi_write_data_byte(0x33);
    
    spi_write_cmd(GC9A01_CMD_PWCTR4);
    spi_write_data_byte(0x33);
    
    // VCOM control
    spi_write_cmd(GC9A01_CMD_VMCTR1);
    spi_write_data_byte(0x0E);
    
    // Inversion off
    spi_write_cmd(GC9A01_CMD_INVOFF);
    
    // Normal display mode
    spi_write_cmd(GC9A01_CMD_NORON);
    sleep_ms(10);
    
    // Display on
    spi_write_cmd(GC9A01_CMD_DISPON);
    sleep_ms(120);
    
    GC9A01_DEBUG_PRINT("Initialization sequence complete");
    
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_set_backlight(uint8_t brightness) {
    if (!gc9a01_initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    // Simple on/off for now
    gpio_put(DISPLAY_PIN_BL, brightness > 128 ? 1 : 0);
    
    GC9A01_DEBUG_PRINT("Backlight set to %s", brightness > 128 ? "ON" : "OFF");
    
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_clear(uint16_t color) {
    if (!gc9a01_initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    return gc9a01_fill_rect(0, 0, display_width, display_height, color);
}

static gc9a01_error_t set_address_window(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1) {
    // Column address set
    spi_write_cmd(GC9A01_CMD_CASET);
    uint8_t col_data[] = {
        (x0 >> 8) & 0xFF, x0 & 0xFF,
        (x1 >> 8) & 0xFF, x1 & 0xFF
    };
    spi_write_data(col_data, 4);
    
    // Page address set
    spi_write_cmd(GC9A01_CMD_PASET);
    uint8_t page_data[] = {
        (y0 >> 8) & 0xFF, y0 & 0xFF,
        (y1 >> 8) & 0xFF, y1 & 0xFF
    };
    spi_write_data(page_data, 4);
    
    // Memory write
    spi_write_cmd(GC9A01_CMD_RAMWR);
    
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_fill_rect(uint16_t x, uint16_t y, uint16_t width, uint16_t height, uint16_t color) {
    if (!gc9a01_initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    if (x >= display_width || y >= display_height) {
        return GC9A01_ERROR_INVALID_COORDS;
    }
    
    // Clamp dimensions
    if (x + width > display_width) {
        width = display_width - x;
    }
    if (y + height > display_height) {
        height = display_height - y;
    }
    
    set_address_window(x, y, x + width - 1, y + height - 1);
    
    // Convert color to big-endian
    uint8_t color_bytes[2] = {
        (color >> 8) & 0xFF,
        color & 0xFF
    };
    
    gpio_put(DISPLAY_PIN_DC, 1); // Data mode
    gpio_put(DISPLAY_PIN_CS, 0); // Select
    
    // Send color data for each pixel
    uint32_t pixel_count = (uint32_t)width * height;
    for (uint32_t i = 0; i < pixel_count; i++) {
        spi_write_blocking(DISPLAY_SPI_PORT, color_bytes, 2);
    }
    
    gpio_put(DISPLAY_PIN_CS, 1); // Deselect
    
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_draw_pixel(uint16_t x, uint16_t y, uint16_t color) {
    return gc9a01_fill_rect(x, y, 1, 1, color);
}

gc9a01_error_t gc9a01_draw_char(uint16_t x, uint16_t y, char c, uint16_t color, uint16_t bg_color) {
    if (!gc9a01_initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    // Simple character rendering - just draw a filled rectangle for now
    // In a full implementation, you'd use the font data
    uint16_t char_color = (c == ' ') ? bg_color : color;
    return gc9a01_fill_rect(x, y, GC9A01_FONT_WIDTH, GC9A01_FONT_HEIGHT, char_color);
}

gc9a01_error_t gc9a01_draw_string(uint16_t x, uint16_t y, const char *str, uint16_t color, uint16_t bg_color) {
    if (!gc9a01_initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    if (!str) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    uint16_t curr_x = x;
    uint16_t curr_y = y;
    
    for (const char *p = str; *p; p++) {
        if (*p == '\n') {
            curr_x = x;
            curr_y += GC9A01_FONT_HEIGHT;
            continue;
        }
        
        if (curr_x + GC9A01_FONT_WIDTH > display_width) {
            curr_x = x;
            curr_y += GC9A01_FONT_HEIGHT;
        }
        
        if (curr_y + GC9A01_FONT_HEIGHT > display_height) {
            break; // No more room
        }
        
        gc9a01_draw_char(curr_x, curr_y, *p, color, bg_color);
        curr_x += GC9A01_FONT_WIDTH;
    }
    
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_draw_string_aligned(uint16_t y, const char *str, uint16_t color, uint16_t bg_color, gc9a01_align_t align) {
    if (!str) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    uint16_t str_width = gc9a01_get_string_width(str);
    uint16_t x;
    
    switch (align) {
        case GC9A01_ALIGN_LEFT:
            x = 0;
            break;
        case GC9A01_ALIGN_CENTER:
            x = (display_width - str_width) / 2;
            break;
        case GC9A01_ALIGN_RIGHT:
            x = display_width - str_width;
            break;
        default:
            x = 0;
    }
    
    return gc9a01_draw_string(x, y, str, color, bg_color);
}

gc9a01_error_t gc9a01_printf(uint16_t x, uint16_t y, uint16_t color, uint16_t bg_color, const char *format, ...) {
    char buffer[256];
    va_list args;
    
    va_start(args, format);
    vsnprintf(buffer, sizeof(buffer), format, args);
    va_end(args);
    
    return gc9a01_draw_string(x, y, buffer, color, bg_color);
}

gc9a01_error_t gc9a01_display_security_message(const char *message, bool is_secure) {
    if (!gc9a01_initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    // Clear screen
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Display security border
    uint16_t border_color = is_secure ? GC9A01_COLOR_SECURE : GC9A01_COLOR_DANGER;
    gc9a01_fill_rect(0, 0, display_width, 5, border_color);
    gc9a01_fill_rect(0, display_height - 5, display_width, 5, border_color);
    
    // Display message
    gc9a01_draw_string_aligned(60, message, GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Display security status
    const char *status = is_secure ? "SECURE" : "WARNING";
    gc9a01_draw_string_aligned(100, status, border_color, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Set auto-clear timer
    if (is_secure) {
        gc9a01_set_auto_clear(30000); // 30 seconds for secure messages
    } else {
        gc9a01_set_auto_clear(10000); // 10 seconds for warnings
    }
    
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_set_auto_clear(uint32_t timeout_ms) {
    auto_clear_timeout = timeout_ms;
    auto_clear_start = to_ms_since_boot(get_absolute_time());
    
    GC9A01_DEBUG_PRINT("Auto-clear set to %lu ms", timeout_ms);
    
    return GC9A01_OK;
}

// Utility functions
uint16_t gc9a01_rgb565(uint8_t r, uint8_t g, uint8_t b) {
    return ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3);
}

uint16_t gc9a01_get_string_width(const char *str) {
    if (!str) {
        return 0;
    }
    
    return strlen(str) * GC9A01_FONT_WIDTH;
}

bool gc9a01_is_initialized(void) {
    return gc9a01_initialized;
}

uint16_t gc9a01_get_width(void) {
    return display_width;
}

uint16_t gc9a01_get_height(void) {
    return display_height;
}

const char *gc9a01_error_string(gc9a01_error_t error) {
    switch (error) {
        case GC9A01_OK:
            return "Success";
        case GC9A01_ERROR_INVALID_PARAM:
            return "Invalid parameter";
        case GC9A01_ERROR_NOT_INITIALIZED:
            return "Not initialized";
        case GC9A01_ERROR_SPI_FAILED:
            return "SPI communication failed";
        case GC9A01_ERROR_TIMEOUT:
            return "Timeout";
        case GC9A01_ERROR_INVALID_COORDS:
            return "Invalid coordinates";
        default:
            return "Unknown error";
    }
}