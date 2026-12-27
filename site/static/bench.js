// The panel where media's programs run: a dark screen set in a device.
// `<section data-bench="gamepad">` runs run/gamepad.wasm there;
// `data-bench="home"` has a jack for each kind of device beside the screen,
// with a lamp that lights when the page sees one, and shows whichever is
// used. Nothing is simulated by itself: pretend hardware
// (js/media-pretend.js) waits in a closed line under the screen, and goes
// when the real thing is plugged in.
import { load } from "./run/nox.js";
import { Media } from "./run/media.js";
import { PretendHardware, DEVICES, BUTTONS } from "./run/media-pretend.js";

const root = new URL(".", import.meta.url);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Each program, and how tall its screen is: beside a desk, and on a phone.
const PROGRAMS = {
    keyboard: { name: "Keyboard", hint: "Press any key", tall: [620, 610] },
    mouse: { name: "Mouse", hint: "Move it", tall: [640, 860] },
    gamepad: { name: "Controller", hint: "Plug it in, press a button", tall: [680, 940] },
    joystick: { name: "Wheel or stick", hint: "Plug it in, press a button", tall: [560, 720] },
    touch: { name: "Touch or pen", hint: "Touch the screen", tall: [600, 620] },
    sound: { name: "Sound", hint: "Speakers and microphone", tall: [740, 1240] },
    camera: { name: "Camera", hint: "Off until you turn it on", tall: [640, 520] },
    window: { name: "Screen", hint: "", tall: [700, 1400], page: "screen" },
    files: { name: "Files", hint: "Drop some", tall: [600, 720] },
    pictures: { name: "Pictures", hint: "", tall: [640, 900] },
    sounds: { name: "Sound files", hint: "", tall: [560, 760] },
    letters: { name: "Letters", hint: "", tall: [640, 760] },
};
const JACKS = ["keyboard", "mouse", "gamepad", "joystick", "touch", "sound", "camera", "window"];

// el("button", { class: "x", onclick }, child, "text")
function el(tag, props = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
        else if (v === true) e.setAttribute(k, "");
        else if (v !== false && v != null) e.setAttribute(k, v);
    }
    e.append(...children.filter((c) => c != null));
    return e;
}

// The test a real controller goes to.
const testOf = (pad) => pad.mapping === "standard" ? "gamepad" : "joystick";

class Bench {
    constructor(section) {
        this.home = section.dataset.bench === "home";
        this.hardware = new PretendHardware();
        this.media = null;
        this.program = null;
        this.turn = 0;              // of `show`: only the last one goes on
        this.playing = null;        // an AbortController while something plays by itself
        this.chosen = false;        // a jack was picked by hand: the screen stays on it
        this.app = el("div", { class: "app" });
        this.wait = el("p", { class: "wait", role: "status" }, "Loading");
        this.tag = el("p", { class: "tag", hidden: true }, "Simulated");
        this.screen = el("div", { class: "screen" }, this.app, this.wait, this.tag);
        this.pretend = el("div");
        this.sim = el("details", { class: "sim", hidden: true, ontoggle: () => { if (!this.sim.open) this.real(); } },
            el("summary", {}, "Don't have one? Simulate it"), this.pretend);
        this.jacks = el("div", { class: "jacks", role: "group", "aria-label": "Devices" });
        section.replaceChildren(el("div", { class: "face" }, this.screen, this.home ? this.jacks : null),
            el("div", { class: "under" }, el("p", {}, "Nothing you press, say or show leaves this page."),
                el("button", { type: "button", hidden: !document.fullscreenEnabled, onclick: () => this.app.requestFullscreen?.().then(() => this.media?.windows.find((w) => w)?.canvas.focus()) }, "Full screen")),
            this.sim);
        // the program's keys are its own (`/` would open the search)
        this.app.addEventListener("keydown", (e) => e.stopPropagation());
        this.section = section;
        this.visible = true;
        new IntersectionObserver(([entry]) => {
            this.visible = entry.isIntersecting;
            if (this.visible) this.media?.resume(); else this.media?.pause();
        }, { rootMargin: "100px" }).observe(this.screen);
        new ResizeObserver(() => this.fit()).observe(this.screen);
        this.follow();
        if (this.home) this.wire();
        else this.show(section.dataset.bench);
        setInterval(() => this.look(), 250);
    }

    fit() {
        const about = PROGRAMS[this.program];
        if (about) this.app.style.height = `${about.tall[this.app.clientWidth < 720 ? 1 : 0]}px`;
    }

    // Runs `name` on the screen, in place of what was there.
    async show(name, focus = false) {
        if (this.program === name) return;
        const turn = ++this.turn;
        this.real();
        this.sim.open = false;
        this.program = name;
        this.wait.hidden = false;
        this.wait.textContent = `Loading ${PROGRAMS[name].name.toLowerCase()}`;
        for (const jack of this.jacks.children) jack.setAttribute("aria-pressed", String(jack.dataset.of === name));
        this.media?.stop();
        this.media = null;
        this.fit();
        const media = new Media(this.app, { embedded: true, hardware: this.hardware });
        try {
            const program = await load(fetch(new URL(`run/${name}.wasm`, root)), media.imports());
            if (turn !== this.turn) { media.stop(); return; }
            this.media = media;
            await media.start(program);
            // rubbing the screen tests it, on its own page: it doesn't scroll
            if (name === "touch" && !this.home) for (const w of media.windows) if (w) w.canvas.style.touchAction = "none";
        } catch (e) {
            console.error(e);
            media.stop();
            if (turn === this.turn) { this.wait.textContent = "This didn't load. Reload the page to try again."; this.program = null; }
            return;
        }
        if (turn !== this.turn) return;
        this.wait.hidden = true;
        if (!this.visible) media.pause();
        if (focus) media.windows.find((w) => w)?.canvas.focus({ preventScroll: true });
        this.pretend.replaceChildren(...(SIMS[name]?.(this) ?? []));
        this.sim.hidden = !this.pretend.childElementCount;
    }

    // Nothing simulated any more: what is plugged in or playing stops.
    real() {
        this.stopPlaying();
        for (const b of this.pretend.querySelectorAll('[aria-pressed="true"]:not(.play)')) b.click();
    }

    // Plays a routine of the pretend hardware, again and again if `loop`.
    async play(what, { loop = false, button = null } = {}) {
        this.stopPlaying();
        const mine = this.playing = new AbortController();
        const label = button?.textContent;
        if (button) { button.textContent = "Stop"; button.setAttribute("aria-pressed", "true"); }
        do {
            if (this.media && this.visible) await this.hardware.play(what, this.media, mine.signal);
            if (loop) await new Promise((go) => setTimeout(go, 900));
        } while (loop && !mine.signal.aborted);
        if (button) { button.textContent = label; button.removeAttribute("aria-pressed"); }
        if (this.playing === mine) this.playing = null;
    }
    stopPlaying() { this.playing?.abort(); this.playing = null; }

    // What the lamps and the "Simulated" sign say.
    look() {
        const h = this.hardware;
        this.tag.hidden = !(h.devices.size || this.playing || h.camera || h.microphone);
        if (!this.home) return;
        const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
        const all = this.seen;
        all.gamepad = pads.filter((p) => p.mapping === "standard").map((p) => p.id.replace(/\s*\(.*$/, "").replace(/^\w{4}-\w{4}-/, "")).join(", ");
        all.joystick = pads.filter((p) => p.mapping !== "standard").map((p) => p.id.replace(/\s*\(.*$/, "").replace(/^\w{4}-\w{4}-/, "")).join(", ");
        all.sound = this.media?.sound?.context.state === "running" && this.program === "sound" ? "Playing" : "";
        all.camera = !h.camera && this.media?.cameras.some((c) => c?.state === 1) ? "On" : "";
        all.window = `${Math.round(screen.width * devicePixelRatio)} × ${Math.round(screen.height * devicePixelRatio)}`;
        // a controller seen before, used again
        const used = pads.find((p) => p.buttons.some((b) => b.pressed));
        if (used && this.program !== "gamepad" && this.program !== "joystick") this.use(testOf(used));
        for (const jack of this.jacks.children) {
            const now = all[jack.dataset.of];
            jack.classList.toggle("lit", Boolean(now));
            const small = jack.querySelector("small"), text = now || PROGRAMS[jack.dataset.of].hint;
            if (small.textContent !== text) small.textContent = text;
        }
    }

    // Real hardware first: a controller sends the pretend ones away, and the
    // keys go to the keyboard's test before anyone clicks it.
    follow() {
        addEventListener("gamepadconnected", (e) => {
            this.sim.open = false;
            this.real();
            if (!this.home) return;
            this.chosen = false;            // (plugging one in is a choice too)
            this.use(testOf(e.gamepad));
        });
        addEventListener("keydown", (e) => {
            if (!e.isTrusted || e.ctrlKey || e.metaKey || e.altKey || !this.visible || e.target.closest?.("input, textarea, select, dialog, .app")) return;
            const typing = /^(Key|Digit)/.test(e.code);
            // (a button or a link keeps Space and Enter, the page keeps Tab)
            if (!typing && (this.home || e.target !== document.body || e.code === "Tab")) return;
            if (this.home && typing) this.use("keyboard", true);
            const canvas = this.program === "keyboard" && this.media?.windows.find((w) => w)?.canvas;
            if (!canvas) return;
            e.stopPropagation();
            canvas.focus({ preventScroll: true });          // (what it types goes there too)
            if (!canvas.dispatchEvent(new KeyboardEvent("keydown", e))) e.preventDefault();
        }, true);
    }
    // The home page's screen follows what is used, until a jack is picked.
    use(name, focus = false) { if (!this.chosen && this.visible) this.show(name, focus); }

    // The home page: the jacks, and the screen following what is used.
    wire() {
        this.seen = {};
        for (const id of JACKS) {
            this.jacks.append(el("button", { type: "button", "data-of": id, "aria-pressed": "false", onclick: () => { this.chosen = true; this.show(id, true); } },
                el("i"), el("span", {}, el("b", {}, PROGRAMS[id].name), el("small", {}, PROGRAMS[id].hint))));
        }
        addEventListener("keydown", (e) => {
            if (!e.isTrusted || e.ctrlKey || e.metaKey || e.altKey) return;
            this.seen.keyboard = e.code;
        }, true);
        addEventListener("pointermove", (e) => {
            if (!e.isTrusted) return;
            if (e.pointerType === "mouse") this.seen.mouse = `${Math.round(e.clientX)}, ${Math.round(e.clientY)}`;
            else this.seen.touch = e.pointerType === "pen" ? "Pen" : "Finger";
            // (a finger may only be scrolling, a pen comes to write)
            if (e.pointerType === "pen") this.use("touch");
        }, { passive: true, capture: true });
        addEventListener("pointerdown", (e) => {
            if (e.isTrusted && e.pointerType !== "mouse") this.seen.touch = e.pointerType === "pen" ? "Pen" : "Finger";
        }, { passive: true, capture: true });
        // what is at hand: a phone's screen, a computer's keyboard
        this.show(matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard");
    }
}

// ------------------------------------------------------------ pretend hardware

const line = (title, ...children) => el("div", { class: "line" }, el("p", {}, title), el("div", { class: "keys" }, ...children));
const player = (bench, what, label, before) => el("button", { type: "button", class: "play", onclick(e) {
    if (e.target.hasAttribute("aria-pressed")) { bench.stopPlaying(); return; }
    before?.();
    bench.play(what, { button: e.target });
} }, label);

const LABELS = {
    xbox: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS", "↑", "↓", "←", "→", "Guide", "Share"],
    sony: ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", "↑", "↓", "←", "→", "PS", "Touchpad"],
    nintendo: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "−", "+", "LS", "RS", "↑", "↓", "←", "→", "Home", "Capture"],
    joycon_left: ["←", "↓", "↑", "→", "SL", "SR", "ZL", "", "L", "−", "Stick", "", "", "", "", "", "Capture", ""],
    joycon_right: ["A", "X", "B", "Y", "SL", "SR", "", "ZR", "R", "+", "Stick", "", "", "", "", "", "Home", ""],
};
const labels = (kind) => LABELS[kind] ?? (/^dual/.test(kind) ? LABELS.sony : /^(switch|joycon)/.test(kind) ? LABELS.nintendo : LABELS.xbox);

// Devices to plug in, and what to do with the last one plugged.
function plugs(bench, kinds, what) {
    const plugged = new Map();
    const hands = el("div", { class: "hands" });
    const redraw = () => {
        const last = [...plugged.values()].at(-1);
        hands.replaceChildren(...(last ? handle(bench, last, what) : []));
    };
    const chips = kinds.map((kind) => el("button", { type: "button", "data-kind": kind, "aria-pressed": "false", onclick(e) {
        const chip = e.currentTarget;
        if (plugged.has(kind)) { plugged.get(kind).unplug(); plugged.delete(kind); if (!plugged.size) bench.stopPlaying(); }
        else {
            const device = bench.hardware.plug(kind);
            plugged.set(kind, device);
            device.addEventListener("rumble", ({ detail }) => {
                chip.getAnimations().forEach((a) => a.cancel());
                const far = 1 + 3 * Math.max(detail.strongMagnitude, detail.weakMagnitude, detail.leftTrigger ?? 0, detail.rightTrigger ?? 0);
                if (!calm.matches) chip.animate([{ translate: `-${far}px` }, { translate: `${far}px` }], { duration: 50, iterations: detail.duration / 50 });
            });
        }
        chip.setAttribute("aria-pressed", String(plugged.has(kind)));
        redraw();
    } }, DEVICES[kind].title));
    return [line("Plug in a pretend one", ...chips), hands];
}

// Its buttons to hold, its sticks to drag, and what can be wrong with it.
function handle(bench, device, what) {
    const standard = device.about.standard;
    const names = standard ? labels(device.kind) : device.down.map((_, i) => String(i));
    const hold = (button, label) => {
        const up = () => device.release(button);
        return el("button", { type: "button", onpointerdown: (e) => { bench.stopPlaying(); e.currentTarget.setPointerCapture(e.pointerId); device.press(button); }, onpointerup: up, onpointercancel: up,
            onkeydown: (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); bench.stopPlaying(); device.press(button); } }, onkeyup: up, onblur: up }, label);
    };
    const buttons = names.map((label, i) => label && device.has(standard ? BUTTONS[i] : i) ? hold(standard ? BUTTONS[i] : i, label) : null);
    const out = [line("Hold its buttons", player(bench, what, "Try everything"), ...buttons)];
    if (standard) {
        const alone = Boolean(device.about.only);
        const sticks = el("div", { class: "sticks" }, thumb(bench, device, "left", alone ? "Stick" : "Left stick"), alone ? null : thumb(bench, device, "right", "Right stick"));
        const f = device.faults;
        const say = (v) => `${Math.round(v * 100)}%`;
        const slide = (label, max, value, set) => {
            const number = el("output", {}, say(value));
            return el("label", {}, el("span", {}, label), el("input", { type: "range", min: 0, max, step: 0.01, value, oninput: (e) => { set(+e.target.value); number.textContent = say(+e.target.value); } }), number);
        };
        const dead = el("select", { onchange: (e) => { f.dead.clear(); if (e.target.value) f.dead.add(e.target.value); } }, el("option", { value: "" }, "None"),
            ...names.map((label, i) => label && device.has(BUTTONS[i]) ? el("option", { value: BUTTONS[i] }, label) : null));
        const side = device.kind === "joycon_right" ? 1 : 0;
        out.push(el("div", { class: "line" }, el("p", {}, "Or break it"), el("div", { class: "faults" },
            slide(alone ? "The stick drifts" : "Left stick drifts", 0.4, 0, (v) => { f.drift = [v, v * -0.35, 0, 0]; }),
            slide(`${names[6 + side]} goes only to`, 1, 1, (v) => { f.reach[side] = v; }),
            el("label", {}, el("span", {}, "Dead button"), dead))), sticks);
    } else {
        out.push(el("div", { class: "line" }, el("p", {}, "Move its axes"), el("div", { class: "faults" }, ...device.axes.slice(0, 6).map((_, i) =>
            el("label", {}, el("span", {}, `Axis ${i}`), el("input", { type: "range", min: -1, max: 1, step: 0.01, value: 0, oninput: (e) => { bench.stopPlaying(); device.axis(i, +e.target.value); } }))))));
    }
    return out;
}

// A stick to drag; the arrow keys push it too.
function thumb(bench, device, side, label) {
    const cap = el("i");
    const go = (x, y) => {
        const far = Math.max(1, Math.hypot(x, y));
        device.stick(side, x / far, y / far);
        cap.style.translate = `${x / far * 24}px ${y / far * 24}px`;
    };
    const drag = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        go((e.clientX - r.left - r.width / 2) / 32, (e.clientY - r.top - r.height / 2) / 32);
    };
    const held = new Set();
    const keys = (e, down) => {
        const at = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (!at[e.key]) return;
        e.preventDefault();
        bench.stopPlaying();
        if (down) held.add(e.key); else held.delete(e.key);
        go(...[...held].reduce(([x, y], k) => [x + at[k][0], y + at[k][1]], [0, 0]));
    };
    return el("div", { class: "thumb" }, el("button", { type: "button", "aria-label": `${label}: drag it, or use the arrow keys`,
        onpointerdown(e) { bench.stopPlaying(); e.currentTarget.setPointerCapture(e.pointerId); drag(e); },
        onpointermove(e) { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); },
        onpointerup: () => go(0, 0), onpointercancel: () => go(0, 0),
        onkeydown: (e) => keys(e, true), onkeyup: (e) => keys(e, false), onblur: () => { held.clear(); go(0, 0); } }, cap), el("span", {}, label));
}

// Presses a key of the program's (its shortcut), as a hand would.
const tap = (bench, code) => { const h = bench.hardware.hands(bench.media); h.key(code); h.key(code, false); };

const SIMS = {
    gamepad: (b) => plugs(b, ["xbox", "dualsense", "dualshock4", "switchpro", "joycons", "joycon_left", "joycon_right"], "gamepad"),
    joystick: (b) => plugs(b, ["wheel", "flight"], "joystick"),
    keyboard: (b) => [line("Watch it work", player(b, "keyboard", "Press every key"))],
    mouse: (b) => [line("Watch it work", player(b, "mouse", "Move and click a pretend mouse"))],
    touch: (b) => [line("Watch it work", player(b, "touch", "Touch with five fingers"), player(b, "pen", "Draw with a pen"))],
    sound: (b) => [line("Watch it work", player(b, "piano", "Play the piano"), el("button", { type: "button", "aria-pressed": "false", onclick(e) {
        // the microphone starts and stops with Enter in the program
        const on = !b.hardware.microphone;
        b.hardware.microphone = on;
        e.currentTarget.setAttribute("aria-pressed", String(on));
        b.media.gesture();
        tap(b, "Enter");
        b.media.gesture();
    } }, "Speak into a pretend microphone"))],
    camera: (b) => [line("Show a test picture", el("button", { type: "button", "aria-pressed": "false", onclick(e) {
        const on = !b.hardware.camera;
        if (b.media.cameras.some((c) => c)) tap(b, "Space");       // (the real one first)
        b.hardware.camera = on;
        e.currentTarget.setAttribute("aria-pressed", String(on));
        if (on) tap(b, "Space");
    } }, "Use a pretend camera"))],
};

for (const section of document.querySelectorAll("[data-bench]")) new Bench(section);
