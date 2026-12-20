// A pretend V4L2 camera for tests/camera_test.nox, loaded with LD_PRELOAD
// (no kernel module, so it runs in CI): /dev/video0 answers the ioctls
// media uses, with YUYV at 320x240 and 640x480 and Motion JPEG at
// 1280x720 (tests/images/camera_720p.mjpg), pictures paced at the rate
// asked for. FAKE_CAMERA_GONE=n: unplugged after n pictures.
//
//     cc -shared -fPIC -O2 tests/fake_camera.c -o /tmp/fake_camera.so -ldl
//     LD_PRELOAD=/tmp/fake_camera.so nox run tests/camera_test.nox -- live
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/eventfd.h>
#include <sys/mman.h>
#include <time.h>
#include <linux/videodev2.h>

#define BUFFERS 4

static int fake_fd = -1;
static unsigned format, width, height, fps = 30, count;
static int streaming;
static void *memory[BUFFERS];
static size_t size_of_buffer;
static int queued[BUFFERS];
static unsigned used[BUFFERS], sequence;
static double last;
static unsigned char *jpeg;
static size_t jpeg_len;

static double now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec + t.tv_nsec / 1e9;
}

static int fake_path(const char *path) { return path && strcmp(path, "/dev/video0") == 0; }

static int opened(void) {
    static int (*real_close)(int);
    if (!real_close) real_close = dlsym(RTLD_NEXT, "close");
    if (fake_fd >= 0) { errno = EBUSY; return -1; }
    fake_fd = eventfd(0, EFD_CLOEXEC);
    format = width = height = count = 0;
    streaming = 0;
    sequence = 0;
    if (!jpeg) {
        FILE *f = fopen("tests/images/camera_720p.mjpg", "rb");
        if (f) {
            jpeg = malloc(1 << 20);
            jpeg_len = fread(jpeg, 1, 1 << 20, f);
            fclose(f);
        }
    }
    return fake_fd;
}

int open(const char *path, int flags, ...) {
    static int (*real)(const char *, int, ...);
    if (fake_path(path)) return opened();
    if (!real) real = dlsym(RTLD_NEXT, "open");
    va_list v;
    va_start(v, flags);
    int mode = va_arg(v, int);
    va_end(v);
    return real(path, flags, mode);
}

int open64(const char *path, int flags, ...) {
    static int (*real)(const char *, int, ...);
    if (fake_path(path)) return opened();
    if (!real) real = dlsym(RTLD_NEXT, "open64");
    va_list v;
    va_start(v, flags);
    int mode = va_arg(v, int);
    va_end(v);
    return real(path, flags, mode);
}

int close(int fd) {
    static int (*real)(int);
    if (!real) real = dlsym(RTLD_NEXT, "close");
    if (fd >= 0 && fd == fake_fd) {
        fake_fd = -1;
        for (int i = 0; i < BUFFERS; i++) { free(memory[i]); memory[i] = NULL; }
    }
    return real(fd);
}

void *mmap(void *at, size_t len, int prot, int flags, int fd, off_t offset) {
    static void *(*real)(void *, size_t, int, int, int, off_t);
    if (!real) real = dlsym(RTLD_NEXT, "mmap");
    if (fd >= 0 && fd == fake_fd) {
        size_t i = offset / 4096;
        if (i >= count || len > size_of_buffer) { errno = EINVAL; return MAP_FAILED; }
        return memory[i];
    }
    return real(at, len, prot, flags, fd, offset);
}

void *mmap64(void *at, size_t len, int prot, int flags, int fd, off_t offset) { return mmap(at, len, prot, flags, fd, offset); }

int munmap(void *at, size_t len) {
    static int (*real)(void *, size_t);
    if (!real) real = dlsym(RTLD_NEXT, "munmap");
    for (int i = 0; i < BUFFERS; i++) if (memory[i] && at == memory[i]) return 0;
    return real(at, len);
}

static void picture(int i) {
    unsigned char *p = memory[i];
    if (format == V4L2_PIX_FMT_YUYV) {
        // a bar that moves a pixel a picture, on grey
        for (unsigned y = 0; y < height; y++)
            for (unsigned x = 0; x < width; x += 2) {
                unsigned char *q = p + y * width * 2 + x * 2;
                int bar = (x / 16) == (sequence % (width / 16));
                q[0] = q[2] = bar ? 235 : 126;
                q[1] = 90;
                q[3] = bar ? 240 : 128;
            }
        used[i] = width * height * 2;
    } else {
        memcpy(p, jpeg, jpeg_len);
        used[i] = jpeg_len;
    }
}

static int fail(int e) { errno = e; return -1; }

static int fake_ioctl(unsigned long request, void *arg) {
    switch (request) {
    case VIDIOC_QUERYCAP: {
        struct v4l2_capability *c = arg;
        memset(c, 0, sizeof *c);
        strcpy((char *)c->driver, "fake");
        strcpy((char *)c->card, "Fake Camera");
        c->capabilities = V4L2_CAP_VIDEO_CAPTURE | V4L2_CAP_STREAMING | V4L2_CAP_DEVICE_CAPS;
        c->device_caps = V4L2_CAP_VIDEO_CAPTURE | V4L2_CAP_STREAMING;
        return 0;
    }
    case VIDIOC_ENUM_FMT: {
        struct v4l2_fmtdesc *d = arg;
        if (d->type != V4L2_BUF_TYPE_VIDEO_CAPTURE || d->index > 1) return fail(EINVAL);
        d->pixelformat = d->index == 0 ? V4L2_PIX_FMT_YUYV : V4L2_PIX_FMT_MJPEG;
        return 0;
    }
    case VIDIOC_ENUM_FRAMESIZES: {
        struct v4l2_frmsizeenum *e = arg;
        static const unsigned yuyv[][2] = { { 320, 240 }, { 640, 480 } };
        if (e->pixel_format == V4L2_PIX_FMT_YUYV && e->index < 2) {
            e->type = V4L2_FRMSIZE_TYPE_DISCRETE;
            e->discrete.width = yuyv[e->index][0];
            e->discrete.height = yuyv[e->index][1];
            return 0;
        }
        if (e->pixel_format == V4L2_PIX_FMT_MJPEG && e->index == 0 && jpeg) {
            e->type = V4L2_FRMSIZE_TYPE_DISCRETE;
            e->discrete.width = 1280;
            e->discrete.height = 720;
            return 0;
        }
        return fail(EINVAL);
    }
    case VIDIOC_S_FMT: {
        struct v4l2_format *f = arg;
        if (f->type != V4L2_BUF_TYPE_VIDEO_CAPTURE || streaming) return fail(EBUSY);
        struct v4l2_pix_format *p = &f->fmt.pix;
        if (p->pixelformat == V4L2_PIX_FMT_MJPEG && jpeg) {
            p->width = 1280;
            p->height = 720;
            p->bytesperline = 0;
            p->sizeimage = 1 << 20;
        } else {
            p->pixelformat = V4L2_PIX_FMT_YUYV;
            if (p->width > 320 || p->height > 240) { p->width = 640; p->height = 480; } else { p->width = 320; p->height = 240; }
            p->bytesperline = p->width * 2;
            p->sizeimage = p->width * p->height * 2;
        }
        p->field = V4L2_FIELD_NONE;
        format = p->pixelformat;
        width = p->width;
        height = p->height;
        size_of_buffer = p->sizeimage;
        return 0;
    }
    case VIDIOC_S_PARM: {
        struct v4l2_streamparm *s = arg;
        if (s->parm.capture.timeperframe.denominator) fps = s->parm.capture.timeperframe.denominator / (s->parm.capture.timeperframe.numerator ? s->parm.capture.timeperframe.numerator : 1);
        if (fps == 0 || fps > 60) fps = 30;
        return 0;
    }
    case VIDIOC_REQBUFS: {
        struct v4l2_requestbuffers *r = arg;
        if (r->memory != V4L2_MEMORY_MMAP || format == 0) return fail(EINVAL);
        count = r->count > BUFFERS ? BUFFERS : r->count;
        r->count = count;
        for (unsigned i = 0; i < count; i++) { free(memory[i]); memory[i] = calloc(1, size_of_buffer); queued[i] = 0; }
        return 0;
    }
    case VIDIOC_QUERYBUF: {
        struct v4l2_buffer *b = arg;
        if (b->index >= count) return fail(EINVAL);
        b->length = size_of_buffer;
        b->m.offset = b->index * 4096;
        return 0;
    }
    case VIDIOC_QBUF: {
        struct v4l2_buffer *b = arg;
        if (b->index >= count || queued[b->index]) return fail(EINVAL);
        queued[b->index] = 1;
        return 0;
    }
    case VIDIOC_STREAMON:
        streaming = 1;
        last = now();
        return 0;
    case VIDIOC_STREAMOFF:
        streaming = 0;
        for (int i = 0; i < BUFFERS; i++) queued[i] = 0;
        return 0;
    case VIDIOC_DQBUF: {
        struct v4l2_buffer *b = arg;
        const char *gone = getenv("FAKE_CAMERA_GONE");
        if (gone && sequence >= (unsigned)atoi(gone)) return fail(ENODEV);
        if (!streaming || now() - last < 1.0 / fps) return fail(EAGAIN);
        for (unsigned i = 0; i < count; i++)
            if (queued[i]) {
                queued[i] = 0;
                picture(i);
                last = now();
                sequence++;
                b->index = i;
                b->bytesused = used[i];
                b->flags = 0;
                b->sequence = sequence;
                return 0;
            }
        return fail(EAGAIN);
    }
    }
    return fail(ENOTTY);
}

int ioctl(int fd, unsigned long request, ...) {
    static int (*real)(int, unsigned long, ...);
    va_list v;
    va_start(v, request);
    void *arg = va_arg(v, void *);
    va_end(v);
    if (fd >= 0 && fd == fake_fd) return fake_ioctl(request, arg);
    if (!real) real = dlsym(RTLD_NEXT, "ioctl");
    return real(fd, request, arg);
}
