#ifndef TUSB_CONFIG_H
#define TUSB_CONFIG_H

#ifdef __cplusplus
extern "C" {
#endif

//--------------------------------------------------------------------
// Board Specific Configuration
//--------------------------------------------------------------------

// RHPort configuration
#define BOARD_DEVICE_RHPORT_NUM     0
#define BOARD_DEVICE_RHPORT_SPEED   OPT_MODE_FULL_SPEED

// Required definitions for TinyUSB
#define CFG_TUSB_RHPORT0_MODE       OPT_MODE_DEVICE

//--------------------------------------------------------------------
// Common Configuration
//--------------------------------------------------------------------

// defined by compiler flags for flexibility
#ifndef CFG_TUSB_MCU
#define CFG_TUSB_MCU                OPT_MCU_RP2040
#endif

#ifndef CFG_TUSB_OS
#define CFG_TUSB_OS                 OPT_OS_PICO
#endif

// Enable device stack
#define CFG_TUD_ENABLED             1

// Default is max speed that hardware controller could support with on-chip PHY
#define CFG_TUD_MAX_SPEED           BOARD_DEVICE_RHPORT_SPEED

//--------------------------------------------------------------------
// Device Configuration
//--------------------------------------------------------------------

#ifndef CFG_TUD_ENDPOINT0_SIZE
#define CFG_TUD_ENDPOINT0_SIZE      64
#endif

// CDC Configuration
#define CFG_TUD_CDC                 1

// CDC FIFO size of TX and RX
#define CFG_TUD_CDC_RX_BUFSIZE      512
#define CFG_TUD_CDC_TX_BUFSIZE      512

// CDC Endpoint transfer buffer size
#define CFG_TUD_CDC_EP_BUFSIZE      64

//--------------------------------------------------------------------
// USB Descriptors Configuration
//--------------------------------------------------------------------

#define USBD_VID                    0x2E8A  // Raspberry Pi
#define USBD_PID                    0x000A  // Custom PID
#define USBD_DESC_LEN               256
#define USBD_MAX_POWER              100     // mA
#define USBD_ITF_CDC                0

#define USBD_STR_MANUF              "Smashanger"
#define USBD_STR_PRODUCT            "Secure Hardware Module"
#define USBD_STR_SERIAL             "SHM001"
#define USBD_STR_CDC                "Secure Messaging Interface"

//--------------------------------------------------------------------
// Interface Configuration
//--------------------------------------------------------------------

#define ITF_NUM_CDC_0               0
#define ITF_NUM_CDC_0_DATA          1
#define ITF_NUM_TOTAL               2

#define EPNUM_CDC_0_NOTIF           0x81
#define EPNUM_CDC_0_OUT             0x02
#define EPNUM_CDC_0_IN              0x82

#ifdef __cplusplus
}
#endif

#endif // TUSB_CONFIG_H