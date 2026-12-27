---
title: A window
summary: Step 1 of a small game with media: open a window, read its events and draw a picture in it, sixty times a second.
---
# A window

A game is a window and a picture that changes many times a second. This step
makes both. The program runs in the panel on this page. It only shows a night
sky, but everything else goes on top of it.

## The picture

media can show a picture that the program draws itself: one number for each
pixel, `0xRRGGBB`, row by row from the top.

<!-- code game -->

The picture is `static`, which means that it lives as long as the program.
`Game` holds what the program has to remember from one picture to the next. For
now that is only the window.

## Opening the window

<!-- code main -->

`Window.open` gives a window, or an error that says why there is none. The
`size` is in pixels, the same as the picture's, and `.resizable = false` keeps it
that way.

`media.run` then calls `Game.step` for every picture the screen shows, until it
returns `false`. On the desktop `run` returns at that point. In a page it
returns at once and the browser calls `step`, so the game has to be `static`
too.

## One frame

Each call does two things. First it reads what happened since the last one:

<!-- code events -->

`poll` fills `events` and gives back the part it filled. The only event that
matters here is `.quit`, which comes when the close button is pressed. `else`
is for all the others.

Then it draws, and shows the result:

<!-- code draw -->

The sky gets a little lighter on each row, and `present` puts the picture in the
window. In a window that can change size, a program looks at `win&.size()` and
draws a picture of that size.

## Your turn

Change the numbers in the sky to make a sunset. The first one, moved left by 16
bits, is the red.

## On your computer

You can follow in this page, or on your own computer. For that, put media
beside a folder for the game, as in [Getting started](guide/getting-started.md),
and write a file `build.nox` that says where it is:

```nox
deps := .{ .media = .{ .path = "../media" } };
```

With the program below as `catch.nox`, `nox run catch.nox` opens the window.
