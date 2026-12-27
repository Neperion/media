---
title: Something that moves
summary: Step 2 of a small game with media: move a basket with the arrow keys, at the same speed on every screen.
---
# Something that moves

Now there is a basket at the bottom. Click the panel, then use the left and
right arrow keys.

## Which keys are held

<!-- code basket -->

The game remembers where the basket is, and whether each key is down:

<!-- code state -->

A key sends an event when it goes down and another when it comes up. Both are
`.key`, so one more case in `step` is enough:

<!-- code keys -->

`k.key` is the place of the key on the keyboard, not the letter on it. A game
that uses `.w`, `.a`, `.s` and `.d` has them under the same fingers on an AZERTY
keyboard. For text, there is the `.text` event.

## The same speed everywhere

Some screens show 60 pictures a second, others 144. If the basket moved by a
fixed number of pixels each time, it would be more than twice as fast on the
second. So the program measures how much time has passed:

<!-- code time -->

`media.seconds()` is a clock. The step is never longer than a tenth of a
second: when the window was hidden for a minute, the basket shouldn't jump.

<!-- code move -->

`clamp` keeps the basket in the window.

## A rectangle

<!-- code box_proc -->

`span` cuts off what is outside the picture, so `box` never writes past its
edge. In `step`, one line after the sky draws the basket:

<!-- code box -->

## Your turn

The basket stops the moment the key is released. Make it slide: keep its speed
in `Game`, let the keys change that speed, and slow it down a little at each
step.
