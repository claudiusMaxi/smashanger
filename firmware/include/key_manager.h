#ifndef KEY_MANAGER_H
#define KEY_MANAGER_H

#include <stdint.h>

int key_manager_init(void);
int key_manager_generate_keypair(uint8_t *public_key, uint8_t *private_key);

#endif // KEY_MANAGER_H