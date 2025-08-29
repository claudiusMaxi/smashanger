#include "display_mgr.h"
#include "gc9a01.h"

int display_mgr_init(void) {
    return gc9a01_init();
}

void display_mgr_clear(void) {
    gc9a01_clear(GC9A01_COLOR_BLACK);
}

void display_mgr_show_text(const char *text) {
    gc9a01_draw_string_aligned(20, text, GC9A01_COLOR_WHITE, GC9A01_COLOR_BLACK, GC9A01_ALIGN_LEFT);
}