# Writes the 32-bit FLAC fixtures of tests/sound_test.nox into tests/sounds:
# short stereo files from ffmpeg in each of the layouts that keep the
# difference of the channels (33 bits a sample, as the channels are loud
# and of opposite signs), one of them with the samples' low byte always 0
# ("wasted bits"); next to each its samples as f32 (the .f32 files).
#     python3 tests/make_flac.py
import math, os, struct, subprocess
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sounds")
FRAMES = 1500
FILES = [("stereo32_left", "left_side", 1), ("stereo32_right", "right_side", 1),
         ("stereo32_mid", "mid_side", 1), ("stereo32_wasted", "mid_side", 256)]
for name, mode, step in FILES:
    samples = []
    for k in range(FRAMES):
        v = math.sin(2 * math.pi * 330 * k / 48000) * (1 - k / FRAMES / 2)
        left = round(v * 0.999 * (2**31 - 1))
        right = round(-v * 0.97 * (2**31 - 1)) + (k * 7919) % 4096
        samples += [left // step * step, right // step * step]
    raw = struct.pack("<%di" % len(samples), *samples)
    out = os.path.join(here, name + ".flac")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s32le", "-ar", "48000", "-ac", "2", "-i", "-",
                    "-c:a", "flac", "-sample_fmt", "s32", "-bits_per_raw_sample", "32", "-strict", "experimental",
                    "-ch_mode", mode, "-frame_size", "576", "-map_metadata", "-1", "-fflags", "+bitexact",
                    "-flags", "+bitexact", out], input=raw, check=True)
    back = subprocess.run(["ffmpeg", "-v", "error", "-i", out, "-f", "s32le", "-"], capture_output=True, check=True).stdout
    assert back == raw, name + ": ffmpeg reads other samples than it wrote"
    with open(os.path.join(here, name + ".f32"), "wb") as f:
        f.write(struct.pack("<%df" % len(samples), *[s / 2**31 for s in samples]))
