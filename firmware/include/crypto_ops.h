#ifndef CRYPTO_OPS_H
#define CRYPTO_OPS_H

#include <stdint.h>
#include <stddef.h>

int crypto_ops_init(void);
int crypto_encrypt(const uint8_t *data, size_t len, uint8_t *output);
int crypto_decrypt(const uint8_t *data, size_t len, uint8_t *output);

#endif // CRYPTO_OPS_H