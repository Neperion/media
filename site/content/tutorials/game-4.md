---
title: Mouse, finger, controller
summary: Step 4 of a small game with media: play it with a mouse, a finger, a pen or a game controller that rumbles.
---
# Mouse, finger, controller

Not everyone has arrow keys. In this step the basket also follows the mouse or
a finger, and a controller moves it. Plug one in and press a button.

## Pointing

<!-- code pointer -->

`.motion` comes from a mouse, a finger or a pen, so one case covers all three.
Its `x` is counted from the left of the window in pixels, just like the basket's
place.

## A controller

Events say when something changes. For a stick it is simpler to look at where it
is now. `gamepads()` gives the state of every controller there is:

<!-- code pads -->

This goes in `step`, after the keys. `axis` is from -1 to 1. A stick at rest is
rarely at exactly 0, so what is under 0.15 doesn't count.

The names are the same for every controller. `.south` is the lower of the four
buttons on the right: A on an Xbox controller, Cross on a PlayStation one, B on
a Switch one.

<!-- code press -->

`pad.label(.south)` gives the name printed on the button, for a line like "Press
A to start".

## Feeling it

Each star caught makes the controllers shake for 0.08 seconds:

<!-- code rumble -->

The two numbers are the slow, strong motor and the fast, light one. `rumble`
says whether the controller could do it, and the program doesn't care, so the
answer goes to `_`.

## Your turn

Use the triggers to go faster: `pad.axis(.right_trigger)` is 0 when it is free
and 1 when it is pulled all the way. The
[controller test](test/gamepad.md) shows what yours sends.
