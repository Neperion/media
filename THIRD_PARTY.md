# What media uses of others

media's own files are under the MIT license (LICENSE).

## In programs that use media

| What | Whose | License | Where |
|---|---|---|---|
| The names and characters of keysyms, only on Linux | [libxkbcommon](https://github.com/xkbcommon/libxkbcommon)'s authors | MIT | `platform/keysyms.nox`, made from its header |
| The tables of Wayland's protocols, only on Linux | the [Wayland](https://gitlab.freedesktop.org/wayland/wayland-protocols) authors, named in each file | MIT | `platform/wayland/`: `protocol.nox` is made from the XML files |
| Character data for shaping and mixed directions | [Unicode](https://www.unicode.org/), Inc. | [Unicode License v3](https://www.unicode.org/license.txt) | `text/tables.nox`, `text/indic_tables.nox` |

Pictures and sound files are read by codec, whose own notices are in
[its repository](https://github.com/Neperion/codec). What the system has
(libwayland-client, libxcb, libasound, Windows' DLLs, macOS' frameworks) is
called, never shipped.

## Only if you add it

| What | Whose | License | Where |
|---|---|---|---|
| [SDL_GameControllerDB](https://github.com/mdqinc/SDL_GameControllerDB): which button is which on 2,000 controllers | Sam Lantinga and its contributors | zlib (`mappings/LICENSE`) | `mappings/gamecontrollerdb.txt`: a program that gives it to `Window.add_mappings` has it inside |

## In this repository only

For the tests:

| What | Whose | License | Where |
|---|---|---|---|
| [Go fonts](https://go.dev/blog/go-fonts) | Bigelow & Holmes | BSD, 3 clauses (`tests/fonts/LICENSE-Go.txt`) | `tests/fonts/` |
| [Inter](https://github.com/rsms/inter), some letters | the Inter Project Authors | SIL Open Font License 1.1 (`tests/fonts/LICENSE-Inter.txt`, `tests/vary/LICENSE-Inter.txt`) | `tests/fonts/`, `tests/vary/` |
| [Noto Color Emoji](https://github.com/googlefonts/noto-emoji), two emoji | Google | SIL Open Font License 1.1 (`tests/fonts/LICENSE-NotoColorEmoji.txt`) | `tests/fonts/emoji-cbdt.ttf` |
| [Noto](https://fonts.google.com/noto) fonts, some letters of each | the Noto Project Authors | SIL Open Font License 1.1 (`tests/shapes/LICENSE-Noto.txt`, `tests/vary/LICENSE-Noto.txt`) | `tests/shapes/`, `tests/vary/` |
| [Source Sans 3](https://github.com/adobe-fonts/source-sans), some letters | Adobe | SIL Open Font License 1.1 (`tests/vary/LICENSE-SourceSans.txt`) | `tests/vary/source.otf` |
| Keyboard layouts | [xkeyboard-config](https://gitlab.freedesktop.org/xkeyboard-config/xkeyboard-config)'s authors | MIT | `tests/keymaps/` |

For the website and the tutorial:

| What | Whose | License | Where |
|---|---|---|---|
| [Archivo](https://github.com/Omnibus-Type/Archivo) | the Archivo Project Authors | SIL Open Font License 1.1 (`site/demos/assets/LICENSE-Archivo.txt`, `site/static/fonts/LICENSE-Archivo.txt`) | `site/demos/assets/`, `site/static/fonts/` |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | the JetBrains Mono Project Authors | SIL Open Font License 1.1 (`site/static/fonts/LICENSE-JetBrainsMono.txt`) | `site/static/fonts/` |
| [Go Bold](https://go.dev/blog/go-fonts) | Bigelow & Holmes | BSD, 3 clauses (`site/tutorials/game/LICENSE-font.txt`) | `site/tutorials/game/font.ttf` |
