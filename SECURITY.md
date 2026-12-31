# Security

media reads what others wrote in many places, and nothing of it should be
able to stop a program, or make it read or write memory it shouldn't:

- fonts (`text.Font.parse` and all that a font leads to);
- pictures and sound files, which
  [codec](https://github.com/Neperion/codec) reads;
- what other programs put on the clipboard or drop on a window, and the
  files a dialog names;
- what the desktop sends: keymaps, cursor themes, D-Bus messages (dialogs,
  notifications, the tray, input methods), the sound server's lists;
- controllers' reports, controller mappings and cameras' pictures.

`tests/fonts_fuzz.nox`, `tests/readers_fuzz.nox` and
`tests/messages_fuzz.nox` look for what gets past that. If you find
something that does, please report it privately through GitHub's
[private vulnerability reporting](https://github.com/Neperion/media/security/advisories/new)
rather than in a public issue. You'll get an answer within a week.

What a program should know:

- `Window.open_link` hands the system any address it is given: look at the
  ones that come from someone else first.
- `Window.files` gives the paths another program named. They may point
  anywhere, and may not be UTF-8.
- What is put on the clipboard can be read by every program the person
  runs.
- A microphone or a camera records from `open` to `close`. Windows, macOS
  and pages ask the person first; Linux doesn't.
