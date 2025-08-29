#ifndef PROTOCOL_H
#define PROTOCOL_H

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

// Protocol initialization and processing
int protocol_init(void);
int protocol_process(void);

// Connection status
bool protocol_is_connected(void);
uint32_t protocol_get_last_command_time(void);

// Command processing (internal)
int protocol_handle_command(const uint8_t *cmd, size_t len, uint8_t *response);

#ifdef __cplusplus
}
#endif

#endif // PROTOCOL_H