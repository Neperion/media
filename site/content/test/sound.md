---
title: Speaker and microphone test
summary: Hear whether the left and right speakers work, play any tone and see what your microphone hears, in the browser.
---
# Speaker and microphone test

<p class="lead">Press "Left", then "Right". Each should come from its own side.</p>

<section class="unit" data-bench="sound" aria-label="Speaker and microphone test"></section>

<div class="about">
<div>

## Speakers

If both sides play the same, the sound is mixed to mono somewhere: a
Bluetooth headset in call mode does that, and so does an accessibility
setting. Sweep "Pitch" with "Playing" ticked to hear where small speakers
give up or something rattles. Start with the volume low.

</div>
<div>

## Microphone

Tick "Listening". The browser asks first. The wave should move when you
speak and lie almost flat when you don't. The sound is only drawn: it isn't
recorded, played back or sent.

## In your own program

A program is asked for blocks of samples, or uses the mixer. See
[Sound](guide/sound.md). This tester is
[testers/sound.nox](testers/sound.nox).

</div>
</div>

<nav class="others" aria-label="Other tests"><span>Also test:</span> <a href="gamepad.html">Controller</a> <a href="keyboard.html">Keyboard</a> <a href="mouse.html">Mouse</a> <a href="sound.html">Speakers and microphone</a> <a href="camera.html">Camera</a> <a href="touch.html">Touch and pen</a> <a href="joystick.html">Wheels and sticks</a> <a href="screen.html">Screen</a></nav>
