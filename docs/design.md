# Why media is the way it is

What was chosen, which mistakes of other libraries it avoids, and the test
that shows it. A change to one of these belongs in this page too.

## The program has the loop

A program asks for its events with `poll` or `wait`, whenever it likes,
and they are a union to `switch` over. No callbacks.

- **The mistake elsewhere**: callbacks (GLFW's, and AppKit's own) arrive in
  the middle of the call that asks for events, so each one must find the
  program's state again, and the order among kinds of events is lost
  between them.
- **The one exception**: a page can't loop, since the browser calls the
  program. `media.run(state, frame)` is the same loop in both places.

## A held window goes on drawing

While the person drags a window by its title bar or resizes it by an edge,
Windows runs a loop of its own inside the call that hands out messages, and
comes back when they let go. macOS does the same for an edge and a menu.

- **The mistake elsewhere**: the program stands still for as long. GLFW's
  documentation tells of it, and SDL's [has a page about
  it](https://wiki.libsdl.org/SDL3/AppFreezeDuringDrag): "until the OS is
  done with this operation". Their answer is a callback in which the program
  draws a frame. It can only draw there, or it must be written the other way
  round, without a loop. A callback also runs in the middle of the frame
  that asked for the events, whose half-done work it then sees. The other
  answer, a window on a thread of its own, makes every call to the window a
  message between threads.
- **Here**: `poll` returns, inside such a loop too. The messages are taken
  on a stack of their own (`platform/aside.nox`: a fiber on Windows, a
  `ucontext` on macOS). When the system's loop has seen to the input
  waiting, or has given the window another size, that stack pauses and the
  program goes on with the events so far; its next `poll` goes on inside
  the loop. The program is an ordinary loop, on every system.
- **Every such loop**: the title bar and the edges, a button of the frame
  held down, the title bar held without moving (Windows then waits half a
  second for the mouse alone), the window's menu and the tray's. A second
  thread sees to the ones that listen to the mouse only; it runs only as
  long as the window is held.
- **File dialogs** need no such stack. On Windows each has a thread of its
  own, as Chromium's and SDL's do: the first one loads the shell and what
  other programs put in it, over two seconds on a machine just started, and
  takes no messages meanwhile. On macOS it is a sheet over the window, which
  runs in the program's own loop. AppKit makes it on the program's thread and
  nowhere else: 0.3 to 1 second on GitHub's Macs, the one stop that is left.
  On Linux another program shows it: the desktop's portal, or where there is
  none zenity or kdialog, and for those two the program still waits.
- **Alt alone** is a key like others. Windows gives the keyboard to a
  window's menu bar when Alt or F10 is tapped, even without a menu bar: the
  program stopped, and the next key was lost.
- **What it costs**: two switches of stack in a `poll`, less than 0.1 µs on
  Windows.
- **Shown by**: `tests/drag_test.nox`, which takes the real mouse on Windows
  and macOS, holds a window in each of these ways and measures the longest
  time between two frames. `tests/aside_test.nox` has the stacks alone, also
  under std's `Evented`, whose tasks are fibers too.
