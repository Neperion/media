# Makes the demos' picture and tune (site/demos/assets/), both ours to give
# away (CC0), and the page's copies of them in each format.
#     python3 site/tools/make_assets.py      (numpy, Pillow, ffmpeg)
import numpy as np, subprocess, os
from PIL import Image, ImageDraw
out = os.path.join(os.path.dirname(__file__), "..", "demos", "assets")
rng = np.random.default_rng(7)

# ---- the picture: hills in the evening, a lake, a striped lighthouse
W, H, S = 960, 600, 2
def noise(n, octaves, rough=0.5):
    x = np.linspace(0, 1, n); y = np.zeros(n); a = 1.0
    for o in range(octaves):
        k = 3 * 2 ** o + 1
        y += a * np.interp(x, np.linspace(0, 1, k), rng.uniform(-1, 1, k)); a *= rough
    return y
w, h = W * S, H * S
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
u, v = xx / w, yy / h
sky = np.stack([np.interp(v, [0, .35, .62], c) for c in ([38, 214, 255], [54, 118, 196], [104, 112, 120])], -1)
sun = np.hypot((u - .68) * w / h, v - .47)
sky += np.exp(-sun * 5)[..., None] * np.array([90, 70, 30]); sky[sun < .055] = (255, 238, 190)
for k in range(9):      # clouds, long and thin
    cy, cx, r = rng.uniform(.08, .4), rng.uniform(0, 1), rng.uniform(.1, .3)
    band = np.exp(-((v - cy + .008 * np.interp(u, np.linspace(0, 1, w), noise(w, 6))) / .011) ** 2 - ((u - cx) / r) ** 2)
    sky += band[..., None] * np.array([80, 46, 40]) * .8
img = sky; shore = .66
layers = [(.50, .10, (150, 96, 122)), (.56, .08, (104, 74, 108)), (.62, .06, (58, 52, 84))]
for base, amp, color in layers:
    ridge = base - amp * (noise(w, 9, .52) * .5 + .35)
    inside = (v > ridge[None, :]) & (v < shore)
    grain = rng.normal(0, 5, (h, w))[..., None]
    shade = np.clip((v - ridge[None, :]) * 5, 0, 1)[..., None]
    img[inside] = (np.array(color) * (1.1 - .35 * shade) + grain)[inside]
# the water: the sky and hills upside down, broken up by ripples
top = int(shore * h); rows = np.arange(top, h)
for r in rows:
    d = r - top; src = int(top - 1 - d * 1.15)
    shift = np.sin(xx[r] * .012 + r * .9) * (1 + d * .02) + np.sin(xx[r] * .05 + r * .37) * (1 + d * .012)
    line = img[np.clip(src + (shift * 1.4).astype(int), 0, top - 1), np.clip(xx[r] + shift * 3, 0, w - 1).astype(int)]
    img[r] = line * (.86 - .3 * d / (h - top)) + np.array([6, 12, 26])
pic = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(pic)
sparks = np.random.default_rng(11)
for _ in range(420):    # the sun on the ripples
    f = sparks.uniform(0, 1) ** 1.3; gx = (.68 + sparks.normal(0, .012 + .05 * f)) * w; gy = (shore + .004 + (1 - shore) * f) * h; gl = sparks.uniform(4, 10 + 30 * f)
    d.ellipse([gx - gl, gy - 1 - f, gx + gl, gy + 1 + f], fill=tuple(int(c) for c in np.array([255, 206, 140]) * sparks.uniform(.75, 1)))
def p(*a): return [(x * w, y * h) for x, y in a]
d.polygon(p((.02, .72), (.05, .655), (.12, .63), (.24, .625), (.31, .66), (.36, .70), (.30, .725), (.12, .74)), fill=(34, 30, 48))
x0, x1, y0, y1 = .155, .205, .26, .635
for i in range(7):      # its stripes
    a, b = y0 + (y1 - y0) * i / 7, y0 + (y1 - y0) * (i + 1) / 7
    n = lambda y: .011 * (1 - (y - y0) / (y1 - y0))
    d.polygon(p((x0 + n(a), a), (x1 - n(a), a), (x1 - n(b), b), (x0 + n(b), b)), fill=(226, 74, 40) if i % 2 == 0 else (242, 236, 226))
    d.polygon(p((x0 + n(a), a), (x0 + n(a) + .014, a), (x0 + n(b) + .014, b), (x0 + n(b), b)), fill=(158, 44, 34) if i % 2 == 0 else (186, 176, 180))
d.rectangle(p((.158, .245), (.202, .262)), fill=(30, 28, 40)); d.rectangle(p((.168, .205), (.192, .245)), fill=(255, 226, 130)); d.polygon(p((.163, .207), (.18, .17), (.197, .207)), fill=(30, 28, 40))
for i in range(4): d.line(p((.168 + i * .008, .205), (.168 + i * .008, .245)), fill=(30, 28, 40), width=2)
for _ in range(900):    # grass, and reeds at the front
    gx, gy = rng.uniform(.04, .34), rng.uniform(.645, .7); d.line(p((gx, gy), (gx + rng.uniform(-.002, .002), gy - rng.uniform(.006, .02))), fill=(int(rng.uniform(40, 96)), int(rng.uniform(44, 76)), 56), width=2)
for _ in range(260):
    gx = rng.beta(.6, .6); e = rng.uniform(.05, .2); b = rng.uniform(-.012, .018); c = int(rng.uniform(14, 34))
    d.line(p((gx, 1.0), (gx + b * .4, 1 - e * .6), (gx + b, 1 - e)), fill=(c, c, c + 10), width=3)
    if rng.random() < .3: d.ellipse(p((gx + b - .002, 1 - e - .03), (gx + b + .002, 1 - e)), fill=(70, 44, 34))
pic = pic.resize((W, H), Image.LANCZOS)
pic.save(f"{out}/evening.png", optimize=True); pic.save(f"{out}/evening.jpg", quality=60); pic.save(f"{out}/evening-small.jpg", quality=12)
pic.save(f"{out}/evening.webp", quality=60, method=6)

# ---- the tune: a plucked arpeggio over slow chords, 16 seconds
R = 44100; T = 16.0; n = int(R * T); L = np.zeros(n + R * 4); Rt = np.zeros(n + R * 4)
def add(t, s, pan):
    i = int(t * R); L[i:i + len(s)] += s * np.cos(pan * np.pi / 2); Rt[i:i + len(s)] += s * np.sin(pan * np.pi / 2)
def pluck(m, length=1.6, g=.22):    # Karplus-Strong
    f = 440 * 2 ** ((m - 69) / 12); N = int(R / f); b = rng.uniform(-1, 1, N); k = int(length * R); o = np.empty(k)
    for i in range(0, k, N):
        o[i:i + N] = b[:min(N, k - i)]; b = .5 * (b + np.roll(b, 1)) * .996
    return o * g * np.minimum(1, np.linspace(6, 0, k))
def pad(ms, length):
    t = np.arange(int(length * R)) / R; env = np.minimum(1, t / .6) * np.minimum(1, (length - t) / .9); s = 0
    for m in ms:
        f = 440 * 2 ** ((m - 69) / 12)
        for de in (-.12, .1): s = s + sum(np.sin(2 * np.pi * f * (1 + de / 100) * h_ * t + h_) / h_ ** 2 for h_ in (1, 2, 3))
    return s * env * .018
chords = [(57, 60, 64, 69), (53, 57, 60, 65), (48, 55, 60, 64), (55, 59, 62, 67)] * 2
beat = .25
for c, ch in enumerate(chords):
    t0 = c * 2.0; add(t0, pad(ch, 2.6), .5)
    add(t0, pluck(ch[0] - 12, 2.4, .32), .45); add(t0 + 1.25, pluck(ch[0] - 12, 1, .2), .45)
    for i, k in enumerate((0, 2, 1, 3, 2, 3, 1, 2)):
        add(t0 + i * beat + rng.uniform(0, .006), pluck(ch[k] + 12 * (i % 3 == 1), 1.5, .2), .2 + .6 * (i % 4) / 3)
    if c >= 2:
        for i in range(8):      # a shaker: what small files lose first
            s = rng.normal(0, 1, int(.05 * R)); s = np.diff(s, prepend=0) * np.exp(-np.arange(len(s)) / R * 90); add(t0 + i * beat, s * (.05 if i % 2 else .025), .7)
for c, m in ((4, 76), (4.75, 74), (5.5, 72), (6, 71), (6.75, 72), (7.5, 74)): add(c * 2, pluck(m, 2.2, .26), .5)
st = np.stack([L, Rt], 1)[:n]; echo = int(.37 * R); st[echo:] += st[:-echo, ::-1] * .22; st[-R:] *= np.linspace(1, 0, R)[:, None]
st = (st / np.abs(st).max() * .89 * 32767).astype(np.int16)
run = lambda *a: subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(R), "-ac", "2", "-i", "-", "-map_metadata", "-1", "-fflags", "+bitexact", *a], input=st.tobytes(), check=True)
run("-c:a", "flac", "-compression_level", "8", f"{out}/tune.flac"); run("-c:a", "libmp3lame", "-b:a", "96k", f"{out}/tune.mp3")
run("-c:a", "libvorbis", "-q:a", "2", f"{out}/tune.ogg"); run("-c:a", "libopus", "-b:a", "48k", f"{out}/tune.opus")
