#include "usb_driver.h"
#include "tusb.h"
#include "config.h"
#include <string.h>

static char rx_buffer[USB_CDC_RX_BUFSIZE];
static volatile size_t rx_len = 0;
static volatile bool rx_available = false;

void usb_driver_init(void) {
    tusb_init();
}

void usb_driver_task(void) {
    tud_task();
}

bool usb_is_connected(void) {
    return tud_cdc_connected();
}

size_t usb_read_available(void) {
    if (!tud_cdc_connected()) {
        return 0;
    }
    return tud_cdc_available();
}

size_t usb_read(uint8_t *buffer, size_t max_len) {
    if (!tud_cdc_connected()) {
        return 0;
    }
    
    size_t count = tud_cdc_read(buffer, max_len);
    return count;
}

size_t usb_write(const uint8_t *data, size_t len) {
    if (!tud_cdc_connected()) {
        return 0;
    }
    
    size_t written = tud_cdc_write(data, len);
    tud_cdc_write_flush();
    return written;
}

size_t usb_write_string(const char *str) {
    return usb_write((const uint8_t*)str, strlen(str));
}