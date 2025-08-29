#include <stdio.h>
#include "pico/stdlib.h"
#include "hardware/gpio.h"

#define PIN_STATUS_LED 27
#define PIN_USER_BUTTON 26

int main(void) {
    stdio_init_all();
    
    // Initialize GPIO
    gpio_init(PIN_STATUS_LED);
    gpio_set_dir(PIN_STATUS_LED, GPIO_OUT);
    
    gpio_init(PIN_USER_BUTTON);
    gpio_set_dir(PIN_USER_BUTTON, GPIO_IN);
    gpio_pull_up(PIN_USER_BUTTON);
    
    printf("Smashanger firmware starting...\n");
    
    // Main loop
    while (true) {
        // Blink LED
        gpio_put(PIN_STATUS_LED, 1);
        sleep_ms(500);
        gpio_put(PIN_STATUS_LED, 0);
        sleep_ms(500);
        
        // Check button
        if (!gpio_get(PIN_USER_BUTTON)) {
            printf("Button pressed!\n");
            // Fast blink when button pressed
            for (int i = 0; i < 10; i++) {
                gpio_put(PIN_STATUS_LED, 1);
                sleep_ms(50);
                gpio_put(PIN_STATUS_LED, 0);
                sleep_ms(50);
            }
        }
    }
    
    return 0;
}