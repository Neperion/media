/* The references of tests/make_opus.py: an Ogg Opus file decoded by libopus
   (float output, the header's gain, pre-skip and end trimmed) as raw f32.
   Built against libopus 1.5.2 in plain C (no intrinsics, -ffp-contract=off):
       ./configure --disable-intrinsics --disable-rtcd CFLAGS="-O2 -ffp-contract=off"
       make
       cc -O2 -Iinclude tests/opus_ref.c .libs/libopus.a -lm -o opus_ref
   Usage: opus_ref in.opus out.f32 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include "opus_multistream.h"
static unsigned char *data; static long size;
int main(int argc, char **argv) {
    FILE *f = fopen(argv[1], "rb"); fseek(f, 0, SEEK_END); size = ftell(f); fseek(f, 0, SEEK_SET);
    data = malloc(size); if (fread(data, 1, size, f)) {} fclose(f);
    unsigned char *pkt = malloc(1 << 20); int plen = 0; int npk = 0;
    OpusMSDecoder *dec = 0; int ch = 0, preskip = 0; int64_t last_gran = -1;
    float *out = malloc(sizeof(float) * 5760 * 8); FILE *o = fopen(argv[2], "wb");
    int64_t total = 0; int64_t start_gran = -1;
    /* first pass: collect packets with page granules */
    long at = 0;
    typedef struct { unsigned char *p; int n; int64_t gran; int last_on_page; } P;
    P *ps = malloc(sizeof(P) * 200000); int nps = 0;
    while (at + 27 <= size && !memcmp(data + at, "OggS", 4)) {
        unsigned char *h = data + at; int nseg = h[26]; int64_t gran = 0;
        for (int k = 7; k >= 0; k--) gran = gran << 8 | h[6 + k];
        unsigned char *seg = h + 27; unsigned char *body = seg + nseg; long b = 0;
        int lastidx = -1;
        for (int s = 0; s < nseg; s++) {
            memcpy(pkt + plen, body + b, seg[s]); plen += seg[s]; b += seg[s];
            if (seg[s] < 255) { ps[nps].p = malloc(plen); memcpy(ps[nps].p, pkt, plen); ps[nps].n = plen; ps[nps].gran = -1; lastidx = nps; nps++; plen = 0; }
        }
        if (lastidx >= 0) ps[lastidx].gran = gran;
        at += 27 + nseg + b;
    }
    unsigned char *hd = ps[0].p; ch = hd[9]; preskip = hd[10] | hd[11] << 8; int gain = (int16_t)(hd[16] | hd[17] << 8); int family = hd[18];
    int streams = 1, coupled = ch > 1; unsigned char mapping[8] = {0, 1};
    if (family != 0) { streams = hd[19]; coupled = hd[20]; memcpy(mapping, hd + 21, ch); }
    int err; dec = opus_multistream_decoder_create(48000, ch, streams, coupled, mapping, &err);
    opus_multistream_decoder_ctl(dec, OPUS_SET_GAIN(gain));
    int64_t done = 0; int64_t final_gran = -1;
    for (int k = nps - 1; k >= 2; k--) if (ps[k].gran >= 0) { final_gran = ps[k].gran; break; }
    int64_t want = final_gran - preskip; int64_t skip = preskip;
    for (int k = 2; k < nps; k++) {
        int n = opus_multistream_decode_float(dec, ps[k].p, ps[k].n, out, 5760, 0);
        if (n < 0) { fprintf(stderr, "decode error %d at packet %d\n", n, k); continue; }
        int from = 0; if (skip > 0) { int s = skip < n ? skip : n; from = s; skip -= s; }
        int64_t cnt = n - from; if (done + cnt > want) cnt = want - done; if (cnt < 0) cnt = 0;
        fwrite(out + from * ch, sizeof(float), cnt * ch, o); done += cnt;
    }
    fclose(o);
    fprintf(stderr, "ch %d preskip %d gain %d family %d packets %d samples/ch %lld\n", ch, preskip, gain, family, nps - 2, (long long)done);
}
