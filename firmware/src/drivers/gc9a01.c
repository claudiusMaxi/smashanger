#include "gc9a01.h"
#include "spi_driver.h"
#include "config.h"
#include "hardware/gpio.h"
#include "hardware/pwm.h"
#include "pico/time.h"
#include <string.h>
#include <stdio.h>
#include <stdarg.h>

// GC9A01 Commands
#define GC9A01_SWRESET      0x01
#define GC9A01_RDDID        0x04
#define GC9A01_RDDST        0x09
#define GC9A01_SLPIN        0x10
#define GC9A01_SLPOUT       0x11
#define GC9A01_PTLON        0x12
#define GC9A01_NORON        0x13
#define GC9A01_INVOFF       0x20
#define GC9A01_INVON        0x21
#define GC9A01_DISPOFF      0x28
#define GC9A01_DISPON       0x29
#define GC9A01_CASET        0x2A
#define GC9A01_RASET        0x2B
#define GC9A01_RAMWR        0x2C
#define GC9A01_RAMRD        0x2E
#define GC9A01_PTLAR        0x30
#define GC9A01_VSCRDEF      0x33
#define GC9A01_TEOFF        0x34
#define GC9A01_TEON         0x35
#define GC9A01_MADCTL       0x36
#define GC9A01_VSCRSADD     0x37
#define GC9A01_IDMOFF       0x38
#define GC9A01_IDMON        0x39
#define GC9A01_COLMOD       0x3A
#define GC9A01_CONTINUE     0x3C
#define GC9A01_WRDISBV      0x51
#define GC9A01_RDDISBV      0x52
#define GC9A01_WRCTRLD      0x53

// Memory Access Control bits
#define GC9A01_MADCTL_MY    0x80
#define GC9A01_MADCTL_MX    0x40
#define GC9A01_MADCTL_MV    0x20
#define GC9A01_MADCTL_ML    0x10
#define GC9A01_MADCTL_RGB   0x00
#define GC9A01_MADCTL_BGR   0x08
#define GC9A01_MADCTL_MH    0x04

// Driver state
static struct {
    bool initialized;
    gc9a01_rotation_t rotation;
    uint16_t width;
    uint16_t height;
    uint32_t auto_clear_timeout;
    absolute_time_t last_activity;
    uint8_t backlight_pwm_slice;
} gc9a01_state = {0};

// 8x16 font data (basic ASCII 32-127)
static const uint8_t font8x16[] = {
    // Space (32)
    0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,
    // ! (33)
    0x00,0x00,0x18,0x3C,0x3C,0x3C,0x18,0x18,0x18,0x00,0x18,0x18,0x00,0x00,0x00,0x00,
    // Additional characters would follow...
    // For brevity, showing just the first few. In a real implementation,
    // you'd include the full ASCII character set.
};

// Forward declarations
static gc9a01_error_t send_command(uint8_t cmd);
static gc9a01_error_t send_data(uint8_t data);
static gc9a01_error_t send_data_buffer(const uint8_t *buffer, size_t len);
static void set_dc_command(void);
static void set_dc_data(void);
static void reset_display(void);
static gc9a01_error_t set_addr_window(uint16_t x, uint16_t y, uint16_t w, uint16_t h);
static void update_activity_time(void);
static void check_auto_clear(void);
static uint8_t get_font_char_data(char c, uint8_t row);

gc9a01_error_t gc9a01_init(void) {
    if (gc9a01_state.initialized) {
        GC9A01_DEBUG_PRINT("Already initialized");
        return GC9A01_OK;
    }
    
    // Initialize SPI for display
    spi_error_t spi_err = spi_init(SPI_DISPLAY);
    if (spi_err != SPI_OK) {
        GC9A01_DEBUG_PRINT("SPI initialization failed: %s", spi_error_string(spi_err));
        return GC9A01_ERROR_SPI_FAILED;
    }
    
    // Initialize control pins
    gpio_init(DISPLAY_PIN_DC);
    gpio_set_dir(DISPLAY_PIN_DC, GPIO_OUT);
    
    gpio_init(DISPLAY_PIN_RST);
    gpio_set_dir(DISPLAY_PIN_RST, GPIO_OUT);
    
    // Initialize PWM for backlight
    gpio_set_function(DISPLAY_PIN_BL, GPIO_FUNC_PWM);
    gc9a01_state.backlight_pwm_slice = pwm_gpio_to_slice_num(DISPLAY_PIN_BL);
    pwm_set_wrap(gc9a01_state.backlight_pwm_slice, 255);
    pwm_set_enabled(gc9a01_state.backlight_pwm_slice, true);
    
    // Hardware reset
    reset_display();
    
    // Initialize display
    GC9A01_DEBUG_PRINT("Starting display initialization sequence");
    
    // Software reset
    send_command(GC9A01_SWRESET);
    sleep_ms(120);
    
    // Exit sleep mode
    send_command(GC9A01_SLPOUT);
    sleep_ms(120);
    
    // Set pixel format to 16-bit RGB565
    send_command(GC9A01_COLMOD);
    send_data(0x05); // 16-bit color
    
    // Set rotation to 0 degrees
    send_command(GC9A01_MADCTL);
    send_data(GC9A01_MADCTL_RGB);
    
    // Turn on display
    send_command(GC9A01_DISPON);
    sleep_ms(50);
    
    // Set initial state
    gc9a01_state.rotation = GC9A01_ROTATION_0;
    gc9a01_state.width = GC9A01_WIDTH;
    gc9a01_state.height = GC9A01_HEIGHT;
    gc9a01_state.auto_clear_timeout = 0;
    gc9a01_state.initialized = true;
    
    // Set full brightness
    gc9a01_set_backlight(255);
    
    // Clear display to black
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    update_activity_time();
    
    GC9A01_DEBUG_PRINT("Display initialization complete");
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_deinit(void) {
    if (!gc9a01_state.initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    // Turn off display
    send_command(GC9A01_DISPOFF);
    
    // Enter sleep mode
    send_command(GC9A01_SLPIN);
    
    // Turn off backlight
    gc9a01_set_backlight(0);
    
    // Disable PWM
    pwm_set_enabled(gc9a01_state.backlight_pwm_slice, false);
    
    // Deinitialize SPI
    spi_deinit(SPI_DISPLAY);
    
    gc9a01_state.initialized = false;
    
    GC9A01_DEBUG_PRINT("Display deinitialized");
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_set_backlight(uint8_t brightness) {
    if (!gc9a01_state.initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    pwm_set_gpio_level(DISPLAY_PIN_BL, brightness);
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_clear(uint16_t color) {
    if (!gc9a01_state.initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    return gc9a01_fill_rect(0, 0, gc9a01_state.width, gc9a01_state.height, color);
}

gc9a01_error_t gc9a01_fill_rect(uint16_t x, uint16_t y, uint16_t width, uint16_t height, uint16_t color) {
    if (!gc9a01_state.initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    if (x >= gc9a01_state.width || y >= gc9a01_state.height) {
        return GC9A01_ERROR_INVALID_COORDS;
    }
    
    // Clamp dimensions
    if (x + width > gc9a01_state.width) {
        width = gc9a01_state.width - x;
    }
    if (y + height > gc9a01_state.height) {
        height = gc9a01_state.height - y;
    }
    
    gc9a01_error_t result = set_addr_window(x, y, width, height);
    if (result != GC9A01_OK) {
        return result;
    }
    
    // Prepare color data (convert to big-endian)
    uint8_t color_data[2] = {
        (color >> 8) & 0xFF,
        color & 0xFF
    };
    
    uint32_t pixel_count = (uint32_t)width * height;
    
    // Send RAM write command
    send_command(GC9A01_RAMWR);
    
    // Write color data for all pixels
    for (uint32_t i = 0; i < pixel_count; i++) {
        spi_write(SPI_DISPLAY, color_data, 2);
    }
    
    update_activity_time();
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_draw_pixel(uint16_t x, uint16_t y, uint16_t color) {
    return gc9a01_fill_rect(x, y, 1, 1, color);
}

gc9a01_error_t gc9a01_draw_char(uint16_t x, uint16_t y, char c, uint16_t color, uint16_t bg_color) {
    if (!gc9a01_state.initialized) {
        return GC9A01_ERROR_NOT_INITIALIZED;
    }
    
    if (x + GC9A01_FONT_WIDTH > gc9a01_state.width || 
        y + GC9A01_FONT_HEIGHT > gc9a01_state.height) {
        return GC9A01_ERROR_INVALID_COORDS;
    }
    
    // Draw character background
    gc9a01_fill_rect(x, y, GC9A01_FONT_WIDTH, GC9A01_FONT_HEIGHT, bg_color);
    
    // Draw character pixels
    for (uint8_t row = 0; row < GC9A01_FONT_HEIGHT; row++) {
        uint8_t char_data = get_font_char_data(c, row);
        
        for (uint8_t col = 0; col < GC9A01_FONT_WIDTH; col++) {
            if (char_data & (0x80 >> col)) {
                gc9a01_draw_pixel(x + col, y + row, color);
            }
        }
    }
    
    update_activity_time();
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_draw_string(uint16_t x, uint16_t y, const char *str, uint16_t color, uint16_t bg_color) {
    if (str == NULL) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    uint16_t current_x = x;
    
    while (*str && current_x + GC9A01_FONT_WIDTH <= gc9a01_state.width) {
        gc9a01_error_t result = gc9a01_draw_char(current_x, y, *str, color, bg_color);
        if (result != GC9A01_OK) {
            return result;
        }
        
        current_x += GC9A01_FONT_WIDTH;
        str++;
    }
    
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_draw_string_aligned(uint16_t y, const char *str, uint16_t color, uint16_t bg_color, gc9a01_align_t align) {
    if (str == NULL) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    uint16_t str_width = gc9a01_get_string_width(str);
    uint16_t x;
    
    switch (align) {
        case GC9A01_ALIGN_LEFT:
            x = 0;
            break;
        case GC9A01_ALIGN_CENTER:
            x = (gc9a01_state.width - str_width) / 2;
            break;
        case GC9A01_ALIGN_RIGHT:
            x = gc9a01_state.width - str_width;
            break;
        default:
            return GC9A01_ERROR_INVALID_PARAM;
    }
    
    return gc9a01_draw_string(x, y, str, color, bg_color);
}

gc9a01_error_t gc9a01_printf(uint16_t x, uint16_t y, uint16_t color, uint16_t bg_color, const char *format, ...) {
    if (format == NULL) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    char buffer[128];
    va_list args;
    
    va_start(args, format);
    int len = vsnprintf(buffer, sizeof(buffer), format, args);
    va_end(args);
    
    if (len < 0) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    return gc9a01_draw_string(x, y, buffer, color, bg_color);
}

gc9a01_error_t gc9a01_display_security_message(const char *message, bool is_secure) {
    if (message == NULL) {
        return GC9A01_ERROR_INVALID_PARAM;
    }
    
    uint16_t bg_color = is_secure ? GC9A01_COLOR_SECURE : GC9A01_COLOR_DANGER;
    uint16_t text_color = GC9A01_COLOR_WHITE;
    
    // Clear display with security color border
    gc9a01_clear(bg_color);
    gc9a01_fill_rect(10, 10, gc9a01_state.width - 20, gc9a01_state.height - 20, GC9A01_COLOR_BLACK);
    
    // Display security icon
    const char *icon = is_secure ? "🔒" : "⚠";
    gc9a01_draw_string_aligned(30, icon, text_color, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Display message
    gc9a01_draw_string_aligned(80, message, text_color, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Display status
    const char *status = is_secure ? "SECURE MODE" : "WARNING";
    gc9a01_draw_string_aligned(200, status, bg_color, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    update_activity_time();
    return GC9A01_OK;
}

gc9a01_error_t gc9a01_set_auto_clear(uint32_t timeout_ms) {
    gc9a01_state.auto_clear_timeout = timeout_ms;
    update_activity_time();
    return GC9A01_OK;
}

bool gc9a01_is_initialized(void) {
    return gc9a01_state.initialized;
}

uint16_t gc9a01_get_width(void) {
    return gc9a01_state.width;
}

uint16_t gc9a01_get_height(void) {
    return gc9a01_state.height;
}

const char *gc9a01_error_string(gc9a01_error_t error) {
    switch (error) {
        case GC9A01_OK:
            return "No error";
        case GC9A01_ERROR_INVALID_PARAM:
            return "Invalid parameter";
        case GC9A01_ERROR_NOT_INITIALIZED:
            return "Display not initialized";
        case GC9A01_ERROR_SPI_FAILED:
            return "SPI communication failed";
        case GC9A01_ERROR_TIMEOUT:
            return "Operation timeout";
        case GC9A01_ERROR_INVALID_COORDS:
            return "Invalid coordinates";
        default:
            return "Unknown error";
    }
}

// Utility functions

uint16_t gc9a01_rgb565(uint8_t r, uint8_t g, uint8_t b) {
    return ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3);
}

void gc9a01_rgb565_to_rgb888(uint16_t color, uint8_t *r, uint8_t *g, uint8_t *b) {
    if (r) *r = (color >> 8) & 0xF8;
    if (g) *g = (color >> 3) & 0xFC;
    if (b) *b = (color << 3) & 0xF8;
}

uint16_t gc9a01_get_string_width(const char *str) {
    if (str == NULL) return 0;
    return strlen(str) * GC9A01_FONT_WIDTH;
}

// Private helper functions

static gc9a01_error_t send_command(uint8_t cmd) {
    set_dc_command();
    spi_error_t result = spi_write_with_cs(SPI_DISPLAY, &cmd, 1);
    return (result == SPI_OK) ? GC9A01_OK : GC9A01_ERROR_SPI_FAILED;
}

static gc9a01_error_t send_data(uint8_t data) {
    set_dc_data();
    spi_error_t result = spi_write_with_cs(SPI_DISPLAY, &data, 1);
    return (result == SPI_OK) ? GC9A01_OK : GC9A01_ERROR_SPI_FAILED;
}

static void set_dc_command(void) {
    gpio_put(DISPLAY_PIN_DC, 0);
}

static void set_dc_data(void) {
    gpio_put(DISPLAY_PIN_DC, 1);
}

static void reset_display(void) {
    gpio_put(DISPLAY_PIN_RST, 0);
    sleep_ms(10);
    gpio_put(DISPLAY_PIN_RST, 1);
    sleep_ms(10);
}

static gc9a01_error_t set_addr_window(uint16_t x, uint16_t y, uint16_t w, uint16_t h) {
    uint16_t x_end = x + w - 1;
    uint16_t y_end = y + h - 1;
    
    // Set column address
    send_command(GC9A01_CASET);
    send_data(x >> 8);
    send_data(x & 0xFF);
    send_data(x_end >> 8);
    send_data(x_end & 0xFF);
    
    // Set row address
    send_command(GC9A01_RASET);
    send_data(y >> 8);
    send_data(y & 0xFF);
    send_data(y_end >> 8);
    send_data(y_end & 0xFF);
    
    return GC9A01_OK;
}

static void update_activity_time(void) {
    gc9a01_state.last_activity = get_absolute_time();
}

static void check_auto_clear(void) {
    if (gc9a01_state.auto_clear_timeout > 0) {
        absolute_time_t now = get_absolute_time();
        uint64_t elapsed_ms = absolute_time_diff_us(gc9a01_state.last_activity, now) / 1000;
        
        if (elapsed_ms >= gc9a01_state.auto_clear_timeout) {
            gc9a01_clear(GC9A01_COLOR_BLACK);
            gc9a01_state.auto_clear_timeout = 0; // Disable after clearing
        }
    }
}

static uint8_t get_font_char_data(char c, uint8_t row) {
    // For now, return simple pattern for printable characters
    if (c < 32 || c > 126) {
        return 0x00; // Non-printable character
    }
    
    // Simple font data - in a real implementation, you'd use the font8x16 array
    if (c == ' ') {
        return 0x00;
    } else if (c >= '0' && c <= '9') {
        // Simple digit patterns
        return 0xFF; // Placeholder pattern
    } else if (c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z') {
        // Simple letter patterns
        return (row < 8) ? 0xFF : 0x81; // Placeholder pattern
    } else {
        // Other printable characters
        return 0x81; // Placeholder pattern
    }
}