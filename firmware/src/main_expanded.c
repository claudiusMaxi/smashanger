#include <stdio.h>
#include <string.h>
#include "pico/stdlib.h"
#include "hardware/gpio.h"
#include "hardware/spi.h"
#include "config.h"

// Simple function prototypes (we'll implement these step by step)
void hardware_init(void);
void display_init_basic(void);
void tropic_init_basic(void);
void display_startup_screen(void);
void handle_button_press(void);
void update_status_led(void);

// System state
static struct {
    bool initialized;
    bool display_ready;
    bool tropic_ready;
    uint32_t boot_count;
} system_state = {0};

int main(void) {
    stdio_init_all();
    sleep_ms(100);
    
    printf("Smashanger firmware (expanded) starting...\n");
    
    // Initialize hardware
    hardware_init();
    
    // Display startup info
    display_startup_screen();
    
    printf("System initialized. Starting main loop...\n");
    
    uint32_t last_button_check = 0;
    uint32_t button_debounce = 0;
    bool button_pressed = false;
    
    // Main loop
    while (true) {
        uint32_t now = to_ms_since_boot(get_absolute_time());
        
        // Check button (with debounce)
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
        
        // Small delay
        sleep_ms(1);
    }
    
    return 0;
}

void hardware_init(void) {
    printf("Initializing hardware...\n");
    
    // Initialize GPIO pins
    gpio_init(PIN_USER_BUTTON);
    gpio_set_dir(PIN_USER_BUTTON, GPIO_IN);
    gpio_pull_up(PIN_USER_BUTTON);
    
    gpio_init(PIN_STATUS_LED);
    gpio_set_dir(PIN_STATUS_LED, GPIO_OUT);
    gpio_put(PIN_STATUS_LED, 0);
    
    // Initialize SPI for display
    display_init_basic();
    
    // Initialize SPI for TROPIC01  
    tropic_init_basic();
    
    system_state.initialized = true;
    system_state.boot_count++;
    
    printf("Hardware initialization complete\n");
}

void display_init_basic(void) {
    printf("Initializing display...\n");
    
    // Initialize display GPIO pins
    gpio_init(DISPLAY_PIN_CS);
    gpio_set_dir(DISPLAY_PIN_CS, GPIO_OUT);
    gpio_put(DISPLAY_PIN_CS, 1);
    
    gpio_init(DISPLAY_PIN_DC);
    gpio_set_dir(DISPLAY_PIN_DC, GPIO_OUT);
    gpio_put(DISPLAY_PIN_DC, 0);
    
    gpio_init(DISPLAY_PIN_RST);
    gpio_set_dir(DISPLAY_PIN_RST, GPIO_OUT);
    gpio_put(DISPLAY_PIN_RST, 1);
    
    gpio_init(DISPLAY_PIN_BL);
    gpio_set_dir(DISPLAY_PIN_BL, GPIO_OUT);
    gpio_put(DISPLAY_PIN_BL, 1); // Turn on backlight
    
    // Initialize SPI1 for display
    spi_init(DISPLAY_SPI_PORT, DISPLAY_SPI_FREQ);
    
    // Configure SPI pins
    gpio_set_function(DISPLAY_PIN_SCK, GPIO_FUNC_SPI);
    gpio_set_function(DISPLAY_PIN_MOSI, GPIO_FUNC_SPI);
    
    // Reset display
    gpio_put(DISPLAY_PIN_RST, 0);
    sleep_ms(10);
    gpio_put(DISPLAY_PIN_RST, 1);
    sleep_ms(120);
    
    system_state.display_ready = true;
    printf("Display initialized successfully\n");
}

void tropic_init_basic(void) {
    printf("Initializing TROPIC01...\n");
    
    // Initialize TROPIC01 GPIO pins
    gpio_init(TROPIC_PIN_CS);
    gpio_set_dir(TROPIC_PIN_CS, GPIO_OUT);
    gpio_put(TROPIC_PIN_CS, 1);
    
    // Initialize SPI0 for TROPIC01
    spi_init(TROPIC_SPI_PORT, TROPIC_SPI_FREQ);
    
    // Configure SPI pins
    gpio_set_function(TROPIC_PIN_SCK, GPIO_FUNC_SPI);
    gpio_set_function(TROPIC_PIN_MOSI, GPIO_FUNC_SPI);
    gpio_set_function(TROPIC_PIN_MISO, GPIO_FUNC_SPI);
    
    // Test basic communication (placeholder)
    system_state.tropic_ready = true;
    printf("TROPIC01 initialized successfully\n");
}

void display_startup_screen(void) {
    if (!system_state.display_ready) {
        return;
    }
    
    printf("Displaying startup screen...\n");
    
    // Simple display test - just blink backlight
    for (int i = 0; i < 3; i++) {
        gpio_put(DISPLAY_PIN_BL, 0);
        sleep_ms(200);
        gpio_put(DISPLAY_PIN_BL, 1);
        sleep_ms(200);
    }
    
    printf("Startup screen displayed\n");
}

void handle_button_press(void) {
    printf("Button pressed - running tests...\n");
    
    // Test display
    if (system_state.display_ready) {
        printf("Testing display...\n");
        // Blink backlight rapidly
        for (int i = 0; i < 5; i++) {
            gpio_put(DISPLAY_PIN_BL, 0);
            sleep_ms(50);
            gpio_put(DISPLAY_PIN_BL, 1);
            sleep_ms(50);
        }
    }
    
    // Test TROPIC01
    if (system_state.tropic_ready) {
        printf("Testing TROPIC01 communication...\n");
        
        // Toggle CS line to test connection
        gpio_put(TROPIC_PIN_CS, 0);
        sleep_us(10);
        gpio_put(TROPIC_PIN_CS, 1);
        
        printf("TROPIC01 test complete\n");
    }
    
    printf("Button test sequence complete\n");
}

void update_status_led(void) {
    static uint32_t last_blink = 0;
    static bool led_state = false;
    
    uint32_t now = to_ms_since_boot(get_absolute_time());
    uint32_t blink_interval;
    
    // Different blink patterns based on system state
    if (system_state.display_ready && system_state.tropic_ready) {
        blink_interval = 1000; // Slow blink when all systems ready
    } else if (system_state.initialized) {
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