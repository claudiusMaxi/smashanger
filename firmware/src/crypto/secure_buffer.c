#include "secure_buffer.h"
#include <string.h>

void secure_buffer_clear(void *ptr, size_t len) {
    volatile uint8_t *p = (volatile uint8_t*)ptr;
    for (size_t i = 0; i < len; i++) {
        p[i] = 0;
    }
}