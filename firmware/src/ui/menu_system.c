#include "menu_system.h"

static int current_menu = 0;

int menu_system_init(void) {
    current_menu = 0;
    return 0;
}

void menu_system_update(void) {
    // Menu handling logic
}

int menu_system_get_current(void) {
    return current_menu;
}