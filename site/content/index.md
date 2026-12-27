---
title: media: windows, controllers, sound and pictures for Nox
summary: Test a controller, keyboard, mouse, touch screen, microphone or camera in the browser, with the library that brings them to Nox programs.
---
# Plug something in. Press something.

<p class="lead">This panel shows what your computer hears from its hardware. It runs on <b>media</b>, the library that gives <a href="https://neperion.github.io/noxlang/">Nox</a> programs their windows, controllers, sound, cameras and pictures.</p>

<section class="unit" data-bench="home" aria-label="Hardware test"><noscript><p>The test needs JavaScript and WebAssembly.</p></noscript></section>

<section class="split">
<div>

## The same program on the desktop

Everything on that screen is a Nox program. It draws its own pixels and
reads its events the same way in this page as in a window on Linux or
Windows. media speaks to each system directly, with no SDL or other C
library in between.

macOS builds too, but nobody has run it on a Mac yet.

<a class="go" href="@/guide/getting-started.html">Get started</a>

</div>
<div>

```nox
for e: in win mut&.poll(events mut&[..]) {
    switch e* {
        .pad_added => id: do { say(f"pad {id} plugged in") }
        .pad_button => b: do {
            if b.down and b.button == .south { jump() }
        }
        .key => k: do {
            if k.down and k.key == .space { jump() }
        }
        else { }
    }
}
_ = win mut&.rumble(pad, 0.5, 0.25, 0.2);
```

</div>
</section>

<h2 id="more">More than input</h2>

<div class="cards">
<a href="@/demos/pictures.html"><b>Pictures</b><span>PNG, JPEG, WebP, GIF and six more formats, read and written. Drop one of yours and zoom in to its pixels.</span></a>
<a href="@/demos/sounds.html"><b>Sound files</b><span>The same tune as WAV, FLAC, Vorbis, Opus and MP3. Switch while it plays.</span></a>
<a href="@/demos/letters.html"><b>Letters</b><span>Fonts down to the points of their curves. Type anything and pull the weight.</span></a>
<a href="@/tutorials/index.html"><b>Tutorials</b><span>Make a small game in six steps. Each one runs beside its code, and the page builds what you change.</span></a>
<a href="@/guide/index.html"><b>The guide</b><span>Windows, dialogs, the clipboard, notifications, force feedback and the rest, part by part.</span></a>
<a href="@/reference/index.html"><b>Reference</b><span>Every public name, with what it is for and a link to its source.</span></a>
</div>
