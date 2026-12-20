# Writes the MPEG audio fixtures of tests/sound_test.nox into tests/sounds:
# MP3s from LAME (through ffmpeg) at MPEG-1, 2 and 2.5 rates (joint and
# plain stereo, mono, VBR, one without the Xing/LAME tag), MP2s from
# ffmpeg's encoder, and next to each the samples ffmpeg decodes from it as
# 16 bits (x * 32767, rounded: the .s16 files).
#     python3 tests/make_mpeg_audio.py
import subprocess, struct, os
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sounds")
SRC = ("aevalsrc=exprs='0.3*sin(2*PI*440*t)+0.15*sin(2*PI*1250*t+3*sin(2*PI*3*t))"
       "+0.4*lt(mod(t\\,0.125)\\,0.003)*sin(2*PI*3000*t)+0.05*(random(0)-0.5)"
       "|0.25*sin(2*PI*440*t+0.3)+0.2*sin(2*PI*660*t)"
       "+0.4*lt(mod(t+0.06\\,0.125)\\,0.002)*(random(1)-0.5)':s=48000:d=0.3")
FILES = [
    ("mp3_joint128.mp3", ["-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k"]),
    ("mp3_lr48.mp3", ["-ar", "48000", "-c:a", "libmp3lame", "-joint_stereo", "0", "-b:a", "192k"]),
    ("mp3_mono22_vbr.mp3", ["-ar", "22050", "-ac", "1", "-c:a", "libmp3lame", "-q:a", "4"]),
    ("mp3_stereo8k.mp3", ["-ar", "8000", "-c:a", "libmp3lame", "-b:a", "24k"]),
    ("mp3_mono32_notag.mp3", ["-ar", "32000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", "-write_xing", "0"]),
    ("mp2_48.mp2", ["-ar", "48000", "-c:a", "mp2", "-b:a", "192k"]),
    ("mp2_24.mp2", ["-ar", "24000", "-c:a", "mp2", "-b:a", "64k"]),
    ("mp2_mono48_low.mp2", ["-ar", "48000", "-ac", "1", "-c:a", "mp2", "-b:a", "48k"]),
]
for name, args in FILES:
    path = os.path.join(here, name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", SRC] + args + [path], check=True)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-c:a", "pcm_f32le", "-"],
                         check=True, capture_output=True).stdout
    floats = struct.unpack(f"<{len(raw) // 4}f", raw)
    shorts = [max(-32767, min(32767, round(x * 32767))) for x in floats]
    with open(os.path.splitext(path)[0] + ".s16", "wb") as f:
        f.write(struct.pack(f"<{len(shorts)}h", *shorts))
    print(name, len(floats), "samples")
