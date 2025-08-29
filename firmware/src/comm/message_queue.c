#include "message_queue.h"

static int queue_init = 0;

int message_queue_init(void) {
    queue_init = 1;
    return 0;
}

int message_queue_push(const void *data, size_t len) {
    return 0;
}

int message_queue_pop(void *data, size_t *len) {
    return -1; // Empty
}