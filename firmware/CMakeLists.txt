cmake_minimum_required(VERSION 3.13)

# Set board type for Seeed Studio XIAO RP2350
set(PICO_BOARD seeed_xiao_rp2350)

# Initialize the SDK
include($ENV{PICO_SDK_PATH}/external/pico_sdk_import.cmake)

project(smashanger_firmware C CXX ASM)

# Initialize the Pico SDK
pico_sdk_init()

# Add executable
add_executable(smashanger
    src/main.c
    
    # HAL implementations
    src/hal/spi_driver.c
    src/hal/gpio_driver.c
    src/hal/usb_driver.c
    
    # Hardware drivers
    src/drivers/tropic01.c
    src/drivers/gc9a01.c
    
    # Crypto operations
    src/crypto/key_manager.c
    src/crypto/crypto_ops.c
    src/crypto/secure_buffer.c
    
    # UI components
    src/ui/display_mgr.c
    src/ui/menu_system.c
    
    # Communication
    src/comm/protocol.c
    src/comm/message_queue.c
)

# Include directories
target_include_directories(smashanger PUBLIC
    include
    src
)

# Compile definitions
target_compile_definitions(smashanger PRIVATE
    PICO_STACK_SIZE=0x2000
    PICO_HEAP_SIZE=0x8000
    PICO_USE_MALLOC_MUTEX=1
    CFG_TUSB_CONFIG_FILE="tusb_config.h"
)

# Compiler options
target_compile_options(smashanger PRIVATE
    -Wall
    -Wextra
    -Werror
    -O2
    -g
    -ffunction-sections
    -fdata-sections
)

# Link libraries
target_link_libraries(smashanger
    pico_stdlib
    pico_unique_id
    hardware_spi
    hardware_gpio
    hardware_uart
    hardware_dma
    hardware_pwm
    hardware_timer
    hardware_watchdog
    hardware_flash
    pico_bootsel_via_double_reset
    tinyusb_device
    tinyusb_board
)

# Create map/bin/hex/uf2 file etc.
pico_add_extra_outputs(smashanger)

# Enable USB output, disable UART output
pico_enable_stdio_usb(smashanger 1)
pico_enable_stdio_uart(smashanger 0)

# Debug configuration
if(CMAKE_BUILD_TYPE STREQUAL "Debug")
    target_compile_definitions(smashanger PRIVATE
        DEBUG_LEVEL=3
        ENABLE_DEBUG_UART=1
    )
    
    # Enable debug UART on pins 0/1
    target_compile_definitions(smashanger PRIVATE
        PICO_DEFAULT_UART_TX_PIN=0
        PICO_DEFAULT_UART_RX_PIN=1
        PICO_DEFAULT_UART_BAUD_RATE=115200
    )
endif()

# Create a test executable
add_executable(smashanger_test
    tests/test_main.c
    tests/test_crypto.c
    tests/test_hardware.c
    
    # Include production code for testing
    src/crypto/crypto_ops.c
    src/hal/spi_driver.c
    src/drivers/tropic01.c
)

target_include_directories(smashanger_test PUBLIC
    include
    src
    tests
)

target_link_libraries(smashanger_test
    pico_stdlib
    hardware_spi
    hardware_gpio
    tinyusb_device
)

# Test-specific definitions
target_compile_definitions(smashanger_test PRIVATE
    TESTING_MODE=1
    DEBUG_LEVEL=3
)

pico_add_extra_outputs(smashanger_test)