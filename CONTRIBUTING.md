# Contributing to media

Thanks for looking. media is one of the libraries of the
[Nox](https://github.com/Neperion/nox) project and follows the same rules:
[Nox's CONTRIBUTING.md](https://github.com/Neperion/nox/blob/main/CONTRIBUTING.md)
says how changes get in, and what we ask of those written with AI tools.
[What a Nox library promises](https://github.com/Neperion/nox/blob/main/docs/reference/libraries.md)
is the quality bar a change is held to.

## What helps most

1. **Your hardware.** Try the
   [testers](https://neperion.github.io/media/), in the page or built
   (`nox run testers/gamepad.nox`), with your controller, keyboard, pen,
   camera or screens. Say what is wrong, what the device is, and the
   system; the testers show what media sees.
2. **Your desktop.** Window managers, compositors, input methods and
   languages that you use every day: what a window does there that other
   programs' don't.
3. **A program that is harder to write than it should be.** Show the code
   that you'd like to write.

Before a large change, open an issue.

## Testing

In media's folder, with `nox` on the `PATH`:

```sh
nox run tests/text_test.nox          # and the others: the README's Layout lists them
nox run tests/live_test.nox          # a real window, on any system
nox test -O safe tests/fonts_fuzz.nox --fuzz=1m       # damaged input: readers_fuzz and messages_fuzz too
nox step --check                     # the files that tools make are up to date (build.nox lists them)
nox run ../nox/tools/library.nox     # comments, format, warnings, imports, files (a clone of Nox beside media)
```

"Testing without a screen" in the README says how to run windows, input
methods, cameras and trays without the real ones. A change needs a case in
one of the tests, and a fix a test that fails without it. What a system
does is checked against that system, or something that stands in for it
(a headless Weston, a pretend graphics card), rather than against media's
own idea of it.

GitHub runs the tests on Linux (x86-64 and ARM), macOS and Windows for
each pull request.
