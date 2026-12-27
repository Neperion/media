---
title: A picture and a font
summary: Step 6 of a small game with media: draw a PNG picture and write the score with a font.
---
# A picture and a font

The last thing to add to the game is its look: a drawn star in place of the
disc, and the score on the screen.

## Files in the program

<!-- code assets -->

`builtin.read_file` reads a file while the program is compiled and puts it
inside. The game stays one file, with nothing to install beside it. You can take
[star.png](site/tutorials/game/star.png) and
[font.ttf](site/tutorials/game/font.ttf) for your own copy.

They are read when the game starts, in `main`:

<!-- code load -->

`image.decode` finds the format from the first bytes: PNG, JPEG, WebP, GIF and
others work the same way. `.ok` stops the program if the file can't be read.
That is right here, because the file is part of the program.

## The star

<!-- code picture_proc -->

The edge of the star is partly see-through. `blend` mixes its colour with the
sky behind it, so the edge is smooth.

<!-- code pictures -->

## The score

`media.text` reads the font and turns each letter into a small picture of how
much each pixel is covered:

<!-- code write -->

The pen starts at `x` and moves on by the width of each letter. This draws every
letter again for each frame, which is fine for a few words. A program with a lot
of text keeps the drawn letters in an `Atlas`.

<!-- code words -->

Now that the score is on the screen, the title doesn't have to show it, and
`show_score` is gone.

## Your turn

Show the lives as small stars at the top right instead of a number.
