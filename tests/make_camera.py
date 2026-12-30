# Writes tests/images/camera_720p.mjpg, the picture that tests/fake_camera.c gives:
# a webcam's 1280x720 Motion JPEG (4:2:2, no Huffman tables), with Pillow.
#     python3 tests/make_camera.py
import io, os
from PIL import Image, ImageDraw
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
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "images", "camera_720p.mjpg"), "wb").write(out)
