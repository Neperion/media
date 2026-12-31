# Changelog

media has no numbered versions yet: they start with Nox's first release.
Until then a program names a commit (`nox fetch --save media URL`), any of
which may break code. What does is marked **breaking** here.

## Unreleased

- A window held by the mouse goes on drawing on Windows and macOS: while it
  is dragged or resized, a button of its frame is held, or a menu or a file
  dialog is open. `poll` comes back there too, so the program stays an
  ordinary loop. Windows starts no menu any more at Alt or F10 alone.
- A file dialog opens without stopping the program: on Windows from a thread
  of its own, on macOS as a sheet over the window.
- `media.image` has codec's new calls: `frames` for one frame of an animation
  at a time, `decode_as` and `convert` for grey, 16-bit and linear pictures, and
  `exif` for a photo's date, place and camera. JPEGs are read in two thirds of
  the time, and photos in Display P3 or Adobe RGB come out in the right colours.
- **Breaking**: `image.FloatImage`, `hdr.decode_float` and `hdr.encode_float` are
  gone: `image.decode_as(image.RgbaFloat, a, bytes)` and `image.hdr.encode(a, pic&)`.
  `image.deflate` is gone too: `std.compress.zlib.compress(a, bytes)`. A PNG with an
  EXIF orientation is turned upright.
- A character is a `char`, Nox's new type for one, where it was a `u32`
  (**breaking**): `.text` events, `Window.key_char`, `text.next_char`, and
  what `Font.glyph_index` and `text.font_for` take. `font&.glyph_index('A')`
  and `line.push(ch)` stay as they are; a number becomes a character with
  `char.from(0x4e2d)` or is written `'中'`, and `u32.from(ch)` is its number.
  media needs a Nox that has `char`.
- A program that stalls loses no presses or releases: moves of the mouse,
  a finger or a stick that wait to be looked at are added up. A key let go
  while a game was loading stayed down on Windows, macOS and Wayland.
- `Window.present` fills the window on every system: a picture of another
  size is stretched to it. X11, Windows and pages drew it at the top left,
  as large as it was (**breaking** for a program that relied on that), and
  a see-through window on Windows took the picture's size.
- Damaged fonts are refused: an emoji font stopped the program, and two
  made for harm kept it busy for ever or took all its memory.
- A keymap with more than four layouts on a key, a cursor file that names
  one picture many times, values nested deep in a D-Bus message or a sound
  server's reply, and a camera picture without rows no longer stop the
  program.
- `Outline.drop` frees an outline of any size.
- `text.line` draws a line of text as one bitmap, and `Bitmap.draw` puts it
  into the pixels of a window or of an `Image`.
- [Everyday tasks](docs/everyday.md): eleven programs to copy, for windows,
  pictures, text, sound and a camera.
- Text with joined letters, marks or conjuncts is shaped 2 to 3 times
  faster: a line of Arabic in 8 µs instead of 20.
- `text.shape` says `.out_of_memory` when memory runs out at its last step,
  where it stopped the program.
- media.image and media.sound come from
  [codec](https://github.com/Neperion/codec), which Nox fetches: programs
  that import media by its path run `nox fetch` in its folder first
  (**breaking**). media.sound reads a file a piece at a time.
- The README starts with a whole program, which the tests build and run,
  and says how long things take and what media's limits are.
- The tests run on macOS, Windows and ARM Linux for each change too, open
  a real window there, and read damaged fonts, keymaps, cursors, reports
  and messages.
