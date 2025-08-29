#ifndef CONFIG_H
#define CONFIG_H

// Hardware configuration for Seeed Studio XIAO RP2350
// Pin definitions based on hardware documentation

// SPI0 - TROPIC01 Secure Element
#define TROPIC_SPI_PORT         spi0
#define TROPIC_SPI_FREQ         8000000     // 8MHz (max 10MHz)
#define TROPIC_SPI_MODE         0           // SPI Mode 0
#define TROPIC_PIN_MISO         12          // GPIO12 - SPI0_RX
#define TROPIC_PIN_CS           9           // GPIO9 - SPI0_CSn
#define TROPIC_PIN_SCK          10          // GPIO10 - SPI0_SCK
#define TROPIC_PIN_MOSI         11          // GPIO11 - SPI0_TX
#define TROPIC_TIMEOUT_MS       1000

// SPI1 - Seeed Studio Round Display (GC9A01) 
// Pin mapping for XIAO RP2350 + Round Display
#define DISPLAY_SPI_PORT        spi1
#define DISPLAY_SPI_FREQ        40000000    // 40MHz
#define DISPLAY_SPI_MODE        0           // SPI Mode 0
#define DISPLAY_PIN_SCK         6           // D8 (GPIO6) - SPI1_SCK
#define DISPLAY_PIN_MOSI        3           // D10 (GPIO3) - SPI1_TX  
#define DISPLAY_PIN_CS          7           // D7 (GPIO7) - SPI1_CSn
#define DISPLAY_PIN_DC          4           // D6 (GPIO4) - Data/Command
#define DISPLAY_PIN_RST         5           // D5 (GPIO5) - Reset
#define DISPLAY_PIN_BL          2           // D4 (GPIO2) - Backlight
#define DISPLAY_WIDTH           240
#define DISPLAY_HEIGHT          240

// GPIO pins
#define PIN_USER_BUTTON         26          // GPIO26 - User button
#define PIN_STATUS_LED          27          // GPIO27 - Status LED

// USB Configuration
#define USB_VID                 0x2E8A      // Raspberry Pi vendor ID
#define USB_PID                 0x000A      // Custom product ID
#define USB_MANUFACTURER        "Smashanger"
#define USB_PRODUCT             "Secure Hardware Module"
#define USB_SERIAL_NUM          "SHM-001"

// Buffer sizes
#define USB_CDC_RX_BUFSIZE      512
#define USB_CDC_TX_BUFSIZE      512
#define MESSAGE_QUEUE_SIZE      16
#define MAX_MESSAGE_SIZE        512

// Security settings
#define STRICT_MODE_TIMEOUT_MS  30000       // 30 seconds
#define TEMP_MODE_TIMEOUT_MS    10000       // 10 seconds
#define MAX_FAILED_ATTEMPTS     5
#define LOCKOUT_DURATION_MS     300000      // 5 minutes

// Debug settings
#ifndef DEBUG_LEVEL
#define DEBUG_LEVEL 0  // 0=Off, 1=Error, 2=Info, 3=Verbose
#endif

// Debug UART (if enabled)
#ifdef ENABLE_DEBUG_UART
#define DEBUG_UART_TX           0
#define DEBUG_UART_RX           1
#define DEBUG_BAUD              115200
#endif

// Crypto settings
#define AES_KEY_SIZE            32          // AES-256
#define NONCE_SIZE              12          // GCM nonce size
#define TAG_SIZE                16          // GCM authentication tag size
#define PUBLIC_KEY_SIZE         32          // X25519 public key size
#define PRIVATE_KEY_SIZE        32          // X25519 private key size
#define SHARED_SECRET_SIZE      32          // ECDH shared secret size

// Display settings
#define FONT_WIDTH              8
#define FONT_HEIGHT             16
#define MAX_LINES               (DISPLAY_HEIGHT / FONT_HEIGHT)
#define MAX_CHARS_PER_LINE      (DISPLAY_WIDTH / FONT_WIDTH)

#endif // CONFIG_H