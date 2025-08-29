#include <stdio.h>
#include <string.h>
#include "pico/stdlib.h"
#include "pico/unique_id.h"
#include "hardware/watchdog.h"
#include "tusb.h"

#include "config.h"
#include "tropic01.h"
#include "gc9a01.h"
#include "protocol.h"

// System state structure
typedef struct {
    bool initialized;
    bool tropic_ready;
    bool display_ready;
    bool usb_ready;
    uint32_t boot_count;
    uint32_t uptime_seconds;
    char device_id[32];
    
    // Security settings
    bool strict_mode;
    uint32_t failed_auth_count;
    uint32_t lockout_until;
    
    // Display state
    bool display_timeout_active;
    uint32_t display_timeout_start;
    uint32_t display_timeout_duration;
    
    // Button state
    bool button_pressed;
    uint32_t button_press_time;
    uint32_t button_debounce_time;
} system_state_t;

// Global system state
static system_state_t g_system = {0};

// Menu system
typedef enum {
    MENU_MAIN,
    MENU_CRYPTO,
    MENU_DISPLAY,
    MENU_SETTINGS,
    MENU_INFO
} menu_state_t;

static menu_state_t current_menu = MENU_MAIN;
static int menu_selection = 0;

// Function prototypes
static void system_init(void);
static void hardware_init(void);
static void display_startup_screen(void);
static void display_main_menu(void);
static void display_system_info(void);
static void handle_button_press(void);
static void handle_menu_navigation(void);
static void update_status_led(void);
static void check_display_timeout(void);
static void generate_device_id(void);
static void demo_crypto_operations(void);
static void demo_display_features(void);
static void system_error_handler(const char *error_msg);

// USB callbacks
void tud_mount_cb(void);
void tud_umount_cb(void);
void tud_cdc_rx_cb(uint8_t itf);

int main(void) {
    // Initialize system
    system_init();
    
    // Display startup
    display_startup_screen();
    
    printf("=== SMASHANGER SECURE MESSAGING DEVICE ===\n");
    printf("Device ID: %s\n", g_system.device_id);
    printf("Firmware Version: 1.0.0\n");
    printf("Build Date: %s %s\n", __DATE__, __TIME__);
    printf("============================================\n");
    
    uint32_t last_second = 0;
    uint32_t last_button_check = 0;
    
    // Main loop
    while (true) {
        uint32_t now = to_ms_since_boot(get_absolute_time());
        
        // Update uptime counter (every second)
        if (now - last_second >= 1000) {
            g_system.uptime_seconds++;
            last_second = now;
        }
        
        // Handle USB communication
        tud_task();
        protocol_handle_command(NULL, 0, NULL);
        
        // Check button with debouncing (every 10ms)
        if (now - last_button_check >= 10) {
            bool button_state = !gpio_get(PIN_USER_BUTTON);
            
            if (button_state && !g_system.button_pressed && 
                (now - g_system.button_debounce_time > 200)) {
                g_system.button_pressed = true;
                g_system.button_press_time = now;
                g_system.button_debounce_time = now;
                handle_button_press();
            } else if (!button_state && g_system.button_pressed) {
                g_system.button_pressed = false;
            }
            
            last_button_check = now;
        }
        
        // Update status LED
        update_status_led();
        
        // Check display auto-clear timeout
        check_display_timeout();
        
        // Small delay to prevent busy waiting
        sleep_ms(1);
    }
    
    return 0;
}

static void system_init(void) {
    stdio_init_all();
    sleep_ms(100); // Allow USB to stabilize
    
    printf("Initializing Smashanger system...\n");
    
    // Generate unique device ID
    generate_device_id();
    
    // Initialize hardware components
    hardware_init();
    
    // Initialize protocol handler
    protocol_init();
    
    // Set initial state
    g_system.initialized = true;
    g_system.boot_count++;
    g_system.strict_mode = true; // Default to strict security mode
    g_system.display_timeout_duration = STRICT_MODE_TIMEOUT_MS;
    
    printf("System initialization complete\n");
}

static void hardware_init(void) {
    printf("Initializing hardware...\n");
    
    // Initialize GPIO pins
    gpio_init(PIN_USER_BUTTON);
    gpio_set_dir(PIN_USER_BUTTON, GPIO_IN);
    gpio_pull_up(PIN_USER_BUTTON);
    
    gpio_init(PIN_STATUS_LED);
    gpio_set_dir(PIN_STATUS_LED, GPIO_OUT);
    gpio_put(PIN_STATUS_LED, 0);
    
    // Initialize display
    printf("Initializing GC9A01 display...\n");
    if (gc9a01_init() == GC9A01_OK) {
        g_system.display_ready = true;
        printf("✅ Display initialized successfully\n");
    } else {
        printf("❌ Display initialization failed\n");
        g_system.display_ready = false;
    }
    
    // Initialize TROPIC01 secure element
    printf("Initializing TROPIC01 secure element...\n");
    if (tropic01_init() == TROPIC_OK) {
        g_system.tropic_ready = true;
        printf("✅ TROPIC01 initialized successfully\n");
        
        // Get and display device info
        tropic_device_info_t tropic_info;
        if (tropic01_get_info(&tropic_info) == TROPIC_OK) {
            printf("TROPIC01 FW: %d.%d.%d.%d, SN: %08lX\n",
                   tropic_info.firmware_version[0], tropic_info.firmware_version[1],
                   tropic_info.firmware_version[2], tropic_info.firmware_version[3],
                   tropic_info.serial_number);
        }
    } else {
        printf("❌ TROPIC01 initialization failed\n");
        g_system.tropic_ready = false;
    }
    
    printf("Hardware initialization complete\n");
}

static void display_startup_screen(void) {
    if (!g_system.display_ready) {
        return;
    }
    
    printf("Displaying startup screen...\n");
    
    // Clear screen with security border
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Draw security border
    uint16_t border_color = g_system.tropic_ready ? GC9A01_COLOR_SECURE : GC9A01_COLOR_WARNING;
    gc9a01_fill_rect(0, 0, GC9A01_WIDTH, 3, border_color);
    gc9a01_fill_rect(0, GC9A01_HEIGHT - 3, GC9A01_WIDTH, 3, border_color);
    
    // Display title
    gc9a01_draw_string_aligned(20, "SMASHANGER", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    gc9a01_draw_string_aligned(40, "Secure Messenger", GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Display device ID
    char id_display[32];
    snprintf(id_display, sizeof(id_display), "ID: %.8s", g_system.device_id);
    gc9a01_draw_string_aligned(70, id_display, GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Display component status
    gc9a01_draw_string_aligned(100, "SECURE ELEMENT:", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    if (g_system.tropic_ready) {
        gc9a01_draw_string_aligned(120, "✓ READY", GC9A01_COLOR_SECURE, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    } else {
        gc9a01_draw_string_aligned(120, "✗ FAILED", GC9A01_COLOR_DANGER, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    }
    
    // Display instruction
    gc9a01_draw_string_aligned(160, "Press button", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(180, "for menu", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Set auto-clear timeout
    g_system.display_timeout_active = true;
    g_system.display_timeout_start = to_ms_since_boot(get_absolute_time());
    
    printf("Startup screen displayed\n");
}

static void display_main_menu(void) {
    if (!g_system.display_ready) {
        return;
    }
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Menu title
    gc9a01_draw_string_aligned(10, "MAIN MENU", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Menu options
    const char* menu_items[] = {
        "1. Crypto Test",
        "2. Display Test", 
        "3. System Info",
        "4. Settings"
    };
    
    for (int i = 0; i < 4; i++) {
        uint16_t color = (menu_selection == i) ? GC9A01_COLOR_CYAN : GC9A01_COLOR_WHITE;
        uint16_t bg_color = (menu_selection == i) ? GC9A01_COLOR_DARK_GRAY : GC9A01_COLOR_BLACK;
        
        gc9a01_draw_string_aligned(50 + i * 25, menu_items[i], color, bg_color, GC9A01_ALIGN_CENTER);
    }
    
    // Instructions
    gc9a01_draw_string_aligned(200, "Press: Select", GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Reset timeout
    g_system.display_timeout_active = true;
    g_system.display_timeout_start = to_ms_since_boot(get_absolute_time());
}

static void handle_button_press(void) {
    printf("Button pressed (menu: %d, selection: %d)\n", current_menu, menu_selection);
    
    switch (current_menu) {
        case MENU_MAIN:
            // Execute selected menu item
            switch (menu_selection) {
                case 0: // Crypto Test
                    demo_crypto_operations();
                    break;
                case 1: // Display Test
                    demo_display_features();
                    break;
                case 2: // System Info
                    display_system_info();
                    break;
                case 3: // Settings
                    // Settings menu (placeholder)
                    if (g_system.display_ready) {
                        gc9a01_display_security_message("Settings\nComing Soon", true);
                    }
                    break;
            }
            break;
            
        default:
            // Navigate back to main menu
            current_menu = MENU_MAIN;
            display_main_menu();
            break;
    }
}

static void demo_crypto_operations(void) {
    printf("Running crypto demo...\n");
    
    if (!g_system.tropic_ready) {
        if (g_system.display_ready) {
            gc9a01_display_security_message("Crypto Error\nTROPIC01 Not Ready", false);
        }
        return;
    }
    
    if (g_system.display_ready) {
        gc9a01_clear(GC9A01_COLOR_BLACK);
        gc9a01_draw_string_aligned(20, "CRYPTO DEMO", GC9A01_COLOR_SECURE, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
        
        gc9a01_draw_string_aligned(60, "Generating", GC9A01_COLOR_WHITE, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
        gc9a01_draw_string_aligned(80, "keypair...", GC9A01_COLOR_WHITE, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    }
    
    // Generate keypair
    tropic_keypair_t keypair;
    tropic_error_t result = tropic01_generate_keypair(&keypair);
    
    if (result == TROPIC_OK) {
        printf("✅ Keypair generated successfully\n");
        
        if (g_system.display_ready) {
            gc9a01_draw_string_aligned(120, "✓ Success!", GC9A01_COLOR_SECURE, 
                                       GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
            
            // Show first few bytes of public key
            char pub_key_preview[16];
            snprintf(pub_key_preview, sizeof(pub_key_preview), "PK: %02X%02X%02X%02X...", 
                    keypair.public_key[0], keypair.public_key[1], 
                    keypair.public_key[2], keypair.public_key[3]);
            
            gc9a01_draw_string_aligned(160, pub_key_preview, GC9A01_COLOR_CYAN, 
                                       GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
        }
        
        // Clear sensitive data
        memset(&keypair, 0, sizeof(keypair));
    } else {
        printf("❌ Keypair generation failed: %s\n", tropic01_error_string(result));
        
        if (g_system.display_ready) {
            gc9a01_display_security_message("Crypto Failed\nSee UART log", false);
        }
    }
}

static void demo_display_features(void) {
    printf("Running display demo...\n");
    
    if (!g_system.display_ready) {
        printf("Display not ready\n");
        return;
    }
    
    // Color test
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Draw colored rectangles
    gc9a01_fill_rect(20, 20, 60, 60, GC9A01_COLOR_RED);
    gc9a01_fill_rect(100, 20, 60, 60, GC9A01_COLOR_GREEN);
    gc9a01_fill_rect(180, 20, 60, 60, GC9A01_COLOR_BLUE);
    
    gc9a01_fill_rect(20, 100, 60, 60, GC9A01_COLOR_YELLOW);
    gc9a01_fill_rect(100, 100, 60, 60, GC9A01_COLOR_CYAN);
    gc9a01_fill_rect(180, 100, 60, 60, GC9A01_COLOR_MAGENTA);
    
    gc9a01_draw_string_aligned(180, "Display Test", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    printf("Display demo complete\n");
}

static void display_system_info(void) {
    if (!g_system.display_ready) {
        return;
    }
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    gc9a01_draw_string_aligned(10, "SYSTEM INFO", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    char info_line[32];
    
    // Uptime
    snprintf(info_line, sizeof(info_line), "Uptime: %lu s", g_system.uptime_seconds);
    gc9a01_draw_string_aligned(40, info_line, GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Boot count
    snprintf(info_line, sizeof(info_line), "Boots: %lu", g_system.boot_count);
    gc9a01_draw_string_aligned(60, info_line, GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // USB status
    gc9a01_draw_string_aligned(80, tud_cdc_connected() ? "USB: Connected" : "USB: Disconnected", 
                               tud_cdc_connected() ? GC9A01_COLOR_SECURE : GC9A01_COLOR_WARNING,
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // TROPIC01 status
    gc9a01_draw_string_aligned(100, g_system.tropic_ready ? "TROPIC: Ready" : "TROPIC: Failed", 
                               g_system.tropic_ready ? GC9A01_COLOR_SECURE : GC9A01_COLOR_DANGER,
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Security mode
    gc9a01_draw_string_aligned(120, g_system.strict_mode ? "Mode: Strict" : "Mode: Dev", 
                               g_system.strict_mode ? GC9A01_COLOR_SECURE : GC9A01_COLOR_WARNING,
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Device ID
    snprintf(info_line, sizeof(info_line), "ID: %.12s", g_system.device_id);
    gc9a01_draw_string_aligned(160, info_line, GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    g_system.display_timeout_active = true;
    g_system.display_timeout_start = to_ms_since_boot(get_absolute_time());
}

static void update_status_led(void) {
    static uint32_t last_blink = 0;
    static bool led_state = false;
    
    uint32_t now = to_ms_since_boot(get_absolute_time());
    uint32_t blink_interval;
    
    // Different blink patterns based on system state
    if (g_system.tropic_ready && g_system.display_ready) {
        blink_interval = 2000; // Slow blink when all systems ready
    } else if (g_system.initialized) {
        blink_interval = 500;  // Medium blink when partially ready
    } else {
        blink_interval = 100;  // Fast blink when not ready
    }
    
    if (now - last_blink >= blink_interval) {
        led_state = !led_state;
        gpio_put(PIN_STATUS_LED, led_state);
        last_blink = now;
    }
}

static void check_display_timeout(void) {
    if (!g_system.display_timeout_active || !g_system.display_ready) {
        return;
    }
    
    uint32_t now = to_ms_since_boot(get_absolute_time());
    
    if (now - g_system.display_timeout_start >= g_system.display_timeout_duration) {
        // Auto-clear display for security
        gc9a01_clear(GC9A01_COLOR_BLACK);
        g_system.display_timeout_active = false;
        
        printf("Display auto-cleared for security\n");
    }
}

static void generate_device_id(void) {
    pico_unique_board_id_t board_id;
    pico_get_unique_board_id(&board_id);
    
    snprintf(g_system.device_id, sizeof(g_system.device_id), 
             "SHM-%08lX%08lX", 
             ((uint32_t*)&board_id)[0], 
             ((uint32_t*)&board_id)[1]);
    
    printf("Device ID generated: %s\n", g_system.device_id);
}

// USB Callbacks
void tud_mount_cb(void) {
    g_system.usb_ready = true;
    printf("USB device mounted\n");
    
    if (g_system.display_ready) {
        gc9a01_draw_string_aligned(220, "USB Connected", GC9A01_COLOR_SECURE, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    }
}

void tud_umount_cb(void) {
    g_system.usb_ready = false;
    printf("USB device unmounted\n");
}

void tud_cdc_rx_cb(uint8_t itf) {
    (void) itf;
    // Data available - will be processed in main loop
}