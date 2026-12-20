# Writes the Ogg Opus fixtures of tests/sound_test.nox into tests/sounds:
# files from libopus (through ffmpeg) in each mode (CELT, SILK, hybrid), at
# 2.5 to 60 ms frames, mono, stereo and 5.1, one with packets cut to their
# first byte (lost: concealed), one with an output gain in its header, one
# switching modes every two packets (packets of three encodings); next
# to each the samples libopus 1.5.2 decodes from it as 16 bits (x * 32767,
# rounded: the .s16 files), from tests/opus_ref.c.
#     python3 tests/make_opus.py path/to/opus_ref
import subprocess, struct, os, sys
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sounds")
REF = sys.argv[1]
# a voice-like buzz with pitch moving, a hiss, then a chord
SRC = ("aevalsrc=exprs='lt(t\\,0.15)*0.5*(sin(2*PI*(130+30*sin(2*PI*4*t))*t)"
       "+0.5*sin(4*PI*(130+30*sin(2*PI*4*t))*t)+0.25*sin(8*PI*(130+30*sin(2*PI*4*t))*t))"
       "+gte(t\\,0.15)*lt(t\\,0.19)*0.2*(random(0)-0.5)"
       "+gte(t\\,0.19)*(0.3*sin(2*PI*440*t)+0.2*sin(2*PI*554*t)+0.15*sin(2*PI*1319*t))"
       "|0.3*sin(2*PI*(200+60*sin(2*PI*2*t))*t)+0.2*gte(t\\,0.19)*sin(2*PI*660*t)"
       "+0.05*(random(1)-0.5)':s=48000:d=0.3")
FILES = [
    ("opus_celt_st.opus", ["-b:a", "96k"]),
    ("opus_celt_mono_2_5ms.opus", ["-ac", "1", "-b:a", "64k", "-frame_duration", "2.5"]),
    ("opus_celt_60ms.opus", ["-b:a", "64k", "-frame_duration", "60"]),
    ("opus_silk_nb.opus", ["-ac", "1", "-application", "voip", "-b:a", "8k", "-cutoff", "4000"]),
    ("opus_silk_mb_40ms.opus", ["-ac", "1", "-application", "voip", "-b:a", "12k", "-cutoff", "6000", "-frame_duration", "40"]),
    ("opus_silk_wb_st.opus", ["-application", "voip", "-b:a", "28k", "-cutoff", "8000"]),
    ("opus_hybrid_st.opus", ["-application", "voip", "-b:a", "36k"]),
    ("opus_switch.opus", ["-ac", "1", "-b:a", "64k"]),
    ("opus_surround51.opus", ["-ac", "6", "-mapping_family", "1", "-b:a", "160k"]),
    ("opus_lost.opus", ["-ac", "1", "-application", "voip", "-b:a", "24k"]),
    ("opus_lost_celt.opus", ["-b:a", "64k", "-frame_duration", "10"]),
    ("opus_gain.opus", ["-ac", "1", "-b:a", "48k"]),
]

def pages(data):
    at = 0
    while at + 27 <= len(data) and data[at:at + 4] == b"OggS":
        n = data[at + 26]
        segs = list(data[at + 27:at + 27 + n])
        body = data[at + 27 + n:at + 27 + n + sum(segs)]
        yield bytearray(data[at:at + 27]), segs, body
        at += 27 + n + sum(segs)

def crc(page):
    c = 0
    for b in page:
        c ^= b << 24
        for _ in range(8):
            c = ((c << 1) ^ 0x04c11db7 if c & 0x80000000 else c << 1) & 0xffffffff
    return c

# Rewrites each packet through edit(index, packet) (index 0 = OpusHead).
def rewrite(path, edit):
    data = open(path, "rb").read()
    out = b""
    index = 0
    for head, segs, body in pages(data):
        packets, cur, at = [], b"", 0
        for s in segs:
            cur += body[at:at + s]
            at += s
            if s < 255:
                packets.append(cur)
                cur = b""
        assert cur == b"", "a packet across pages"
        segs, body = [], b""
        for p in packets:
            p = edit(index, p)
            index += 1
            body += p
            segs += [255] * (len(p) // 255) + [len(p) % 255]
        head[22:26] = b"\0\0\0\0"
        head[26] = len(segs)
        page = bytes(head) + bytes(segs) + body
        out += page[:22] + struct.pack("<I", crc(page)) + page[26:]
    open(path, "wb").write(out)

def lose(index, p):
    a = index - 2
    return p[:1] if a >= 0 and (a % 4 == 2 or 7 <= a < 11) else p

# opus_switch: packets 2k, 2k + 1 from CELT, then SILK, then hybrid
def switch_from(silk, hybrid):
    others = [packets_of(silk), packets_of(hybrid)]
    def edit(index, p):
        a = index - 2
        k = (a // 2) % 3
        return p if a < 0 or k == 0 else others[k - 1][index]
    return edit

def packets_of(path):
    out = []
    for head, segs, body in pages(open(path, "rb").read()):
        cur, at = b"", 0
        for s in segs:
            cur += body[at:at + s]
            at += s
            if s < 255:
                out.append(cur)
                cur = b""
    return out

def encode(path, args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", SRC] + args
                   + ["-c:a", "libopus", path], check=True)

def gain(index, p):
    if index != 0:
        return p
    return p[:16] + struct.pack("<h", -6 * 256) + p[18:]  # -6 dB, Q7.8

for name, args in FILES:
    path = os.path.join(here, name)
    encode(path, args)
    if name == "opus_switch.opus":
        silk, hybrid = path + ".silk.opus", path + ".hybrid.opus"
        encode(silk, ["-ac", "1", "-application", "voip", "-b:a", "16k", "-cutoff", "8000"])
        encode(hybrid, ["-ac", "1", "-application", "voip", "-b:a", "32k"])
        rewrite(path, switch_from(silk, hybrid))
        os.remove(silk)
        os.remove(hybrid)
    if name.startswith("opus_lost"):
        rewrite(path, lose)
    if name == "opus_gain.opus":
        rewrite(path, gain)
    raw_path = path + ".f32"
    subprocess.run([REF, path, raw_path], check=True, capture_output=True)
    raw = open(raw_path, "rb").read()
    os.remove(raw_path)
    floats = struct.unpack(f"<{len(raw) // 4}f", raw)
    shorts = [max(-32767, min(32767, round(x * 32767))) for x in floats]
    with open(os.path.splitext(path)[0] + ".s16", "wb") as f:
        f.write(struct.pack(f"<{len(shorts)}h", *shorts))
    print(name, len(floats), "samples")
