#include "gpio_driver.h"
#include "hardware/gpio.h"
#include "config.h"

void gpio_driver_init(void) {
    // Initialize user button
    gpio_init(PIN_USER_BUTTON);
    gpio_set_dir(PIN_USER_BUTTON, GPIO_IN);
    gpio_pull_up(PIN_USER_BUTTON);
    
    // Initialize status LED
    gpio_init(PIN_STATUS_LED);
    gpio_set_dir(PIN_STATUS_LED, GPIO_OUT);
    gpio_put(PIN_STATUS_LED, 0);
}

bool gpio_read_button(void) {
    return !gpio_get(PIN_USER_BUTTON); // Active low
}

void gpio_set_status_led(bool state) {
    gpio_put(PIN_STATUS_LED, state);
}