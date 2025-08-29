#ifndef GPIO_DRIVER_H
#define GPIO_DRIVER_H

#include <stdbool.h>

void gpio_driver_init(void);
bool gpio_read_button(void);
void gpio_set_status_led(bool state);

#endif // GPIO_DRIVER_H