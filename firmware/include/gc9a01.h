#ifndef GC9A01_H
#define GC9A01_H

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

// Display dimensions
#define GC9A01_WIDTH            240
#define GC9A01_HEIGHT           240
#define GC9A01_PIXEL_COUNT      (GC9A01_WIDTH * GC9A01_HEIGHT)

// Color definitions (RGB565)
#define GC9A01_COLOR_BLACK      0x0000
#define GC9A01_COLOR_WHITE      0xFFFF
#define GC9A01_COLOR_RED        0xF800
#define GC9A01_COLOR_GREEN      0x07E0
#define GC9A01_COLOR_BLUE       0x001F
#define GC9A01_COLOR_YELLOW     0xFFE0
#define GC9A01_COLOR_CYAN       0x07FF
#define GC9A01_COLOR_MAGENTA    0xF81F
#define GC9A01_COLOR_GRAY       0x7BEF
#define GC9A01_COLOR_DARK_GRAY  0x39E7

// Security colors
#define GC9A01_COLOR_SECURE     0x07E0  // Green for secure operations
#define GC9A01_COLOR_WARNING    0xFFE0  // Yellow for warnings
#define GC9A01_COLOR_DANGER     0xF800  // Red for errors/danger

// Font settings
#define GC9A01_FONT_WIDTH       8
#define GC9A01_FONT_HEIGHT      16
#define GC9A01_MAX_CHARS_X      (GC9A01_WIDTH / GC9A01_FONT_WIDTH)
#define GC9A01_MAX_CHARS_Y      (GC9A01_HEIGHT / GC9A01_FONT_HEIGHT)

// Display modes
typedef enum {
    GC9A01_MODE_NORMAL,
    GC9A01_MODE_INVERTED,
    GC9A01_MODE_SLEEP,
    GC9A01_MODE_PARTIAL
} gc9a01_mode_t;

// Rotation settings
typedef enum {
    GC9A01_ROTATION_0 = 0,
    GC9A01_ROTATION_90 = 1,
    GC9A01_ROTATION_180 = 2,
    GC9A01_ROTATION_270 = 3
} gc9a01_rotation_t;

// Text alignment
typedef enum {
    GC9A01_ALIGN_LEFT,
    GC9A01_ALIGN_CENTER,
    GC9A01_ALIGN_RIGHT
} gc9a01_align_t;

// Rectangle structure
typedef struct {
    uint16_t x;
    uint16_t y;
    uint16_t width;
    uint16_t height;
} gc9a01_rect_t;

// Font structure (for future extensibility)
typedef struct {
    uint8_t width;
    uint8_t height;
    const uint8_t *data;
} gc9a01_font_t;

// Error codes
typedef enum {
    GC9A01_OK = 0,
    GC9A01_ERROR_INVALID_PARAM,
    GC9A01_ERROR_NOT_INITIALIZED,
    GC9A01_ERROR_SPI_FAILED,
    GC9A01_ERROR_TIMEOUT,
    GC9A01_ERROR_INVALID_COORDS
} gc9a01_error_t;

// Function prototypes

/**
 * Initialize GC9A01 display
 * @return Error code
 */
gc9a01_error_t gc9a01_init(void);

/**
 * Deinitialize GC9A01 display
 * @return Error code
 */
gc9a01_error_t gc9a01_deinit(void);

/**
 * Set display mode
 * @param mode Display mode
 * @return Error code
 */
gc9a01_error_t gc9a01_set_mode(gc9a01_mode_t mode);

/**
 * Set display rotation
 * @param rotation Rotation angle
 * @return Error code
 */
gc9a01_error_t gc9a01_set_rotation(gc9a01_rotation_t rotation);

/**
 * Set backlight brightness
 * @param brightness Brightness level (0-255)
 * @return Error code
 */
gc9a01_error_t gc9a01_set_backlight(uint8_t brightness);

/**
 * Clear entire display with specified color
 * @param color Fill color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_clear(uint16_t color);

/**
 * Fill rectangle with specified color
 * @param x X coordinate
 * @param y Y coordinate
 * @param width Rectangle width
 * @param height Rectangle height
 * @param color Fill color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_fill_rect(uint16_t x, uint16_t y, uint16_t width, uint16_t height, uint16_t color);

/**
 * Draw single pixel
 * @param x X coordinate
 * @param y Y coordinate
 * @param color Pixel color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_pixel(uint16_t x, uint16_t y, uint16_t color);

/**
 * Draw line between two points
 * @param x0 Start X coordinate
 * @param y0 Start Y coordinate
 * @param x1 End X coordinate
 * @param y1 End Y coordinate
 * @param color Line color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_line(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1, uint16_t color);

/**
 * Draw rectangle outline
 * @param x X coordinate
 * @param y Y coordinate
 * @param width Rectangle width
 * @param height Rectangle height
 * @param color Border color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_rect(uint16_t x, uint16_t y, uint16_t width, uint16_t height, uint16_t color);

/**
 * Draw circle outline
 * @param x0 Center X coordinate
 * @param y0 Center Y coordinate
 * @param r Radius
 * @param color Circle color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_circle(uint16_t x0, uint16_t y0, uint16_t r, uint16_t color);

/**
 * Draw filled circle
 * @param x0 Center X coordinate
 * @param y0 Center Y coordinate
 * @param r Radius
 * @param color Fill color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_fill_circle(uint16_t x0, uint16_t y0, uint16_t r, uint16_t color);

/**
 * Draw character at specified position
 * @param x X coordinate
 * @param y Y coordinate
 * @param c Character to draw
 * @param color Text color (RGB565)
 * @param bg_color Background color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_char(uint16_t x, uint16_t y, char c, uint16_t color, uint16_t bg_color);

/**
 * Draw string at specified position
 * @param x X coordinate
 * @param y Y coordinate
 * @param str String to draw
 * @param color Text color (RGB565)
 * @param bg_color Background color (RGB565)
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_string(uint16_t x, uint16_t y, const char *str, uint16_t color, uint16_t bg_color);

/**
 * Draw string with alignment
 * @param y Y coordinate
 * @param str String to draw
 * @param color Text color (RGB565)
 * @param bg_color Background color (RGB565)
 * @param align Text alignment
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_string_aligned(uint16_t y, const char *str, uint16_t color, uint16_t bg_color, gc9a01_align_t align);

/**
 * Draw formatted string (printf-style)
 * @param x X coordinate
 * @param y Y coordinate
 * @param color Text color (RGB565)
 * @param bg_color Background color (RGB565)
 * @param format Format string
 * @param ... Format arguments
 * @return Error code
 */
gc9a01_error_t gc9a01_printf(uint16_t x, uint16_t y, uint16_t color, uint16_t bg_color, const char *format, ...);

/**
 * Display security message with visual indicators
 * @param message Message to display
 * @param is_secure true for secure message, false for warning
 * @return Error code
 */
gc9a01_error_t gc9a01_display_security_message(const char *message, bool is_secure);

/**
 * Display QR code data (if QR library is available)
 * @param data Data to encode as QR code
 * @param x X coordinate (center)
 * @param y Y coordinate (center)
 * @param scale Scale factor
 * @return Error code
 */
gc9a01_error_t gc9a01_display_qr_code(const char *data, uint16_t x, uint16_t y, uint8_t scale);

/**
 * Display progress bar
 * @param x X coordinate
 * @param y Y coordinate
 * @param width Bar width
 * @param height Bar height
 * @param progress Progress percentage (0-100)
 * @param color Bar color
 * @param bg_color Background color
 * @return Error code
 */
gc9a01_error_t gc9a01_draw_progress_bar(uint16_t x, uint16_t y, uint16_t width, uint16_t height, 
                                        uint8_t progress, uint16_t color, uint16_t bg_color);

/**
 * Auto-clear display after timeout (for security)
 * @param timeout_ms Timeout in milliseconds (0 to disable)
 * @return Error code
 */
gc9a01_error_t gc9a01_set_auto_clear(uint32_t timeout_ms);

/**
 * Check if display is initialized
 * @return true if initialized, false otherwise
 */
bool gc9a01_is_initialized(void);

/**
 * Get display width
 * @return Display width in pixels
 */
uint16_t gc9a01_get_width(void);

/**
 * Get display height
 * @return Display height in pixels
 */
uint16_t gc9a01_get_height(void);

/**
 * Get error string for error code
 * @param error Error code
 * @return Error string
 */
const char *gc9a01_error_string(gc9a01_error_t error);

// Utility functions

/**
 * Convert RGB888 to RGB565
 * @param r Red component (0-255)
 * @param g Green component (0-255)
 * @param b Blue component (0-255)
 * @return RGB565 color
 */
uint16_t gc9a01_rgb565(uint8_t r, uint8_t g, uint8_t b);

/**
 * Convert RGB565 to RGB888
 * @param color RGB565 color
 * @param r Pointer to red component output
 * @param g Pointer to green component output
 * @param b Pointer to blue component output
 */
void gc9a01_rgb565_to_rgb888(uint16_t color, uint8_t *r, uint8_t *g, uint8_t *b);

/**
 * Get string width in pixels
 * @param str String to measure
 * @return Width in pixels
 */
uint16_t gc9a01_get_string_width(const char *str);

// Debug support
#if DEBUG_LEVEL >= 2
#define GC9A01_DEBUG_PRINT(fmt, ...) printf("[GC9A01] " fmt "\n", ##__VA_ARGS__)
#else
#define GC9A01_DEBUG_PRINT(fmt, ...)
#endif

#endif // GC9A01_H