#include <stdio.h>
#include <string.h>
#include "pico/stdlib.h"
#include "hardware/gpio.h"
#include "hardware/watchdog.h"
#include "pico/unique_id.h"
#include "tusb.h"

#include "config.h"
#include "spi_driver.h"
#include "tropic01.h"
#include "gc9a01.h"

// System state
static struct {
    bool initialized;
    bool hardware_ready;
    bool display_active;
    uint32_t boot_count;
    char device_id[32];
} system_state = {0};

// Function prototypes
static void system_init(void);
static void hardware_init(void);
static void display_startup_screen(void);
static void handle_button_press(void);
static void update_status_led(void);
static void process_usb_commands(void);
static void system_error(const char *message);

int main(void) {
    // Initialize system
    system_init();
    
    // Display startup screen
    display_startup_screen();
    
    printf("Smashanger firmware starting...\n");
    printf("Device ID: %s\n", system_state.device_id);
    
    // Main loop
    while (true) {
        // Handle USB communication
        tud_task();
        process_usb_commands();
        
        // Handle button input
        if (!gpio_get(PIN_USER_BUTTON)) {
            handle_button_press();
            sleep_ms(200); // Debounce
        }
        
        // Update status indicators
        update_status_led();
        
        // Check for auto-clear timeout on display
        // (This would be called from a timer interrupt in production)
        
        tight_loop_contents();
    }
    
    return 0;
}

static void system_init(void) {
    // Initialize standard library
    stdio_init_all();
    
    // Initialize hardware
    hardware_init();
    
    // Get unique device ID
    pico_unique_board_id_t board_id;
    pico_get_unique_board_id(&board_id);
    snprintf(system_state.device_id, sizeof(system_state.device_id), 
             "SHM-%08lX%08lX", 
             ((uint32_t*)&board_id)[0], 
             ((uint32_t*)&board_id)[1]);
    
    system_state.initialized = true;
    system_state.boot_count++;
    
    printf("System initialization complete\n");
}

static void hardware_init(void) {
    // Initialize GPIO pins
    gpio_init(PIN_USER_BUTTON);
    gpio_set_dir(PIN_USER_BUTTON, GPIO_IN);
    gpio_pull_up(PIN_USER_BUTTON);
    
    gpio_init(PIN_STATUS_LED);
    gpio_set_dir(PIN_STATUS_LED, GPIO_OUT);
    gpio_put(PIN_STATUS_LED, 0);
    
    // Initialize display
    gc9a01_error_t display_result = gc9a01_init();
    if (display_result == GC9A01_OK) {
        system_state.display_active = true;
        printf("Display initialized successfully\n");
    } else {
        printf("Display initialization failed: %s\n", gc9a01_error_string(display_result));
    }
    
    // Initialize secure element
    tropic_error_t tropic_result = tropic01_init();
    if (tropic_result == TROPIC_OK) {
        system_state.hardware_ready = true;
        printf("TROPIC01 initialized successfully\n");
        
        // Get device info
        tropic_device_info_t device_info;
        if (tropic01_get_info(&device_info) == TROPIC_OK) {
            printf("TROPIC01 FW: %d.%d.%d.%d\n", 
                   device_info.firmware_version[0],
                   device_info.firmware_version[1],
                   device_info.firmware_version[2],
                   device_info.firmware_version[3]);
        }
    } else {
        printf("TROPIC01 initialization failed: %s\n", tropic01_error_string(tropic_result));
        system_error("Secure element initialization failed");
    }
    
    printf("Hardware initialization complete\n");
}

static void display_startup_screen(void) {
    if (!system_state.display_active) {
        return;
    }
    
    // Clear screen
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Display logo/title
    gc9a01_draw_string_aligned(40, "SMASHANGER", GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(60, "Secure Messenger", GC9A01_COLOR_GRAY, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Display device ID
    gc9a01_printf(10, 100, GC9A01_COLOR_CYAN, GC9A01_COLOR_BLACK, "ID: %s", system_state.device_id);
    
    // Display status
    if (system_state.hardware_ready) {
        gc9a01_draw_string_aligned(140, "SECURE ELEMENT: OK", GC9A01_COLOR_SECURE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    } else {
        gc9a01_draw_string_aligned(140, "SECURE ELEMENT: FAIL", GC9A01_COLOR_DANGER, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    }
    
    // Display ready message
    gc9a01_draw_string_aligned(180, "Press button for menu", GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Set auto-clear timeout for security
    gc9a01_set_auto_clear(30000); // 30 seconds
}

static void handle_button_press(void) {
    printf("Button pressed\n");
    
    if (!system_state.display_active) {
        return;
    }
    
    // Clear display
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Show menu
    gc9a01_draw_string_aligned(20, "SECURE MENU", GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(60, "1. Generate Key", GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    gc9a01_draw_string_aligned(80, "2. Device Info", GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    gc9a01_draw_string_aligned(100, "3. Security Test", GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    gc9a01_draw_string_aligned(140, "Connected via USB", GC9A01_COLOR_CYAN, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Set auto-clear timeout
    gc9a01_set_auto_clear(10000); // 10 seconds
}

static void update_status_led(void) {
    // Blink pattern based on system state
    static uint32_t last_blink = 0;
    static bool led_state = false;
    
    uint32_t now = to_ms_since_boot(get_absolute_time());
    uint32_t blink_interval;
    
    if (system_state.hardware_ready) {
        blink_interval = 2000; // Slow blink when ready
    } else {
        blink_interval = 200;  // Fast blink when error
    }
    
    if (now - last_blink >= blink_interval) {
        led_state = !led_state;
        gpio_put(PIN_STATUS_LED, led_state);
        last_blink = now;
    }
}

static void process_usb_commands(void) {
    // Check if USB is connected and configured
    if (!tud_cdc_connected()) {
        return;
    }
    
    // Check for incoming data
    if (tud_cdc_available()) {
        uint8_t buffer[256];
        uint32_t count = tud_cdc_read(buffer, sizeof(buffer) - 1);
        buffer[count] = '\0';
        
        printf("Received USB data: %s\n", buffer);
        
        // Simple command parsing (real implementation would use JSON)
        if (strncmp((char*)buffer, "GET_INFO", 8) == 0) {
            // Send device information
            char response[512];
            snprintf(response, sizeof(response), 
                    "{\"device_id\":\"%s\",\"hardware_ready\":%s,\"firmware_version\":\"1.0.0\"}\n",
                    system_state.device_id,
                    system_state.hardware_ready ? "true" : "false");
            
            tud_cdc_write(response, strlen(response));
            tud_cdc_write_flush();
            
        } else if (strncmp((char*)buffer, "GEN_KEY", 7) == 0) {
            // Generate keypair
            if (system_state.hardware_ready) {
                tropic_keypair_t keypair;
                if (tropic01_generate_keypair(&keypair) == TROPIC_OK) {
                    // Display success on screen
                    if (system_state.display_active) {
                        gc9a01_display_security_message("Key Generated Successfully", true);
                    }
                    
                    // Send public key (in real implementation, use proper encoding)
                    char response[128];
                    snprintf(response, sizeof(response), "{\"status\":\"OK\",\"public_key\":\"");
                    tud_cdc_write(response, strlen(response));
                    
                    // Write public key as hex
                    for (int i = 0; i < TROPIC_PUBLIC_KEY_SIZE; i++) {
                        snprintf(response, sizeof(response), "%02X", keypair.public_key[i]);
                        tud_cdc_write(response, 2);
                    }
                    
                    tud_cdc_write("\"}\n", 3);
                    tud_cdc_write_flush();
                } else {
                    tud_cdc_write("{\"status\":\"ERROR\",\"message\":\"Key generation failed\"}\n", 54);
                    tud_cdc_write_flush();
                }
            } else {
                tud_cdc_write("{\"status\":\"ERROR\",\"message\":\"Hardware not ready\"}\n", 52);
                tud_cdc_write_flush();
            }
        }
    }
}

static void system_error(const char *message) {
    printf("SYSTEM ERROR: %s\n", message);
    
    // Display error on screen if possible
    if (system_state.display_active) {
        gc9a01_display_security_message(message, false);
    }
    
    // Flash LED rapidly
    for (int i = 0; i < 10; i++) {
        gpio_put(PIN_STATUS_LED, 1);
        sleep_ms(100);
        gpio_put(PIN_STATUS_LED, 0);
        sleep_ms(100);
    }
}

// USB CDC callbacks

void tud_cdc_rx_cb(uint8_t itf) {
    (void) itf;
    // Data available - will be processed in main loop
}

void tud_cdc_tx_complete_cb(uint8_t itf) {
    (void) itf;
    // Transmission complete
}

// USB device callbacks

void tud_mount_cb(void) {
    printf("USB device mounted\n");
    
    if (system_state.display_active) {
        gc9a01_draw_string_aligned(200, "USB Connected", GC9A01_COLOR_SECURE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    }
}

void tud_umount_cb(void) {
    printf("USB device unmounted\n");
    
    if (system_state.display_active) {
        gc9a01_draw_string_aligned(200, "USB Disconnected", GC9A01_COLOR_WARNING, GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    }
}