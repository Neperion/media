---
title: Sound
summary: Step 5 of a small game with media: make a sound in the program and play it from the side where each star fell.
---
# Sound

Each star caught now plays a note. It comes from the side where the star fell,
and it is a little higher each time, eight times in a row.

## Making a sound

A sound is a list of numbers from -1 to 1, 48,000 for each second. A pure note
is a sine wave, and it sounds plucked when it fades:

<!-- code ping -->

A recorded sound works the same way: `media.sound.decode(a, bytes)` reads a WAV,
FLAC, Ogg Vorbis, Opus or MP3 file into a `Sound`.

## The mixer

Several stars can be caught at almost the same time, so several sounds have to
play together. That is what a `Mixer` does. The speakers ask it for the next bit
of sound:

<!-- code speakers -->

<!-- code open_speakers -->

These lines go in `main`, after `start`. On a computer without speakers `open`
gives an error, and `.ok` makes that `null`: the game then plays without sound.

The speakers call `Mixer.render` on a thread of their own. The mixer is made for
that, so the game doesn't need a lock.

## Playing it

In `fall`, when a star is caught:

<!-- code play -->

`pan` goes from -1, on the left, to 1, on the right. A `pitch` of 2 is one
octave up.

A browser lets a page make sound only after a click or a key. media waits for
that by itself.

## Your turn

Play a lower note when a star is lost. `PING` with a `pitch` of 0.4 is a start.
