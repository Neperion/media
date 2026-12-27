// Pretend hardware for a page: controllers, wheels and sticks, a camera, a
// microphone, and hands for the keyboard, the mouse, a touch screen and a
// pen. A program made with media sees them the way it sees real ones, so a
// game, a tester or an automatic test can be tried without owning any:
//
//     const hardware = new PretendHardware();
//     const media = new Media(element, { hardware });
//     const pad = hardware.plug("dualsense");
//     pad.press("south");  pad.release("south");
//     pad.stick("left", 0.5, -1);  pad.trigger("right", 0.7);
//     pad.faults.drift = [0.12, 0, 0, 0];     // the left stick leans right
//     pad.unplug();
//     hardware.camera = true;                 // a test card, in place of a camera
//     const hands = hardware.hands(media);
//     hands.key("KeyA");  hands.finger(0, "down", 100, 80);
//     await hardware.play("gamepad", media, signal);  // tries everything in turn
//
// Real controllers go on working beside pretend ones. Only the program
// sees any of this: nothing reaches the rest of the page or the system.

// The standard layout's buttons, by media.PadButton's names (`misc` is
// share, capture or a touchpad's click).
export const BUTTONS = ["south", "east", "west", "north", "left_shoulder", "right_shoulder", "left_trigger", "right_trigger",
    "back", "start", "left_stick", "right_stick", "dpad_up", "dpad_down", "dpad_left", "dpad_right", "guide", "misc"];

// What a Joy-Con alone has, held sideways (a browser turns its names: its
// SL and SR are the shoulders, its L or R `back`).
const HALF = ["south", "east", "west", "north", "left_shoulder", "right_shoulder", "back", "start", "left_stick", "guide"];

// What can be plugged in: `name` and the USB numbers as browsers give
// them. `standard`: a pad with the standard layout; the others are only
// joysticks, with `buttons` and `axes` in number; `only`: the buttons of
// the standard layout a pad has, when not all.
export const DEVICES = {
    xbox: { title: "Xbox", name: "Xbox Wireless Controller", vendor: "045e", product: "0b13", standard: true, triggers: true },
    dualsense: { title: "DualSense", name: "DualSense Wireless Controller", vendor: "054c", product: "0ce6", standard: true },
    dualshock4: { title: "DualShock 4", name: "Wireless Controller", vendor: "054c", product: "09cc", standard: true },
    switchpro: { title: "Switch Pro", name: "Pro Controller", vendor: "057e", product: "2009", standard: true },
    joycons: { title: "Joy-Cons, as one", name: "Joy-Con L+R", vendor: "057e", product: "200e", standard: true },
    joycon_left: { title: "Left Joy-Con", name: "Joy-Con (L)", vendor: "057e", product: "2006", standard: true, only: [...HALF, "left_trigger"] },
    joycon_right: { title: "Right Joy-Con", name: "Joy-Con (R)", vendor: "057e", product: "2007", standard: true, only: [...HALF, "right_trigger"] },
    wheel: { title: "Racing wheel", name: "Thrustmaster T300RS Racing wheel", vendor: "044f", product: "b66e", buttons: 13, axes: 6 },
    flight: { title: "Flight stick", name: "T.16000M", vendor: "044f", product: "b10a", buttons: 16, axes: 10 },
};

const clamp = (v, low = -1, high = 1) => Math.min(Math.max(v, low), high);

// A controller that isn't there. `down` and `axes` are what its owner
// does; `faults` what is broken in it, so that a tester has something to
// find: `drift` added to each axis, `dead` buttons that never answer,
// `stuck` ones that never let go, and how far each trigger can go.
export class PretendDevice extends EventTarget {
    constructor(owner, kind) {
        super();
        this.owner = owner;
        this.kind = kind;
        this.about = DEVICES[kind];
        this.count = this.about.standard ? BUTTONS.length : this.about.buttons;
        this.down = new Array(this.count).fill(0);
        this.axes = new Array(this.about.standard ? 4 : this.about.axes).fill(0);
        this.faults = { drift: [], dead: new Set(), stuck: new Set(), reach: [1, 1] };
    }

    // `button`: a name of BUTTONS, or a joystick button's number.
    number(button) { return typeof button === "number" ? button : BUTTONS.indexOf(button); }
    has(button) { return this.about.only?.includes(button) ?? true; }
    press(button, value = 1) { if (this.has(button)) this.down[this.number(button)] = clamp(value, 0); }
    release(button) { this.down[this.number(button)] = 0; }
    trigger(side, value) { this.press(side === "left" ? "left_trigger" : "right_trigger", value); }
    // Right and down are positive, as in the browser.
    stick(side, x, y) {
        const at = side === "left" ? 0 : 2;
        this.axes[at] = clamp(x);
        this.axes[at + 1] = clamp(y);
    }
    axis(number, value) { this.axes[number] = clamp(value); }
    // Hands off.
    rest() { this.down.fill(0); this.axes.fill(0); }
    unplug() { this.owner.devices.delete(this); }

    // As navigator.getGamepads() has it, now.
    snapshot(index) {
        const { name, vendor, product, standard, triggers } = this.about;
        const { drift, dead, stuck, reach } = this.faults;
        const buttons = this.down.map((v, i) => {
            const id = standard ? BUTTONS[i] : i;
            let value = stuck.has(id) ? 1 : dead.has(id) ? 0 : v;
            if (standard && (i === 6 || i === 7)) value = Math.min(value, reach[i - 6]);
            return { pressed: value > (standard && (i === 6 || i === 7) ? 0.1 : 0.5), touched: value > 0, value };
        });
        const actuator = standard && {
            effects: triggers ? ["dual-rumble", "trigger-rumble"] : ["dual-rumble"],
            playEffect: (kind, effect) => {
                this.dispatchEvent(new CustomEvent("rumble", { detail: { kind, ...effect } }));
                return Promise.resolve("complete");
            },
        };
        return {
            id: `${name} (${standard ? "STANDARD GAMEPAD " : ""}Vendor: ${vendor} Product: ${product})`,
            index, connected: true, mapping: standard ? "standard" : "", timestamp: performance.now(),
            axes: this.axes.map((v, i) => clamp(v + (drift[i] ?? 0))), buttons, vibrationActuator: actuator || undefined,
        };
    }
}

export class PretendHardware {
    constructor() {
        this.devices = new Set();
        this.camera = false;            // cameras asked for are the test card
        this.microphone = false;        // microphones asked for are a made-up voice
        // what media.js asks in place of navigator.mediaDevices
        this.mediaDevices = {
            addEventListener: (...a) => navigator.mediaDevices?.addEventListener(...a),
            removeEventListener: (...a) => navigator.mediaDevices?.removeEventListener(...a),
            enumerateDevices: () => this.listDevices(),
            getUserMedia: (want) => {
                if (want.video && this.camera) return Promise.resolve(testCard(want.video));
                if (want.audio && this.microphone) return madeUpVoice();
                return navigator.mediaDevices?.getUserMedia(want) ?? Promise.reject(new DOMException("no devices here", "NotFoundError"));
            },
        };
    }

    // Plugs in a device of DEVICES.
    plug(kind) {
        const device = new PretendDevice(this, kind);
        this.devices.add(device);
        return device;
    }

    // The real gamepads, then the pretend ones from index 4 on (a browser
    // gives real ones 0 to 3).
    getGamepads() {
        const all = [...(navigator.getGamepads?.() ?? [])];
        let at = Math.max(4, all.length);
        for (const device of this.devices) {
            // each keeps its index: another's leaving isn't its own
            device.index ??= at + this.free(at);
            all[device.index] = device.snapshot(device.index);
        }
        return all;
    }

    free(from) {
        const taken = new Set([...this.devices].map((d) => d.index));
        let i = 0;
        while (taken.has(from + i)) i++;
        return i;
    }

    async listDevices() {
        const real = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) ?? [];
        const pretend = [];
        if (this.camera) pretend.push({ kind: "videoinput", deviceId: "pretend-camera", groupId: "pretend", label: "Pretend camera" });
        if (this.microphone) pretend.push({ kind: "audioinput", deviceId: "pretend-microphone", groupId: "pretend", label: "Pretend microphone" });
        const covered = (d) => (this.camera && d.kind === "videoinput") || (this.microphone && d.kind === "audioinput");
        return [...pretend, ...real.filter((d) => !covered(d))];
    }

    // Hands on the program's first window.
    hands(media) { return new PretendHands(media); }

    // Tries everything a device has, in turn, until done or `signal` stops
    // it: "gamepad" and "joystick" use the devices plugged in; "keyboard",
    // "mouse", "touch", "pen" and "piano" the program's window.
    async play(what, media, signal) {
        const wait = (ms) => new Promise((go, stop) => {
            if (signal?.aborted) { stop(signal.reason); return; }
            const end = () => { clearTimeout(timer); stop(signal.reason); };
            const timer = setTimeout(() => { signal?.removeEventListener("abort", end); go(); }, ms);
            signal?.addEventListener("abort", end, { once: true });
        });
        const hands = this.hands(media);
        try {
            await ROUTINES[what](this, hands, wait);
        } catch (e) {
            if (!signal?.aborted) throw e;
        } finally {
            for (const device of this.devices) device.rest();
            hands.letGo();
        }
    }
}

// The keys of a US keyboard: what each types, alone and with Shift.
const TYPES = { Space: "  ", Minus: "-_", Equal: "=+", BracketLeft: "[{", BracketRight: "]}", Backslash: "\\|", Semicolon: ";:",
    Quote: "'\"", Backquote: "`~", Comma: ",<", Period: ".>", Slash: "/?" };
[..."abcdefghijklmnopqrstuvwxyz"].forEach((c) => { TYPES["Key" + c.toUpperCase()] = c + c.toUpperCase(); });
[...")!@#$%^&*("].forEach((c, i) => { TYPES["Digit" + i] = i + c; });

// Fingers for the keys, the mouse, a touch screen and a pen, on a
// program's first window. Places are in CSS pixels from its corner.
export class PretendHands {
    constructor(media) {
        this.media = media;
        this.held = new Set();          // keys
        this.touching = new Map();      // fingers, and where
        this.at = [0, 0];               // the mouse
        this.pressed = 0;               // its buttons
        this.penNear = false;
    }

    get window() { return this.media.windows.find((w) => w); }
    get canvas() { return this.window?.canvas; }
    get size() { return [this.canvas?.clientWidth ?? 0, this.canvas?.clientHeight ?? 0]; }

    // Presses the key (a KeyboardEvent's `code`), or lets it go.
    key(code, down = true) {
        const w = this.window;
        if (!w) return;
        if (down) this.held.add(code); else this.held.delete(code);
        const shiftKey = this.held.has("ShiftLeft") || this.held.has("ShiftRight");
        const key = TYPES[code]?.[shiftKey ? 1 : 0] ?? code.replace(/(Left|Right)$/, "");
        const target = w.textOn && w.input ? w.input : w.canvas;
        target.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", {
            code, key, shiftKey, ctrlKey: this.held.has("ControlLeft") || this.held.has("ControlRight"),
            altKey: this.held.has("AltLeft") || this.held.has("AltRight"), metaKey: this.held.has("MetaLeft"), cancelable: true,
        }));
    }

    pointer(kind, x, y, more) {
        const c = this.canvas;
        if (!c) return;
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new PointerEvent(kind, { clientX: r.left + x, clientY: r.top + y, cancelable: true, pointerType: "mouse", pointerId: 9001, isPrimary: true, button: -1, ...more }));
    }

    move(x, y) {
        if (!this.inside) { this.inside = true; this.pointer("pointerenter", x, y); }
        this.pointer("pointermove", x, y, { movementX: x - this.at[0], movementY: y - this.at[1], buttons: this.pressed });
        this.at = [x, y];
    }
    // `button`: 0 left, 1 middle, 2 right, 3 back, 4 forward.
    button(button, down) {
        const bit = [1, 4, 2, 8, 16][button];
        this.pressed = down ? this.pressed | bit : this.pressed & ~bit;
        this.pointer(down ? "pointerdown" : "pointerup", ...this.at, { button, buttons: this.pressed });
    }
    // `notches` of the wheel, up for positive.
    wheel(notches) {
        const event = new WheelEvent("wheel", { deltaY: -100 * notches, cancelable: true });
        Object.defineProperty(event, "pretend", { value: true });
        this.canvas?.dispatchEvent(event);
    }

    // Finger `id` ("down", "move" or "up") at (x, y).
    finger(id, phase, x, y, pressure = 0.5) {
        const first = phase === "down" ? this.touching.size === 0 : this.touching.keys().next().value === id;
        if (phase === "up") this.touching.delete(id); else this.touching.set(id, [x, y]);
        this.pointer("pointer" + phase, x, y, { pointerType: "touch", pointerId: 9100 + id, isPrimary: first, pressure: phase === "up" ? 0 : pressure, button: phase === "move" ? -1 : 0, buttons: phase === "up" ? 0 : 1 });
    }

    // A pen at (x, y): near when `pressure` is 0, drawing above that.
    // `more`: tiltX, tiltY, twist, eraser.
    pen(x, y, pressure = 0, { tiltX = 0, tiltY = 0, twist = 0, eraser = false } = {}) {
        const tip = eraser ? 32 : 1;
        const say = (kind, button, buttons) => this.pointer(kind, x, y, { pointerType: "pen", pointerId: 9200, pressure, tiltX, tiltY, twist, button, buttons });
        if (!this.penNear) { this.penNear = true; say("pointerenter", -1, 0); }
        const was = this.penDown ?? 0;
        if (was && was !== (pressure > 0 ? tip : 0)) { say("pointerup", was === 32 ? 5 : 0, 0); this.penDown = 0; }
        if (pressure > 0 && !this.penDown) { this.penDown = tip; say("pointerdown", eraser ? 5 : 0, tip); }
        say("pointermove", -1, pressure > 0 ? tip : 0);
    }
    penAway() {
        if (!this.penNear) return;
        this.penNear = false;
        this.penDown = 0;
        this.pointer("pointerleave", 0, 0, { pointerType: "pen", pointerId: 9200, pressure: 0 });
    }

    // Drops files on the window at (x, y).
    drop(files, x, y) {
        const c = this.canvas;
        if (!c) return;
        const data = new DataTransfer();
        for (const file of files) data.items.add(file);
        const r = c.getBoundingClientRect();
        for (const kind of ["dragenter", "dragover", "drop"]) {
            c.dispatchEvent(new DragEvent(kind, { cancelable: true, clientX: r.left + x, clientY: r.top + y, dataTransfer: data }));
        }
    }

    letGo() {
        for (const code of [...this.held]) this.key(code, false);
        for (const [id, [x, y]] of [...this.touching]) this.finger(id, "up", x, y);
        for (let b = 0; b < 5; b++) if (this.pressed & [1, 4, 2, 8, 16][b]) this.button(b, false);
        this.penAway();
        if (this.inside) { this.inside = false; this.pointer("pointerleave", ...this.at); }
    }
}

const ROWS = [
    "Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 PrintScreen ScrollLock Pause",
    "Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Insert Home PageUp NumLock NumpadDivide NumpadMultiply NumpadSubtract",
    "Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash Delete End PageDown Numpad7 Numpad8 Numpad9 NumpadAdd",
    "CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter Numpad4 Numpad5 Numpad6",
    "ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ArrowUp Numpad1 Numpad2 Numpad3 NumpadEnter",
    "ControlLeft MetaLeft AltLeft Space AltRight MetaRight ContextMenu ControlRight ArrowLeft ArrowDown ArrowRight Numpad0 NumpadDecimal",
].map((row) => row.split(" "));

const ROUTINES = {
    async gamepad(hardware, hands, wait) {
        const pads = [...hardware.devices].filter((d) => d.about.standard);
        const all = (f) => { for (const pad of pads) f(pad); };
        await wait(300);
        for (const button of BUTTONS) {
            if (button.endsWith("_trigger") || !pads.some((p) => p.has(button))) continue;
            all((p) => p.press(button));
            await wait(170);
            all((p) => p.release(button));
            await wait(50);
        }
        for (const side of ["left", "right"]) {
            for (let i = 0; i <= 24; i++) { all((p) => p.trigger(side, Math.sin(i / 24 * Math.PI))); await wait(25); }
        }
        for (let i = 0; i <= 70; i++) {
            const turn = i / 70 * Math.PI * 4, far = Math.min(1, i / 8, (70 - i) / 8);
            all((p) => { p.stick("left", Math.cos(turn) * far, Math.sin(turn) * far); p.stick("right", Math.cos(-turn) * far, Math.sin(-turn) * far); });
            await wait(25);
        }
    },
    async joystick(hardware, hands, wait) {
        const sticks = [...hardware.devices].filter((d) => !d.about.standard);
        const all = (f) => { for (const s of sticks) f(s); };
        await wait(300);
        for (let i = 0; i <= 90; i++) {
            all((s) => s.axes.forEach((_, a) => s.axis(a, Math.sin((i / 90 - a * 0.06) * Math.PI * 4) * Math.min(1, i / 10, (90 - i) / 10))));
            await wait(25);
        }
        for (let b = 0; b < 16; b++) {
            all((s) => { if (b < s.count) s.press(b); });
            await wait(110);
            all((s) => { if (b < s.count) s.release(b); });
        }
    },
    async keyboard(hardware, hands, wait) {
        for (const c of "hello from media ") {
            const code = c === " " ? "Space" : "Key" + c.toUpperCase();
            hands.key(code);
            await wait(60);
            hands.key(code, false);
            await wait(35);
        }
        // every key, a wave three wide across the board
        for (const row of ROWS) {
            for (let i = 0; i < row.length + 2; i++) {
                if (i < row.length) hands.key(row[i]);
                await wait(22);
                if (i >= 2) hands.key(row[i - 2], false);
            }
        }
    },
    async mouse(hardware, hands, wait) {
        const [w, h] = hands.size;
        const at = (i) => [w * (0.33 + 0.22 * Math.sin(i / 60 * Math.PI * 2)), h * (0.42 + 0.16 * Math.sin(i / 30 * Math.PI * 2))];
        for (let i = 0; i <= 120; i++) { hands.move(...at(i)); await wait(16); }
        for (const button of [0, 1, 2, 3, 4]) {
            hands.button(button, true);
            await wait(170);
            hands.button(button, false);
            await wait(90);
        }
        for (const notch of [1, 1, 1, -1, -1, -1]) { hands.wheel(notch); await wait(110); }
    },
    async touch(hardware, hands, wait) {
        const [w, h] = hands.size;
        const wide = w >= 720;
        const area = [w * (wide ? 0.35 : 0.5), h * (wide ? 0.55 : 0.42)];
        const place = (n, i) => {
            const turn = n / 5 * Math.PI * 2 + i / 70 * Math.PI * 2, far = (0.55 + 0.45 * Math.sin(i / 70 * Math.PI * 3 + n)) * Math.min(w * (wide ? 0.26 : 0.36), h * 0.3);
            return [area[0] + Math.cos(turn) * far, area[1] + Math.sin(turn) * far];
        };
        for (let n = 0; n < 5; n++) { hands.finger(n, "down", ...place(n, 0)); await wait(130); }
        for (let i = 0; i <= 100; i++) {
            for (let n = 0; n < 5; n++) hands.finger(n, "move", ...place(n, i));
            await wait(18);
        }
        for (let n = 0; n < 5; n++) { hands.finger(n, "up", ...place(n, 100)); await wait(90); }
    },
    async pen(hardware, hands, wait) {
        const [w, h] = hands.size;
        const wide = w >= 720;
        for (let i = -10; i <= 100; i++) {
            const t = Math.max(i, 0) / 100;
            const x = w * (wide ? 0.08 + 0.52 * t : 0.12 + 0.76 * t), y = h * (0.5 + 0.13 * Math.sin(t * Math.PI * 5));
            hands.pen(x, y, i <= 0 || i === 100 ? 0 : 0.08 + 0.92 * Math.abs(Math.sin(t * Math.PI * 2.5)), { tiltX: Math.round(40 * Math.sin(t * 6)), tiltY: -20, twist: Math.round(t * 180) });
            await wait(20);
        }
    },
    async piano(hardware, hands, wait) {
        // the scale up, then its chord
        for (const c of "ASDFGHJK") {
            hands.key("Key" + c);
            await wait(190);
            hands.key("Key" + c, false);
            await wait(25);
        }
        for (const c of "ADGK") hands.key("Key" + c);
        await wait(900);
    },
};

// A camera's stream: a test card with the time, a turning hand and words
// that read the right way only when the picture isn't mirrored.
function testCard({ width, height, frameRate }) {
    const canvas = document.createElement("canvas");
    canvas.width = width?.ideal ?? 640;
    canvas.height = height?.ideal ?? 480;
    const c = canvas.getContext("2d");
    const { width: w, height: h } = canvas;
    const bars = ["#e8e8e8", "#d9c93f", "#3fc6cf", "#46b84d", "#c04ac7", "#cf4040", "#3f51cf"];
    const draw = () => {
        const t = performance.now() / 1000;
        bars.forEach((color, i) => { c.fillStyle = color; c.fillRect(Math.floor(i * w / 7), 0, Math.ceil(w / 7), h * 0.72); });
        for (let i = 0; i < 12; i++) { const v = Math.round(i / 11 * 255); c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.floor(i * w / 12), h * 0.72, Math.ceil(w / 12), h * 0.28); }
        const r = h * 0.27, x = w / 2, y = h * 0.42;
        c.fillStyle = "#14161c";
        c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
        c.fillStyle = "#ff5a1f";
        c.beginPath(); c.moveTo(x, y); c.arc(x, y, r * 0.94, -Math.PI / 2, -Math.PI / 2 + (t % 1) * Math.PI * 2); c.fill();
        c.fillStyle = "#14161c";
        c.beginPath(); c.arc(x, y, r * 0.78, 0, 7); c.fill();
        c.fillStyle = "#fff";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = `700 ${h * 0.075}px system-ui, sans-serif`;
        c.fillText("Pretend", x, y - h * 0.05);
        c.fillText("camera", x, y + h * 0.04);
        c.font = `500 ${h * 0.045}px ui-monospace, monospace`;
        c.fillText(new Date().toLocaleTimeString(), x, y + h * 0.13);
    };
    draw();
    const timer = setInterval(draw, 1000 / (frameRate?.ideal ?? 30));
    const stream = canvas.captureStream();
    const [track] = stream.getVideoTracks();
    Object.defineProperty(track, "label", { value: "Pretend camera" });
    const stop = track.stop.bind(track);
    track.stop = () => { clearInterval(timer); stop(); };
    return stream;
}

// A microphone's stream: a hum that rises and falls in syllables.
async function madeUpVoice() {
    const context = new AudioContext();
    await context.resume().catch(() => { });
    const out = context.createMediaStreamDestination();
    const level = context.createGain();
    level.gain.value = 0;
    const tone = context.createOscillator();
    tone.type = "sawtooth";
    tone.frequency.value = 150;
    const mouth = context.createBiquadFilter();
    mouth.type = "bandpass";
    mouth.Q.value = 2;
    tone.connect(mouth).connect(level).connect(out);
    tone.start();
    const speak = () => {
        const now = context.currentTime;
        for (let i = 0; i < 5; i++) {
            const at = now + i * 0.22;
            level.gain.setTargetAtTime(i === 4 ? 0 : 0.5 + Math.random() * 0.4, at, 0.03);
            level.gain.setTargetAtTime(0, at + 0.12, 0.04);
            tone.frequency.setTargetAtTime(120 + Math.random() * 90, at, 0.05);
            mouth.frequency.setTargetAtTime(400 + Math.random() * 1200, at, 0.04);
        }
    };
    speak();
    const timer = setInterval(speak, 1300);
    const [track] = out.stream.getAudioTracks();
    const stop = track.stop.bind(track);
    track.stop = () => { clearInterval(timer); stop(); context.close(); };
    return out.stream;
}
