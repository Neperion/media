---
title: Stars to catch
summary: Step 3 of a small game with media: stars that fall, a score, three lives and a new game with the space bar.
---
# Stars to catch

This step makes it a game: four stars fall, each caught one is a point, and
three lost ones end it.

## What the game remembers

<!-- code star -->

<!-- code rules -->

`random` makes the numbers that place the stars. It starts from
`std.random.seed()`, so that every game is different.

## A new game

<!-- code start -->

`start` puts each star higher above the window than the one before, so they
arrive one after another. A star is faster when the score is higher.

## Falling

`step` calls `fall` while there are lives left:

<!-- code fall -->

A star counts as caught when it is above the basket's width and has reached its
height. It isn't removed: it goes back to the top, so there are always four.

## The score

There is no way to draw letters yet, so the score goes in the window's title.
In this page it is hidden, but on a desktop you see it.

<!-- code score -->

The space bar starts again when the game is over, in the case for `.key`:

<!-- code again -->

## A disc

The stars are discs for now. Every pixel whose distance to the middle is less
than the radius is part of it:

<!-- code disc -->

## Your turn

Make every tenth star special: another colour, faster, and worth five points.
