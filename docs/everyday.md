# Everyday tasks with windows, pictures, text and sound

What programs with a window do, each as a whole program to copy: build it
with `nox run`, once `nox fetch --save media` has put media into your
`build.nox` ([Getting started](../README.md#getting-started)). The tests
build and run every one of them. What needs no window at all comes in
`test_...` procedures, one for each task: `nox test` runs those.

Text, files, dates, JSON and the web are in the
[standard library's tasks](https://github.com/Neperion/nox/blob/main/docs/learn/everyday.md);
buttons, lists and text fields in [ui](https://github.com/Neperion/ui); and
drawing with the graphics card in [gpu](https://github.com/Neperion/gpu).

Two things come back in all of them:

- **Errors.** A program that reads a file, a picture in it, and opens a
  window meets three kinds of error. It names them once, as
  `Wrong := union { file: std.Error, picture: ..., window: ... }`, and `try`
  puts each where it belongs. When `main` returns one, Nox prints it.
- **Memory.** What gives you something new takes an allocator, `a`, and
  `defer ... drop(a)` beside it gives the memory back at the end of the
  block. `std.heap.allocator` is the one to use in a program.

## Windows

### A game's loop

Move a square with the arrow keys or WASD, as fast on every machine, and
stop with Escape.

```nox
std := import("std.nox");
using std.prelude;
media := import("media");

WIDTH := 320;
HEIGHT := 180;
SPEED := 120.0;             // pixels a second

main := proc() -> Result(media.MediaError) {
    // the window can be of any size: the picture is stretched to it
    win := try media.Window.open(.{ .title = "Move"&, .size = [WIDTH * 3, HEIGHT * 3] });
    defer win mut&.close();
    pixels: [WIDTH * HEIGHT]u32 = undefined;
    events: [64]media.Event = undefined;
    left := false;
    right := false;
    up := false;
    down := false;
    x: f32 = 160.0;
    y: f32 = 90.0;
    last := media.seconds();
    while true {
        for e: in win mut&.poll(events mut&[..]) {
            switch e* {
                .quit do { return .ok }
                .key => k: do {
                    switch k.key {
                        .escape do { return .ok }
                        .left, .a do { left = k.down }
                        .right, .d do { right = k.down }
                        .up, .w do { up = k.down }
                        .down, .s do { down = k.down }
                        else { }
                    }
                }
                else { }
            }
        }
        // how long the last picture was shown: a slow one moves further
        now := media.seconds();
        step := SPEED * f32.from(std.math.min(now - last, 0.1));
        last = now;
        if left { x -= step }
        if right { x += step }
        if up { y -= step }
        if down { y += step }
        x = std.math.clamp(x, 8.0, WIDTH - 8.0);
        y = std.math.clamp(y, 8.0, HEIGHT - 8.0);

        for p: in pixels mut& { p* = 0x20242c }
        for row: in usize.from(y - 8.0)..usize.from(y + 8.0) {
            for column: in usize.from(x - 8.0)..usize.from(x + 8.0) {
                pixels[row * WIDTH + column] = 0xffb454;
            }
        }
        win mut&.present(pixels&[..], WIDTH, HEIGHT);
        rest();
    }
};

// Leaves the processor to others until it is time for the next picture.
rest := proc() {
    _ = std.time.sleep(std.Stream.blocking(), 8_000_000);
};
```

### Type a text, copy it and paste

What is typed is drawn with a font of your own (`Go-Regular.ttf` here, put
into the program by `read_file`). Ctrl+C copies it, Ctrl+V pastes. Text
fields with a selection, undo and input methods are in
[ui](https://github.com/Neperion/ui).

```nox
std := import("std.nox");
using std.prelude;
builtin := import("builtin");
media := import("media");

FONT := builtin.read_file("Go-Regular.ttf");

Wrong := union { window: media.MediaError, text: media.text.TextError, memory: std.mem.AllocError };

main := proc() -> Result(Wrong) {
    a := std.heap.allocator;
    font := try media.text.Font.parse(FONT&);
    win := try media.Window.open(.{ .title = "Type"&, .size = [640, 120] });
    defer win mut&.close();
    static pixels: [1920 * 1080]u32 = undefined;
    typed: String = .{ };
    defer typed mut&.drop(a);
    try typed mut&.append(a, "Type here"&);
    events: [64]media.Event = undefined;
    while true {
        w := std.math.min(win&.size()[0], 1920);
        h := std.math.min(win&.size()[1], 1080);
        picture := pixels mut&[0..usize.from(w * h)];
        for p: in picture { p* = 0xffffff }
        drawn := try media.text.line(a, font&, 32.0, typed.text);
        defer drawn mut&.drop(a);
        drawn&.draw(picture, w, [24, 72], 0x202020);
        win mut&.present(picture, w, h);

        for e: in win mut&.wait(events mut&[..]) {
            switch e* {
                .quit do { return .ok }
                .text => c: do { try typed mut&.append_char(a, c) }
                .key => k: do {
                    if !k.down { continue }
                    if k.key == .backspace { _ = typed mut&.pop() }
                    if k.key == .c and k.mods.ctrl { try win mut&.set_clipboard(typed.text) }
                    if k.key == .v and k.mods.ctrl {
                        if (try win mut&.clipboard(a))? => pasted: {
                            defer a.free(pasted);
                            try typed mut&.append(a, pasted);
                        }
                    }
                }
                else { }
            }
        }
    }
};
```

### Open files: a dialog, a drop, a double click

O asks for a picture, and one dropped on the window is shown too. F or a
double click goes to the full screen and back.

```nox
std := import("std.nox");
using std.prelude;
media := import("media");
image := media.image;

Wrong := union { window: media.MediaError, picture: image.ImageError };

PICTURES := [media.FileFilter{ .name = "Pictures"&, .patterns = "*.png;*.jpg;*.jpeg;*.gif;*.webp"& }];

main := proc() -> Result(Wrong) {
    a := std.heap.allocator;
    win := try media.Window.open(.{ .title = "Pictures (O opens one)"&, .size = [800, 600] });
    defer win mut&.close();
    shown := try image.Image.new(a, 1, 1);
    defer shown mut&.drop(a);
    shown.pixels[0]* = .{ .r = 40, .g = 40, .b = 48, .a = 255 };
    whole_screen := false;
    events: [64]media.Event = undefined;
    while true {
        pixels := a.alloc(u32, shown.pixels.len).ok orelse return .{ .window = .out_of_memory };
        defer a.free(pixels);
        shown&.to_rgb(pixels, .{ .r = 255, .g = 255, .b = 255, .a = 255 });     // (over white, where it is see-through)
        win mut&.present(pixels, shown.width, shown.height);

        for e: in win mut&.wait(events mut&[..]) {
            files := false;
            switch e* {
                .quit do { return .ok }
                .drop do { files = true }
                .chosen => picked: do { files = picked }
                .button => b: do {
                    if b.down and b.clicks == 2 { whole_screen = !whole_screen }
                }
                .key => k: do {
                    if k.down and k.key == .f { whole_screen = !whole_screen }
                    if k.down and k.key == .o {
                        try win mut&.choose_file(.{ .title = "Open a picture"&, .filters = PICTURES&[..] });
                    }
                }
                else { }
            }
            win mut&.fullscreen(whole_screen);
            if files and win mut&.files().paths.len > 0 {
                bytes := try win mut&.read_file(0, a);
                defer a.free(bytes);
                switch image.decode(a, bytes) {
                    .ok => picture: do {
                        shown mut&.drop(a);
                        shown = picture;
                    }
                    .err => why: do {
                        _ = media.message_box(.{ .title = "That didn't work"&, .text = why.describe(), .kind = .warning });
                    }
                }
            }
        }
    }
};
```

### Look around with the mouse, or with a gamepad

A click takes the pointer, Escape gives it back. `dx` and `dy` say how far
the mouse went, also past the window's edge; a gamepad's right stick does
the same.

```nox
std := import("std.nox");
using std.prelude;
media := import("media");

main := proc() -> Result(media.MediaError) {
    win := try media.Window.open(.{ .title = "Click, then look around"&, .size = [640, 360] });
    defer win mut&.close();
    turn: f32 = 0.0;            // in degrees
    tilt: f32 = 0.0;
    events: [64]media.Event = undefined;
    while true {
        for e: in win mut&.poll(events mut&[..]) {
            switch e* {
                .quit do { return .ok }
                .button => b: do {
                    if b.down { win mut&.capture(true) }
                }
                .key => k: do {
                    if k.down and k.key == .escape { win mut&.capture(false) }
                }
                .motion => m: do {
                    if win.captured {
                        turn += m.dx * 0.1;
                        tilt += m.dy * 0.1;
                    }
                }
                .pad_button => b: do {
                    if b.down and b.button == .south { _ = win mut&.rumble(b.pad, 0.5, 0.25, 0.2) }
                }
                else { }
            }
        }
        for pad: in win&.gamepads() {
            x := pad.axis(.right_x);
            y := pad.axis(.right_y);
            // (a stick let go is rarely at exactly 0)
            if x * x + y * y > 0.02 {
                turn += x * 2.0;
                tilt += y * 2.0;
            }
        }
        turn = turn % 360.0;
        tilt = std.math.clamp(tilt, -89.0, 89.0);
        // the sky above, the ground below, and a stripe in the north
        static pixels: [640 * 360]u32 = undefined;
        horizon := 180.0 - tilt * 4.0;
        north := 320.0 - (turn if turn < 180.0 else turn - 360.0) * 8.0;
        for p: in pixels mut&, i: usize in 0.. {
            column := f32.from(i % 640);
            row := f32.from(i / 640);
            p* = 0x7fb2e5 if row < horizon else 0x4f7f3f;
            if std.math.abs(column - north) < 3.0 { p* = 0xc04030 }
        }
        win mut&.present(pixels&[..], 640, 360);
        _ = std.time.sleep(std.Stream.blocking(), 8_000_000);
    }
};
```

### Fit in with the desktop

Whether it is dark, which languages its person reads, how much battery is
left, and a notification.

```nox
std := import("std.nox");
using std.prelude;
media := import("media");

main := proc() -> Result(media.MediaError) {
    win := try media.Window.open(.{ .title = "Hello"&, .size = [320, 200], .scaled = true });
    defer win mut&.close();
    languages: [8]media.Language = undefined;
    for l: in media.languages(languages mut&[..]) { println(f"reads {l.tag()#s}") }
    battery := media.power();
    if battery.percent? => left: { println(f"battery: {left}%") }
    _ = win mut&.notify(.{ .title = "Hello"&, .text = "This window is open."& });

    events: [16]media.Event = undefined;
    while true {
        dark := win mut&.appearance().dark;
        color: [1]u32 = [0x1c1c20 if dark else 0xfafafa];
        win mut&.present(color&[..], 1, 1);             // (one pixel, stretched to the window)
        for e: in win mut&.wait(events mut&[..]) {
            switch e* {
                .quit do { return .ok }
                .appearance do { println("the desktop's look changed"&) }
                else { }
            }
        }
    }
};
```

## Pictures

No window here: these work on a server too. [codec](https://github.com/Neperion/codec)
is the library behind `media.image`, and has more on each format.

```nox
std := import("std.nox");
using std.prelude;
using std.testing;
media := import("media");
image := media.image;
text := media.text;

Wrong := union { file: std.Error, picture: image.ImageError, text: text.TextError };

// Read a picture of any format, make it smaller, write it as another
test_thumbnail := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    s := std.Stream.blocking();
    bytes := try std.fs.read_file(s, a, "photo.jpg"&);
    defer a.free(bytes);
    photo := try image.decode(a, bytes);
    defer photo mut&.drop(a);
    small := try image.resize(a, photo&, 160, 160 * photo.height / photo.width);
    defer small mut&.drop(a);
    file := try image.png.encode(a, small&);
    defer a.free(file);
    try std.fs.write_file(s, "small.png"&, file);
    try expect(small.width == 160);
    return .ok;
};

// How large is it? Only its first bytes are read
test_size := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    bytes := try std.fs.read_file(std.Stream.blocking(), a, "photo.jpg"&);
    defer a.free(bytes);
    about := try image.info(bytes);
    println(f"{about.width} x {about.height}");
    return .ok;
};

// Write a caption on it
test_caption := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    s := std.Stream.blocking();
    bytes := try std.fs.read_file(s, a, "photo.jpg"&);
    defer a.free(bytes);
    photo := try image.decode(a, bytes);
    defer photo mut&.drop(a);
    font_file := try std.fs.read_file(s, a, "Go-Regular.ttf"&);
    defer a.free(font_file);
    font := try text.Font.parse(font_file);

    caption := try text.line(a, font&, 24.0, "Summer, 2026"&);
    defer caption mut&.drop(a);
    x := i32.from(photo.width - caption.width) - 12;                 // at the right, 12 pixels from the edges
    y := i32.from(photo.height) - 12;
    caption&.draw(photo.pixels, photo.width, [x + 1, y + 1], .{ .r = 0, .g = 0, .b = 0, .a = 128 });      // its shadow
    caption&.draw(photo.pixels, photo.width, [x, y], .{ .r = 255, .g = 255, .b = 255, .a = 255 });
    file := try image.jpeg.encode_with(a, photo&, .{ .quality = 85 });
    defer a.free(file);
    try std.fs.write_file(s, "caption.jpg"&, file);
    return .ok;
};

// Make one from nothing, pixel by pixel
test_draw := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    disc := try image.Image.new(a, 64, 64);
    defer disc mut&.drop(a);
    for p: in disc.pixels, i: usize in 0.. {
        x := i32.from(i % 64) - 32;
        y := i32.from(i / 64) - 32;
        p* = .{ .r = 230, .g = 60, .b = 60, .a = 255 if x * x + y * y < 900 else 0 };
    }
    file := try image.png.encode(a, disc&);
    defer a.free(file);
    try std.fs.write_file(std.Stream.blocking(), "disc.png"&, file);
    return .ok;
};

// Cut a part out
test_cut := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    bytes := try std.fs.read_file(std.Stream.blocking(), a, "photo.jpg"&);
    defer a.free(bytes);
    photo := try image.decode(a, bytes);
    defer photo mut&.drop(a);
    part := try image.Image.new(a, 100, 50);
    defer part mut&.drop(a);
    for y: usize in 0..50 {
        from := (y + 20) * usize.from(photo.width) + 30;             // from 30 pixels right, 20 down
        std.mem.copy(part.pixels[y * 100..][0..100], photo.pixels[from..][0..100]);
    }
    try expect(part&.at(0, 0) == photo&.at(30, 20));
    return .ok;
};
```

## Sound

### Play a sound file

The mixer plays up to 64 sounds at once, each with its own volume, side and
pitch. Keep a clip where it is while it plays.

```nox
std := import("std.nox");
using std.prelude;
media := import("media");
sound := media.sound;

Wrong := union { file: std.Error, sound: sound.SoundError, speakers: media.MediaError };

main := proc() -> Result(Wrong) {
    a := std.heap.allocator;
    s := std.Stream.blocking();
    bytes := try std.fs.read_file(s, a, "bell.wav"&);            // or FLAC, MP3, Ogg Vorbis, Opus
    defer a.free(bytes);
    bell := try sound.decode(a, bytes);
    defer bell mut&.drop(a);

    mixer := media.Mixer.new(48000, 2);
    speakers := try media.Speakers.open(.{ }, mixer mut&, media.Mixer.render);
    defer speakers mut&.close();
    _ = mixer mut&.play(bell&, .{ .volume = 0.8, .pan = -0.5 });
    try std.time.sleep(s, 300_000_000);
    // again, an octave higher, from the right
    if mixer mut&.play(bell&, .{ .volume = 0.8, .pan = 0.5, .pitch = 2.0 })? => second: {
        while mixer&.playing(second) { try std.time.sleep(s, 10_000_000) }
    }
    return .ok;
};
```

### Make sound yourself, or record it

What the speakers play is asked from the program, a block at a time, on the
sound's own thread; what a microphone hears comes the same way.

```nox
std := import("std.nox");
using std.prelude;
media := import("media");

Tone := struct { pitch: f32, at: f32 = 0.0 };

// Fills a block: a sample for the left, one for the right, and so on.
Tone.render := proc(this: *mut Self, block: *mut []f32) {
    for frame: in 0..block.len / 2 {
        this*.at = (this*.at + this*.pitch / 48000.0) % 1.0;
        level := std.math.sin(this*.at * 2.0 * std.math.pi) * 0.2;
        block[frame * 2]* = level;
        block[frame * 2 + 1]* = level;
    }
};

main := proc() -> Result(media.MediaError) {
    tone := Tone{ .pitch = 440.0 };
    speakers := try media.Speakers.open(.{ .rate = 48000, .channels = 2 }, tone mut&, Tone.render);
    defer speakers mut&.close();
    _ = std.time.sleep(std.Stream.blocking(), 500_000_000);
    return .ok;
};
```

```nox
std := import("std.nox");
using std.prelude;
media := import("media");
sound := media.sound;

SECONDS := 1;

Wrong := union { file: std.Error, sound: sound.SoundError, microphone: media.MediaError };

// What the microphone hears, as it comes.
Take := struct {
    samples: [48000 * SECONDS]f32 = undefined,
    filled: std.atomic.Value(usize) = .{ .raw = 0 },            // (the program looks at it while the sound's thread fills)
};

Take.heard := proc(this: *mut Self, block: *[]f32) {
    at := this*.filled&.load(.relaxed);
    n := std.math.min(block.len, this*.samples.len - at);
    std.mem.copy(this*.samples mut&[at..at + n], block[0..n]);
    this*.filled mut&.store(at + n, .release);
};

main := proc() -> Result(Wrong) {
    a := std.heap.allocator;
    s := std.Stream.blocking();
    static take: Take = .{ };
    mic := try media.Microphone.open(.{ .rate = 48000, .channels = 1 }, take mut&, Take.heard);
    while take.filled&.load(.acquire) < take.samples.len { try std.time.sleep(s, 10_000_000) }
    mic mut&.close();
    clip := sound.Sound{ .rate = 48000, .channels = 1, .samples = take.samples mut&[..] };
    file := try sound.wav.encode(a, clip&, .pcm16);
    defer a.free(file);
    try std.fs.write_file(s, "take.wav"&, file);
    return .ok;
};
```

### Sound files without speakers

```nox
std := import("std.nox");
using std.prelude;
using std.testing;
media := import("media");
sound := media.sound;

Wrong := union { file: std.Error, sound: sound.SoundError };

// How long is it, and how loud?
test_length := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    bytes := try std.fs.read_file(std.Stream.blocking(), a, "bell.wav"&);
    defer a.free(bytes);
    clip := try sound.decode(a, bytes);
    defer clip mut&.drop(a);
    seconds := f64.from(clip.samples.len / usize.from(clip.channels)) / f64.from(clip.rate);
    loudest: f32 = 0.0;
    for sample: in clip.samples { loudest = std.math.max(loudest, std.math.abs(sample*)) }
    println(f"{seconds#.1} seconds, {loudest#.2} at its loudest");
    return .ok;
};

// A long one, a piece at a time, so that little of it is in memory
test_piece_by_piece := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    bytes := try std.fs.read_file(std.Stream.blocking(), a, "bell.wav"&);
    defer a.free(bytes);
    song := try sound.open(a, bytes);
    defer song mut&.drop();
    block: [4096]f32 = undefined;
    frames: usize = 0;
    while true {
        n := try song mut&.read(block mut&[..]);
        if n == 0 { break }
        frames += n;
    }
    try expect(frames > 0);
    return .ok;
};

// Turn it into another file: here twice as loud, as WAV
test_convert := proc() -> Result(Wrong) {
    a := std.testing.allocator;
    s := std.Stream.blocking();
    bytes := try std.fs.read_file(s, a, "bell.wav"&);
    defer a.free(bytes);
    clip := try sound.decode(a, bytes);
    defer clip mut&.drop(a);
    for sample: in clip.samples { sample* = std.math.clamp(sample* * 2.0, -1.0, 1.0) }
    file := try sound.wav.encode(a, clip&, .pcm16);
    defer a.free(file);
    try std.fs.write_file(s, "louder.wav"&, file);
    return .ok;
};
```

## A camera

What it sees, in a window, and a picture of it with the space bar.

```nox
std := import("std.nox");
using std.prelude;
media := import("media");
image := media.image;

Wrong := union { media: media.MediaError, picture: image.ImageError, file: std.Error };

main := proc() -> Result(Wrong) {
    a := std.heap.allocator;
    camera := try media.Camera.open(.{ .size = [640, 480] });
    defer camera mut&.close();
    win := try media.Window.open(.{ .title = "Space takes a picture"&, .size = [640, 480] });
    defer win mut&.close();
    size := camera&.size();
    picture := try image.Image.new(a, size[0], size[1]);
    defer picture mut&.drop(a);
    pixels := a.alloc(u32, picture.pixels.len).ok orelse return .{ .media = .out_of_memory };
    defer a.free(pixels);
    events: [64]media.Event = undefined;
    while true {
        if camera mut&.frame(pixels) { win mut&.present(pixels, size[0], size[1]) }
        for e: in win mut&.poll(events mut&[..]) {
            switch e* {
                .quit do { return .ok }
                .key => k: do {
                    if !k.down or k.key != .space { continue }
                    for p: in picture.pixels, c: in pixels {
                        p* = .{ .r = u8.truncate(c* >> 16), .g = u8.truncate(c* >> 8), .b = u8.truncate(c*), .a = 255 };
                    }
                    file := try image.png.encode(a, picture&);
                    defer a.free(file);
                    try std.fs.write_file(std.Stream.blocking(), "me.png"&, file);
                }
                else { }
            }
        }
        _ = std.time.sleep(std.Stream.blocking(), 8_000_000);
    }
};
```
