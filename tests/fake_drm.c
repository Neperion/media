// A pretend graphics card and keyboard-mouse for tests/kms_test.nox,
// loaded with LD_PRELOAD (no kernel module, so it runs in CI):
// /dev/dri/card0 answers the DRM ioctls media uses (one connector with
// 640x480 and 800x600 modes, one encoder, one CRTC, dumb buffers in
// memory, page flips answered with a flip event), and /dev/input/event5
// is a keyboard and mouse that says A, a move and a left click. With
// FAKE_DRM_TOUCH set, /dev/input/event6 is a touch screen (two fingers)
// and /dev/input/event7 a pen tablet (near, tip, barrel button, away)
// instead. What the screen shows after each flip or mode set: its first
// row's first two pixels and the last one's last, written to $FAKE_DRM_DUMP.
//
//     cc -shared -fPIC -O2 tests/fake_drm.c -o /tmp/fake_drm.so -ldl
//     LD_PRELOAD=/tmp/fake_drm.so nox run tests/kms_test.nox -- live
//     FAKE_DRM_TOUCH=1 LD_PRELOAD=/tmp/fake_drm.so nox run tests/kms_test.nox -- touch
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <linux/input.h>
#include <drm/drm.h>
#include <drm/drm_mode.h>

#define BUFFERS 8

static int card_read = -1, card_write = -1;
// event5, event6, event7: keyboard-mouse, touch screen, pen
enum { KEYS_MOUSE, TOUCH, PEN, INPUTS };
static int input_read[INPUTS] = { -1, -1, -1 }, input_write[INPUTS] = { -1, -1, -1 };
static struct drm_mode_modeinfo modes[2];
static struct { void *memory; size_t size; uint32_t width, height, pitch, fb; } dumb[BUFFERS];
static uint32_t shown_fb = 99, shown_w, shown_h;

static void make_mode(struct drm_mode_modeinfo *m, int w, int h, int preferred) {
    memset(m, 0, sizeof *m);
    m->hdisplay = w;
    m->vdisplay = h;
    m->vrefresh = 60;
    m->clock = w * h * 60 / 1000;
    m->type = preferred ? DRM_MODE_TYPE_PREFERRED | DRM_MODE_TYPE_DRIVER : DRM_MODE_TYPE_DRIVER;
    snprintf(m->name, sizeof m->name, "%dx%d", w, h);
}

// What the screen shows now, into $FAKE_DRM_DUMP: "w h first second last".
static void dump(void) {
    const char *path = getenv("FAKE_DRM_DUMP");
    if (!path) return;
    if (shown_fb == 99) {       // the console's own picture
        FILE *f = fopen(path, "w");
        if (f) { fprintf(f, "%u %u 0 0 0\n", shown_w, shown_h); fclose(f); }
        return;
    }
    for (int i = 0; i < BUFFERS; i++) {
        if (dumb[i].fb != shown_fb || !dumb[i].memory) continue;
        uint32_t *p = dumb[i].memory;
        uint32_t row = dumb[i].pitch / 4;
        FILE *f = fopen(path, "w");
        if (!f) return;
        fprintf(f, "%u %u %08x %08x %08x\n", shown_w, shown_h, p[0], p[1], p[(shown_h - 1) * row + shown_w - 1]);
        fclose(f);
    }
}

static int fake_card(const char *path) { return path && strcmp(path, "/dev/dri/card0") == 0; }
// Which pretend input the path is (-1: none).
static int fake_input(const char *path) {
    if (!path) return -1;
    int touch = getenv("FAKE_DRM_TOUCH") != NULL;
    if (!touch && strcmp(path, "/dev/input/event5") == 0) return KEYS_MOUSE;
    if (touch && strcmp(path, "/dev/input/event6") == 0) return TOUCH;
    if (touch && strcmp(path, "/dev/input/event7") == 0) return PEN;
    return -1;
}

static int input_of_fd(int fd) {
    for (int i = 0; i < INPUTS; i++) {
        if (fd >= 0 && fd == input_read[i]) return i;
    }
    return -1;
}

static void put(int fd, int type, int code, int value) {
    struct input_event e = { .type = type, .code = code, .value = value };
    if (write(fd, &e, sizeof e) != sizeof e) abort();
}

static int open_card(void) {
    if (card_read >= 0) { errno = EBUSY; return -1; }
    int fds[2];
    if (pipe2(fds, O_CLOEXEC | O_NONBLOCK) < 0) return -1;
    card_read = fds[0];
    card_write = fds[1];
    make_mode(&modes[0], 800, 600, 0);
    make_mode(&modes[1], 640, 480, 1);
    return card_read;
}

static void syn(int w) { put(w, EV_SYN, SYN_REPORT, 0); }

static int open_input(int which) {
    if (input_read[which] >= 0) { errno = EBUSY; return -1; }
    int fds[2];
    if (pipe2(fds, O_CLOEXEC | O_NONBLOCK) < 0) return -1;
    input_read[which] = fds[0];
    int w = input_write[which] = fds[1];
    if (which == KEYS_MOUSE) {
        // A, a move, a left click
        put(w, EV_KEY, KEY_A, 1); syn(w);
        put(w, EV_KEY, KEY_A, 0); syn(w);
        put(w, EV_REL, REL_X, 10); put(w, EV_REL, REL_Y, 5); syn(w);
        put(w, EV_KEY, BTN_LEFT, 1); syn(w);
        put(w, EV_KEY, BTN_LEFT, 0); syn(w);
        put(w, EV_REL, REL_WHEEL, -1); syn(w);
    } else if (which == TOUCH) {
        // axes 0 to 1000: a finger in the middle, another bottom left, the
        // first moves right, both lift
        put(w, EV_ABS, ABS_MT_SLOT, 0); put(w, EV_ABS, ABS_MT_TRACKING_ID, 5);
        put(w, EV_ABS, ABS_MT_POSITION_X, 500); put(w, EV_ABS, ABS_MT_POSITION_Y, 500); put(w, EV_ABS, ABS_MT_PRESSURE, 255);
        put(w, EV_KEY, BTN_TOUCH, 1); syn(w);
        put(w, EV_ABS, ABS_MT_SLOT, 1); put(w, EV_ABS, ABS_MT_TRACKING_ID, 6);
        put(w, EV_ABS, ABS_MT_POSITION_X, 0); put(w, EV_ABS, ABS_MT_POSITION_Y, 1000); syn(w);
        put(w, EV_ABS, ABS_MT_SLOT, 0); put(w, EV_ABS, ABS_MT_POSITION_X, 1000); syn(w);
        put(w, EV_ABS, ABS_MT_TRACKING_ID, -1); syn(w);
        put(w, EV_ABS, ABS_MT_SLOT, 1); put(w, EV_ABS, ABS_MT_TRACKING_ID, -1); put(w, EV_KEY, BTN_TOUCH, 0); syn(w);
    } else {
        // axes 0 to 2000, pressure to 1023: comes near in the middle, the
        // tip down, the barrel button, both up, away
        put(w, EV_KEY, BTN_TOOL_PEN, 1); put(w, EV_ABS, ABS_X, 1000); put(w, EV_ABS, ABS_Y, 1000);
        put(w, EV_ABS, ABS_TILT_X, 30); put(w, EV_ABS, ABS_TILT_Y, -20); syn(w);
        put(w, EV_KEY, BTN_TOUCH, 1); put(w, EV_ABS, ABS_PRESSURE, 1023); syn(w);
        put(w, EV_KEY, BTN_STYLUS, 1); syn(w);
        put(w, EV_KEY, BTN_STYLUS, 0); put(w, EV_KEY, BTN_TOUCH, 0); put(w, EV_ABS, ABS_PRESSURE, 0); syn(w);
        put(w, EV_KEY, BTN_TOOL_PEN, 0); syn(w);
    }
    return input_read[which];
}

int open(const char *path, int flags, ...) {
    static int (*real)(const char *, int, ...);
    if (!real) real = dlsym(RTLD_NEXT, "open");
    if (fake_card(path)) return open_card();
    if (fake_input(path) >= 0) return open_input(fake_input(path));
    va_list ap;
    va_start(ap, flags);
    int mode = va_arg(ap, int);
    va_end(ap);
    return real(path, flags, mode);
}

int open64(const char *path, int flags, ...) {
    va_list ap;
    va_start(ap, flags);
    int mode = va_arg(ap, int);
    va_end(ap);
    return open(path, flags, mode);
}

int close(int fd) {
    static int (*real)(int);
    if (!real) real = dlsym(RTLD_NEXT, "close");
    if (fd >= 0 && fd == card_read) {
        real(card_write);
        card_read = card_write = -1;
    } else if (input_of_fd(fd) >= 0) {
        int i = input_of_fd(fd);
        real(input_write[i]);
        input_read[i] = input_write[i] = -1;
    }
    return real(fd);
}

static void set_bit(unsigned char *bits, size_t len, int n) {
    if ((size_t)n / 8 < len) bits[n / 8] |= 1 << (n % 8);
}

static int input_ioctl(int which, unsigned long request, void *arg) {
    size_t size = (request >> 16) & 0x3fff;
    if (((request >> 8) & 0xff) != 'E') { errno = ENOTTY; return -1; }
    unsigned nr = request & 0xff;
    memset(arg, 0, size);
    if (which != KEYS_MOUSE) {
        int pen = which == PEN;
        if (nr == 0x20) {                   // the kinds
            set_bit(arg, size, EV_KEY);
            set_bit(arg, size, EV_ABS);
        } else if (nr == 0x21) {            // keys: BTN_TOUCH, and the pen's tools and buttons
            set_bit(arg, size, BTN_TOUCH);
            if (pen) { set_bit(arg, size, BTN_TOOL_PEN); set_bit(arg, size, BTN_TOOL_RUBBER); set_bit(arg, size, BTN_STYLUS); set_bit(arg, size, BTN_STYLUS2); }
        } else if (nr == 0x23) {            // axes
            if (pen) {
                set_bit(arg, size, ABS_X); set_bit(arg, size, ABS_Y); set_bit(arg, size, ABS_PRESSURE);
                set_bit(arg, size, ABS_TILT_X); set_bit(arg, size, ABS_TILT_Y);
            } else {
                set_bit(arg, size, ABS_X); set_bit(arg, size, ABS_Y); set_bit(arg, size, ABS_MT_SLOT);
                set_bit(arg, size, ABS_MT_POSITION_X); set_bit(arg, size, ABS_MT_POSITION_Y);
                set_bit(arg, size, ABS_MT_TRACKING_ID); set_bit(arg, size, ABS_MT_PRESSURE);
            }
        } else if (nr == 0x09) {            // properties: on the screen (the touch screen)
            if (!pen) set_bit(arg, size, INPUT_PROP_DIRECT);
        } else if (nr >= 0x40 && nr < 0x80) {   // EVIOCGABS: the axis' range
            struct input_absinfo *info = arg;
            int axis = nr - 0x40;
            info->minimum = 0;
            info->maximum = pen ? (axis == ABS_PRESSURE ? 1023 : axis == ABS_TILT_X || axis == ABS_TILT_Y ? 64 : 2000)
                                : (axis == ABS_MT_PRESSURE ? 255 : axis == ABS_MT_SLOT ? 9 : 1000);
            if (axis == ABS_TILT_X || axis == ABS_TILT_Y) info->minimum = -64;
        } else if (nr == 0x06) {
            snprintf(arg, size, pen ? "Pretend pen" : "Pretend touch screen");
        }
        return 0;
    }
    if (nr == 0x20) {                       // EVIOCGBIT(0): the kinds
        set_bit(arg, size, EV_KEY);
        set_bit(arg, size, EV_REL);
    } else if (nr == 0x21) {                // EVIOCGBIT(EV_KEY)
        for (int k = 1; k < 128; k++) set_bit(arg, size, k);
        set_bit(arg, size, BTN_LEFT);
        set_bit(arg, size, BTN_RIGHT);
        set_bit(arg, size, BTN_MIDDLE);
    } else if (nr == 0x22) {                // EVIOCGBIT(EV_REL)
        set_bit(arg, size, REL_X);
        set_bit(arg, size, REL_Y);
        set_bit(arg, size, REL_WHEEL);
    } else if (nr == 0x06) {                // EVIOCGNAME
        snprintf(arg, size, "Pretend keyboard and mouse");
    }
    return 0;
}

static int card_ioctl(unsigned long request, void *arg) {
    switch (request) {
    case DRM_IOCTL_SET_MASTER:
    case DRM_IOCTL_DROP_MASTER:
        return 0;
    case DRM_IOCTL_MODE_GETRESOURCES: {
        struct drm_mode_card_res *r = arg;
        if (r->count_connectors >= 1 && r->connector_id_ptr) ((uint32_t *)(uintptr_t)r->connector_id_ptr)[0] = 31;
        if (r->count_crtcs >= 1 && r->crtc_id_ptr) ((uint32_t *)(uintptr_t)r->crtc_id_ptr)[0] = 41;
        if (r->count_encoders >= 1 && r->encoder_id_ptr) ((uint32_t *)(uintptr_t)r->encoder_id_ptr)[0] = 51;
        r->count_connectors = r->count_crtcs = r->count_encoders = 1;
        r->count_fbs = 0;
        r->max_width = r->max_height = 4096;
        return 0;
    }
    case DRM_IOCTL_MODE_GETCONNECTOR: {
        struct drm_mode_get_connector *c = arg;
        if (c->connector_id != 31) { errno = ENOENT; return -1; }
        if (c->count_modes >= 2 && c->modes_ptr) memcpy((void *)(uintptr_t)c->modes_ptr, modes, sizeof modes);
        if (c->count_encoders >= 1 && c->encoders_ptr) ((uint32_t *)(uintptr_t)c->encoders_ptr)[0] = 51;
        c->count_modes = 2;
        c->count_encoders = 1;
        c->count_props = 0;
        c->encoder_id = 0;                  // (none chosen yet: media finds the CRTC itself)
        c->connection = 1;
        c->connector_type = DRM_MODE_CONNECTOR_HDMIA;
        return 0;
    }
    case DRM_IOCTL_MODE_GETENCODER: {
        struct drm_mode_get_encoder *e = arg;
        e->crtc_id = 0;
        e->possible_crtcs = 1;
        return 0;
    }
    case DRM_IOCTL_MODE_GETCRTC: {
        struct drm_mode_crtc *c = arg;
        c->fb_id = 99;
        c->mode_valid = 1;
        c->mode = modes[1];
        return 0;
    }
    case DRM_IOCTL_MODE_SETCRTC: {
        struct drm_mode_crtc *c = arg;
        if (c->crtc_id != 41 || c->count_connectors != 1 || ((uint32_t *)(uintptr_t)c->set_connectors_ptr)[0] != 31) { errno = EINVAL; return -1; }
        shown_fb = c->fb_id;
        shown_w = c->mode.hdisplay;
        shown_h = c->mode.vdisplay;
        dump();
        return 0;
    }
    case DRM_IOCTL_MODE_CREATE_DUMB: {
        struct drm_mode_create_dumb *d = arg;
        for (int i = 0; i < BUFFERS; i++) {
            if (dumb[i].memory) continue;
            d->pitch = (d->width * d->bpp / 8 + 63) & ~63u;
            d->size = (uint64_t)d->pitch * d->height;
            d->handle = i + 1;
            dumb[i].memory = calloc(1, d->size);
            dumb[i].size = d->size;
            dumb[i].width = d->width;
            dumb[i].height = d->height;
            dumb[i].pitch = d->pitch;
            return 0;
        }
        errno = ENOMEM;
        return -1;
    }
    case DRM_IOCTL_MODE_ADDFB: {
        struct drm_mode_fb_cmd *f = arg;
        if (f->handle < 1 || f->handle > BUFFERS || !dumb[f->handle - 1].memory || f->pitch != dumb[f->handle - 1].pitch) { errno = EINVAL; return -1; }
        f->fb_id = 100 + f->handle;
        dumb[f->handle - 1].fb = f->fb_id;
        return 0;
    }
    case DRM_IOCTL_MODE_RMFB:
        return 0;
    case DRM_IOCTL_MODE_MAP_DUMB: {
        struct drm_mode_map_dumb *m = arg;
        m->offset = (uint64_t)m->handle << 24;
        return 0;
    }
    case DRM_IOCTL_MODE_DESTROY_DUMB: {
        struct drm_mode_destroy_dumb *d = arg;
        if (d->handle >= 1 && d->handle <= BUFFERS) {
            free(dumb[d->handle - 1].memory);
            memset(&dumb[d->handle - 1], 0, sizeof dumb[0]);
        }
        return 0;
    }
    case DRM_IOCTL_MODE_PAGE_FLIP: {
        struct drm_mode_crtc_page_flip *p = arg;
        shown_fb = p->fb_id;
        dump();
        if (p->flags & DRM_MODE_PAGE_FLIP_EVENT) {
            struct drm_event_vblank e = { .base = { .type = DRM_EVENT_FLIP_COMPLETE, .length = sizeof e } };
            if (write(card_write, &e, sizeof e) != sizeof e) abort();
        }
        return 0;
    }
    }
    errno = EINVAL;
    return -1;
}

int ioctl(int fd, unsigned long request, ...) {
    static int (*real)(int, unsigned long, ...);
    if (!real) real = dlsym(RTLD_NEXT, "ioctl");
    va_list ap;
    va_start(ap, request);
    void *arg = va_arg(ap, void *);
    va_end(ap);
    if (fd >= 0 && fd == card_read) return card_ioctl(request, arg);
    if (input_of_fd(fd) >= 0) return input_ioctl(input_of_fd(fd), request, arg);
    return real(fd, request, arg);
}

void *mmap(void *at, size_t length, int protection, int flags, int fd, off_t offset) {
    static void *(*real)(void *, size_t, int, int, int, off_t);
    if (!real) real = dlsym(RTLD_NEXT, "mmap");
    if (fd >= 0 && fd == card_read) {
        uint64_t handle = (uint64_t)offset >> 24;
        if (handle < 1 || handle > BUFFERS || !dumb[handle - 1].memory || length > dumb[handle - 1].size) { errno = EINVAL; return MAP_FAILED; }
        return dumb[handle - 1].memory;
    }
    return real(at, length, protection, flags, fd, offset);
}

void *mmap64(void *at, size_t length, int protection, int flags, int fd, off_t offset) {
    return mmap(at, length, protection, flags, fd, offset);
}

int munmap(void *at, size_t length) {
    static int (*real)(void *, size_t);
    if (!real) real = dlsym(RTLD_NEXT, "munmap");
    for (int i = 0; i < BUFFERS; i++) {
        if (dumb[i].memory == at) return 0;
    }
    return real(at, length);
}
