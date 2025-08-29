#ifndef MESSAGE_QUEUE_H
#define MESSAGE_QUEUE_H

#include <stddef.h>

int message_queue_init(void);
int message_queue_push(const void *data, size_t len);
int message_queue_pop(void *data, size_t *len);

#endif // MESSAGE_QUEUE_H