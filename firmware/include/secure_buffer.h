#ifndef SECURE_BUFFER_H
#define SECURE_BUFFER_H

#include <stddef.h>

void secure_buffer_clear(void *ptr, size_t len);

#endif // SECURE_BUFFER_H