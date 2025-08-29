#include <stdio.h>
#include "pico/stdlib.h"
#include "config.h"

// Test function prototypes
void test_hardware_init(void);
void test_crypto_operations(void);
void test_spi_communication(void);

int main(void) {
    stdio_init_all();
    sleep_ms(2000); // Wait for USB serial
    
    printf("\n=== Smashanger Firmware Tests ===\n");
    printf("Testing build configuration...\n");
    
    printf("PICO_BOARD: seeed_xiao_rp2350\n");
    printf("Debug level: %d\n", DEBUG_LEVEL);
    
    printf("Pin configuration:\n");
    printf("  TROPIC01 CS: GPIO%d\n", TROPIC_PIN_CS);
    printf("  DISPLAY CS: GPIO%d\n", DISPLAY_PIN_CS);
    printf("  USER BUTTON: GPIO%d\n", PIN_USER_BUTTON);
    printf("  STATUS LED: GPIO%d\n", PIN_STATUS_LED);
    
    printf("\n✅ Test build successful!\n");
    
    return 0;
}