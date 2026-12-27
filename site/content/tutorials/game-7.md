---
title: Give it to someone
summary: The last step of a small game with media: build it for Windows, for Linux and as a web page.
---
# Give it to someone

The game is finished. This step turns it into something that other people can
run. The program doesn't change.

## A program for the desktop

```sh
nox build catch.nox -O fast -o catch
```

This makes one file for the system you are on. The picture and the font are
inside it.

One command makes the Windows version, also on Linux, where it needs MinGW-w64:

```sh
nox build catch.nox --target x86_64-windows -O fast -o catch.exe
```

## A page

The panels of these tutorials are the game built for the web:

```sh
nox build catch.nox --target wasm32-freestanding -O fast -o catch.wasm
```

A page also needs three small scripts: `media.js` and `media-sound.js` from
media's folder `js`, and `nox.js` from the folder `lib/js` of Nox. Put them
beside `catch.wasm` with this `index.html`:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Catch the stars</title>
<style>
  body { margin: 0; background: #080c20; }
  canvas { width: min(100vw, 133vh) !important; height: auto !important; margin: 0 auto; }
</style>
<div id="game"></div>
<script type="module">
  import { load } from "./nox.js";
  import { Media } from "./media.js";
  const media = new Media(document.getElementById("game"));
  const program = await load(fetch("catch.wasm"), media.imports());
  await media.start(program);
</script>
```

The style makes the window as large as the page.

A browser doesn't run it from a file. Serve the folder, for example with
`python3 -m http.server`, and open `http://localhost:8000`. Any host for static
files can publish it.

## Where to go from here

- [The guide](guide/index.md) goes through media part by part: several
  windows, dialogs, the clipboard, cameras, wheels with force feedback.
- [The tests](test/index.md) and [the demos](demos/index.md) are programs too.
  Each page links to its source.
- [ui](https://neperion.github.io/ui/) draws buttons, lists and text fields in a
  media window.
- [gpu](https://github.com/Neperion/gpu) draws with the graphics card, for more
  than a few thousand moving things.
