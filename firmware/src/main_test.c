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

// System state - simplified for testing
typedef struct {
    bool initialized;
    bool tropic_ready;
    bool display_ready;
    bool usb_connected;
    bool smartphone_connected;
    uint32_t uptime_seconds;
    char device_id[32];
    
    // UI state
    bool display_active;
    uint32_t display_timeout_start;
    uint32_t last_connection_check;
    
    // Connection state
    uint32_t last_usb_activity;
    bool connection_prompt_shown;
} system_state_t;

static system_state_t g_sys = {0};

// UI States
typedef enum {
    UI_STATE_STARTUP,
    UI_STATE_NO_CONNECTION,
    UI_STATE_CONNECTING,
    UI_STATE_CONNECTED,
    UI_STATE_MENU,
    UI_STATE_DEMO
} ui_state_t;

static ui_state_t current_ui_state = UI_STATE_STARTUP;

// Function prototypes
static void system_init(void);
static void hardware_init_priority(void);
static void update_connection_state(void);
static void handle_ui_state_machine(void);
static void display_startup_screen(void);
static void display_no_connection_screen(void);
static void display_connecting_screen(void);
static void display_connected_screen(void);
static void display_simple_menu(void);
static void handle_button_press(void);
static void update_status_led(void);
static void generate_device_id(void);
static bool check_smartphone_connection(void);

int main(void) {
    // Initialize system
    system_init();
    
    printf("=== SMASHANGER TEST FIRMWARE ===\n");
    printf("Device ID: %s\n", g_sys.device_id);
    printf("Priority: Connection UI & Basic Functions\n");
    printf("=================================\n");
    
    uint32_t last_second = 0;
    uint32_t last_button_check = 0;
    bool button_pressed = false;
    uint32_t button_debounce = 0;
    
    // Show startup screen briefly
    current_ui_state = UI_STATE_STARTUP;
    display_startup_screen();
    sleep_ms(2000);
    
    // Main loop
    while (true) {
        uint32_t now = to_ms_since_boot(get_absolute_time());
        
        // Update uptime (every second)
        if (now - last_second >= 1000) {
            g_sys.uptime_seconds++;
            last_second = now;
        }
        
        // Handle USB tasks and protocol processing
        tud_task();
        protocol_process();
        
        // Update connection state (every 500ms)
        if (now - g_sys.last_connection_check >= 500) {
            update_connection_state();
            g_sys.last_connection_check = now;
        }
        
        // Handle UI state machine
        handle_ui_state_machine();
        
        // Check button with debouncing
        if (now - last_button_check >= 10) {
            bool button_state = !gpio_get(PIN_USER_BUTTON);
            
            if (button_state && !button_pressed && (now - button_debounce > 200)) {
                button_pressed = true;
                button_debounce = now;
                handle_button_press();
            } else if (!button_state) {
                button_pressed = false;
            }
            
            last_button_check = now;
        }
        
        // Update status LED
        update_status_led();
        
        sleep_ms(10);
    }
    
    return 0;
}

static void system_init(void) {
    stdio_init_all();
    sleep_ms(200);
    
    printf("Initializing test system...\n");
    
    generate_device_id();
    hardware_init_priority();
    
    // Initialize USB
    tusb_init();
    
    // Initialize protocol handler
    printf("Initializing USB protocol handler...\n");
    if (protocol_init() == 0) {
        printf("Protocol handler initialized\n");
    } else {
        printf("Protocol handler initialization failed\n");
    }
    
    g_sys.initialized = true;
    g_sys.last_connection_check = to_ms_since_boot(get_absolute_time());
    
    printf("Test system initialization complete\n");
}

static void hardware_init_priority(void) {
    printf("Initializing priority hardware...\n");
    
    // GPIO pins (highest priority)
    gpio_init(PIN_USER_BUTTON);
    gpio_set_dir(PIN_USER_BUTTON, GPIO_IN);
    gpio_pull_up(PIN_USER_BUTTON);
    
    gpio_init(PIN_STATUS_LED);
    gpio_set_dir(PIN_STATUS_LED, GPIO_OUT);
    gpio_put(PIN_STATUS_LED, 0);
    
    // Display (high priority for UI)
    printf("Attempting display initialization...\n");
    if (gc9a01_init() == GC9A01_OK) {
        g_sys.display_ready = true;
        printf("✅ Display ready\n");
    } else {
        printf("⚠️  Display not available (continuing without)\n");
        g_sys.display_ready = false;
    }
    
    // TROPIC01 (lower priority for initial testing)
    printf("Attempting TROPIC01 initialization...\n");
    if (tropic01_init() == TROPIC_OK) {
        g_sys.tropic_ready = true;
        printf("✅ TROPIC01 ready\n");
    } else {
        printf("⚠️  TROPIC01 not available (continuing without)\n");
        g_sys.tropic_ready = false;
    }
    
    printf("Priority hardware init complete\n");
}

static void update_connection_state(void) {
    bool was_connected = g_sys.usb_connected;
    g_sys.usb_connected = tud_cdc_connected();
    
    // Check for USB activity (data received)
    bool has_activity = false;
    if (g_sys.usb_connected && tud_cdc_available()) {
        g_sys.last_usb_activity = to_ms_since_boot(get_absolute_time());
        has_activity = true;
        
        // Simple data consumption to prevent buffer overflow
        uint8_t dummy[64];
        tud_cdc_read(dummy, sizeof(dummy));
    }
    
    // Determine smartphone connection (heuristic)
    g_sys.smartphone_connected = check_smartphone_connection();
    
    // Log connection state changes
    if (was_connected != g_sys.usb_connected) {
        printf("USB connection: %s\n", g_sys.usb_connected ? "Connected" : "Disconnected");
    }
}

static bool check_smartphone_connection(void) {
    if (!g_sys.usb_connected) {
        return false;
    }
    
    uint32_t now = to_ms_since_boot(get_absolute_time());
    
    // Consider connected if:
    // 1. USB is connected AND
    // 2. Recent activity (within 10 seconds) OR initial connection
    if (g_sys.last_usb_activity == 0) {
        g_sys.last_usb_activity = now; // First connection
    }
    
    return (now - g_sys.last_usb_activity) < 10000; // 10 second timeout
}

static void handle_ui_state_machine(void) {
    uint32_t now = to_ms_since_boot(get_absolute_time());
    static uint32_t last_ui_update = 0;
    
    // Update UI every 1 second to avoid flicker
    if (now - last_ui_update < 1000) {
        return;
    }
    last_ui_update = now;
    
    ui_state_t new_state = current_ui_state;
    
    switch (current_ui_state) {
        case UI_STATE_STARTUP:
            // Automatic transition after startup
            new_state = UI_STATE_NO_CONNECTION;
            break;
            
        case UI_STATE_NO_CONNECTION:
            if (g_sys.usb_connected) {
                new_state = UI_STATE_CONNECTING;
            }
            break;
            
        case UI_STATE_CONNECTING:
            if (!g_sys.usb_connected) {
                new_state = UI_STATE_NO_CONNECTION;
            } else if (g_sys.smartphone_connected) {
                new_state = UI_STATE_CONNECTED;
            }
            break;
            
        case UI_STATE_CONNECTED:
            if (!g_sys.usb_connected) {
                new_state = UI_STATE_NO_CONNECTION;
            } else if (!g_sys.smartphone_connected) {
                new_state = UI_STATE_CONNECTING;
            }
            break;
            
        case UI_STATE_MENU:
            if (!g_sys.usb_connected) {
                new_state = UI_STATE_NO_CONNECTION;
            }
            break;
            
        case UI_STATE_DEMO:
            // Will transition back via button press
            break;
    }
    
    // Update display when state changes
    if (new_state != current_ui_state || !g_sys.display_active) {
        current_ui_state = new_state;
        
        switch (current_ui_state) {
            case UI_STATE_NO_CONNECTION:
                display_no_connection_screen();
                break;
            case UI_STATE_CONNECTING:
                display_connecting_screen();
                break;
            case UI_STATE_CONNECTED:
                display_connected_screen();
                break;
            case UI_STATE_MENU:
                display_simple_menu();
                break;
            default:
                break;
        }
        
        g_sys.display_active = true;
        g_sys.display_timeout_start = now;
    }
}

static void display_startup_screen(void) {
    if (!g_sys.display_ready) return;
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Title
    gc9a01_draw_string_aligned(40, "SMASHANGER", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(60, "TEST FIRMWARE", GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Device ID
    char id_str[24];
    snprintf(id_str, sizeof(id_str), "ID: %.8s", g_sys.device_id);
    gc9a01_draw_string_aligned(90, id_str, GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Status
    gc9a01_draw_string_aligned(120, "Initializing...", GC9A01_COLOR_YELLOW, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    printf("Startup screen displayed\n");
}

static void display_no_connection_screen(void) {
    if (!g_sys.display_ready) return;
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Smartphone icon area (simplified)
    gc9a01_fill_rect(90, 30, 60, 100, GC9A01_COLOR_DARK_GRAY);
    gc9a01_fill_rect(95, 35, 50, 90, GC9A01_COLOR_BLACK);
    gc9a01_fill_rect(105, 45, 30, 5, GC9A01_COLOR_DARK_GRAY);
    
    // Connection indicators
    gc9a01_draw_string_aligned(150, "Connect", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(170, "Smartphone", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // USB cable visualization
    gc9a01_fill_rect(115, 140, 10, 20, GC9A01_COLOR_GRAY);
    gc9a01_draw_string_aligned(190, "via USB", GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Status
    gc9a01_draw_string_aligned(210, "Waiting...", GC9A01_COLOR_YELLOW, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    printf("No connection screen displayed\n");
}

static void display_connecting_screen(void) {
    if (!g_sys.display_ready) return;
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Connected smartphone icon
    gc9a01_fill_rect(90, 30, 60, 100, GC9A01_COLOR_SECURE);
    gc9a01_fill_rect(95, 35, 50, 90, GC9A01_COLOR_BLACK);
    gc9a01_fill_rect(105, 45, 30, 5, GC9A01_COLOR_SECURE);
    
    // Connection animation (simple)
    static int anim_frame = 0;
    anim_frame = (anim_frame + 1) % 3;
    
    for (int i = 0; i <= anim_frame; i++) {
        gc9a01_fill_rect(100 + i * 15, 140, 10, 3, GC9A01_COLOR_CYAN);
    }
    
    gc9a01_draw_string_aligned(160, "Connecting", GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(180, "to App...", GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Instructions
    gc9a01_draw_string_aligned(210, "Open Smashanger", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    printf("Connecting screen displayed\n");
}

static void display_connected_screen(void) {
    if (!g_sys.display_ready) return;
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    // Success border
    gc9a01_fill_rect(0, 0, GC9A01_WIDTH, 3, GC9A01_COLOR_SECURE);
    gc9a01_fill_rect(0, GC9A01_HEIGHT - 3, GC9A01_WIDTH, 3, GC9A01_COLOR_SECURE);
    
    // Connected icon
    gc9a01_fill_rect(90, 30, 60, 100, GC9A01_COLOR_SECURE);
    gc9a01_fill_rect(95, 35, 50, 90, GC9A01_COLOR_BLACK);
    gc9a01_draw_string_aligned(70, "✓", GC9A01_COLOR_SECURE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    gc9a01_draw_string_aligned(150, "Connected!", GC9A01_COLOR_SECURE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    gc9a01_draw_string_aligned(170, "Smashanger", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    gc9a01_draw_string_aligned(190, "Ready", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Instructions
    gc9a01_draw_string_aligned(220, "Press for menu", GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    printf("Connected screen displayed\n");
}

static void display_simple_menu(void) {
    if (!g_sys.display_ready) return;
    
    gc9a01_clear(GC9A01_COLOR_BLACK);
    
    gc9a01_draw_string_aligned(20, "QUICK MENU", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    // Menu options
    gc9a01_draw_string_aligned(60, "• System Info", GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    gc9a01_draw_string_aligned(80, "• Hardware Test", GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    gc9a01_draw_string_aligned(100, "• Display Test", GC9A01_COLOR_CYAN, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    
    if (g_sys.tropic_ready) {
        gc9a01_draw_string_aligned(120, "• Crypto Test", GC9A01_COLOR_SECURE, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    } else {
        gc9a01_draw_string_aligned(120, "• Crypto: N/A", GC9A01_COLOR_GRAY, 
                                   GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    }
    
    gc9a01_draw_string_aligned(160, "Status:", GC9A01_COLOR_WHITE, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    
    char status[32];
    snprintf(status, sizeof(status), "Up: %lus", g_sys.uptime_seconds);
    gc9a01_draw_string_aligned(180, status, GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
    
    gc9a01_draw_string_aligned(220, "Press: Next demo", GC9A01_COLOR_GRAY, 
                               GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
    
    printf("Simple menu displayed\n");
}

static void handle_button_press(void) {
    printf("Button pressed (state: %d)\n", current_ui_state);
    
    switch (current_ui_state) {
        case UI_STATE_CONNECTED:
            current_ui_state = UI_STATE_MENU;
            break;
            
        case UI_STATE_MENU:
            // Cycle through demo states
            current_ui_state = UI_STATE_DEMO;
            
            // Run a simple demo
            if (g_sys.display_ready) {
                gc9a01_clear(GC9A01_COLOR_BLACK);
                gc9a01_draw_string_aligned(60, "HARDWARE TEST", GC9A01_COLOR_WHITE, 
                                           GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
                
                gc9a01_draw_string_aligned(90, g_sys.display_ready ? "Display: OK" : "Display: FAIL", 
                                           g_sys.display_ready ? GC9A01_COLOR_SECURE : GC9A01_COLOR_DANGER,
                                           GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
                
                gc9a01_draw_string_aligned(110, g_sys.tropic_ready ? "TROPIC01: OK" : "TROPIC01: FAIL", 
                                           g_sys.tropic_ready ? GC9A01_COLOR_SECURE : GC9A01_COLOR_DANGER,
                                           GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
                
                gc9a01_draw_string_aligned(130, g_sys.usb_connected ? "USB: Connected" : "USB: Disconnected", 
                                           g_sys.usb_connected ? GC9A01_COLOR_SECURE : GC9A01_COLOR_WARNING,
                                           GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
                
                // Color test
                gc9a01_fill_rect(20, 160, 40, 20, GC9A01_COLOR_RED);
                gc9a01_fill_rect(70, 160, 40, 20, GC9A01_COLOR_GREEN);
                gc9a01_fill_rect(120, 160, 40, 20, GC9A01_COLOR_BLUE);
                gc9a01_fill_rect(170, 160, 40, 20, GC9A01_COLOR_YELLOW);
                
                gc9a01_draw_string_aligned(200, "Colors & Text OK", GC9A01_COLOR_WHITE, 
                                           GC9A01_COLOR_BLACK, GC9A01_ALIGN_CENTER);
                
                sleep_ms(3000); // Show for 3 seconds
                current_ui_state = UI_STATE_CONNECTED;
            }
            break;
            
        default:
            // In other states, button cycles through connection states for testing
            if (current_ui_state == UI_STATE_NO_CONNECTION) {
                current_ui_state = UI_STATE_CONNECTING;
            } else if (current_ui_state == UI_STATE_CONNECTING) {
                current_ui_state = UI_STATE_CONNECTED;
            }
            break;
    }
}

static void update_status_led(void) {
    static uint32_t last_blink = 0;
    static bool led_state = false;
    
    uint32_t now = to_ms_since_boot(get_absolute_time());
    uint32_t blink_interval;
    
    // LED patterns based on connection state
    if (g_sys.smartphone_connected) {
        blink_interval = 2000; // Slow blink when connected
    } else if (g_sys.usb_connected) {
        blink_interval = 500;  // Medium blink when USB connected
    } else {
        blink_interval = 200;  // Fast blink when disconnected
    }
    
    if (now - last_blink >= blink_interval) {
        led_state = !led_state;
        gpio_put(PIN_STATUS_LED, led_state);
        last_blink = now;
    }
}

static void generate_device_id(void) {
    pico_unique_board_id_t board_id;
    pico_get_unique_board_id(&board_id);
    
    snprintf(g_sys.device_id, sizeof(g_sys.device_id), 
             "SHM-%08lX%08lX", 
             ((uint32_t*)&board_id)[0], 
             ((uint32_t*)&board_id)[1]);
}

// USB Callbacks
void tud_mount_cb(void) {
    printf("USB mounted\n");
}

void tud_umount_cb(void) {
    printf("USB unmounted\n");
}