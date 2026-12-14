# media

A window, its keyboard, mouse and gamepads, and sound, for Nox programs: on Linux
(X11), Windows and macOS, and in a page. Written in Nox down to each
system's own interfaces, with no SDL or other C library in between.

| Where | Window, input | Sound | State |
|---|---|---|---|
| Linux, BSD (X11, and Wayland through XWayland) | xcb; gamepads through evdev (Linux) | ALSA (to PipeWire or PulseAudio) | works |
| Page (`--target wasm32-freestanding`) | a canvas, DOM events (`js/media.js`), the Gamepad API | AudioWorklet (`js/media-sound.js`) | works |
| Windows | Win32 (raw input for captured mice), XInput | WASAPI | works (cross-built with MinGW, tried on Windows) |
| macOS | AppKit (Objective-C runtime) | Core Audio | later |
| Linux, Wayland | wayland-client + xdg-shell | | later |

The system libraries it calls (libxcb, libasound) are declared in Nox
(`extern "xcb"`), so building reads no C headers and needs no `--cflag`
or `-l` (the linker still wants the libraries' plain names, see below).

Siblings, each a library of its own, in Nox and usable without the rest:

| Library | What | State |
|---|---|---|
| `image.nox` (media.image) | PNG (every colour type and depth, palettes, tRNS, interlaced), QOI, BMP: read; PNG (stored, not compressed yet), QOI, BMP: write | works |
| `sound.nox` (media.sound) | WAV (PCM 8/16/24/32, float), FLAC, Ogg Vorbis (any channels, as libvorbis decodes it): read; WAV (16-bit or float): write | works |
| `text.nox` (media.text) | TrueType and OpenType fonts (TrueType or CFF outlines): glyphs, advances, kerning (kern table or GPOS), outlines (composite glyphs, subroutines), anti-aliased drawing, a glyph atlas, line widths and breaking | works |

`media.nox` gives them too, as `media.image`, `media.sound` and
`media.text`; a program that wants only one of them imports its file
alone. Either way a build holds only what the program uses.

PNG uses `std.compress` (inflate, in Nox's standard library).

## Getting started

You need [Nox](https://github.com/Neperion/nox) (its README says how to
install it or build it from source with a C compiler) and a C compiler.
The libraries import each other by path, so clone them side by side in
one folder:

```sh
git clone https://github.com/Neperion/nox      # or install a release
git clone https://github.com/Neperion/media
git clone https://github.com/Neperion/ui         # only for the testers
```

media needs only Nox's standard library. On Linux the linker needs the
plain library names of libxcb and libasound (Debian and Ubuntu:
`sudo apt install libxcb1-dev libasound2-dev`; Fedora: `libxcb-devel
alsa-lib-devel`); no headers are read. The testers draw with
[ui](https://github.com/Neperion/ui).

## Use

Until Nox has a build file, import it by path:

```nox
media := import("../media/media.nox");     // media.image, media.sound, media.text too
```

### A window and its events

```nox
win := try media.Window.open(.{ .title = "Voxels"&, .size = [960, 540] });
defer win mut&.close();
events: [64]media.Event = undefined;
for e: in win mut&.poll(events mut&[..]) {
    switch e* {
        .quit do { running = false }
        .key => k: do { if k.down and k.key == .escape { running = false } }
        .text => ch: do { line.push(ch) }
        .motion => m: do { look(m.dx, m.dy) }
        .button => b: do { if b.down and b.button == .left { dig() } }
        .wheel => w: do { zoom(w.dy) }
        .resized => size: do { renderer.resize(size) }
        .focus => on: do { if !on { pause() } }
    }
}
```

- `Event` is a tagged union, so a `switch` handles every kind or says
  `else`.
- `Key` names a key by where it is on the keyboard (USB HID usages, as
  SDL's scancodes and the browser's `KeyboardEvent.code`): `.w` is the key
  above `.s` on every layout. It is a `union.open(u16)`: keys without a
  name still arrive as their number. What a key types comes as `.text`
  events (Unicode code points) after it.
- `poll` fills the array given and returns the part it filled; what didn't
  fit waits for the next call. `wait` is `poll` that waits for at least
  one event (a page can't wait: there it is `poll`).
- `win.size()` is the drawable area in pixels; `.resized` says when it
  changes.
- `win&.scale()` is the screen's scale: how many of the window's pixels a
  normal pixel (96 dpi, a CSS pixel) takes, 1.5 on a screen set to 150%.
  `.scale` events say when it changes. On Windows it is the scale of the
  monitor the window is on, on X11 `Xft.dpi` / 96 (1 without it), in a
  page `devicePixelRatio` (the zoom too). A program that lays out in
  normal pixels draws at `size × scale`; sizes in events and `size()`
  stay in pixels.
- `.scaled = true` in the options: `size` is in normal pixels. The window
  opens at `size × scale` and keeps its size in normal pixels when the
  scale changes (a `.resized` follows the `.scale`); a UI wants this.
  Without it the window keeps its size in pixels (a game's render size).
- `.motion` has where the pointer is (`x`, `y`) and how far it moved
  since the last one (`dx`, `dy`); the first move after it comes back
  into the window moves it by 0.
- `win mut&.capture(true)` hides the pointer and keeps it in the window:
  `.motion`'s `dx`, `dy` keep coming (looking around in a game). In a page,
  the lock waits for the next click or key, as browsers require.
- `win&.fullscreen(true)`, `win&.set_title(t)`.
- `win&.handle()` is a `std.WindowHandle` (also named `media.WindowHandle`):
  xcb, Xlib, Wayland, Win32, a Metal layer, or a page's canvas, what a GPU
  library needs to draw in the window. gpu takes it as is.
- `win mut&.present(pixels, width, height)` shows a picture made on the
  processor (`0xRRGGBB` a pixel, rows from the top), for programs without
  a GPU.

### The clipboard

```nox
try win mut&.set_clipboard("copied"&);       // UTF-8 text
pasted := try win mut&.clipboard(a);         // ?*mut []u8, allocated with a
if pasted? => text: {
    defer a.free(text);
    field.insert(text);
}
```

- Text only, UTF-8, lines ending in `\n` (Windows' `\r\n` is turned into
  `\n` and back).
- On X11 the window owns what it copied and hands it to the programs that
  paste while it is open. A paste from another program waits for it (a
  second at most), large ones included (INCR); a copy of more than the X
  server's request size (usually 16 MB) isn't given to others.
- On Windows it is the system clipboard (`CF_UNICODETEXT`).
- A page can't read the clipboard when it likes: `clipboard` gives the text
  of the user's last paste into the page (it is there by the time the
  program sees the Ctrl+V key), or else the last `set_clipboard`'s.
  `set_clipboard` writes through `navigator.clipboard`, which browsers allow
  only shortly after a click or a key: call it when the user asks for a
  copy.
- `examples/clipboard.nox` copies and pastes from the command line; in
  `examples/hello.nox` Ctrl+C copies a line and Ctrl+V prints the
  clipboard.

### Gamepads

```nox
for e: in win mut&.poll(events mut&[..]) {
    switch e* {
        .pad_added => id: do { println(f"pad {id} plugged in") }
        .pad_button => b: do { if b.down and b.button == .south { jump() } }
        .pad_axis => a: do { if a.axis == .left_x { steer(a.value) } }
        .pad_removed => id: do { pause() }
        else { }
    }
}
for pad: in win&.gamepads() {               // or the state, each frame
    walk(pad.axis(.left_x), pad.axis(.left_y));
}
_ = win mut&.rumble(id, 0.5, 0.25, 0.2);    // low motor, high motor (0 to 1), seconds
```

- Gamepads come through the window's `poll` like the rest. A `PadId`
  names one while it is plugged in (never reused); the pads there at the
  start come as `.pad_added` too.
- `PadButton` names buttons by where they are, as SDL does: `.south` is
  Xbox A, PlayStation cross, Nintendo B. Sticks go from -1 to 1 (x to the
  right, y down), triggers from 0 to 1. No dead zone is applied.
- While the window doesn't have the focus, its buttons are up and its
  sticks at rest (as with keys); with the focus back, they are as held.
- Linux: evdev, as the kernel's drivers report pads (xpad for Xbox pads,
  hid-playstation, hid-nintendo), plugged in and out through inotify on
  /dev/input; reading them needs the seat's rights (systemd gives them to
  the person logged in). Pads that need a mapping database (most cheap
  generic ones) aren't taken yet.
- Windows: XInput, Xbox pads and those that act like one, four at most;
  the guide button isn't reported. PlayStation and Nintendo pads would
  need raw HID (later).
- Page: the Gamepad API, which shows a pad only after one of its buttons
  is pressed; `rumble` uses `vibrationActuator` where the browser has it.
- Not run on real pads yet on Linux and Windows (no input devices where
  this was written); the page and the state are tested with made-up pads
  (`tests/pads_test.nox`, `tests/page-test.mjs`).

### Sound

```nox
speakers := try media.Speakers.open(.{ .rate = 48000, .channels = 2 }, mixer mut&, Mixer.render);
defer speakers mut&.close();
```

`Mixer.render(mixer, block)` is called for every block the speakers need,
`block` a `*mut []f32` of interleaved samples from -1 to 1 to fill. It is
typed: no `void *` and no C callback in the program. On the desktop it
runs on the library's sound thread, so what it shares with the program
must be safe to share (atomics, a lock, a queue); in a page it runs
between frames.

### One loop everywhere

A page can't loop: the browser calls the program at each frame. `media.run`
hides that:

```nox
static app: App = undefined;
main := proc() -> i32 {
    app = ...;
    media.run(app mut&, App.step);      // App.step: proc(*mut App) -> bool, false to stop
    return 0;
};
```

On the desktop `run` calls `step` until it returns false. In a page it
returns at once and the page calls `step` at each animation frame, so the
state must outlive `main` (a `static`, or allocated).

`media.seconds()` is a clock for timing frames.

### Pictures

```nox
image := import("../media/image.nox");
bytes := try std.fs.read_file(s, a, "sprites.png"&);
pic := try image.decode(a, bytes);          // PNG, QOI or BMP, from its first bytes
defer pic mut&.drop(a);
// pic.width, pic.height, pic.pixels: *mut []image.Rgba (r, g, b, a: what GPUs call RGBA8)
pic&.to_rgb(screen, .{ .r = 0, .g = 0, .b = 0, .a = 255 });   // for Window.present
file := try image.qoi.encode(a, pic&);      // also image.png.encode, image.bmp.encode
```

### Sound files

```nox
sound := import("../media/sound.nox");
clip := try sound.decode(a, try std.fs.read_file(s, a, "step.ogg"&));    // WAV, FLAC or Ogg Vorbis, from its first bytes
defer clip mut&.drop(a);
// clip.rate, clip.channels, clip.samples: *mut []f32 (interleaved, -1 to 1)
file := try sound.wav.encode(a, clip&, .pcm16);                        // or .float32
```

Ogg Vorbis comes out as libvorbis gives it (to float rounding on the
tests), about 800 times faster than real time for stereo at 44.1 kHz
(`-O fast`). Floor 0, which encoders stopped writing in 2001, follows
the specification but no file tests it.

### Text

```nox
text := import("../media/text.nox");
bytes := try std.fs.read_file(s, a, "Go-Regular.ttf"&);   // kept as long as the font
font := text.Font.parse(bytes).ok orelse ...;               // nothing copied, nothing allocated
g := font&.glyph_index('A');                                // 0: the font has no glyph for it
outline := try font&.outline(a, g);                          // lines and curves, font units, y up
defer outline mut&.drop(a);
bitmap := try text.rasterize(a, outline&, font&.scale(16.0), 0.0);
defer bitmap mut&.drop(a);
// bitmap.pixels: coverage 0 to 255, its top left at (pen x + bitmap.left, baseline + bitmap.top)
m := text.metrics(font&, 16.0);                              // ascent, descent, line_height in pixels
w := text.width(font&, 16.0, "Hello"&);                      // advances and kerning
text.break_lines(font&, 16.0, paragraph, 300.0, proc(start: usize, end: usize) { ... });
```

A glyph atlas keeps glyphs drawn once, packed into one coverage picture,
for a GPU to sample from or a renderer to copy from:

```nox
atlas := try text.Atlas.new(a, 1024, 1024);
e := try atlas mut&.glyph(a, font&, 0, g, 16.0);   // 0: the caller's number for this font
// e.x, e.y, e.w, e.h in atlas.pixels; e.left, e.top against the pen
if atlas.changed { upload(atlas.pixels); atlas.changed = false }
```

Fonts with TrueType outlines (.ttf) and with CFF outlines (.otf, Type 2
charstrings: subroutines, CID-keyed fonts) are read; CFF2 (variable fonts)
and font collections (.ttc) aren't yet. Kerning comes from the kern table
or from GPOS pair adjustments (its 'kern' feature). A damaged font gives an
error or draws wrong, never reads outside its bytes (fuzzed in `-O safe`).

Drawing is exact-area anti-aliasing (font-rs's method), with no hinting.
Layout is one glyph per character: no shaping yet (ligatures, Arabic,
Indic scripts).

## In a page

```sh
nox build --target wasm32-freestanding -O fast examples/hello.nox -o examples/web/hello.wasm
```

Serve `examples/web/index.html` with `js/media.js`, `js/media-sound.js`
and the compiler's `lib/js/nox.js` beside it:

```js
import { load } from "./nox.js";
import { Media } from "./media.js";
const media = new Media(document.getElementById("app"));
const program = await load(fetch("hello.wasm"), media.imports());
await media.start(program);
```

## Testers

Programs that try each part of the library, made to look like finished
apps rather than logs. Each is a window of its own, the same on Linux,
Windows and in a page:

| Program | What it shows |
|---|---|
| `testers/gamepad.nox` | The controller drawn on screen, lighting up as it's used: buttons, the d-pad, both sticks with their recent path, how far each trigger is pulled. It rumbles each motor alone or both, and labels the face buttons Xbox, PlayStation or Nintendo style. |
| `testers/keyboard.nox` | A whole keyboard, ANSI or ISO (it switches itself when the key beside left Shift is pressed). Keys light up while held and stay marked once tested. Once a key has typed something, its cap shows what it types on your layout. Below: the text typed, and the last key with its modifiers. |
| `testers/mouse.nox` | A play area where the pointer leaves a trail and clicks ripple out in each button's colour. A mouse drawn beside it lights its buttons and turns its wheel. Also: click counts, the pointer's speed, and capture (moves as distances, shown by a cursor of its own). |
| `testers/sound.nox` | Each speaker alone or both, and a tone generator (sine, square, saw, triangle, noise). A two-octave piano played with the mouse or the keys A to ' (W, E, T... for the black keys). A live scope and a level for each channel. |
| `testers/window.nox` | The size in pixels and in normal pixels, the scale, focus, fullscreen, the title, the clipboard, and what happened lately. Marks sit on the corners of the drawn area, and a patch of single-pixel lines shows whether pixels arrive sharp. |

```sh
nox run testers/gamepad.nox
nox run testers/keyboard.nox -- 30 keyboard.png demo    # 30 frames with made-up input, the last kept as a picture
```

The testers use [ui](https://github.com/Neperion/ui) for their panels, buttons and
sliders: it sits next to this library (`../ui`), as in the
repositories' folder. `testers/kit/` holds what they share. `shell.nox`
runs the window, the UI and the frames. A frame redraws only what moves
over a base kept from the last change, so the testers run at 60 frames a
second on the processor. `canvas.nox` draws shapes from their distance
functions (smooth edges, shadows and glows) and text at any size. In a
page, `testers/web/index.html` shows one tester per tab
(`nox build --target wasm32-freestanding -O fast testers/NAME.nox -o
testers/web/NAME.wasm`). `testers/web/check.mjs` plays each one in
headless Chrome and keeps a picture of it.

## Layout

- `media.nox`: what programs import; picks the backend for the target.
- `platform/types.nox`: `Key`, `Button`, `Mods`, `Event`, options, `WindowHandle`, `MediaError`.
- `platform/keymap.nox`: each system's key numbers to `Key`; X keysyms to characters.
- `platform/x11.nox`, `platform/alsa.nox`, `platform/clock.nox`, `platform/evdev.nox`: Linux.
- `platform/win32.nox`, `platform/wasapi.nox`, `platform/xinput.nox`: Windows.
- `platform/pads.nox`: gamepads as every backend keeps them (events while focused).
- `platform/web.nox` + `js/media.js` + `js/media-sound.js`: a page.
- `image.nox`, `image/`: media.image (`types.nox`, `png.nox`, `qoi.nox`, `bmp.nox`).
- `sound.nox`, `sound/`: media.sound (`types.nox`, `wav.nox`, `flac.nox`, `ogg.nox`, `vorbis.nox`).
- `text.nox`, `text/`: media.text (`types.nox`, `truetype.nox`, `cff.nox`, `raster.nox`, `atlas.nox`, `layout.nox`).
- `examples/hello.nox`: a window, its events printed, a tone following the mouse,
  Ctrl+C / Ctrl+V, a gamepad's south button rumbles it.
- `examples/clipboard.nox`: copy and paste from the command line.
- `testers/`: the testers (above); `testers/kit/` what they share, `testers/web/` their page.
- `tests/image_test.nox`: every format against pictures written by Pillow and
  ImageMagick (`tests/make_images.py` makes them; `--check` reads back what the
  test wrote).
- `tests/sound_test.nox`: WAV and FLAC files written by ffmpeg (`tests/sounds/`)
  against the samples Python's `wave` module reads (the `.f32` files), Ogg
  Vorbis files (libvorbis at q0 and q4, 5.1, and ffmpeg's own encoder)
  against libvorbis's output (the `.s16` files), and a WAV round trip.
- `tests/text_test.nox`: the Go fonts and Inter's Latin letters (`tests/fonts/`, their
  licences beside them) against what fontTools reads (`tests/make_text_refs.py`):
  glyphs, advances, bounds, the exact area of each glyph against the area drawn,
  GPOS kerning; the kern table and composite glyphs with DejaVu Sans, and the
  whole of Inter, when the system has them.
- `tests/pads_test.nox`: gamepad state and evdev's codes, from made-up input.
- `tests/page-test.mjs`: plays `examples/web` in headless Chrome (picture, events, sound,
  clipboard, scale, a made-up gamepad).

## Testing without a screen

Tests: `nox run tests/image_test.nox`, `nox run tests/sound_test.nox`,
`nox run tests/text_test.nox`, `nox run tests/pads_test.nox` (from the
repository's root).

Linux: `Xvfb :7 &`, `DISPLAY=:7 nox run examples/hello.nox -- 100`, input
with `xdotool`, the clipboard against `xclip` (`nox run
examples/clipboard.nox -- both "text"`, `-- copy "text" 5` then `xclip -o
-selection clipboard`). Sound without a device: an `~/.asoundrc` sending ALSA's
default device to a file:

```
pcm.!default { type file slave.pcm "null" file "/tmp/out.raw" format "raw" }
```

## Licence

MIT, as Nox.
