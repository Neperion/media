# media

A window, its keyboard, mouse and gamepads, and sound, for Nox programs: on Linux
(Wayland, X11 or the bare screen), Windows and macOS, and in a page. Written in Nox down to each
system's own interfaces, with no SDL or other C library in between.

**[Try it in your browser](https://neperion.github.io/media/)**: test your
controller, keyboard, mouse, touch screen, microphone or camera, with the
programs in `testers/`. The [tutorials](https://neperion.github.io/media/tutorials/)
make a small game step by step, and the
[reference](https://neperion.github.io/media/reference/) has every public name.

| Where | Window, input | Sound | State |
|---|---|---|---|
| Linux, Wayland | wayland-client (xdg-shell and the usual extensions), keymaps read by media itself; gamepads and joysticks through evdev | ALSA (to PipeWire or PulseAudio) | works (tried on Weston) |
| Linux, BSD (X11) | xcb; gamepads and joysticks through evdev (Linux) | ALSA (to PipeWire or PulseAudio) | works |
| Page (`--target wasm32-freestanding`) | a canvas, DOM events (`js/media.js`), the Gamepad API | AudioWorklet (`js/media-sound.js`) | works |
| Windows | Win32 (raw input for captured mice), Windows.Gaming.Input (XInput without it), HID, DirectInput force feedback | WASAPI | works (cross-built with MinGW, tried on Windows) |
| Linux, no desktop (a console, a kiosk) | the screen through KMS (DRM dumb buffers), keyboards and mice through evdev | ALSA | works on a pretend card (`tests/fake_drm.c`), not tried on a real one |
| macOS | AppKit, GameController and AVFoundation through the Objective-C runtime | Core Audio (AudioQueue) | works (tried on an Apple silicon Mac; Intel Macs: compiled and linked only) |

On macOS nothing is linked but the system's libc: the frameworks are
opened while the program starts (`dlopen`) and their Objective-C classes
reached through `objc_msgSend` (`platform/objc.nox`).

The system libraries it calls (libwayland-client, libxcb, libasound) are declared in Nox
(`extern "xcb"`), so building reads no C headers and needs no `--cflag`
or `-l` (the linker still wants the libraries' plain names, see below).

Siblings, each usable without the rest:

| Library | What | State |
|---|---|---|
| `image.nox` (media.image) | pictures: PNG, JPEG, GIF, WebP, QOI, BMP, TGA, ICO/CUR and Radiance HDR read, all but GIF and WebP written, resized; the image part of [codec](https://github.com/Neperion/codec) | works |
| `sound.nox` (media.sound) | sound files: WAV, FLAC, Ogg Vorbis, Ogg Opus, MP3 and MP2 read, WAV written; the sound part of codec, and the mixer that plays them | works |
| `text.nox` (media.text) | TrueType and OpenType fonts (TrueType, CFF or CFF2 outlines, collections, variable fonts): glyphs, advances, kerning (kern table or GPOS), outlines (composite glyphs, subroutines), anti-aliased drawing, a glyph atlas, line widths and breaking; colour glyphs (CBDT, sbix, COLR) and a colour atlas; the system's fallback fonts found by name; shaping (GSUB, GPOS, Indic syllables) and bidi order | works |

`media.nox` gives them too, as `media.image`, `media.sound` and
`media.text`; a program that wants only one of them imports its file
alone. Either way a build holds only what the program uses.

## Getting started

You need [Nox](https://github.com/Neperion/nox) (its README says how to
install it or build it from source) and a C compiler. On Linux, windows
need the plain library names of three libraries, and no headers: Debian and
Ubuntu, `sudo apt install libwayland-dev libxcb1-dev libasound2-dev`;
Fedora, `libwayland-devel libxcb-devel alsa-lib-devel`. In your program's
folder:

```sh
nox fetch --save media https://github.com/Neperion/media/archive/COMMIT.tar.gz
```

COMMIT is the newest one of
[media's page](https://github.com/Neperion/media/commits/main). This
downloads it, with [codec](https://github.com/Neperion/codec) that it uses
for pictures and sound files, and writes it into the program's `build.nox`.
Then, in `follow.nox`:

```nox
std := import("std.nox");
using std.prelude;
media := import("media");

SIDE := 40.0;

// A square that follows the pointer.
main := proc() -> Result(media.MediaError) {
    win := try media.Window.open(.{ .title = "Follow me"&, .size = [640, 360] });
    defer win mut&.close();
    static pixels: [1920 * 1080]u32 = undefined;
    x: f32 = 320.0;
    y: f32 = 180.0;
    events: [64]media.Event = undefined;
    while true {
        // draw: 0xRRGGBB, rows from the top
        w := std.math.min(win&.size()[0], 1920);
        h := std.math.min(win&.size()[1], 1080);
        for row: in 0..h {
            for column: in 0..w {
                inside := std.math.abs(f32.from(column) - x) < SIDE and std.math.abs(f32.from(row) - y) < SIDE;
                pixels[usize.from(row * w + column)] = 0xffb454 if inside else 0x1b1f2a;
            }
        }
        win mut&.present(pixels&[0..usize.from(w * h)], w, h);

        // sleep until something happens
        for e: in win mut&.wait(events mut&[..]) {
            switch e* {
                .quit do { return .ok }
                .key => k: do {
                    if k.down and k.key == .escape { return .ok }
                }
                .motion => m: do {
                    x = m.x;
                    y = m.y;
                }
                else { }
            }
        }
    }
};
```

`nox run follow.nox` opens the window. `nox build follow.nox --target
x86_64-windows` makes a Windows program of it, on any system. The
[tutorials](https://neperion.github.io/media/tutorials/) go on from here,
and `examples/hello.nox` has sound, the clipboard and a gamepad in one
small program. [Everyday tasks](https://github.com/Neperion/media/blob/main/docs/everyday.md) has a whole program for
each thing programs with a window do: a game's loop, typing, copy and
paste, opening files, pictures with a caption, sounds, a camera.

## Use

`media := import("media")` has all of it: `media.image`, `media.sound` and
`media.text` too. A build holds only what the program uses. To work on
media itself, name a clone in the program's `build.nox` instead: `.media =
.{ .path = "../media" }`. A program that imports `../media/media.nox` by its
path needs codec fetched first: `nox fetch`, once, in media's folder.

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

- A press's `b.clicks` is 2 for a double click and 3 for a triple, as the
  system counts them: Windows' double-click time and box; X11 has no such
  setting, so 400 ms and 5 pixels (GTK's); a page, 500 ms and 4 CSS
  pixels unless the browser gives a count.
- `Event` is a tagged union, so a `switch` handles every kind or says
  `else`.
- `Key` names a key by where it is on the keyboard (USB HID usages, as
  SDL's scancodes and the browser's `KeyboardEvent.code`): `.w` is the key
  above `.s` on every layout. It is a `union.open(u16)`: keys without a
  name still arrive as their number. What a key types comes as `.text`
  events (a `char` each) after it.
- `poll` fills the array given and returns the part it filled; what didn't
  fit waits for the next call. While a program doesn't look, moves of the
  same pointer, finger, pen or stick are added up once many wait, so no
  press or release is lost. `wait` is `poll` that waits for at least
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
- `win mut&.set_cursor(.text)` sets how the pointer looks over the
  window: `media.Cursor` names the system's shapes (`.arrow`, `.text`,
  `.hand`, `.wait`, `.progress`, `.crosshair`, `.move`, the four
  `.resize_*`, `.forbidden`) and `.hidden`. On X11 they come from the
  desktop's cursor theme (Xcursor files, animated ones too, at the
  screen's scale or `Xcursor.size`), read by media itself and made into
  cursors through RENDER with no extra library; X's old cursor font when
  no theme has the shape. Windows: its own cursors; a page: CSS cursors.
- `win mut&.warp(x, y)` moves the pointer in the window (false in a page,
  which can't).
- Input methods (Chinese, Japanese, Korean...: keys compose a word, a
  list offers what it may be): while a text field has the keyboard, tell
  the window where its caret is, `win mut&.text_input(.{ .area = [x, y,
  w, h] })`, and the list shows beside it; `text_input(null)` when none
  has (the input method is off then, so keys go straight to a game). What
  is chosen comes as `.text`. With `.inline = true` the program draws the
  text being composed itself: a `.composition` event says it changed,
  `win&.composition()` gives it (`.text`, `.caret`). Windows: IMM32. A
  page: a hidden text field at the caret takes the keys while one is set
  (a canvas gets no input method). macOS: AppKit's NSTextInputClient; the
  list of choices is the system's, and the text being composed is always
  the program's to draw, `inline` or not. A dead key (Option-E, then E)
  works without a text field. Linux: IBus, spoken to over D-Bus by
  media itself (Fcitx 5 answers too, through its IBus front end); without
  one, text comes from the keys and the layout.
- `win&.fullscreen(true)`, `win&.set_title(t)`.
- The window on the desktop: options `.position` (the drawable area's
  top left), `.min_size`, `.max_size`, `.borderless`, `.on_top`; and
  `win&.position()`, `move_to(x, y)`, `resize(w, h)`,
  `set_size_limits(min, max)`, `minimize()`, `maximize()`, `restore()`,
  `set_borderless(on)`, `set_on_top(on)`, `set_icon(pixels, w, h)`
  (0xAARRGGBB), `flash()` (asks for attention while it hasn't the
  focus), `keep_awake(on)` (no screen saver or sleep). Events: `.moved`,
  `.minimized`, `.maximized`, `.restored`, `.pointer_inside`. X11 asks the
  window manager (EWMH states, Motif hints, static gravity so a position
  is the drawable area's) and suspends the screen saver through
  MIT-SCREEN-SAVER; a page has only the icon (the tab's), `keep_awake`
  (the Screen Wake Lock API) and `.pointer_inside`.
- `win mut&.screens(list mut&[0..])` fills a `[N]media.Screen` with the
  screens there are: their place and size on the desktop (`bounds`), the
  part without task bars (`usable`), `scale`, `refresh` (Hz, 0 when not
  known), `primary` and `name()`. X11: RandR 1.5's monitors (requests sent
  by media itself), refresh rates from their modes, `_NET_WORKAREA`;
  Windows: each monitor, its dpi and display mode; a page: the screen it
  is on.
- `win&.handle()` is a `std.WindowHandle` (also named `media.WindowHandle`):
  xcb, Xlib, Wayland, Win32, a Metal layer, or a page's canvas, what a GPU
  library needs to draw in the window. gpu takes it as is.
- `win mut&.present(pixels, width, height)` shows a picture made on the
  processor (`0xRRGGBB` a pixel, rows from the top), for programs without
  a GPU. It fills the window: one of another size is stretched, so a game
  can draw 320 x 180 pixels for any window.
- `win&.wake()`, from any thread, makes a waiting `wait` return with
  `.woken` (a worker that finished, a message for the loop); wakes before
  the next look may come as one. Linux: an eventfd in the wait's poll set;
  Windows: a message posted to the window; a page: the next `poll` has it.
- `win mut&.watch_fd(fd, true)` (Linux) adds the program's own file (a
  socket, a pipe) to what a wait watches: `.fd_ready` with it when it can
  be read. Read it before the next wait, or it says so again;
  `watch_fd(fd, false)` stops (a file closed while watched is dropped). At
  most 8; false when full, and always false on Windows and in a page.

### Several windows, dialogs and popups

```nox
dialog := try main mut&.open_window(.{ .title = "Save changes?"&, .size = [320, 160],
    .kind = .dialog, .modal = true });
menu := try main mut&.open_window(.{ .title = "Menu"&, .size = [180, 112],
    .kind = .popup_menu, .position = [x, y] });     // from main's drawable area
...
for e: in menu mut&.poll(events mut&[..]) {
    switch e* {
        .dismissed do { menu mut&.close() }         // a press away from it
        else { }
    }
}
```

- `win mut&.open_window(options)` opens another window on the same
  connection as `win`; each one has its own events (`poll`, `wait`),
  picture (`present`) and calls. A `wait` on one of them returns when any
  of them has an event, so a program waits on one and polls the others.
- `WindowOptions.kind`: `.normal` (its own taskbar button), `.dialog`
  (over `win`, without a taskbar button; centred over it when no
  `position` is given), `.popup_menu` (no frame; takes the keyboard and
  the pointer until it closes) or `.tooltip` (no frame, never the focus,
  the pointer goes through it). The `position` of a window other than a
  normal one is from `win`'s drawable area's top left, in pixels.
- `modal: true` on a dialog: `win` gets no keys, buttons or pointer moves
  while it is open, and a press on `win` brings the dialog forward.
- `.dismissed`: a popup menu's end, when a press lands outside it (on
  another program, or on one of the program's own windows, which gets
  the press too) or the program loses the focus. The program closes it.
- What isn't a window's own goes to the first one: pads and joysticks,
  sound devices, the system's events (look, power, screens), drops, the
  input method and the portal's answers. Close the other windows before
  the first; its close closes those still open on Wayland and X11.
- X11: one connection, events routed by window; popups are
  override-redirect windows with `_NET_WM_WINDOW_TYPE_POPUP_MENU` or
  `_TOOLTIP` (menus grab the pointer and keyboard), dialogs are transient
  for their opener with `_NET_WM_STATE_MODAL`. Windows: owned windows
  (popups `WS_POPUP` with `WS_EX_NOACTIVATE`; a modal dialog disables its
  owner, as `DialogBox` does). Wayland: `xdg_popup` (menus grab the seat;
  the compositor places popups and may slide or flip them to stay on the
  screen), dialogs are toplevels with their opener as parent and
  xdg-dialog-v1's modal where offered (no positions: the compositor
  places them). A page: canvases floating over the page above their
  opener (a modal dialog covers its opener with a sheet that takes the
  presses).

### Touch screens and pens

```nox
switch e {
    .finger => f: do { paint(f.id, f.x, f.y) }          // .down, .moved, .up, .cancelled
    .pen => p: do {
        if p.phase == .down or (p.phase == .moved and p.pressure > 0.0) {
            stroke(p.x, p.y, p.pressure, p.tilt, p.eraser);
        }
    }
    .button => b: do { if b.source == .mouse { click(b.x, b.y) } }
    else { }
}
```

- `.finger`: a finger on a touch screen (`id` its own from down to up,
  `x`, `y` in pixels of the drawable area, `pressure` 0 to 1 where the
  screen tells, else 1). `.cancelled`: the system took the touch (a
  gesture).
- `.pen`: a pen near the window (`.near`, `.away`), its tip (`.down`,
  `.up`), its moves while near, its barrel buttons (`.button`), with
  `pressure` (0 to 1), `tilt` (degrees toward x and y), `twist` (degrees),
  `eraser` (its other end) and `id` (which pen).
- The first finger down and the pen also act as the mouse (the left
  button; a pen's first barrel button is the right one), so programs made
  for a mouse work by touch. `MouseMove.source` and `MouseButton.source`
  (`.mouse`, `.finger`, `.pen`) say which: a program that takes fingers
  and pens itself leaves the others out.
- X11: XInput 2.2, spoken by media itself (`platform/xi2.nox`): touches on
  the window, pens are pointer devices with an "Abs Pressure" valuator
  (tilt from "Abs Tilt X/Y"; an eraser by its device's name); XInput 2 has
  no proximity, so a pen is near from its first event to the pointer
  leaving the window, there's no twist, and its mouse events are marked
  `.mouse`. Wayland: `wl_touch` (no pressure) and tablet-v2 (every
  tool's axes, the eraser as its own tool type). Windows: `WM_POINTER`
  (Windows 8), the mouse's messages Windows makes of them marked by their
  extra info. A page: Pointer Events' touch and pen pointers. macOS:
  pens (tablet events and the mouse events a pen makes: pressure, tilt,
  rotation, the eraser by its device type); Macs have no touch screens.
  With no desktop (KMS): evdev's multi-touch screens (their slots) and
  pen tablets and screens (tilt in degrees, as their drivers give it).

### The desktop: its look, power, languages and more

```nox
look := win mut&.appearance();          // and `.appearance` events from now on
theme := dark_theme if look.dark else light_theme;
if look.accent? => rgb: { theme.accent = rgb }
battery := media.power();               // .state, .percent, .seconds
langs: [8]media.Language = undefined;
for l: in media.languages(langs mut&[0..]) { println(f"{l.tag()#s}") }    // "de-DE", "en"
```

- `win mut&.appearance()`: whether the desktop is dark (`known` false when
  it doesn't say), its accent colour (`?u32`, 0xRRGGBB), high contrast,
  `reduce_motion` (the person asked for less movement) and `text_scale`
  (their text size on top of the screen's scale, 1 by default). The
  first call starts following it: `.appearance` events say when the
  person changes it. Linux: the desktop portal's Settings
  (`org.freedesktop.appearance`, which GNOME, KDE and others fill, with
  `reduced-motion` in newer portals; GNOME's `text-scaling-factor` and
  `enable-animations` where the portal shows `org.gnome.desktop.interface`),
  read over media's own D-Bus client; Windows: the registry's
  AppsUseLightTheme, DWM's accent colour, SPI_GETHIGHCONTRAST,
  SPI_GETCLIENTAREAANIMATION, the Accessibility key's TextScaleFactor,
  and the title bar follows dark mode; a page: `prefers-color-scheme`,
  `prefers-contrast`, `forced-colors`, `prefers-reduced-motion`, the
  browser's font size (over 16 px) and CSS's AccentColor.
- `media.power()`: no battery, on battery, charging or charged, the
  percent left and the seconds left on battery. Linux:
  `/sys/class/power_supply` (a mouse's battery doesn't count); Windows:
  GetSystemPowerStatus; a page: the Battery Status API (Chrome, Edge).
- `media.languages(out)`: the languages the person reads, most wanted
  first, as BCP 47 tags. Linux: `LANGUAGE`, then the locale (`LC_ALL`,
  `LC_MESSAGES`, `LANG`); Windows: GetUserPreferredUILanguages; a page:
  `navigator.languages`.
- Keys as the person sees them: `win&.key_char(.w, false)` is what the key
  types on their layout (`'z'` on AZERTY; dead keys give their accent), and
  `win&.key_name(key, buf mut&)` a name to show ("Z", "Ö", "Left Shift",
  "Keypad Enter"), for "Press Z to jump" and key binding screens. X11: the
  server's keymap; Wayland: the compositor's (read by media); Windows:
  ToUnicode on the keyboard layout; a page: the Keyboard Map API (Chrome,
  Edge; English names elsewhere). `media.super_name()` is what the key
  between Ctrl and Alt is called there: "Win", "Cmd" or "Super".
- A window that draws its own title bar (`.borderless`):
  `win mut&.set_drag_areas(areas)` says which parts move the window
  (`edges` 0; a double click maximizes or restores) and which resize it
  (`media.EDGE_TOP | media.EDGE_LEFT`: a corner). The window manager does
  the moving, so it snaps and tiles as with its own frame. X11:
  _NET_WM_MOVERESIZE (a move starts once the pointer moves, as GTK does,
  so double clicks still arrive); Wayland: `xdg_toplevel.move` and
  `.resize`; Windows: WM_NCHITTEST. A page has no frame: nothing.
- `win mut&.set_aspect(16, 9)` keeps the drawable area's shape while the
  person resizes it (WM_NORMAL_HINTS, the configured size on Wayland,
  WM_SIZING); `set_aspect(0, 0)` lets go.
- `win mut&.set_opacity(0.8)`: the whole window see-through. X11:
  _NET_WM_WINDOW_OPACITY (a compositing window manager shows it); Wayland:
  the alpha-modifier protocol, else `present` blends its pictures itself;
  Windows: a layered window; a page: the canvas's CSS opacity.
- `.transparent = true` in the options: the desktop shows through where
  pixels aren't opaque. `present` then takes 0xAARRGGBB, premultiplied
  (`media.Window` on X11 gets a 32-bit visual; Wayland ARGB buffers;
  Windows a layered window filled with UpdateLayeredWindow, without a
  frame; a page an unpremultiplied canvas). GPU programs draw with
  premultiplied alpha (on Windows only `present` is see-through for now).
- `win mut&.set_progress(.{ .value = 0.4 })`: the taskbar button shows how
  far a long task is (`.busy`, `.paused`, `.failed`, `.none`). Windows:
  ITaskbarList3; Linux: Unity's LauncherEntry signal, which KDE Plasma's
  task manager, Dash to Dock and Dash to Panel show (they find the program
  by `WindowOptions.app_id`: its .desktop file's name, the program file's
  name when not given, also the Wayland app id and X11's WM_CLASS).
- `win mut&.set_cursor_picture(pixels, w, h, hot)`: a pointer of the
  program's own (0xAARRGGBB, not premultiplied); `set_cursor(shape)` goes
  back to a system one. X11: RENDER cursors; Wayland: a cursor surface;
  Windows: CreateIconFromResourceEx; a page: a CSS `url()` cursor.
- `media.message_box(.{ .title, .text, .kind = .warning, .buttons })`
  shows a message and waits for one of up to 3 buttons: their index, null
  when closed (`win mut&.message_box(box)` puts it over the window).
  Linux: zenity, else kdialog (both run as programs; null when neither is
  there); Windows: MessageBoxW, its buttons renamed; a page: `alert` and
  `confirm` (the browser's own buttons).
- Display modes: `win mut&.display_modes(out)` lists the resolutions and
  refresh rates of the screen the window is on, and
  `win mut&.fullscreen_mode(mode)` goes fullscreen at one of them (a game
  at a lower resolution); the screen goes back when the window leaves
  fullscreen or closes. X11: RandR SetCrtcConfig; Windows:
  ChangeDisplaySettingsEx. Wayland compositors and pages keep the screen's
  own mode: they list only it, and other modes return false.
- More events: `.screen_changed` (the window went to another screen: its
  scale or refresh may differ), `.screens_changed` (screens came, went or
  changed: ask `screens()` again; X11 RandR, Wayland outputs, Windows
  WM_DISPLAYCHANGE and work area changes, a page's screen `change`), and
  `.occluded` (the window can't be seen at all: covered or minimized on
  X11, minimized on Windows, xdg-shell's `suspended` on Wayland, a hidden
  tab in a page).

### Wayland

On Linux the window is a Wayland one where a Wayland compositor is there
(`WAYLAND_DISPLAY`: GNOME, KDE, sway, Hyprland...), else an X11 one;
`MEDIA_VIDEO=x11` or `MEDIA_VIDEO=wayland` chooses (as SDL's
`SDL_VIDEO_DRIVER`), and `win&.on_wayland()` says which it is. Programs
don't change: the same calls and events, with these differences.

- The frame: the compositor's where it draws one (xdg-decoration: KDE,
  sway...), else media draws its own (GNOME, Weston): a title bar with the
  title, close / maximize / minimize, a double click maximizes, a right
  click opens the desktop's window menu, and a soft shadow round the
  window where the pointer resizes it (`platform/decor.nox`; the title in
  the system's sans serif, DejaVu, Noto, Liberation... where found).
- Wayland doesn't let programs place their windows or know where they
  are: `.position` and `move_to` do nothing, `position()` is `[0, 0]`, no
  `.moved`; nor keep them above others (`set_on_top`). `screens()` has
  each output's place, size, scale and refresh (xdg-output's logical
  ones where offered), and no usable area apart from the whole.
- The scale: fractional-scale-v1 with a viewport where the compositor
  offers them (125%, 150%...), else the whole scale of the outputs the
  window is on.
- Keys: the compositor sends its keymap (the user's layouts); media reads
  it itself (`platform/xkb.nox`, no libxkbcommon): levels, Shift, Caps
  Lock, AltGr, NumLock, second layouts. Dead keys and Compose sequences
  are left to the input method.
- Input methods: text-input-v3 (GNOME, KDE, sway with IBus or Fcitx);
  `text_input`, `.composition` as elsewhere.
- Pointer shapes: cursor-shape-v1 where offered, else the cursor theme
  drawn by media as on X11. `capture`: pointer constraints and relative
  motion. `warp`: pointer-warp-v1, false where the compositor lacks it.
- Clipboard and drops: the data device (text, and `text/uri-list` for
  files); `flash()`: xdg-activation; `keep_awake`: idle-inhibit;
  `set_icon`: xdg-toplevel-icon where offered.
- Other windows (`open_window`) share the first one's connection and
  seat: the pointer's and keyboard's events go to the window whose
  surface they are on; the clipboard is the first window's for all.
- `present` waits for the compositor's frame callback (what a GPU's
  swap interval of 1 does), a twentieth of a second at most.

### No desktop: the screen itself

On Linux with no X server and no Wayland compositor (a text console, a
kiosk, a small board), the window is the whole screen: media takes the
graphics card (`/dev/dri/card0`, KMS) in the mode the screen prefers,
draws what `present` gives (stretched to the mode when the sizes differ)
and its own pointer, and gives the console back when the window closes.
`MEDIA_VIDEO=kms` chooses it even with a desktop there (from another
console). The user needs to be in the `video` and `input` groups (or
root), and no other program can hold the card.

- Keys and mice: every keyboard and mouse under `/dev/input` (looked for
  again every two seconds), `.text` from a US layout; Ctrl+C and SIGTERM
  come as `.quit`. Touch screens and pens too (below). Gamepads and
  joysticks as on X11 and Wayland.
- `display_modes` are the screen's modes; `fullscreen_mode` switches
  (`.resized` follows). Moving, titles, icons, other windows
  (`open_window` fails), the tray and dialogs have no meaning here.
- `handle()` has no surface for a GPU (`gpu` draws on a desktop only).
- Not yet: other layouts than US, switching consoles (Ctrl+Alt+F2),
  several screens (the first connected one is used).

### macOS

The same calls on a Mac, through AppKit: windows (dialogs as child
windows, menus and tooltips above the rest), keys by place (the key codes
in `platform/mackeys.nox`), the trackpad's precise scrolling, pointer
shapes, capture, screens and their modes, the pasteboard, open and save
panels, links, light and dark, power, languages, message boxes, the
status bar's icon, notifications, the dock's progress, keeping awake;
gamepads through GameController (lights and player numbers too), sound
through AudioQueue (devices by name), cameras through AVFoundation;
`handle()` gives a CAMetalLayer for `gpu`.

- A held letter offers its accents (é è ê) while a text field has the
  keyboard (`text_input`), as in other Mac programs: the one chosen comes
  as a Backspace key, then `.text`. Anywhere else held keys repeat.
- The dock's progress is a bar over the program's icon.
- Notifications: macOS asks the person the first time a program shows
  one, and shows its banners once they allow it; a program needs a bundle.
- Not yet: rumble, raw joysticks and force feedback.
- Run on a Mac (Apple silicon, macOS 26): the tests that aren't for Linux
  only, the hello and windows examples, and the testers, with its camera
  and microphone. Not tried there yet: controllers, pens, an
  input method for Japanese or Chinese. For `x86_64-macos`
  everything is only compiled against Apple's headers and linked.

### Files: drops, dialogs, links

```nox
switch e {
    .drag_over => at: do { highlight(at) }        // files or text held over the window
    .drag_left do { highlight_off() }
    .drop => at: do {
        files := win mut&.files();                  // .paths (UTF-8 bytes each), .text
        for i: in 0..files.paths.len {
            bytes := try win mut&.read_file(i, a);  // the file's contents, a page's too
            defer a.free(bytes);
        }
    }
    .chosen => picked: do { if picked { open_all(win mut&.files()) } }
    else { }
}
try win mut&.choose_file(.{ .title = "Open a picture"&, .filters = filters&[..] });  // answered by `.chosen`
try win mut&.open_link("https://neperion.github.io/noxlang/"&);                     // in the browser
```

- A drop brings files (their paths) or text, whichever the other program
  offers, files first; `.drop` comes once they are there, with where the
  pointer was. Linux: XDND (the version every X11 desktop speaks), files
  from `text/uri-list` (only `file://` ones on this machine; other links
  come as text). Windows: OLE's drop target (`IDropTarget`), or
  `WM_DROPFILES` when the thread already chose COM's multithreaded mode.
  A page: dropped files are read into memory before `.drop`, and `paths`
  holds their names only.
- `choose_file(FileDialog{...})`: open one or more files, a folder, or a
  place to save (`.save`, `.name` offered), with `FileFilter`s
  (`.{ .name = "Pictures"&, .patterns = "*.png;*.jpg"& }`). The answer is
  the `.chosen` event (`true` with `files()` filled, `false` when
  cancelled); the program keeps running meanwhile. A second call while the
  window has one open is an error. Linux: the
  desktop portal (`org.freedesktop.portal.FileChooser`, over D-Bus by
  media itself: GNOME, KDE and others, Flatpak too), else `zenity`, else
  `kdialog`. Windows: `IFileOpenDialog` / `IFileSaveDialog`. macOS:
  `NSOpenPanel` / `NSSavePanel`, as a sheet over the window. A page: the
  browser's file picker, opening only (no `.save`, no `.folder`), and only
  shortly after a click or a key.
- `open_link(url)`: Linux: the portal's `OpenURI`, else `xdg-open`.
  Windows: `ShellExecuteW`. A page: a new tab (browsers allow it only
  shortly after a click or a key).

### The clipboard

```nox
try win mut&.set_clipboard("copied"&);       // UTF-8 text
pasted := try win mut&.clipboard(a);         // ?*mut []u8, allocated with a
if pasted? => text: {
    defer a.free(text);
    field.insert(text);
}
```

- Text is UTF-8, lines ending in `\n` (Windows' `\r\n` is turned into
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

Beyond text: the same thing in several forms, each a MIME type and its
bytes. The pasting program takes the form it likes best.

```nox
items := [
    media.ClipItem{ .kind = media.TEXT_KIND, .bytes = "A gradient"& },
    media.ClipItem{ .kind = "text/html"&, .bytes = "<b>A gradient</b>"& },
    media.ClipItem{ .kind = "image/png"&, .bytes = png },
];
try win mut&.set_clipboard_items(items&[..]);

kinds := media.ClipKinds{ };
for i: in 0..win mut&.clipboard_kinds(kinds mut&) { println(kinds&.name(i)) }
got := try win mut&.clipboard_data(a, "image/png"&);    // null: no such kind there
if got? => bytes: {
    defer a.free(bytes);
    picture := try media.image.decode(a, bytes);
}
```

- `.clipboard_changed` comes when anything new is put there (by another
  program or this one): XFIXES on X11, the compositor's selection on
  Wayland (also said again when the window gets the keyboard back),
  `WM_CLIPBOARDUPDATE` on Windows, a paste or a copy in a page.
- `set_primary(text)` / `primary(a)`: the primary selection, what a
  middle click pastes on Linux (X11's PRIMARY; Wayland's
  `zwp_primary_selection`, where the compositor has it). Windows and
  pages have none: the window just keeps the text.
- X11 and Wayland carry any MIME type as it is. Windows maps them:
  plain text to `CF_UNICODETEXT`, `text/html` to "HTML Format" (its
  header added and taken off), `image/png` to "PNG", `image/bmp` to
  `CF_DIB` (a `.bmp` file's bytes without its 14-byte header; offer it
  too for programs such as Paint that read only bitmaps),
  `text/uri-list` to `CF_HDROP` (files to paste in Explorer), and other
  kinds to formats registered under their own names.
- A page writes plain text, `text/html` and `image/png` (what browsers
  take, shortly after a click or a key) and keeps every kind it was given;
  it reads what the user pastes into it, pictures included.

### Tray icons and notifications

```nox
icon := media.Picture{ .pixels = pixels&[..], .width = 32, .height = 32 };   // 0xAARRGGBB
menu := [
    media.MenuItem{ .label = "Open"&, .id = 1 },
    media.MenuItem{ .label = "Muted"&, .id = 2, .checked = muted },
    media.MenuItem{ .separator = true },
    media.MenuItem{ .label = "Recent"&, .id = 3 },
    media.MenuItem{ .label = "notes.txt"&, .id = 4, .parent = 3 },   // in Recent's submenu
    media.MenuItem{ .label = "Quit"&, .id = 9 },
];
shown := win mut&.set_tray(.{ .icon = icon, .tooltip = "My program"&, .menu = menu&[..] });
// later: .tray_clicked, .tray_menu => id; set_tray again to change it, set_tray(null) to take it away

buttons := ["Reply"&, "Later"&];
id := win mut&.notify(.{ .title = "New message"&, .text = "From Ada"&, .icon = icon, .buttons = buttons&[..] });
// later: .notification => n (n.id, n.action: .clicked, .button => i, .closed); withdraw(id) takes it away
```

- Linux: the tray icon is a StatusNotifierItem with its menu as a
  `com.canonical.dbusmenu`, spoken over the session bus by media itself
  (`platform/shell.nox`): KDE Plasma, XFCE, LXQt, Cinnamon, waybar and
  GNOME with the AppIndicator extension show it, on X11 and Wayland
  alike. `set_tray` returns false when no tray is there; a tray that
  starts later still gets the icon. Notifications go to
  `org.freedesktop.Notifications` (GNOME, KDE, XFCE, dunst, mako...),
  with the picture, urgency, how long, and the buttons.
- Windows: `Shell_NotifyIconW`; the menu opens on a right click (ticks,
  greyed items, submenus). A notification shows from the tray icon (or
  an icon added for as long as it shows): a toast on Windows 10 and 11,
  one at a time, without buttons.
- A page: no tray (`set_tray` returns false). Notifications use the
  browser's: the first asks whether the page may show them; no buttons.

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

// beyond buttons and sticks, where the pad has it (`pad.can`)
look(pad.motion.gyro, pad.motion.accel);    // radians a second, m/s² (gravity in)
if pad.touches[0].down { aim(pad.touches[0].x, pad.touches[0].y) }
show_battery(pad.battery, pad.charging);    // 0 to 1, -1 when not known
_ = win mut&.pad_light(id, 255, 64, 0);     // DualSense, DualShock 4
_ = win mut&.pad_player(id, 2);             // the player lights
_ = win mut&.trigger_effect(id, 1, .{ .weapon = .{ .start = 0.3, .end = 0.6, .strength = 0.8 } });
_ = win mut&.rumble_hd(id, 2, [160.0, 0.6, 640.0, 0.3], 0.5);   // Nintendo: Hz and strength per band
```

- Gamepads come through the window's `poll` like the rest. A `PadId`
  names one while it is plugged in (never reused); the pads there at the
  start come as `.pad_added` too.
- `PadButton` names buttons by where they are, as SDL does: `.south` is
  Xbox A, PlayStation cross, Nintendo B. Sticks go from -1 to 1 (x to the
  right, y down), triggers from 0 to 1. No dead zone is applied.
- `pad.kind` says what the pad is (`.xbox`, `.ps5`, `.switch_pro`,
  `.joycon_pair`... from its USB vendor and product, else its name), and
  `pad.label(.south)` what is written on a button ("A", "Cross", "B"),
  `pad.axis_label(.left_trigger)` a trigger's name ("LT", "L2", "ZL"),
  for a game that says which button to press.
- While the window doesn't have the focus, its buttons are up and its
  sticks at rest (as with keys); with the focus back, they are as held.
- Sony's and Nintendo's pads (DualSense and Edge, DualShock 4, Switch
  Pro Controller, Joy-Cons) are driven by media itself over HID on Linux
  and Windows (`platform/hid.nox`, drivers in `platform/hid/`), as SDL's
  HIDAPI drivers do: their motion sensors (`pad.motion`; a Joy-Con
  pair's right one in `pad.motion2`), touchpads (`pad.touches`), battery,
  light, player lights, the DualSense's adaptive triggers
  (`TriggerEffect`: resistance, weapon, vibration) and Nintendo's HD
  rumble (a frequency and a strength for each band, each side). A left
  and a right Joy-Con are one pad (`.joycon_pair`), one alone a pad of its
  own. The transport is hidraw on Linux (`platform/hidraw.nox`; it needs
  the rights to /dev/hidraw*, which Steam's udev rules give: without
  them these pads go through evdev, buttons and sticks only) and hid.dll
  on Windows (`platform/hidwin.nox`). The drivers are tested on made-up
  reports (`tests/hid_test.nox`), not yet on real pads.
- Linux: evdev, as the kernel's drivers report pads (xpad for Xbox pads,
  hid-playstation, hid-nintendo), plugged in and out through inotify on
  /dev/input; reading them needs the seat's rights (systemd gives them to
  the person logged in). Pads that need a mapping (most cheap generic
  ones) are joysticks, and gamepads once a mapping names them (below).
- Windows: Windows.Gaming.Input (`platform/wgi.nox`, Windows 10 and
  later): Xbox pads and those that act like one, as many as are plugged
  in, with their names and USB numbers, the Elite's paddles and the
  motors in the triggers; XInput (four at most) where it isn't there.
  Windows may give it nothing while none of the program's windows has
  the focus; the guide button isn't reported. PlayStation and Nintendo
  pads: HID (above).
- `win mut&.rumble_triggers(pad, left, right, seconds)`: the motors in
  an Xbox One or Series pad's triggers (`pad.can.trigger_rumble`):
  Windows.Gaming.Input on Windows, media's own Bluetooth driver on Linux,
  Chrome's `"trigger-rumble"` in a page (Chrome and Edge on Windows).
- More pads driven over HID: Xbox One, Series, Elite Series 2 and
  Adaptive pads over Bluetooth on Linux (`platform/hid/xbox.nox`: trigger
  rumble, the Elite's paddles unless a profile maps them, the Series'
  share button as `.misc`, battery), and Google's Stadia Controller
  (`platform/hid/stadia.nox`: its rumble, which the kernel's generic
  driver leaves out; capture is `.misc`).
- Page: the Gamepad API, which shows a pad only after one of its buttons
  is pressed; `rumble` uses `vibrationActuator` where the browser has it.
  No motion, touch positions, lights or trigger effects there (WebHID
  could give them, later).
- Not run on real pads yet on Linux and Windows (no input devices where
  this was written); the page and the state are tested with made-up pads
  (`tests/pads_test.nox`, `tests/page-test.mjs`).

### Joysticks: wheels, sticks, any controller

```nox
MAPPINGS := builtin.read_file("media/mappings/gamecontrollerdb.txt");   // optional
_ = win mut&.add_mappings(MAPPINGS&);       // SDL_GameControllerDB's lines for this system

for e: in win mut&.poll(events mut&[..]) {
    switch e* {
        .joystick_added => id: do { println(f"joystick {id} plugged in") }
        .joystick_button => b: do { if b.button == 0 and b.down { shift_up() } }
        .joystick_axis => a: do { if a.axis == 0 { steer(a.value) } }
        .joystick_hat => h: do { if h.value & media.HAT_UP != 0 { look_up() } }
        else { }
    }
}
for j: in win&.joysticks() {
    if j*.kind == .wheel { pedals(j.axis(1), j.axis(2)) }   // -1 to 1, as the device reports them
}
_ = win mut&.force(id, .{ .spring = .{ .strength = 0.6, .center = 0.0 } });   // a wheel pulled to the middle
_ = win mut&.force(id, .{ .constant = -0.4 });   // pushed left (-1 to 1)
_ = win mut&.force(id, .stop);
```

- Every game controller is a joystick: numbered buttons, axes from -1 to
  1 and hats (four direction bits), in the device's own order, numbered
  as SDL numbers them, so a line of SDL's mapping database means the same
  here. `j.kind` guesses what it is (`.wheel`, `.flight_stick`,
  `.throttle`, `.arcade_stick`, `.dance_pad`, `.guitar`, `.drums`,
  `.gamepad`) from its axes and its name; `j.guid` is SDL's GUID for it
  (`j.guid_text(buf&)` as hex).
- A joystick that a mapping names is a gamepad as well (`j.pad` is its
  `PadId`): `.pad_*` events come for it with buttons by place, as for any
  pad. Mappings come from `add_mappings` (the text of
  [SDL_GameControllerDB](https://github.com/mdqinc/SDL_GameControllerDB),
  whose copy is in `mappings/` with its zlib licence, or a game's own
  lines; only those for this system are taken, a later line for the same
  GUID wins) and from the `SDL_GAMECONTROLLERCONFIG` environment variable,
  read when the window opens, as SDL does. A pad the kernel reports with
  gamepad buttons gets SDL's own guess when no line names it. Pads media
  knows by itself (XInput, the HID drivers) stay as they were.
- Force feedback (`force`, `autocenter`): Linux, on what the kernel's
  driver offers (`j.can.force`: Logitech, Thrustmaster and Fanatec wheels
  through their drivers, FFB joysticks): a constant push, a spring, a
  damper, friction, a shake, each held until changed or `.stop`. Windows:
  DirectInput 8 (`platform/dinputff.nox`): the joystick is found again
  among DirectInput's force-feedback devices by its USB numbers and
  opened exclusively the first time a force is asked for; `autocenter`
  turns the wheel's own centring on or off (DirectInput has no strength
  for it) and sets the strength of every force (`gain`). The page has
  none.
- Linux: every evdev device that udev calls a joystick (sticks, wheels,
  pedals, throttles), plugged in and out like pads. Windows: HID
  joysticks, wheels and pads beyond XInput (`platform/winjoy.nox`, read
  through hid.dll, numbered as DirectInput numbers them, so Windows
  mapping lines fit); Xbox pads are Windows.Gaming.Input's. Page: every
  Gamepad API pad is a joystick too, raw; those with the standard layout
  are gamepads as well (the browser maps them).
- Not run on real wheels or sticks yet: the numbering, the mappings and
  the events are tested on made-up devices (`tests/pads_test.nox`,
  `tests/mapping_test.nox`, which also reads the whole database).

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

`.device` picks another output than the system's default, by words in
its name (any case). A DualSense plugged in by USB is also a four-channel
sound card: its speaker or headphones on channels 1 and 2, its two
haptic motors (left and right hand) on 3 and 4, so a game plays
waveforms on them and they are felt, beyond what a rumble motor can do:

```nox
motors := try media.Speakers.open(.{ .device = media.DUALSENSE_SOUND, .channels = 4 }, feel mut&, Feel.render);
```

Desktop only; a page plays on its default device. On Linux, when a sound
server runs (PipeWire or PulseAudio, both speak PulseAudio's protocol,
which media talks itself over its socket), the words pick one of the
server's devices by its description or name, and the sound goes through
the server (ALSA's `pulse` or `pipewire` plugin), so other programs keep
playing; with no server, ALSA picks the card by name. Windows: the
WASAPI endpoint. Over Bluetooth the haptics travel inside
the pad's own reports instead: not done yet. Not tried on a real
DualSense yet.

The mixer (`media.Mixer`, which is `media.sound.Mixer`, all Nox) plays
sounds in memory together: each voice with its volume, pan (constant
power), pitch (resampled from the clip's own rate), looping and pause;
stops and pauses fade in 5 ms, so nothing clicks. The program's threads
ask and the sound thread mixes: they share a ring of commands and a word
per voice, no lock the sound thread waits on.

```nox
mixer := media.Mixer.new(48000, 2);
speakers := try media.Speakers.open(.{ }, mixer mut&, media.Mixer.render);
clip := try media.sound.decode(a, bytes);      // WAV, FLAC, Ogg Vorbis, Opus, MP3
id := mixer mut&.play(clip&, .{ .volume = 0.8, .pan = -0.5 });  // null: no voice free
if id? => v: { mixer mut&.set_pitch(v, 1.5) }
```

A clip must stay where it is while a voice plays it. 64 voices.

A microphone works the same way the other way round: `capture(state,
block)` gets each block heard (interleaved, -1 to 1), on the sound thread
on the desktop and between frames in a page:

```nox
mic := try media.Microphone.open(.{ .channels = 1 }, ear mut&, Ear.heard);
defer mic mut&.close();
```

Linux: ALSA (`snd_pcm_readi`); Windows: WASAPI's capture client; a page:
`getUserMedia` and an audio worklet (the browser asks the person, and
which microphone, so `.device` is refused there).

`media.sound_devices(out mut&[..], input)` lists the speakers (or
microphones) there are, `.name()` to give `.device`, `.default` on what
null opens. Linux: the sound server's devices as the sound settings name
them (monitors left out), or with no server "Default" then each ALSA card
that has one (as `aplay -l`); Windows: the endpoints as the sound
settings name them; a page: what the browser tells, names only once the
page may use the microphone.

A window gets `.sound_devices` when speakers or microphones come or go:
ask again then. Linux: inotify on `/dev/snd`; Windows:
`WM_DEVICECHANGE` (after the program has listed them once, settled for
400 ms); a page: the browser's `devicechange`.

### Cameras

```nox
cam := try media.Camera.open(.{ .size = [1280, 720], .fps = 30 });
defer cam mut&.close();
size := cam&.size();                       // what the camera gives
n := usize.from(size[0]) * usize.from(size[1]);
if cam mut&.frame(pixels mut&[0..n]) {
    win mut&.present(pixels&[0..n], size[0], size[1]);
}
```

- `media.cameras(list mut&[0..])` fills a `[N]media.CameraInfo` with the
  cameras there are: `id` (what `CameraOptions.camera` takes), `name()`,
  `facing` (`.front`/`.back` where the system says). `.camera = null`
  opens the first.
- `frame(pixels)` copies the newest picture since the last call
  (0xFFRRGGBB, rows from the top, as `present` takes them) and says
  whether one came; call it each frame. `state()` is `.starting`, `.on`,
  `.denied` (refused: the browser's or macOS's question, Windows' camera
  privacy setting) or `.gone` (unplugged). macOS asks the person the first
  time; the pictures start once they say yes.
- The camera gives the size and rate it has nearest to those asked for.
- Linux: Video4Linux2 spoken to by media itself (ioctls on
  `/dev/video<n>`, four mapped buffers): YUYV, or Motion JPEG for sizes
  YUYV hasn't (decoded by media.image's JPEG reader, which knows the
  tables Motion JPEG leaves out). Windows: Media Foundation's source
  reader, converting to RGB32 on a thread of the library's. A page:
  `getUserMedia` (the browser asks the person first: `.starting` until
  then; names are empty before that); `size()` is `[0, 0]` until the
  camera has started.
- `examples/camera.nox` shows the first camera, mirrored.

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

A loop of the program's own (`while open { win mut&.poll(...); draw(); }`)
does as well on the desktop. Neither stops while the person holds the
window: `poll` returns while it is dragged, resized by an edge or has its
menu open, with a `.resized` for each size, on Windows and macOS too, whose
own loops would otherwise keep the program waiting until they let go
([how](docs/design.md#a-held-window-goes-on-drawing)). On macOS, don't keep
an autorelease pool of your own open across a `poll`.

`media.seconds()` is a clock for timing frames.

### Pictures

```nox
image := import("media/image.nox");
bytes := try std.fs.read_file(s, a, "sprites.png"&);
pic := try image.decode(a, bytes);          // PNG, JPEG, GIF, WebP, QOI, BMP, TGA, ICO/CUR or HDR, from its first bytes
defer pic mut&.drop(a);
// pic.width, pic.height, pic.pixels: *mut []image.Rgba (r, g, b, a: what GPUs call RGBA8)
pic&.to_rgb(screen, .{ .r = 0, .g = 0, .b = 0, .a = 255 });   // for Window.present
file := try image.qoi.encode(a, pic&);      // also image.png/bmp/tga.encode, image.ico.encode(a, sizes)
anim := try image.frames(a, bytes);         // a GIF or WebP one frame at a time, in one picture's memory
defer anim mut&.drop();
while (try anim mut&.next())? => frame: { ... }  // frame.image, whole, for frame.delay seconds; .changed is what is new in it
icon := try image.ico.decode_icon(a, bytes, 32);  // the picture nearest 32 pixels, .hot_x/.hot_y for a pointer
heights := try image.decode_as(u16, a, bytes);    // grey of 16 bits; or Rgba16, RgbaFloat (linear light), u8, [4]u8
taken := image.exif(bytes)?.taken;          // a photo's date; .place, .model, .exposure...
small := try image.png.encode(a, pic&, .{ .level = .best });  // .fast, .default, .best
photo := try image.jpeg.encode(a, pic&, .{ .quality = 75, .chroma = .full });  // else 90 and .half
wide := try image.resize(a, pic&, 160, 90);       // a new picture of exactly that size
thumb := try image.thumbnail(a, bytes, 256);      // the file as a small picture, 256 pixels at most either way
safe := try image.decode(a, bytes, .{ .max_pixels = 4_000_000 });  // .too_large for more, before memory is taken
about := try image.info(bytes);             // .width, .height, .format, .bits, .orientation: from the first bytes, nothing decoded
```

What each format reads and writes, how fast, and how a picture is resized:
[codec's README](https://github.com/Neperion/codec#pictures). `media.image`
is that library's `codec.image`: a program that names the same commit of
codec as media does has one `Image`.

### Sound files

```nox
sound := import("media/sound.nox");
bytes := try std.fs.read_file(s, a, "step.ogg"&);
clip := try sound.decode(a, bytes);         // WAV, FLAC, Ogg Vorbis, Opus or MP3, from its first bytes
defer clip mut&.drop(a);
// clip.rate, clip.channels, clip.samples: *mut []f32 (interleaved, -1 to 1)
file := try sound.wav.encode(a, clip&, .pcm16);                        // or .float32
song := try sound.open(a, bytes);                                       // or a piece at a time: a long one's memory stays small
defer song mut&.drop();
try song mut&.seek(30 * u64.from(song.rate));                          // half a minute in, exactly
n := try song mut&.read(out mut&[0..]);                                // out: [1024]f32. n frames; fewer than fit: the end
safe := try sound.decode(a, bytes, .{ .max_samples = 10 * 60 * 48_000 * 2 });   // .too_large for more than ten minutes in stereo
```

Vorbis, Opus and MP3 come out as libvorbis, libopus and minimp3 give them:
[codec's README](https://github.com/Neperion/codec#sound) says which kinds
of each.

### Text

```nox
text := import("media/text.nox");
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
title := try text.line(a, font&, 32.0, "Hello"&);            // a whole line as one bitmap: kerned, joined, both directions
defer title mut&.drop(a);
title&.draw(pixels, width, [20, 60], 0xffffff);              // into a window's pixels, or an Image's (its Rgba)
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
charstrings: subroutines, CID-keyed fonts) are read, alone or in a
collection (.ttc: `text.font_count(bytes)`, `Font.parse_index(bytes, i)`).
Kerning comes from the kern table or from GPOS pair adjustments (its
'kern' feature). A damaged font gives an error or draws wrong, never reads
outside its bytes, and never keeps the program busy for long
(`tests/fonts_fuzz.nox`, `tests/endless_test.nox`).

A variable font holds a whole family, thin to black, narrow to wide, its
glyphs moving along axes. Put it where you want it; outlines, advances,
line spacing, kerning and shaping follow:

```nox
for i: in 0..font&.axis_count() {
    axis := font&.axis(i)?;                  // .tag ('wght'), .min, .default, .max
}
font mut&.set_variations([text.Variation{ .axis = "wght"&, .value = 650.0 }, text.Variation{ .axis = "wdth"&, .value = 80.0 }]&);
_ = font mut&.use_instance(3);               // or one of its named instances ("Bold Condensed")
```

Read: fvar's axes and instances, avar's curves (version 1), gvar's glyph
variations for TrueType outlines (shared and private points, inferred
deltas, composite glyphs' components moved, the phantom points that give
advances without HVAR), CFF2 outlines and their blends, HVAR's advances,
MVAR's line spacing, GDEF's deltas for GPOS (kerning, anchors) and the
feature variations of GSUB and GPOS ('rvrn' first). Normalized as
HarfBuzz does it, rounding included; `tests/vary_test.nox` checks
against it. Not read: avar version 2, vertical metrics (VVAR), hinting
(cvar).

A family without an italic can lean its upright font instead (a faux
italic, as browsers draw one): `font.slant = 0.2` moves each outline
point right by 0.2 times its height, about 11 degrees; advances and
kerning stay. Give the leaning copy its own atlas number.

Colour glyphs (emoji) come as pictures: PNG bitmaps (CBDT, as Noto Color
Emoji has them; sbix, as Apple Color Emoji) scaled to the size asked, and
COLR layers (version 0, as Segoe UI Emoji) drawn in their palette's
colours. A `ColorAtlas` keeps them as an `Atlas` keeps coverage:

```nox
if text.has_color(font&) {
    got := try text.color_glyph(a, font&, g, 32.0, [0, 0, 0, 255]);   // the text's colour, for COLR layers that take it
    if got? => bm: { /* bm.pixels: red, green, blue, opacity, not premultiplied */ bm mut&.drop(a) }
}
colors := try text.ColorAtlas.new(a, 1024, 1024);
e := try colors mut&.glyph(a, font&, 1, g, 32.0, [0, 0, 0, 255]);  // null: no colour form, draw the outline
```

The system's fallback fonts, for what a program's font lacks (Chinese,
Japanese, Korean, emoji, Arabic, Hebrew, Indic, Thai, symbols), are found
by file name from lists of what Windows, macOS and the usual Linux
packages ship, best first; nothing but folders is read:

```nox
fonts := try text.system_fonts(s, a);          // none in a page
defer fonts mut&.drop(a);
for f: in fonts.list.elems { /* f.path, f.index (in a .ttc), f.kind */ }
want := text.font_for('中');                    // .cjk: which kind of font a character wants
```

Shaping turns text into the glyphs a font draws it with, by the font's
own rules (OpenType GSUB and GPOS): ligatures, Arabic letters joined,
marks placed on their letters, cursive joins, kerning, emoji sequences
(families, flags, skin tones, keycaps), and the Indic scripts' syllables
(Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada,
Malayalam: conjuncts, reph, vowel signs drawn before their letter or in
two parts, dotted circles on broken syllables). Mixed directions go through Unicode's bidirectional
algorithm first, as runs in the order they are drawn:

```nox
runs: List(text.BidiRun) = .{ };
try text.bidi_runs(a, line, null, runs mut&);       // null: the direction from the first strong letter
for run: in runs.elems {
    part := line[usize.from(run*.start)..usize.from(run*.end)];
    glyphs mut&.clear();
    try text.shape(a, font&, part, .{ .rtl = run*.level & 1 == 1 }, glyphs mut&);
    // each: .glyph, .cluster (its first character's byte), .advance, .x, .y in font units
}
```

`tests/shape_test.nox` checks the glyphs, clusters, advances and offsets
against HarfBuzz's for Arabic (Persian and Urdu too), Hebrew with points,
Latin, Greek and Cyrillic with marks, emoji sequences and the nine Indic
scripts (also with only the old Indic tables, and in a font with no rules
for them), and the order of 500 mixed lines against python-bidi's.
Checked by hand as well: random Indic syllables in Noto Sans, Serif and
Bold and in FreeSans and FreeSerif give HarfBuzz's glyphs exactly. Not
yet: the scripts HarfBuzz gives its Universal Shaping Engine (Sinhala,
Tibetan, Javanese and others) or its Khmer, Myanmar and Thai shapers,
placing marks when a font has no rules for them, explicit embeddings and
isolates (taken as neutrals).

Drawing is exact-area anti-aliasing (font-rs's method), with no hinting.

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

A program that is one part of a page, not all of it:

```js
const media = new Media(box, { embedded: true });
```

The window then fills `box` and takes the keyboard once clicked. The
page's title, icon and scrolling stay the page's, Tab leaves the window,
a finger moving up or down scrolls the page (set the canvas's
`touch-action` to `none` to give those to the program too), and the
program hears a controller only while the page has the focus.
`media.pause()` and `media.resume()` stop its frames and sound and take
them up again, for one that scrolled out of view. `media.stop()` ends it
and frees what it held: sound, cameras, listeners, the canvas.

### Pretend hardware

`js/media-pretend.js` plugs in devices nobody has at hand, to see what a
program does with them or to test it:

```js
import { PretendHardware } from "./media-pretend.js";
const hardware = new PretendHardware();
const media = new Media(box, { embedded: true, hardware });
// ... load and start the program, then:
const pad = hardware.plug("dualsense");
pad.press("south");
pad.stick("left", 0.7, -0.2);
pad.addEventListener("rumble", (e) => console.log(e.detail));
pad.faults.drift = [0.1, 0, 0, 0];      // a worn left stick
pad.faults.dead.add("east");            // a button that does nothing
pad.unplug();
hardware.camera = true;                 // a test card, moving
hardware.microphone = true;             // a made-up voice
await hardware.play("touch", media);    // five fingers
```

`plug` knows `xbox`, `dualsense`, `dualshock4`, `switchpro`, `joycons`
(both as one), `joycon_left`, `joycon_right`, `wheel` and `flight`. `play`
knows `gamepad`, `joystick`, `keyboard`, `mouse`, `touch`, `pen` and
`piano`. Real controllers keep working beside the pretend ones. The
program can't tell them apart, so a page that shows one should say so.
They stand for what a browser reports, not for the desktop's drivers.

## Testers

Programs that try each part of the library, made to look like finished
apps rather than logs. Each is a window of its own, the same on Linux,
Windows and in a page:

| Program | What it shows |
|---|---|
| `testers/gamepad.nox` | The controller drawn on screen, lighting up as it's used: buttons, the d-pad, both sticks with their recent path, how far each trigger is pulled. It rumbles each motor alone or both, and draws and labels it Xbox, PlayStation or Nintendo style (`pad.kind`), and shows what the pad has beyond that: motion, touchpad fingers, battery, light colour, player lights, trigger feel, HD rumble, and a wired DualSense's haptics (tap, buzz, a sweep from hand to hand). It counts the buttons that worked and names those still to press, says where each stick rests (and whether it drifts), and copies all that as a text. A Joy-Con alone is drawn sideways. |
| `testers/keyboard.nox` | A whole keyboard with the caps of your layout, ANSI or ISO. The system tells it; in a browser that doesn't, it starts from your language and corrects itself as you type, or you choose one of the 20 it knows (`testers/kit/keyboards.nox`). Keys light up while held and stay marked once tested. Below: the text typed, and the last key with its modifiers. |
| `testers/mouse.nox` | A play area where the pointer leaves a trail and clicks ripple out in each button's colour. A mouse drawn beside it lights its buttons and turns its wheel. Also: click counts (and double or triple clicks), the pointer's speed, capture (moves as distances, shown by a cursor of its own), and every pointer shape, shown while over its name. |
| `testers/sound.nox` | Each speaker alone or both, and a tone generator (sine, square, saw, triangle, noise). A two-octave piano played with the mouse or the keys A to ' (W, E, T... for the black keys). A live scope and a level for each channel. The mixer playing three sounds made at start (kick, chime, hat) where the pan slider says, the microphone's wave and level, and the sound devices there are. |
| `testers/files.nox` | Files or text dragged onto it (a highlight and a dot while held over, a ring where they land), Open files, Open a folder and Save as through the system's dialogs, a button opening the Nox website in the browser, the files listed, and the first picture among them shown (a GIF animated) or the text. |
| `testers/joystick.nox` | Every controller plugged in, raw: its axes as bars from the middle, its hats as compasses, its buttons as numbered lights that flash when pressed; what kind it is, its vendor, product and GUID, and whether a mapping makes it a gamepad (the testers carry SDL_GameControllerDB). A wheel with force feedback gets a spring, pulls left and right, a shake and Stop. |
| `testers/touch.nox` | Fingers as rings with their trails, and the squares of the screen they reached: one that stays dark didn't feel them. The most fingers at once, and a pen's pressure, tilt, twist and eraser. |
| `testers/camera.nox` | The camera's picture, its real size and pictures a second, at 480p, 720p or 1080p, mirrored or not. Off until it's turned on. |
| `testers/window.nox` | The size in pixels and in normal pixels, the scale, focus, fullscreen, the title, the clipboard, minimize/maximize/restore, borderless, on top, keep awake, asking for attention, its own icon, the screens, the desktop's look, power and languages, see-through, taskbar progress, a message box, a pointer picture, a tray icon with a menu, notifications, a picture, HTML and text on the clipboard and the kinds it holds, and what happened lately (moves, the pointer coming and going, screen changes, being hidden, the look changing). Marks sit on the corners of the drawn area, and a patch of single-pixel lines shows whether pixels arrive sharp. Colours fills the screen with one plain colour after another, to find dead pixels. |

```sh
nox run testers/gamepad.nox
nox run testers/keyboard.nox -- 30 keyboard.png demo    # 30 frames with made-up input, the last kept as a picture
```

The testers use [ui](https://github.com/Neperion/ui) for their panels, buttons and
sliders: it sits next to this library (`../ui`), as in the
repositories' folder. ui's `build.nox` names a published media of its own;
point it at this one, so that both are the same media (otherwise the build
stops at "cannot convert '*mut Window' to '*mut Window'"):

```
.media = .{ .path = "../media" },       // in ../ui/build.nox, for its .media entry
```

`testers/kit/` holds what they share. `shell.nox`
runs the window, the UI and the frames. A frame redraws only what moves
over a base kept from the last change, so the testers run at 60 frames a
second on the processor. `canvas.nox` draws shapes from their distance
functions (smooth edges, shadows and glows) and text at any size. In a
page, `testers/web/index.html` shows one tester per tab
(`nox build --target wasm32-freestanding -O fast testers/NAME.nox -o
testers/web/NAME.wasm`). `testers/web/check.mjs` plays each one in
headless Chrome and keeps a picture of it.

## Layout

- `docs/design.md`: why it is the way it is, and what other libraries' mistakes taught.
- `media.nox`: what programs import; picks the backend for the target.
- `platform/types.nox`: `Key`, `Button`, `Mods`, `Event`, options, `WindowHandle`, `MediaError`.
- `platform/keymap.nox`: each system's key numbers to `Key`; X keysyms to characters.
- `platform/linux.nox`: Wayland or X11, chosen when the window opens.
- `platform/wayland.nox`, `platform/wayland/` (the protocols' XML and `protocol.nox`, their tables, made by `tools/wayland_protocols.nox`), `platform/xkb.nox` (keymaps), `platform/keysyms.nox` (keysym names, made by `tools/keysym_names.nox` from xkbcommon's header), `platform/decor.nox` (the frame media draws): Wayland.
- `platform/x11.nox`, `platform/xcursor.nox`, `platform/ibus.nox` + `platform/dbus.nox` (input methods), `platform/alsa.nox`, `platform/clock.nox`, `platform/evdev.nox`, `platform/waker.nox` (`wake`, `watch_fd`), `platform/v4l2.nox` (cameras; `platform/frames.nox` turns their pictures into pixels): Linux.
- `platform/portal.nox`: the desktop portal's file dialogs and links (over `platform/dbus.nox`); `platform/shell.nox`: notifications and the tray icon over the same bus.
- `platform/kms.nox`: the screen with no desktop (Linux).
- `platform/objc.nox` (the Objective-C runtime and the frameworks), `platform/cocoa.nox`, `platform/mackeys.nox`, `platform/coreaudio.nox`, `platform/avcamera.nox` (cameras): macOS.
- `platform/utf16.nox`: Windows's and macOS's text as characters and UTF-8.
- `platform/aside.nox` (`asidewin.nox`, `asidemac.nox`): work on a stack of its own, for the loops that Windows and macOS run while a window is held; `platform/winpump.nox`: Windows' messages, taken there.
- `platform/win32.nox`, `platform/wasapi.nox`, `platform/xinput.nox`, `platform/winshell.nox` (drops, file dialogs, links), `platform/wintray.nox` (the tray icon, notifications), `platform/wgi.nox` (Xbox pads), `platform/dinputff.nox` (force feedback), `platform/mfcamera.nox` (cameras): Windows.
- `platform/pads.nox`: gamepads and joysticks as every backend keeps them (events while focused).
- `platform/mapping.nox`: SDL_GameControllerDB's lines (GUIDs, which line fits a device, a mapping's bindings); `mappings/`: the database and its licence.
- `platform/hidjoy.nox` (HID report layouts, DirectInput's numbering) + `platform/winjoy.nox`: joysticks on Windows.
- `platform/hid.nox`, `platform/hid/`: Sony's and Nintendo's pads over HID (drivers, joining Joy-Cons); `platform/hidraw.nox` (Linux) and `platform/hidwin.nox` (Windows) move their reports.
- `platform/web.nox` + `js/media.js` + `js/media-sound.js`: a page; `js/media-pretend.js`: its pretend hardware.
- `image.nox`: media.image; `sound.nox`: media.sound, with `sound/mixer.nox`.
  Both name what [codec](https://github.com/Neperion/codec) has; `build.nox`
  says which commit of it.
- `text.nox`, `text/`: media.text (`types.nox`, `truetype.nox`, `cff.nox`, `variations.nox`, `raster.nox`, `line.nox`, `atlas.nox`, `layout.nox`, `color.nox`, `system.nox`, `shape.nox`, `bidi.nox`; Unicode's tables in `tables.nox` and `indic_tables.nox`, made by `tools/make_text_tables.py` and `tools/make_indic_tables.py`).
- `examples/hello.nox`: a window, its events printed, a tone following the mouse,
  Ctrl+C / Ctrl+V, a gamepad's south button rumbles it.
- `examples/clipboard.nox`: copy and paste from the command line.
- `examples/windows.nox`: several windows: another one (N), a modal dialog (D), a
  popup menu (right click) and a tooltip (rest on the blue square).
- `examples/touch.nox`: draw with fingers and pens (pressure, eraser); their events printed.
- `testers/`: the testers (above); `testers/kit/` what they share, `testers/web/` their page.
- `site/`: the website. `gen/site.nox` makes its pages from `content/` and this README, `demos/` are programs of its own, `tutorials/game/` the tutorial's game after each step, `static/bench.js` runs programs in the pages, `static/lesson.js` a step beside its code, `build.sh` builds it all and `check.mjs` tries the result in Chrome. `.github/workflows/pages.yml` publishes it. The reference is made from the comments in the source: every public name needs one right above it, the comment lines in `media.nox`'s export list are its headings, a comment that ends with the line `Internal.` keeps a name out, and so does `// Internal.` between a struct's fields for the ones after it.
- `tests/xi2_test.nox`: XInput 2's device list and device events, as bytes made in the test
  (a pen, its eraser, a mouse; a pen's motion with valuators, a touch).
- `tests/names_test.nox`: media.image and media.sound are codec's, each name of them.
- `tests/text_test.nox`: the Go fonts and Inter's Latin letters (`tests/fonts/`, their
  licences beside them) against what fontTools reads (`tests/make_text_refs.py`):
  glyphs, advances, bounds, the exact area of each glyph against the area drawn,
  GPOS kerning; the kern table and composite glyphs with DejaVu Sans, and the
  whole of Inter, when the system has them. Collections, CBDT, COLR and sbix
  glyphs with small fonts `tests/make_color_fonts.py` wrote (two emoji of
  Noto Color Emoji among them), the colour atlas, `font_for`, and the
  system's fallback fonts (a big collection when WenQuanYi Zen Hei is there).
- `tests/shape_test.nox`: shaping against HarfBuzz with cut-down Noto fonts
  (`tests/shapes/`, written with the references by `tests/make_shape_refs.py`;
  OFL in `LICENSE-Noto.txt`), and bidi order against python-bidi.
- `tests/vary_test.nox`: variable fonts against HarfBuzz at 30 places on
  their axes: normalized coordinates, line spacing, every glyph's advance,
  area and box (points too for some), shaped text; cut-down Inter (also
  without HVAR), Noto Sans (also with feature variations added) and
  Source Sans 3 (CFF2) in `tests/vary/`, written with the references by
  `tests/make_var_refs.py` (OFL: `tests/vary/LICENSE-*.txt`).
- `tests/pads_test.nox`: gamepad state and evdev's codes, from made-up input;
  joysticks as SDL numbers them (an Xbox 360 pad, a wheel), SDL's guess
  for unmapped pads, a joystick turned into a gamepad.
- `tests/mapping_test.nox`: GUIDs, which line fits a device (version,
  CRC, platform), mappings (half axes, inverted, hats to sticks);
  `-- mappings/gamecontrollerdb.txt` reads the whole database too.
- `tests/hid_test.nox`: the HID drivers on made-up reports (DualSense,
  DualShock 4, Switch Pro, a Joy-Con, Xbox pads over Bluetooth in each
  firmware's layout, an Elite's paddles, a Stadia Controller), and the
  output reports they write.
- `tests/cursor_test.nox`: the cursor-theme reader on made-up Xcursor
  files (sizes, animations, damaged files) and X resources.
- `tests/mixer_test.nox`: the mixer on blocks rendered by hand: pan,
  other rates and pitch, looping, stop and pause fades, volumes, voices
  reused, a full ring.
- `tests/pulse_test.nox`: PulseAudio's device lists and server info,
  written by hand, read back (descriptions, channels, defaults, monitors
  left out).
- `tests/ime_test.nox`: D-Bus messages written and read back, IBus's
  address file, and the input context against a pretend IBus on a socket
  pair (keys taken or not, chosen text, composition, keys handed back).
- `tests/files_test.nox`: dropped file lists: `text/uri-list` with escapes,
  hosts and other links, text that isn't UTF-8, plain paths.
- `tests/utf16_test.nox`: whole and half surrogate pairs, text cut to fit.
- `tests/keymap_test.nox`: XKB keymaps as libxkbcommon writes them
  (`tests/keymaps/`: us, de, fr, us+ru): the characters keys type with
  Shift, Caps Lock, AltGr, NumLock and a second layout.
- `tests/wayland_test.nox`: the frame media draws (what the pointer is
  over on it, its pixels at scale 1 and 2), and a window on a running
  compositor (a headless Weston in CI): size, frame, title, clipboard,
  resizing, borderless; touches and a pen fed to its handlers as the
  compositor's events would say them.
- `tests/system_test.nox`: the battery from made-up power supplies
  (`tests/power/`), locales as languages, the portal's look from a
  ReadAll reply, the taskbar progress signal, drag areas, app ids, key
  names, premultiplied colours.
- `tests/wake_test.nox`: what ends a Linux wait besides the window
  system: a wake from another thread, wakes folded into one, a watched
  pipe until it is read or no longer watched, a closed one dropped.
- `tests/shell_test.nox`: a notification's Notify call, the server's
  answers (buttons, closing, other programs' notifications), the tray
  icon and its menu as a tray reads them (layout, submenus, choosing,
  the picture, properties, unknown calls) over a socket pair, and what
  the clipboard keeps.
- `tests/dbus_fd_test.nox`: file descriptors over D-Bus: a reply sent
  with one arrives with it, taken once, over a socket pair; none sent
  where the bus didn't agree to pass them; with a session bus
  (`dbus-run-session`), the bus agrees and passes them between two
  connections, with a reply and with a call.
- `tests/camera_test.nox`: YUYV, BGRX (both row orders) and Motion JPEG
  pictures into pixels, which size and format V4L2 asks for; with
  `-- live` and `tests/fake_camera.c` (an `LD_PRELOAD` pretend
  `/dev/video0`, in CI): opening at three sizes, pictures coming, an
  unplugged camera.
- `tests/kms_test.nox`: the kernel's structs' sizes, the US layout; with
  `-- live` and `tests/fake_drm.c` (an `LD_PRELOAD` pretend graphics card
  and keyboard-mouse, in CI): the mode, what the screen shows (stretched
  too), keys, text, the mouse and its wheel, another mode, a wake, the
  console's picture back on close; with `-- touch` (and `FAKE_DRM_TOUCH`):
  two fingers on a touch screen, a pen's tip and barrel button, both as
  the mouse too.
- `tests/mackeys_test.nox`: macOS's key codes both ways.
- `tests/live_test.nox`: a real window through `media.nox`, the same checks
  on every system: sizes, a wake from another thread, the clipboard,
  cursors, keys, screens, a second window, the speakers.
- `tests/stretch_test.nox`: a picture of another size fills the window, read
  back from the screen (X11, Windows).
- `tests/events_test.nox`: what waits for a program that doesn't look: moves
  added up, no press or release lost.
- `tests/fonts_fuzz.nox`, `tests/readers_fuzz.nox` (keymaps, cursor files,
  controller mappings and reports, camera pictures, drops) and
  `tests/messages_fuzz.nox` (D-Bus, the portal, the input method, the sound
  server): damaged input, changed at random with `nox test -O safe FILE
  --fuzz=1m`, and two minutes each every week on GitHub. What once failed
  is kept in `tests/testdata/fuzz/`.
- `tests/endless_test.nox`: two fonts made to never end.
- `tests/no_memory_test.nox`: memory that runs out at each allocation of
  shaping a text, drawing its glyphs and taking in dropped files: always an
  error, nothing kept.
- `tests/line_test.nox`: a line of text as one picture, and pictures it is
  drawn into.
- `tests/speed_test.nox`: the table in Speed below; `tools/against_c.nox`
  does the same jobs with FreeType, HarfBuzz, SDL2 and libjpeg-turbo.
- `tests/readme.nox`: the program of Getting started, built and run;
  `tests/everyday.nox`: those of `docs/everyday.md`.
- `tests/page/window.mjs`: `tests/page/window.nox` in headless Chrome: the
  picture, keys, mouse, touch, clipboard, a wake, the title, sizes, sound.
- `tests/aside_test.nox`: work that pauses in the middle and goes on, from a
  thread and from the tasks of std's `Evented` (Windows, macOS).
- `tests/drag_test.nox`: a window held with the real mouse, by its title bar,
  an edge, a button of its frame, with a menu or a file dialog open: the
  longest time between two frames, the sizes that come, a program that waits,
  closing it meanwhile (`tests/hands/`: the mouse and keyboard of Windows and
  macOS). It needs the desktop to itself for half a minute.
- `tests/page-camera.mjs`: `examples/camera.nox` in headless Chrome with
  its pretend camera: pictures, the name, a refused camera.
- `tests/page-test.mjs`: plays `examples/web` in headless Chrome (picture, events, sound,
  clipboard, scale, a made-up gamepad).

## Speed

On one core of a 2.1 GHz Xeon, beside the C library a program would use
for the same job (`tests/speed_test.nox` and `tools/against_c.nox`, built
with `-O fast`):

| What | media | In C |
|---|---|---|
| 52 letters, from their outlines to pictures, 16 pixels | 150 µs | FreeType: 150 µs |
| The width of a line of 52 letters, with kerning | 5.4 µs | HarfBuzz: 3.2 µs |
| A line of 42 Arabic characters shaped | 8.4 µs | HarfBuzz: 4 µs |
| 10 ms of 16 sounds mixed, in stereo | 38 µs | SDL2: 150 µs |
| `present` of 1280x720, X11 | 1 ms | SDL2: 3.1 ms |
| A camera's picture of 1280x720, YUYV | 1.5 ms | SDL2: 0.43 ms |
| The same, a simple Motion JPEG one | 4.5 ms | libjpeg-turbo: 1.4 ms |

`Window.wait` sleeps until something happens: a program that waits uses no
processor time meanwhile, except that with a gamepad there it looks at it
120 times a second.

## Limits

| What | At most |
|---|---|
| Gamepads at once, and joysticks | 8 of each |
| Fingers on a touch screen | 10 (Wayland, no desktop) |
| Windows of one program | 16 (X11, Wayland), 8 (macOS), 1 (no desktop) |
| Files `Window.watch_fd` watches | 8 |
| Drag areas of a borderless window | 16 |
| Kinds of data on the clipboard | 48, of which a program puts 16 |
| Patterns of one `FileFilter` | 16 |
| Sounds a `Mixer` plays at once | 64 |
| Channels, and frames in one block of sound (Linux) | 8, 4096 |
| Axes of a variable font | 16 (more stay where they are) |
| Parts of one glyph that is made of others | 4096 |
| Side of an emoji's picture | 4096 pixels |
| Layouts, and levels of a key, in a Wayland keymap | 4, 8 |

Windows needs Windows 10, version 1703 or newer; fonts are drawn without hinting; what each
system can't do is said where it is described above.

## Testing without a screen

Tests: `nox run tests/text_test.nox`, `nox run tests/shape_test.nox`,
`nox run tests/vary_test.nox`, `nox run tests/pads_test.nox` and the others of
`.github/workflows/ci.yml` (from the repository's root).

Linux: `Xvfb :7 &`, `DISPLAY=:7 nox run examples/hello.nox -- 100`, input
with `xdotool`, the clipboard against `xclip` (`nox run
examples/clipboard.nox -- both "text"`, `-- copy "text" 5` then `xclip -o
-selection clipboard`). Sound without a device: an `~/.asoundrc` sending ALSA's
default device to a file:

```
pcm.!default { type file slave.pcm "null" file "/tmp/out.raw" format "raw" }
```

Wayland: Weston in the X server, `XDG_RUNTIME_DIR=/tmp/wl weston
--backend=x11 --renderer=pixman --socket=wayland-7 &`, then programs
with `WAYLAND_DISPLAY=wayland-7` (input through `xdotool` into Weston's
window, the clipboard against `wl-copy` / `wl-paste`, drops from
`weston-dnd`); or headless, `weston --backend=headless`.

Input methods on Linux with a real IBus: `eval $(dbus-launch --sh-syntax)`,
`DISPLAY=:7 ibus-daemon -d -x -r`, then an engine (`ibus engine hangul`,
with `gsettings set org.freedesktop.ibus.engine.hangul initial-input-mode
hangul`) and keys from `xdotool type gks` (한).

Tray icons and notifications on Linux: a session bus
(`dbus-launch`), then `xfce4-panel` (its status tray takes
StatusNotifierItems) and `dunst` in the X server; `xdotool` clicks the
icon and opens its menu.

## Licence

MIT, as Nox.
