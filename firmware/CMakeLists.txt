cmake_minimum_required(VERSION 3.13)

# Set board type
set(PICO_BOARD seeed_xiao_rp2350)

# Initialize the SDK
include($ENV{PICO_SDK_PATH}/external/pico_sdk_import.cmake)

project(smashanger_test C CXX ASM)

# Initialize the Pico SDK
pico_sdk_init()

# Add test executable with prioritized drivers
add_executable(smashanger_test
    src/main_test.c
    src/drivers/gc9a01_full.c
    src/drivers/tropic01_full.c
    src/comm/protocol_complete.c
    src/usb_descriptors.c
)

# Include directories
target_include_directories(smashanger_test PUBLIC
    include
)

# Compile definitions for testing
target_compile_definitions(smashanger_test PRIVATE
    PICO_STACK_SIZE=0x1000
    PICO_HEAP_SIZE=0x4000
    DEBUG_LEVEL=2
    CFG_TUSB_CONFIG_FILE="tusb_config.h"
)

# Compiler options
target_compile_options(smashanger_test PRIVATE
    -Wall
    -Wextra
    -O2
    -g
)

# Link libraries - prioritized for testing
target_link_libraries(smashanger_test
    pico_stdlib
    pico_unique_id
    hardware_gpio
    hardware_spi
    hardware_timer
    hardware_pwm
    tinyusb_device
    tinyusb_board
)

# Create UF2 output
pico_add_extra_outputs(smashanger_test)

# Enable USB output for development
pico_enable_stdio_usb(smashanger_test 1)
pico_enable_stdio_uart(smashanger_test 1)