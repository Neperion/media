# Writes the pictures tests/image_test.nox reads, with Pillow, and the raw
# RGBA pixels each should decode to.
import os, sys
from PIL import Image
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")
if sys.argv[1:] == ["--check"]:
    # what tests/image_test.nox wrote: Pillow must read the same pixels
    want = open(os.path.join(here, "out.rgba"), "rb").read()
    bad = 0
    for kind in ["qoi", "bmp", "png"]:
        got = Image.open(os.path.join(here, f"out.{kind}")).convert("RGBA").tobytes()
        print(f"out.{kind}:", "ok" if got == want else "DIFFERS")
        bad += got != want
    sys.exit(bad)
os.makedirs(here, exist_ok=True)
w, h = 61, 37
photo = Image.new("RGB", (w, h))
photo.putdata([((x * 4) % 256, (y * 7) % 256, (x * y) % 256) for y in range(h) for x in range(w)])
alpha = Image.new("RGBA", (w, h))
alpha.putdata([((x * 4) % 256, (y * 7) % 256, 90, (x + y * 3) % 256) for y in range(h) for x in range(w)])
small = Image.new("P", (5, 3))
small.putpalette([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255] + [7, 7, 7] * 252)
small.putdata([0, 1, 2, 3, 1, 2, 3, 0, 1, 2, 3, 3, 2, 1, 0])
import subprocess
gray = photo.convert("L")
bw = photo.convert("1")
la = alpha.convert("LA")
pal = alpha.convert("P", palette=Image.ADAPTIVE, colors=16)
pal.info["transparency"] = 3
def save_png(name, pic, expect=None):
    path = os.path.join(here, name + ".png")
    pic.save(path, **({"transparency": pic.info["transparency"]} if "transparency" in pic.info else {}))
    back = Image.open(path).convert("RGBA")
    open(path + ".rgba", "wb").write((expect or back).tobytes())
    return path
for name, pic in [("photo", photo), ("alpha", alpha), ("small", small), ("gray", gray), ("bw", bw), ("la", la), ("pal", pal)]:
    save_png(name, pic)
# with ImageMagick: 16 bits (each sample times 257, so its high byte is the
# 8-bit one) and interlaced
def magick(src, name, *args):
    out = os.path.join(here, name + ".png")
    subprocess.run(["convert", os.path.join(here, src + ".png"), *args, out], check=True)
    open(out + ".rgba", "wb").write(open(os.path.join(here, src + ".png.rgba"), "rb").read())
magick("alpha", "alpha16", "-depth", "16", "PNG64:" + os.path.join(here, "alpha16.png")) if False else None
subprocess.run(["convert", os.path.join(here, "alpha.png"), "-depth", "16", "PNG64:" + os.path.join(here, "alpha16.png")], check=True)
open(os.path.join(here, "alpha16.png.rgba"), "wb").write(open(os.path.join(here, "alpha.png.rgba"), "rb").read())
subprocess.run(["convert", os.path.join(here, "photo.png"), "-depth", "16", "PNG48:" + os.path.join(here, "photo16.png")], check=True)
open(os.path.join(here, "photo16.png.rgba"), "wb").write(open(os.path.join(here, "photo.png.rgba"), "rb").read())
subprocess.run(["convert", os.path.join(here, "alpha.png"), "-interlace", "PNG", "PNG32:" + os.path.join(here, "alpha_interlaced.png")], check=True)
open(os.path.join(here, "alpha_interlaced.png.rgba"), "wb").write(open(os.path.join(here, "alpha.png.rgba"), "rb").read())
for name, pic in [("photo", photo), ("alpha", alpha), ("small", small)]:
    for kind in ["qoi", "bmp"]:
        path = os.path.join(here, f"{name}.{kind}")
        p = pic
        if kind == "qoi" and pic.mode == "P":
            p = pic.convert("RGB")
        p.save(path)
        back = Image.open(path).convert("RGBA")
        open(path + ".rgba", "wb").write(back.tobytes())
print("written to", here)
