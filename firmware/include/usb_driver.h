#ifndef USB_DRIVER_H
#define USB_DRIVER_H

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>

void usb_driver_init(void);
void usb_driver_task(void);
bool usb_is_connected(void);
size_t usb_read_available(void);
size_t usb_read(uint8_t *buffer, size_t max_len);
size_t usb_write(const uint8_t *data, size_t len);
size_t usb_write_string(const char *str);

#endif // USB_DRIVER_H