---
title: Controller test
summary: Test an Xbox, PlayStation or Switch controller or Joy-Cons in the browser: every button, stick drift, triggers and rumble. No controller? Simulate one.
---
# Controller test

<p class="lead">Connect a controller by cable or Bluetooth, then press one of its buttons: browsers hide it until you do.</p>

<section class="unit" data-bench="gamepad" aria-label="Controller test"></section>

<div class="about">
<div>

## Every button

Press them all once. The list under the picture gets shorter as each one
answers, and "Copy a report" gives you the result as text, for a seller or a
repair shop. The Xbox, PlayStation or Home button often stays with the
system, so the list doesn't wait for it.

## Sticks that drift

Let go of both sticks for a second. A good one rests within a few percent
of the middle. Past 8 % the test says it drifts, because a character in a
game that ignores less than that would walk by itself. Push the stick to
its edge all the way round as well: the trail should make a full circle.

## Triggers and rumble

A trigger should reach 100 %. The three rumble buttons run the heavy motor,
the light one, then both.

</div>
<div>

## Two Joy-Cons

Pair both with the computer. Browsers may join a left and a right one into
a single controller. One alone shows sideways, as you would hold it. If the
top of the screen has "Controller 1" and "Controller 2", both were found,
and you can switch between them.

## It isn't found

- Press a button while this page is in front.
- Try another cable. Some only charge.
- On Linux, the browser needs the right to read the controller. Installing
  Steam's controller rules (`steam-devices`) usually gives it.
- Close programs that take controllers for themselves, such as Steam.

## In your own program

The guide's [Gamepads](guide/gamepads.md) page has the code. In a desktop
window media also reads motion sensors, touchpads, battery and lights,
which browsers don't give. This tester is
[testers/gamepad.nox](testers/gamepad.nox).

</div>
</div>

<nav class="others" aria-label="Other tests"><span>Also test:</span> <a href="gamepad.html">Controller</a> <a href="keyboard.html">Keyboard</a> <a href="mouse.html">Mouse</a> <a href="sound.html">Speakers and microphone</a> <a href="camera.html">Camera</a> <a href="touch.html">Touch and pen</a> <a href="joystick.html">Wheels and sticks</a> <a href="screen.html">Screen</a></nav>
