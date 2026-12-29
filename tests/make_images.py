# Writes the pictures tests/image_test.nox reads, with Pillow, and the raw
# RGBA pixels each should decode to.
import os, sys, subprocess
from PIL import Image
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")
if sys.argv[1:] == ["--check"]:
    # what tests/image_test.nox wrote: Pillow must read the same pixels
    want = open(os.path.join(here, "out.rgba"), "rb").read()
    bad = 0
    for kind in ["qoi", "bmp", "png", "tga", "ico"]:
        got = Image.open(os.path.join(here, f"out.{kind}")).convert("RGBA").tobytes()
        print(f"out.{kind}:", "ok" if got == want else "DIFFERS")
        bad += got != want
    # JPEG: Pillow reads the pixels media.image itself reads (3 levels off
    # at most), in the colour layouts asked for
    from PIL import ImageChops
    for name, mode in [("out_half", "RGB"), ("out_full", "RGB"), ("out_grey", "L")]:
        got = Image.open(os.path.join(here, name + ".jpg"))
        own = Image.frombytes("RGBA", got.size, open(os.path.join(here, name + ".rgba"), "rb").read()).convert("RGB")
        far = max(high for _, high in ImageChops.difference(got.convert("RGB"), own).getextrema())
        ok = got.mode == mode and far <= 3
        print(f"{name}.jpg:", "ok" if ok else f"DIFFERS ({got.mode}, {far} levels)")
        bad += not ok
    # HDR: ImageMagick reads it, at its size
    size = subprocess.run(["identify", "-format", "%wx%h", os.path.join(here, "out.hdr")], capture_output=True, text=True).stdout
    print("out.hdr:", "ok" if size == "40x9" else "DIFFERS")
    bad += size != "40x9"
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
# JPEG (Pillow's libjpeg reads them for the expected pixels: other
# decoders round a little differently, so image_test allows 3 levels)
from PIL import ImageOps
import io, shutil
def save_jpeg(name, pic, **kw):
    path = os.path.join(here, name + ".jpg")
    pic.save(path, **kw)
    back = ImageOps.exif_transpose(Image.open(path)).convert("RGBA")
    open(path + ".rgba", "wb").write(back.tobytes())
    return path
save_jpeg("photo_420", photo, quality=85, subsampling=2)
save_jpeg("photo_422", photo, quality=80, subsampling=1)
save_jpeg("photo_444_progressive", photo, quality=92, subsampling=0, progressive=True)
save_jpeg("photo_420_progressive", photo, quality=75, subsampling=2, progressive=True)
save_jpeg("gray", gray, quality=88)
save_jpeg("cmyk", photo.convert("CMYK"), quality=90)
exif = Image.Exif()
exif[0x0112] = 6
save_jpeg("rotated", photo, quality=90, exif=exif.tobytes())
# Motion JPEG: a frame as webcams send it, without its Huffman tables
# (Pillow's are JPEG's example ones, which such frames use)
def strip_tables(src, name):
    data = open(src, "rb").read()
    out, at = bytearray(data[:2]), 2
    while data[at + 1] != 0xda:
        length = data[at + 2] << 8 | data[at + 3]
        if data[at + 1] != 0xc4:
            out += data[at:at + 2 + length]
        at += 2 + length
    out += data[at:]
    path = os.path.join(here, name + ".jpg")
    open(path, "wb").write(out)
    open(path + ".rgba", "wb").write(open(src + ".rgba", "rb").read())
strip_tables(os.path.join(here, "photo_420.jpg"), "photo_mjpeg")
# a webcam's 1280x720 Motion JPEG picture (4:2:2, no tables) for
# tests/fake_camera.c
def camera_picture():
    import io
    im = Image.new("RGB", (1280, 720))
    d = ImageDraw.Draw(im)
    for x in range(0, 1280, 8):
        d.rectangle([x, 0, x + 7, 719], fill=(x * 255 // 1280, 96, 255 - x * 255 // 1280))
    d.ellipse([480, 200, 800, 520], fill=(250, 220, 40))
    b = io.BytesIO()
    im.save(b, "JPEG", quality=50, subsampling=1)
    data = b.getvalue()
    out, at = bytearray(data[:2]), 2
    while data[at + 1] != 0xda:
        length = data[at + 2] << 8 | data[at + 3]
        if data[at + 1] != 0xc4:
            out += data[at:at + 2 + length]
        at += 2 + length
    out += data[at:]
    open(os.path.join(here, "camera_720p.mjpg"), "wb").write(out)
if shutil.which("jpegtran"):
    # restart markers (libjpeg-turbo's jpegtran)
    for name, args in [("restarts", ["-restart", "1"]), ("restarts_progressive", ["-restart", "2B", "-progressive"])]:
        path = os.path.join(here, name + ".jpg")
        with open(path, "wb") as out:
            subprocess.run(["jpegtran", *args, os.path.join(here, "photo_420.jpg")], stdout=out, check=True)
        open(path + ".rgba", "wb").write(Image.open(path).convert("RGBA").tobytes())
if shutil.which("djpeg"):
    # files cut short, as djpeg (libjpeg-turbo's) shows them: without the
    # end marker, in the middle, between restart markers, and in a
    # progressive one's last scan (earlier, djpeg would smooth the blocks)
    for name, src, part in [("cut_end", "photo_420", None), ("cut", "photo_422", 0.75), ("cut_restarts", "restarts", 0.7), ("cut_progressive", "photo_420_progressive", 0.9)]:
        data = open(os.path.join(here, src + ".jpg"), "rb").read()
        path = os.path.join(here, name + ".jpg")
        open(path, "wb").write(data[:-2] if part is None else data[:int(len(data) * part)])
        ppm = subprocess.run(["djpeg", "-ppm", path], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout
        open(path + ".rgba", "wb").write(Image.open(io.BytesIO(ppm)).convert("RGBA").tobytes())
# GIF: a still one, interlaced, with a see-through colour; an animation
# (frames over a smaller area, each disposal), every frame's pixels in turn
from PIL import ImageDraw, ImageSequence
def clear(f):
    # see-through pixels are (0, 0, 0, 0) in media.image, whatever colour
    # the palette gives them
    b = bytearray(f.convert("RGBA").tobytes())
    for i in range(0, len(b), 4):
        if b[i + 3] == 0:
            b[i:i + 3] = b"\0\0\0"
    return bytes(b)
def save_gif_rgba(path):
    frames = [clear(f) for f in ImageSequence.Iterator(Image.open(path))]
    open(path + ".rgba", "wb").write(b"".join(frames))
still = alpha.convert("P", palette=Image.ADAPTIVE, colors=32)
still.save(os.path.join(here, "still.gif"), interlace=True, transparency=5)
save_gif_rgba(os.path.join(here, "still.gif"))
frames = []
for i in range(4):
    f = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(f).rectangle([i * 12, i * 6, i * 12 + 20, i * 6 + 14], fill=(255, 60 * i, 30, 255))
    frames.append(f)
frames[0].save(os.path.join(here, "anim.gif"), save_all=True, append_images=frames[1:], duration=[50, 80, 120, 200], loop=2, disposal=[1, 2, 3, 0])
save_gif_rgba(os.path.join(here, "anim.gif"))
# TGA: Pillow's (bottom-up, plain and run-length coded, palette, grey),
# and two written here: 16-bit with an opacity bit, and from the top right
def save_rgba(path, pic):
    open(path + ".rgba", "wb").write(pic.convert("RGBA").tobytes())
for name, pic in [("photo", photo), ("alpha", alpha), ("small", small), ("gray", gray)]:
    for rle in [False, True]:
        path = os.path.join(here, f"{name}{'_rle' if rle else ''}.tga")
        pic.save(path, compression="tga_rle" if rle else None)
        save_rgba(path, Image.open(path))
import struct
def tga_header(kind, bits, desc, w, h):
    return bytes([0, 0, kind]) + bytes(5) + struct.pack("<HHHH", 0, 0, w, h) + bytes([bits, desc])
five = bytearray(tga_header(2, 16, 0x21, w, h))
want = bytearray()
for y in range(h):
    for x in range(w):
        r, g, b = (x * 3) % 32, (y * 5) % 32, (x + y) % 32
        on = (x + y) % 3 != 0
        five += struct.pack("<H", (0x8000 if on else 0) | r << 10 | g << 5 | b)
        want += bytes([r * 255 // 31, g * 255 // 31, b * 255 // 31, 255 if on else 0])
open(os.path.join(here, "five.tga"), "wb").write(five)
open(os.path.join(here, "five.tga.rgba"), "wb").write(want)
corner = bytearray(tga_header(2, 24, 0x30, w, h))
px = photo.load()
want = bytearray()
for y in range(h):
    for x in range(w):
        r, g, b = px[w - 1 - x, y]
        corner += bytes([b, g, r])
for y in range(h):
    for x in range(w):
        want += bytes(px[x, y]) + b"\xff"
open(os.path.join(here, "corner.tga"), "wb").write(corner)
open(os.path.join(here, "corner.tga.rgba"), "wb").write(want)
# 32 bits with an opacity of 0 all over: not to be seen when the header
# says there are opacity bits, opaque when it says there are none
for name, desc in [("unseen", 0x28), ("no_opacity", 0x20)]:
    data, want = bytearray(tga_header(2, 32, desc, w, h)), bytearray()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            data += bytes([b, g, r, 0])
            want += bytes([r, g, b, 0 if desc & 15 else 255])
    open(os.path.join(here, name + ".tga"), "wb").write(data)
    open(os.path.join(here, name + ".tga.rgba"), "wb").write(want)
# ICO: Pillow's (PNG pictures; bitmaps with masks), the largest of 16, 32
# and 48 read; one written here with an 8-bit palette and a mask; a pointer
# (.cur) with its hot spot
face = Image.new("RGBA", (48, 48), (0, 0, 0, 0))
ImageDraw.Draw(face).ellipse([4, 4, 43, 43], fill=(250, 200, 40, 255), outline=(120, 60, 0, 255), width=3)
ImageDraw.Draw(face).rectangle([14, 16, 19, 22], fill=(30, 30, 30, 200))
face.save(os.path.join(here, "icon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
face.save(os.path.join(here, "icon_bmp.ico"), sizes=[(16, 16), (32, 32), (48, 48)], bitmap_format="bmp")
for name in ["icon.ico", "icon_bmp.ico"]:
    pic = Image.open(os.path.join(here, name))
    pic.size = (48, 48)
    save_rgba(os.path.join(here, name), pic.convert("RGBA"))
side = 16
pal = [(i * 16, 255 - i * 16, (i * 37) % 256) for i in range(16)] + [(0, 0, 0)] * 240
dib = struct.pack("<IiiHHIIiiII", 40, side, side * 2, 1, 8, 0, 0, 0, 0, 256, 0)
dib += b"".join(bytes([b, g, r, 0]) for r, g, b in pal)
want = bytearray()
pixels = bytearray()
mask = bytearray()
for y in range(side - 1, -1, -1):                # bitmaps go up
    bits = 0
    for x in range(side):
        pixels.append((x + y) % 16)
        bits = bits << 1 | (1 if (x * y) % 5 == 0 else 0)
    mask += struct.pack(">H", bits) + b"\0\0"
for y in range(side):
    for x in range(side):
        r, g, b = pal[(x + y) % 16]
        want += bytes([r, g, b, 0 if (x * y) % 5 == 0 else 255])
dib += pixels + mask
ico = struct.pack("<HHH", 0, 1, 1) + struct.pack("<BBBBHHII", side, side, 0, 0, 1, 8, len(dib), 22) + dib
open(os.path.join(here, "classic.ico"), "wb").write(ico)
open(os.path.join(here, "classic.ico.rgba"), "wb").write(want)
import io
arrow = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
ImageDraw.Draw(arrow).polygon([(5, 7), (5, 28), (11, 22), (20, 22)], fill=(255, 255, 255, 255), outline=(0, 0, 0, 255))
buf = io.BytesIO()
arrow.save(buf, "PNG")
data = buf.getvalue()
cur = struct.pack("<HHH", 0, 2, 1) + struct.pack("<BBBBHHII", 32, 32, 0, 0, 5, 7, len(data), 22) + data
open(os.path.join(here, "pointer.cur"), "wb").write(cur)
save_rgba(os.path.join(here, "pointer.cur"), arrow)
# Radiance HDR: ImageMagick's (run-length coded rows) from a picture with
# colours past white, and a narrow one written here (flat, the old
# repeats, rows going up); the expected pixels are read back here, as
# 8-bit sRGB (image_test allows 3 levels)
def rgbe_floats(path):
    data = open(path, "rb").read()
    head, _, rest = data.partition(b"\n\n")
    size, _, body = rest.partition(b"\n")
    ys, hh, xs, ww = size.split()
    hh, ww = int(hh), int(ww)
    rows, at = [], 0
    for _ in range(hh):
        row = [[0, 0, 0, 0] for _ in range(ww)]
        if 8 <= ww < 32768 and body[at] == 2 and body[at + 1] == 2 and body[at + 2] < 128:
            at += 4
            for c in range(4):
                x = 0
                while x < ww:
                    n = body[at]; at += 1
                    if n > 128:
                        for k in range(n - 128): row[x + k][c] = body[at]
                        at += 1; x += n - 128
                    else:
                        for k in range(n): row[x + k][c] = body[at + k]
                        at += n; x += n
        else:
            x, shift = 0, 0
            while x < ww:
                q = list(body[at:at + 4]); at += 4
                if q[:3] == [1, 1, 1] and x > 0:
                    n = q[3] << shift
                    for k in range(n): row[x + k] = list(row[x - 1])
                    x += n; shift += 8
                else:
                    row[x] = q; x += 1; shift = 0
        rows.append(row)
    if ys == b"+Y":
        rows.reverse()
    out = []
    for row in rows:
        for r, g, b, e in row:
            f = 0.0 if e == 0 else 2.0 ** (e - 136)
            out.append(((r + 0.5) * f if e else 0, (g + 0.5) * f if e else 0, (b + 0.5) * f if e else 0))
    return ww, hh, out
def srgb(v):
    v = min(max(v, 0.0), 1.0)
    s = v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055
    return int(s * 255 + 0.5)
def save_hdr_rgba(path):
    _, _, px = rgbe_floats(path)
    open(path + ".rgba", "wb").write(b"".join(bytes([srgb(r), srgb(g), srgb(b), 255]) for r, g, b in px))
bright = os.path.join(here, "bright.hdr")
subprocess.run(["convert", os.path.join(here, "photo.png"), "-colorspace", "RGB", "-evaluate", "multiply", "3", "-define", "quantum:format=floating-point", bright], check=True)
save_hdr_rgba(bright)
flat = bytearray(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\nEXPOSURE=1.0\n\n+Y 5 +X 6\n")
for y in range(5):
    flat += bytes([10 + y * 40, 200, 30, 128 + y - 2])
    flat += bytes([1, 1, 1, 2])                       # twice more
    flat += bytes([y * 50, 0, 255, 129]) * 3
open(os.path.join(here, "flat.hdr"), "wb").write(flat)
save_hdr_rgba(os.path.join(here, "flat.hdr"))
# WebP (Pillow's libwebp): lossless (which uses every transform, the
# colour cache and per-tile codes by turns), lossy with and without
# opacity, and animations of both; the expected pixels are libwebp's
# (image_test allows a few levels on lossy ones: rounding)
def save_webp(name, pic, **kw):
    path = os.path.join(here, name + ".webp")
    pic.save(path, **kw)
    back = Image.open(path).convert("RGBA")
    b = bytearray(back.tobytes())
    open(path + ".rgba", "wb").write(bytes(b))
big = Image.new("RGB", (300, 200))
big.putdata([((x * 3 + y) % 256, (x * y // 7) % 256, (y * 5) % 256) for y in range(200) for x in range(300)])
ImageDraw.Draw(big).ellipse([40, 30, 220, 170], fill=(250, 220, 40))
ImageDraw.Draw(big).text((60, 80), "media.image", fill=(10, 10, 120))
save_webp("photo_lossless", photo, lossless=True)
save_webp("alpha_lossless", alpha, lossless=True, exact=True)
save_webp("small_lossless", small.convert("RGB"), lossless=True)
save_webp("big_lossless", big, lossless=True, method=6, quality=100)
save_webp("big_lossless_fast", big, lossless=True, method=0, quality=0)
save_webp("photo_lossy", photo, quality=80)
save_webp("big_lossy", big, quality=75, method=4)
save_webp("big_lossy_low", big, quality=10, method=6)
save_webp("alpha_lossy", alpha, quality=85)
moving = []
for i in range(4):
    f = Image.new("RGBA", (64, 48), (0, 0, 0, 0))
    ImageDraw.Draw(f).rectangle([i * 10, i * 5, i * 10 + 24, i * 5 + 20], fill=(255, 60 * i, 30, 255 if i % 2 else 160))
    moving.append(f)
# and one whose frames keep what's under them (see-through shapes moving
# over a picture: blended sub-frames)
layered = []
for i in range(5):
    f = big.resize((80, 60)).convert("RGBA")
    ImageDraw.Draw(f, "RGBA").ellipse([i * 9, 10, i * 9 + 30, 40], fill=(20, 200, 250, 120))
    layered.append(f)
layered[0].save(os.path.join(here, "anim_layered.webp"), save_all=True, append_images=layered[1:], duration=100, lossless=True)
path = os.path.join(here, "anim_layered.webp")
open(path + ".rgba", "wb").write(b"".join(f.convert("RGBA").tobytes() for f in ImageSequence.Iterator(Image.open(path))))
for name, kw in [("anim_lossless", {"lossless": True}), ("anim_lossy", {"quality": 80})]:
    path = os.path.join(here, name + ".webp")
    moving[0].save(path, save_all=True, append_images=moving[1:], duration=[50, 80, 120, 200], loop=3, **kw)
    frames = [f.convert("RGBA").tobytes() for f in ImageSequence.Iterator(Image.open(path))]
    open(path + ".rgba", "wb").write(b"".join(frames))
print("written to", here)
camera_picture()
