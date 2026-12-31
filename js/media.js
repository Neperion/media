// media.js: the page's half of the media library (platform/web.nox). It
// gives a Nox program built for wasm32-freestanding a canvas, the page's
// keyboard and mouse as media events, a clock, and sound through an
// audio worklet (media-sound.js, next to this file).
//
//   import { load } from "./nox.js";
//   import { Media } from "./media.js";
//   const media = new Media(document.body);          // where canvases go
//   const program = await load(fetch("app.wasm"), media.imports());
//   await media.start(program);   // runs main, then its frames (media.run)
//
// In the middle of an ordinary page (a demo between paragraphs), give
// `{ embedded: true }` as Media's second argument: the page keeps its
// title, its focus, its scrolling and its Tab key (see the constructor).
//
// Keys are numbered by where they are on the keyboard (USB HID usages, as
// media.Key), from KeyboardEvent.code.

const KEYS = (() => {
    const k = {
        Enter: 40, Escape: 41, Backspace: 42, Tab: 43, Space: 44, Minus: 45, Equal: 46,
        BracketLeft: 47, BracketRight: 48, Backslash: 49, Semicolon: 51, Quote: 52,
        Backquote: 53, Comma: 54, Period: 55, Slash: 56, CapsLock: 57,
        PrintScreen: 70, ScrollLock: 71, Pause: 72, Insert: 73, Home: 74, PageUp: 75,
        Delete: 76, End: 77, PageDown: 78, ArrowRight: 79, ArrowLeft: 80, ArrowDown: 81,
        ArrowUp: 82, NumLock: 83, NumpadDivide: 84, NumpadMultiply: 85, NumpadSubtract: 86,
        NumpadAdd: 87, NumpadEnter: 88, NumpadDecimal: 99, IntlBackslash: 100,
        ContextMenu: 101, NumpadEqual: 103,
        ControlLeft: 224, ShiftLeft: 225, AltLeft: 226, MetaLeft: 227,
        ControlRight: 228, ShiftRight: 229, AltRight: 230, MetaRight: 231,
    };
    for (let i = 0; i < 26; i++) k["Key" + String.fromCharCode(65 + i)] = 4 + i;
    for (let i = 1; i <= 9; i++) k["Digit" + i] = 29 + i;
    k.Digit0 = 39;
    for (let i = 1; i <= 12; i++) k["F" + i] = 57 + i;
    for (let i = 13; i <= 24; i++) k["F" + i] = 104 + i - 13;
    for (let i = 1; i <= 9; i++) k["Numpad" + i] = 88 + i;
    k.Numpad0 = 98;
    return k;
})();

// The browser's buttons 0..4 are media.Button's 1, 2, 3, 4, 5 (left,
// middle, right, back, forward).
const BUTTON = [1, 2, 3, 4, 5];

const QUIT = 1, KEY = 2, TEXT = 3, MOTION = 4, BUTTON_EVENT = 5, WHEEL = 6, RESIZED = 7, FOCUS = 8, SCALE = 9, COMPOSITION = 10, POINTER_INSIDE = 11, SOUND_DEVICES = 12,
    DRAG_OVER = 13, DRAG_LEFT = 14, DROP = 15, CHOSEN = 16, APPEARANCE = 17, SCREEN_CHANGED = 18, SCREENS_CHANGED = 19, OCCLUDED = 20,
    CLIPBOARD_CHANGED = 21, NOTIFICATION = 22, DISMISSED = 23, FINGER = 24, PEN = 25, WOKEN = 26;
// WindowKind's tags
const DIALOG = 1, POPUP_MENU = 2, TOOLTIP = 3;

// What moved or pressed the mouse (media.PointerSource), and the phases of
// fingers and pens (media.FingerPhase, media.PenPhase).
const FROM_MOUSE = 0, FROM_FINGER = 1, FROM_PEN = 2;
const PEN_NEAR = 0, PEN_AWAY = 1, PEN_DOWN = 2, PEN_UP = 3, PEN_MOVED = 4, PEN_BUTTON = 5;

// Gamepads, the Gamepad API's "standard" layout: its button i is
// media.PadButton PAD_BUTTON[i] (-1: the triggers, axes 4 and 5 here).
const PAD_BUTTON = [0, 1, 2, 3, 9, 10, -1, -1, 4, 6, 7, 8, 11, 12, 13, 14, 5, 15];
const PAD_ADDED = 1, PAD_REMOVED = 2, PAD_BUTTON_EVENT = 3, PAD_AXIS = 4;
// every gamepad is a joystick too: its buttons and axes as the browser numbers them
const JOY_ADDED = 5, JOY_REMOVED = 6, JOY_BUTTON = 7, JOY_AXIS = 8;

// A Gamepad API id as the pad's name and its USB numbers (vendor << 16 |
// product, 0 when not said): Chrome writes "Joy-Con L+R (STANDARD GAMEPAD
// Vendor: 057e Product: 200e)", Firefox "057e-200e-Joy-Con L+R".
function padName(id) {
    let name = id, ids = 0;
    const chrome = /\s*\(([^()]*)\)\s*$/.exec(id);
    if (chrome && /STANDARD GAMEPAD|Vendor:/i.test(chrome[1])) {
        name = id.slice(0, chrome.index);
        const numbers = /Vendor:\s*([0-9a-f]{1,4})\s+Product:\s*([0-9a-f]{1,4})/i.exec(chrome[1]);
        if (numbers) ids = (parseInt(numbers[1], 16) << 16 | parseInt(numbers[2], 16)) >>> 0;
        if (/XInput/i.test(chrome[1]) && !/xbox|xinput/i.test(name)) name += " (XInput)";
    } else {
        const firefox = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.*)$/i.exec(id);
        if (firefox) {
            ids = (parseInt(firefox[1], 16) << 16 | parseInt(firefox[2], 16)) >>> 0;
            name = firefox[3];
        }
    }
    return { name: name.trim() || id, ids };
}

function modsOf(e) {
    return (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0)
        | (e.getModifierState?.("CapsLock") ? 16 : 0);
}

export class Media {
    // `parent`: the element the program's canvases go in (they fill it).
    // `options.embedded`: the program is a part of the page, not all of it.
    // It doesn't take the focus when it opens nor change the page's title;
    // the wheel scrolls the page until the program has the focus, and a
    // finger's drag up or down always does; Tab goes to the page's next
    // element; and only a click or a key in the program starts its sound.
    // `options.hardware`: a PretendHardware (media-pretend.js), whose
    // controllers, camera and microphone the program sees too.
    constructor(parent = document.body, options = {}) {
        this.parent = parent;
        this.hardware = options.hardware ?? null;
        this.mediaDevices = this.hardware?.mediaDevices ?? navigator.mediaDevices;
        this.embedded = Boolean(options.embedded);
        this.cleanups = [];             // what `stop` undoes
        const watch = (target, kind, f, how) => {
            target?.addEventListener?.(kind, f, how);
            this.cleanups.push(() => target?.removeEventListener?.(kind, f, how));
        };
        this.windows = [null];          // by id; 0 is none
        this.program = null;
        this.memory = null;
        this.sound = null;              // { context, node, rate, channels, latency, sent, played }
        this.soundWanted = null;
        this.mic = null;                // { context, stream, node, rate, channels, queue }
        this.listenWanted = null;
        this.soundDevices = [];
        this.cameras = [null];          // by id: { video, stream, state, fresh, canvas }
        this.findSoundDevices(true);
        watch(this.mediaDevices, "devicechange", () => this.findSoundDevices(true));
        this.workletUrl = options.workletUrl ?? new URL("media-sound.js", import.meta.url);
        // what each key types on the person's layout (Chrome and Edge only),
        // by key number: Window.key_char
        this.layout = new Map();
        const readLayout = () => navigator.keyboard?.getLayoutMap?.().then((m) => {
            for (const [code, text] of m) if (KEYS[code]) this.layout.set(KEYS[code], text);
        }).catch(() => { });
        readLayout();
        watch(window, "focus", readLayout);     // (it may have been changed meanwhile)
        // the battery (Chrome and Edge only; unknown elsewhere), kept up to date
        this.battery = null;
        navigator.getBattery?.().then((b) => { this.battery = b; }).catch(() => { });
        // the look, followed once the program asks (Window.appearance)
        this.watchingLook = false;
        this.look = null;
        for (const query of ["(prefers-color-scheme: dark)", "(prefers-color-scheme: light)", "(prefers-contrast: more)", "(forced-colors: active)", "(prefers-reduced-motion: reduce)"]) {
            watch(matchMedia(query), "change", () => this.lookChanged());
        }
        // hidden (another tab, minimized) or shown again
        watch(document, "visibilitychange", () => this.tell([OCCLUDED, document.hidden ? 1 : 0]));
        // the window went to another screen, or the screens changed (where the browser says)
        watch(screen, "change", () => this.tell([SCREEN_CHANGED]));
        window.getScreenDetails && navigator.permissions?.query({ name: "window-management" }).then((p) => {
            if (p.state === "granted") window.getScreenDetails().then((d) => d.addEventListener("screenschange", () => this.tell([SCREENS_CHANGED])));
        }).catch(() => { });
        this.running = false;
        this.paused = false;
        this.onResume = null;
        this.start0 = performance.now();
        // a page may only start sound or lock the pointer after a click or
        // a key: try again at each one
        const gesture = (e) => { if (!this.embedded || this.owns(e.target)) this.gesture(); };
        watch(window, "pointerdown", gesture, true);
        watch(window, "keydown", gesture, true);
        // A page reads the clipboard only when the user pastes: keep the
        // text for Window.clipboard. The program sees the Ctrl+V key at its
        // next frame, when the text is already here. (Line ends: \n, as on
        // the other systems.)
        this.clip = null;               // UTF-8 bytes
        this.clipItems = new Map();     // every kind (MIME type) pasted or set: its bytes
        this.notes = new Map();         // the notifications showing, by id
        this.padsSeen = [];             // by the Gamepad API's index: what the program was told
        watch(window, "paste", (e) => {
            if (e.defaultPrevented || !this.windows.some((w) => w && w.canvas === document.activeElement)) return;
            const text = e.clipboardData?.getData("text/plain");
            if (text) this.clip = new TextEncoder().encode(text.replace(/\r\n?/g, "\n"));
            // every kind: strings now, files (a pasted picture) when read
            const items = new Map();
            if (this.clip) items.set("text/plain;charset=utf-8", this.clip);
            for (const type of e.clipboardData?.types ?? []) {
                if (type === "Files" || type === "text/plain") continue;
                items.set(type, new TextEncoder().encode(e.clipboardData.getData(type)));
            }
            const reads = [];
            for (const item of e.clipboardData?.items ?? []) {
                if (item.kind !== "file") continue;
                const file = item.getAsFile();
                if (file) reads.push(file.arrayBuffer().then((b) => items.set(item.type || file.type, new Uint8Array(b))));
            }
            this.clipItems = items;
            this.tell([CLIPBOARD_CHANGED]);
            if (reads.length > 0) Promise.allSettled(reads).then(() => this.tell([CLIPBOARD_CHANGED]));
            e.preventDefault();
        });
    }

    // Whether an element of the page is one of the program's.
    owns(element) {
        return this.windows.some((w) => w && (w.canvas === element || (w.input && w.input === element)));
    }

    // The imports of the module "media", to pass to nox.js's `load`.
    imports() {
        const self = this;
        const text = (address, length) => new TextDecoder().decode(new Uint8Array(self.memory.buffer, address >>> 0, length >>> 0));
        return {
            media: {
                media_window_open(title, titleLen, width, height, resizable, scaled) {
                    return self.openWindow(text(title, titleLen), width >>> 0, height >>> 0, Boolean(resizable), Boolean(scaled));
                },
                media_window_close(id) { self.closeWindow(id); },
                media_window_float(id, parent, kind, x, y, placed, modal) { self.floatWindow(id, parent, kind, x, y, Boolean(placed), Boolean(modal)); },
                media_window_wake(id) {
                    const w = self.windows[id];
                    if (w && w.events.length < 4096 && !w.events.some(e => e[0] === WOKEN)) w.events.push([WOKEN]);
                },
                media_window_title(id, title, titleLen) {
                    const w = self.windows[id];
                    if (!w) return;
                    w.title = text(title, titleLen);
                    if (!self.embedded) document.title = w.title;
                },
                media_window_size(id, out) {
                    const w = self.windows[id];
                    const o = new Uint32Array(self.memory.buffer, out >>> 0, 2);
                    o[0] = w ? w.canvas.width : 0;
                    o[1] = w ? w.canvas.height : 0;
                },
                media_window_capture(id, on) {
                    const w = self.windows[id];
                    if (!w) return;
                    w.wantCapture = Boolean(on);
                    if (w.wantCapture) w.canvas.requestPointerLock?.()?.catch?.(() => { });
                    else if (document.pointerLockElement === w.canvas) document.exitPointerLock();
                },
                media_window_cursor(id, shape) {
                    const w = self.windows[id];
                    const css = ["default", "text", "pointer", "wait", "progress", "crosshair", "move",
                        "ew-resize", "ns-resize", "nwse-resize", "nesw-resize", "not-allowed", "none"];
                    if (w) w.canvas.style.cursor = css[shape] ?? "default";
                },
                media_window_cursor_picture(id, pixels, width, height, hotX, hotY) {
                    const w = self.windows[id];
                    if (!w) return 0;
                    const from = new Uint32Array(self.memory.buffer, pixels >>> 0, width * height);
                    const c = document.createElement("canvas");
                    c.width = width;
                    c.height = height;
                    const ctx = c.getContext("2d");
                    const image = ctx.createImageData(width, height);
                    const to = new Uint32Array(image.data.buffer);
                    for (let i = 0; i < from.length; i++) {
                        const p = from[i];
                        to[i] = ((p & 0xff000000) | ((p & 0xff) << 16) | (p & 0xff00) | ((p >>> 16) & 0xff)) >>> 0;
                    }
                    ctx.putImageData(image, 0, 0);
                    w.canvas.style.cursor = `url(${c.toDataURL()}) ${hotX} ${hotY}, auto`;
                    return 1;
                },
                media_message_box(textPtr, textLen, buttons) {
                    const message = text(textPtr, textLen);
                    if (buttons <= 1) {
                        alert(message);
                        return 0;
                    }
                    return confirm(message) ? 0 : 1;
                },
                media_key_char(key, shift) {
                    let text = self.layout.get(key >>> 0);
                    if (!text) return 0;
                    if (shift) text = text.toUpperCase();
                    return [...text].length === 1 ? text.codePointAt(0) : 0;
                },
                media_window_transparent(id, on) {
                    const w = self.windows[id];
                    if (w) w.transparent = Boolean(on);
                },
                media_window_opacity(id, opacity) {
                    const w = self.windows[id];
                    if (w) w.canvas.style.opacity = opacity >= 1 ? "" : String(opacity);
                },
                // the page has the focus, if not the program in it: gamepads
                // are the page's, so an embedded program goes on hearing them
                media_page_focused() { return self.embedded && document.hasFocus() ? 1 : 0; },
                media_window_captured(id) {
                    return self.windows[id]?.wantCapture ? 1 : 0;
                },
                media_window_text_input(id, on, x, y, width, height, inline) {
                    const w = self.windows[id];
                    if (w) self.textInput(w, Boolean(on), x, y, width, height, Boolean(inline));
                },
                media_window_icon(id, pixels, width, height) {
                    const src = new Uint32Array(self.memory.buffer, pixels >>> 0, (width >>> 0) * (height >>> 0));
                    const c = document.createElement("canvas");
                    c.width = width >>> 0;
                    c.height = height >>> 0;
                    const image = new ImageData(c.width, c.height);
                    for (let i = 0; i < src.length; i++) {
                        const v = src[i];
                        image.data.set([(v >>> 16) & 255, (v >>> 8) & 255, v & 255, v >>> 24], i * 4);
                    }
                    c.getContext("2d").putImageData(image, 0, 0);
                    let link = document.querySelector("link[rel~='icon']");
                    if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
                    link.href = c.toDataURL("image/png");
                },
                media_screen(out) {
                    const k = devicePixelRatio, s = screen;
                    const o = new Float64Array(self.memory.buffer, out >>> 0, 9);
                    o.set([(s.left ?? 0) * k, (s.top ?? 0) * k, s.width * k, s.height * k,
                        (s.availLeft ?? 0) * k, (s.availTop ?? 0) * k, s.availWidth * k, s.availHeight * k, k]);
                },
                media_appearance(out) {
                    self.watchingLook = true;
                    self.look = self.readLook();
                    new Float64Array(self.memory.buffer, out >>> 0, 5).set(self.look);
                },
                media_power(out) {
                    // [state, percent (-1: not known), seconds (-1)]: media.PowerState's numbers
                    const b = self.battery, o = new Float64Array(self.memory.buffer, out >>> 0, 3);
                    if (!b) { o.set([0, -1, -1]); return; }
                    const full = b.level >= 1;
                    const state = b.charging ? (full ? 4 : 3) : 2;
                    const seconds = !b.charging && Number.isFinite(b.dischargingTime) ? b.dischargingTime : -1;
                    o.set([state, Math.round(b.level * 100), seconds]);
                },
                media_super_name() {
                    const system = navigator.userAgentData?.platform || navigator.platform || "";
                    return /^win/i.test(system) ? 1 : /^(mac|iph|ipad)/i.test(system) ? 2 : 0;
                },
                media_languages(out, cap) {
                    const bytes = new TextEncoder().encode((navigator.languages ?? [navigator.language]).join("\0"));
                    const n = Math.min(bytes.length, cap >>> 0);
                    new Uint8Array(self.memory.buffer, out >>> 0, n).set(bytes.subarray(0, n));
                    return n;
                },
                media_window_keep_awake(id, on) {
                    self.awake = Boolean(on);
                    self.holdAwake();
                },
                media_window_composition(id, out, cap, caret) {
                    const w = self.windows[id];
                    const bytes = new TextEncoder().encode(w?.composition ?? "").subarray(0, cap >>> 0);
                    new Uint8Array(self.memory.buffer, out >>> 0, bytes.length).set(bytes);
                    new Uint32Array(self.memory.buffer, caret >>> 0, 1)[0] = Math.min(w?.compositionCaret ?? 0, bytes.length);
                    return bytes.length;
                },
                media_window_fullscreen(id, on) {
                    const w = self.windows[id];
                    if (!w) return;
                    w.wantFullscreen = Boolean(on);
                    if (w.wantFullscreen) w.canvas.requestFullscreen?.()?.catch?.(() => { });
                    else if (document.fullscreenElement) document.exitFullscreen();
                },
                media_window_present(id, pixels, width, height) {
                    self.present(id, pixels >>> 0, width >>> 0, height >>> 0);
                },
                media_next_event(id, out) {
                    const w = self.windows[id];
                    w?.rescale();
                    if (!w || w.events.length === 0) return 0;
                    const e = w.events.shift();
                    const o = new Float64Array(self.memory.buffer, out >>> 0, 10);
                    o.fill(0);
                    o.set(e);
                    return 1;
                },
                media_sound_open(rate, channels, latency) {
                    if (typeof AudioContext === "undefined") return 0;
                    self.soundWanted = { rate: rate >>> 0, channels: channels >>> 0, latency };
                    self.startSound();
                    return 1;
                },
                media_sound_close() {
                    self.soundWanted = null;
                    self.sound?.context.close();
                    self.sound = null;
                },
                media_listen_open(rate, channels) {
                    if (typeof AudioContext === "undefined" || !self.mediaDevices?.getUserMedia) return 0;
                    self.listenWanted = { rate: rate >>> 0, channels: channels >>> 0 };
                    self.startListening();
                    return 1;
                },
                media_listen_close() {
                    self.listenWanted = null;
                    self.stopListening();
                },
                media_cameras(out, cap) {
                    // [name length, facing (0 unknown, 1 front, 2 back), name...] each;
                    // names are empty until the page may use a camera
                    const bytes = new Uint8Array(self.memory.buffer, out >>> 0, cap >>> 0);
                    let at = 0, n = 0;
                    for (const d of self.soundDevices.filter((d) => d.kind === "videoinput")) {
                        const name = new TextEncoder().encode(d.label.slice(0, 120));
                        if (at + name.length + 2 > bytes.length) break;
                        const facing = d.getCapabilities?.().facingMode?.[0];
                        bytes[at] = name.length;
                        bytes[at + 1] = facing === "user" ? 1 : facing === "environment" ? 2 : 0;
                        bytes.set(name, at + 2);
                        at += name.length + 2;
                        n++;
                    }
                    return n;
                },
                media_camera_open(index, width, height, fps) { return self.openCamera(index, width >>> 0, height >>> 0, fps >>> 0); },
                media_camera_state(id) { return self.cameras[id]?.state ?? 3; },
                media_camera_size(id, out) {
                    const c = self.cameras[id];
                    const o = new Uint32Array(self.memory.buffer, out >>> 0, 2);
                    o[0] = c?.video.videoWidth ?? 0;
                    o[1] = c?.video.videoHeight ?? 0;
                },
                media_camera_frame(id, out, width, height) { return self.cameraFrame(id, out >>> 0, width >>> 0, height >>> 0); },
                media_camera_close(id) { self.closeCamera(id); },
                media_camera_name(id, out, cap) {
                    // the track's label: the camera's name, once allowed
                    const label = self.cameras[id]?.stream?.getVideoTracks()[0]?.label ?? "";
                    let name = new TextEncoder().encode(label);
                    if (name.length > cap) name = name.subarray(0, cap);
                    new Uint8Array(self.memory.buffer, out >>> 0, name.length).set(name);
                    return name.length;
                },
                media_sound_devices(input, out, cap) {
                    // names as the browser gives them (empty until the page may
                    // use a microphone), the default first
                    const list = self.soundDevices.filter((d) => d.kind === (input ? "audioinput" : "audiooutput"));
                    const bytes = new Uint8Array(self.memory.buffer, out >>> 0, cap >>> 0);
                    let at = 0, n = 0;
                    for (const d of list) {
                        const name = new TextEncoder().encode((d.label || (d.deviceId === "default" ? "Default" : "")).slice(0, 120));
                        if (at + name.length + 2 > bytes.length) break;
                        bytes[at] = name.length;
                        bytes[at + 1] = d.deviceId === "default" ? 1 : 0;
                        bytes.set(name, at + 2);
                        at += name.length + 2;
                        n++;
                    }
                    return n;
                },
                media_now() { return performance.now() - self.start0; },
                media_window_scale(id) { return self.windows[id]?.scale ?? devicePixelRatio; },
                media_pads_poll() { self.updatePads(); },
                media_pad_next(id, out) {
                    const w = self.windows[id];
                    if (!w || w.padRecords.length === 0) return 0;
                    const o = new Float64Array(self.memory.buffer, out >>> 0, 4);
                    o.fill(0);
                    o.set(w.padRecords.shift());
                    return 1;
                },
                media_pad_name(index, out, cap) {
                    const bytes = new TextEncoder().encode(self.padsSeen[index]?.name ?? "");
                    const n = Math.min(bytes.length, cap >>> 0);
                    new Uint8Array(self.memory.buffer, out >>> 0, n).set(bytes.subarray(0, n));
                    return n;
                },
                media_pad_standard(index) {
                    return self.padsSeen[index]?.standard ? 1 : 0;
                },
                media_pad_can_rumble(index) {
                    return self.padsSeen[index]?.pad?.vibrationActuator?.playEffect ? 1 : 0;
                },
                media_pad_can_rumble_triggers(index) {
                    // Chrome on Windows has "trigger-rumble" for Xbox pads
                    const effects = self.padsSeen[index]?.pad?.vibrationActuator?.effects;
                    return effects?.includes?.("trigger-rumble") ? 1 : 0;
                },
                media_pad_rumble_triggers(index, left, right, ms) {
                    const actuator = self.padsSeen[index]?.pad?.vibrationActuator;
                    if (!actuator?.effects?.includes?.("trigger-rumble")) return 0;
                    const clamp = (v) => Math.min(Math.max(v, 0), 1);
                    actuator.playEffect("trigger-rumble", { duration: Math.round(ms), leftTrigger: clamp(left), rightTrigger: clamp(right), strongMagnitude: 0, weakMagnitude: 0 }).catch(() => { });
                    return 1;
                },
                media_pad_ids(index) {
                    return self.padsSeen[index]?.ids ?? 0;
                },
                media_pad_rumble(index, low, high, ms) {
                    const effect = { duration: Math.round(ms), strongMagnitude: Math.min(Math.max(low, 0), 1), weakMagnitude: Math.min(Math.max(high, 0), 1) };
                    const actuator = self.padsSeen[index]?.pad?.vibrationActuator;
                    if (!actuator?.playEffect) return 0;
                    actuator.playEffect("dual-rumble", effect).catch(() => { });
                    return 1;
                },
                media_clipboard_begin() { self.clipNext = new Map(); },
                media_clipboard_add(kind, kindLen, bytes, length) {
                    self.clipNext?.set(text(kind, kindLen), new Uint8Array(self.memory.buffer, bytes >>> 0, length >>> 0).slice());
                },
                media_clipboard_commit() {
                    const items = new Map();
                    for (const [kind, bytes] of self.clipNext ?? []) {
                        const plain = /^(text\/plain(;charset=utf-8)?|UTF8_STRING|STRING|TEXT)$/i.test(kind);
                        items.set(plain ? "text/plain;charset=utf-8" : kind, bytes);
                    }
                    self.clipNext = null;
                    self.clipItems = items;
                    self.clip = items.get("text/plain;charset=utf-8") ?? null;
                    // the kinds browsers take (only shortly after a click or a key)
                    const blobs = {};
                    if (self.clip) blobs["text/plain"] = new Blob([self.clip], { type: "text/plain" });
                    for (const kind of ["text/html", "image/png"]) {
                        if (items.has(kind)) blobs[kind] = new Blob([items.get(kind)], { type: kind });
                    }
                    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
                        navigator.clipboard.write([new ClipboardItem(blobs)]).catch(() => { });
                    } else if (self.clip) {
                        navigator.clipboard?.writeText(new TextDecoder().decode(self.clip)).catch(() => { });
                    }
                    self.tell([CLIPBOARD_CHANGED]);
                },
                media_clipboard_kinds(out, cap) {
                    const bytes = new TextEncoder().encode([...self.clipItems.keys()].join("\n"));
                    const n = Math.min(bytes.length, cap >>> 0);
                    new Uint8Array(self.memory.buffer, out >>> 0, n).set(bytes.subarray(0, n));
                    return n;
                },
                media_clipboard_data_length(kind, kindLen) { return self.clipItems.get(text(kind, kindLen))?.length ?? -1; },
                media_clipboard_data_copy(kind, kindLen, out) {
                    const bytes = self.clipItems.get(text(kind, kindLen));
                    if (bytes) new Uint8Array(self.memory.buffer, out >>> 0, bytes.length).set(bytes);
                },
                media_notify(id, title, titleLen, body, bodyLen, icon, width, height, critical, seconds) {
                    if (typeof Notification === "undefined" || Notification.permission === "denied") return 0;
                    let iconUrl;
                    if (icon && width > 0 && height > 0) {
                        const from = new Uint32Array(self.memory.buffer, icon >>> 0, width * height);
                        const c = document.createElement("canvas");
                        c.width = width;
                        c.height = height;
                        const ctx = c.getContext("2d");
                        const image = ctx.createImageData(width, height);
                        const to = new Uint32Array(image.data.buffer);
                        for (let i = 0; i < from.length; i++) {
                            const p = from[i];
                            to[i] = ((p & 0xff000000) | ((p & 0xff) << 16) | (p & 0xff00) | ((p >>> 16) & 0xff)) >>> 0;
                        }
                        ctx.putImageData(image, 0, 0);
                        iconUrl = c.toDataURL();
                    }
                    const options = { body: text(body, bodyLen), icon: iconUrl, requireInteraction: Boolean(critical) };
                    const heading = text(title, titleLen);
                    const show = () => {
                        let answered = false;
                        const n = new Notification(heading, options);
                        self.notes.set(id, n);
                        n.onclick = () => {
                            answered = true;
                            window.focus();
                            self.tell([NOTIFICATION, id, 0]);
                            n.close();
                        };
                        n.onclose = () => {
                            self.notes.delete(id);
                            if (!answered) self.tell([NOTIFICATION, id, 1]);
                            answered = true;
                        };
                        if (seconds > 0) setTimeout(() => n.close(), seconds * 1000);
                    };
                    if (Notification.permission === "granted") show();
                    else Notification.requestPermission().then((p) => p === "granted" ? show() : self.tell([NOTIFICATION, id, 1])).catch(() => self.tell([NOTIFICATION, id, 1]));
                    return 1;
                },
                media_withdraw(id) { self.notes.get(id)?.close(); },
                media_clipboard_set(address, length) {
                    const bytes = new Uint8Array(self.memory.buffer, address >>> 0, length >>> 0).slice();
                    self.clip = bytes;
                    self.clipItems = new Map([["text/plain;charset=utf-8", bytes]]);
                    self.tell([CLIPBOARD_CHANGED]);
                    navigator.clipboard?.writeText(new TextDecoder().decode(bytes)).catch(() => { });
                },
                media_files_count(id) { return self.windows[id]?.files.names.length ?? 0; },
                media_file_name(id, index, out, cap) {
                    const name = self.windows[id]?.files.names[index] ?? "";
                    const bytes = new TextEncoder().encode(name);
                    new Uint8Array(self.memory.buffer, out >>> 0, Math.min(bytes.length, cap >>> 0)).set(bytes.subarray(0, cap >>> 0));
                    return bytes.length;
                },
                media_file_size(id, index) { return self.windows[id]?.files.datas[index]?.length ?? -1; },
                media_file_copy(id, index, out) {
                    const data = self.windows[id]?.files.datas[index];
                    if (data) new Uint8Array(self.memory.buffer, out >>> 0, data.length).set(data);
                },
                media_files_text(id, out, cap) {
                    const bytes = new TextEncoder().encode(self.windows[id]?.files.text ?? "");
                    new Uint8Array(self.memory.buffer, out >>> 0, Math.min(bytes.length, cap >>> 0)).set(bytes.subarray(0, cap >>> 0));
                    return bytes.length;
                },
                media_choose_file(id, multiple, accept, acceptLen) {
                    const w = self.windows[id];
                    if (w) self.chooseFile(w, Boolean(multiple), text(accept, acceptLen));
                },
                media_open_link(url, urlLen) {
                    // (null when the browser blocked it: only soon after a click or a key)
                    const tab = window.open(text(url, urlLen), "_blank");
                    if (!tab) return 0;
                    tab.opener = null;
                    return 1;
                },
                media_clipboard_length() { return self.clip ? self.clip.length : -1; },
                media_clipboard_copy(out, length) {
                    new Uint8Array(self.memory.buffer, out >>> 0, length >>> 0).set(self.clip.subarray(0, length >>> 0));
                },
            },
        };
    }

    // Runs the program's main, then, if it called media.run, its frames.
    // Both through nox.js's `suspending` calls where it has them, so that
    // the program may wait (for the GPU, say) inside main and a frame; the
    // next frame starts once the last has finished. Sound is asked for
    // with plain calls, which nox.js allows while a frame waits. A promise
    // of main's exit code.
    async start(program) {
        this.program = program;
        this.memory = program.memory;
        const call = program.suspending ?? program.exports;
        let code;
        try {
            code = await (program.runMain ? program.runMain() : program.main());
        } catch (e) {
            console.error(e);
            return 134;
        }
        if (code !== 0 || !program.exports.media_frame) return code;
        this.running = true;
        let last = performance.now();
        const sound = (now) => {
            if (!this.running) return;
            if (this.paused) { last = now; requestAnimationFrame(sound); return; }
            this.feedSound((now - last) / 1000);
            this.giveHeard();
            last = now;
            requestAnimationFrame(sound);
        };
        requestAnimationFrame(sound);
        const frame = async () => {
            if (!this.running) return;
            if (this.paused) { this.onResume = () => requestAnimationFrame(frame); return; }
            let going = false;
            try {
                going = Boolean(await call.media_frame());
            } catch (e) {
                console.error(e);
            }
            if (!going) {
                this.running = false;
                return;
            }
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
        return 0;
    }

    // No frames and no sound until `resume` (a program scrolled out of
    // view, say).
    pause() {
        if (this.paused) return;
        this.paused = true;
        this.sound?.context.suspend().catch(() => { });
    }

    resume() {
        if (!this.paused) return;
        this.paused = false;
        this.sound?.context.resume().catch(() => { });
        const next = this.onResume;
        this.onResume = null;
        next?.();
    }

    // Ends the program for good: its canvases, sound, microphone and
    // cameras go, and the page is as it was.
    stop() {
        this.running = false;
        this.soundWanted = null;
        this.listenWanted = null;
        this.sound?.context.close().catch(() => { });
        this.sound = null;
        this.stopListening();
        for (let i = 1; i < this.cameras.length; i++) this.closeCamera(i);
        this.awake = false;
        this.holdAwake();
        for (let i = 1; i < this.windows.length; i++) this.closeWindow(i);
        for (const f of this.cleanups) f();
        this.cleanups = [];
    }

    // What changed on the gamepads since the last look, as records for
    // every window: [PAD_ADDED, index], [PAD_REMOVED, index],
    // [PAD_BUTTON_EVENT, index, button, down], [PAD_AXIS, index, axis, value]
    // for those with the standard layout, and [JOY_ADDED, index, buttons,
    // axes], [JOY_REMOVED, index], [JOY_BUTTON, index, button, down],
    // [JOY_AXIS, index, axis, value] for every one (JOY_ADDED after PAD_ADDED).
    // (A page sees a gamepad only after one of its buttons is pressed.)
    updatePads() {
        const pads = this.hardware?.getGamepads() ?? navigator.getGamepads?.() ?? [];
        const seen = this.padsSeen;
        const records = [];
        for (let i = 0; i < Math.max(pads.length, seen.length); i++) {
            const p = pads[i]?.connected ? pads[i] : null;
            let s = seen[i];
            if (s && (!p || p.id !== s.id)) {
                records.push([JOY_REMOVED, i]);
                if (s.standard) records.push([PAD_REMOVED, i]);
                seen[i] = s = null;
            }
            if (!p) continue;
            if (!s) {
                const standard = p.mapping === "standard";
                s = seen[i] = { id: p.id, ...padName(p.id), pad: p, standard, buttons: new Array(16).fill(false), axes: new Array(6).fill(0),
                    rawButtons: new Array(Math.min(p.buttons.length, 128)).fill(false), rawAxes: new Array(Math.min(p.axes.length, 16)).fill(0) };
                if (standard) records.push([PAD_ADDED, i]);
                records.push([JOY_ADDED, i, s.rawButtons.length, s.rawAxes.length]);
            }
            s.pad = p;
            s.rawButtons.forEach((was, j) => {
                const down = p.buttons[j]?.pressed ?? false;
                if (down !== was) {
                    s.rawButtons[j] = down;
                    records.push([JOY_BUTTON, i, j, down ? 1 : 0]);
                }
            });
            s.rawAxes.forEach((was, j) => {
                const v = p.axes[j] ?? 0;
                if (v !== was) {
                    s.rawAxes[j] = v;
                    records.push([JOY_AXIS, i, j, v]);
                }
            });
            if (!s.standard) continue;
            const axes = [p.axes[0] ?? 0, p.axes[1] ?? 0, p.axes[2] ?? 0, p.axes[3] ?? 0, p.buttons[6]?.value ?? 0, p.buttons[7]?.value ?? 0];
            p.buttons.forEach((b, j) => {
                const to = PAD_BUTTON[j] ?? -1;
                if (to >= 0 && b.pressed !== s.buttons[to]) {
                    s.buttons[to] = b.pressed;
                    records.push([PAD_BUTTON_EVENT, i, to, b.pressed ? 1 : 0]);
                }
            });
            axes.forEach((v, j) => {
                if (v !== s.axes[j]) {
                    s.axes[j] = v;
                    records.push([PAD_AXIS, i, j, v]);
                }
            });
        }
        if (records.length === 0) return;
        const first = this.windows.find((w) => w);         // the pads are the first window's
        if (first && first.padRecords.length < 4096) first.padRecords.push(...records);
    }

    // `scaled`: width and height are CSS pixels (else canvas pixels); a
    // resizable canvas fills its parent either way.
    openWindow(title, width, height, resizable, scaled = false) {
        const canvas = document.createElement("canvas");
        canvas.tabIndex = 0;            // takes the keyboard's focus
        canvas.style.display = "block";
        canvas.style.outline = "none";
        canvas.style.touchAction = this.embedded ? "pan-y" : "none";
        const ratio = scaled ? devicePixelRatio : 1;
        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
        if (resizable) {
            canvas.style.width = "100%";
            canvas.style.height = "100%";
        } else {
            canvas.style.width = `${scaled ? width : width / devicePixelRatio}px`;
            canvas.style.height = `${scaled ? height : height / devicePixelRatio}px`;
        }
        this.parent.appendChild(canvas);
        if (title && !this.embedded) document.title = title;
        const id = this.windows.length;
        const w = { id, canvas, title, events: [], padRecords: [], files: { names: [], datas: [], text: "" }, wantCapture: false, wantFullscreen: false, image: null, last: null, held: new Set(), scale: devicePixelRatio, normal: scaled ? [width, height] : null };
        this.windows.push(w);
        this.listen(w, resizable);
        // focused once the program's call returns, so a tooltip made
        // floating right after never takes the focus from its parent
        w.focusOnOpen = !this.embedded || this.windows.some((o) => o && this.owns(document.activeElement));
        queueMicrotask(() => { if (w.focusOnOpen) canvas.focus(); });
        return id;
    }

    // The screen wake lock while a program wants it: browsers drop it
    // when the page is hidden, so it is asked for again when it shows.
    holdAwake() {
        if (!this.awakeWatched) {
            this.awakeWatched = true;
            document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") this.holdAwake(); });
        }
        if (this.awake && !this.wakeLock && navigator.wakeLock) {
            navigator.wakeLock.request("screen").then((lock) => {
                this.wakeLock = lock;
                lock.addEventListener("release", () => { this.wakeLock = null; });
                if (!this.awake) lock.release();
            }).catch(() => { });
        } else if (!this.awake && this.wakeLock) {
            this.wakeLock.release();
            this.wakeLock = null;
        }
    }

    // A text field of the program has the keyboard, its caret at x, y
    // (width, height) in canvas pixels: a hidden textarea there takes the
    // keys, so that input methods work (a canvas gets none) and put their
    // candidates by the caret. Not `inline`: the textarea shows what is
    // being composed itself.
    textInput(w, on, x, y, width, height, inline) {
        const c = w.canvas;
        if (!on) {
            w.textOn = false;
            if (w.input) {
                const had = document.activeElement === w.input;
                w.input.style.left = "-1000px";
                w.input.blur();
                if (had) c.focus({ preventScroll: true });
            }
            return;
        }
        w.input ??= w.makeInput();
        const t = w.input;
        const r = c.getBoundingClientRect();
        const kx = r.width / Math.max(c.width, 1), ky = r.height / Math.max(c.height, 1);
        const h = Math.max(height * ky, 12);
        Object.assign(t.style, {
            left: `${r.left + x * kx}px`, top: `${r.top + y * ky}px`, height: `${h}px`, fontSize: `${h * 0.8}px`,
            width: inline ? "1px" : "12em", opacity: "0",
            background: inline ? "transparent" : "#20242e", color: inline ? "transparent" : "#e8ecf4", caretColor: inline ? "transparent" : "auto",
        });
        w.textOn = true;
        w.inline = inline;
        if (document.activeElement === c) t.focus({ preventScroll: true });
    }

    // A window other than a normal one (`Window.open_window`): over the
    // page at x, y from its parent's top left (canvas pixels; a dialog not
    // `placed`: centred), above the rest. A popup menu takes the keyboard
    // and says DISMISSED on a press outside the program's canvases or when
    // the page loses the focus; a tooltip lets presses through; a modal
    // dialog covers its parent so that presses there bring it the focus.
    floatWindow(id, parentId, kind, x, y, placed, modal) {
        const w = this.windows[id], p = this.windows[parentId];
        if (!w || !p) return;
        const c = w.canvas;
        if (p.title && !this.embedded) document.title = p.title;     // (the page's title stays the parent's)
        const r = p.canvas.getBoundingClientRect();
        const kx = r.width / Math.max(p.canvas.width, 1), ky = r.height / Math.max(p.canvas.height, 1);
        const width = c.width * kx, height = c.height * ky;
        let left = r.left + x * kx, top = r.top + y * ky;
        if (kind === DIALOG && !placed) {
            left = r.left + (r.width - width) / 2;
            top = r.top + (r.height - height) / 2;
        }
        document.body.appendChild(c);
        Object.assign(c.style, {
            position: "fixed", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, zIndex: String(1000 + id),
            boxShadow: kind === TOOLTIP ? "0 2px 6px rgba(0, 0, 0, 0.35)" : "0 8px 28px rgba(0, 0, 0, 0.45)",
            borderRadius: kind === DIALOG ? "8px" : "4px",
        });
        const cleanups = [];
        if (kind === TOOLTIP) {
            c.style.pointerEvents = "none";
            c.tabIndex = -1;
            w.focusOnOpen = false;
        }
        if (kind === POPUP_MENU) {
            const ours = (t) => this.windows.some((o) => o && (o.canvas === t || o.input === t));
            const press = (e) => { if (!ours(e.target) && w.events.length < 4096) w.events.push([DISMISSED]); };
            const blur = () => { if (w.events.length < 4096) w.events.push([DISMISSED]); };
            addEventListener("pointerdown", press, true);
            addEventListener("blur", blur);
            cleanups.push(() => removeEventListener("pointerdown", press, true), () => removeEventListener("blur", blur));
        }
        if (modal) {
            const cover = document.createElement("div");
            Object.assign(cover.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: String(999 + id) });
            cover.addEventListener("pointerdown", (e) => { e.preventDefault(); c.focus({ preventScroll: true }); });
            document.body.appendChild(cover);
            cleanups.push(() => cover.remove());
        }
        w.unfloat = () => cleanups.forEach((f) => f());
    }

    closeWindow(id) {
        const w = this.windows[id];
        if (!w) return;
        w.unfloat?.();
        w.stop();
        w.canvas.remove();
        this.windows[id] = null;
    }

    // Files (a drop's, a file input's) read into memory, with their names.
    async readFiles(files, text = "") {
        const datas = await Promise.all(files.map((f) => f.arrayBuffer().then((b) => new Uint8Array(b), () => new Uint8Array(0))));
        return { names: files.map((f) => f.name), datas, text };
    }

    // The browser's file chooser for window `w` (only while the page may
    // show one: soon after a click or a key).
    chooseFile(w, multiple, accept) {
        const input = document.createElement("input");
        input.type = "file";
        input.multiple = multiple;
        if (accept) input.accept = accept;
        input.style.display = "none";
        document.body.append(input);
        let done = false;
        const finish = (files) => {
            if (done) return;
            done = true;
            input.remove();
            this.readFiles(files).then((got) => {
                w.files = got;
                if (w.events.length < 4096) w.events.push([CHOSEN, files.length > 0 ? 1 : 0]);
            });
        };
        input.addEventListener("change", () => finish([...(input.files ?? [])]));
        input.addEventListener("cancel", () => finish([]));
        try { input.showPicker ? input.showPicker() : input.click(); } catch { finish([]); }
    }

    listen(w, resizable) {
        const c = w.canvas;
        const push = (...e) => { if (w.events.length < 4096) w.events.push(e); };
        const where = (e) => {
            const r = c.getBoundingClientRect();
            return [(e.clientX - r.left) * c.width / Math.max(r.width, 1), (e.clientY - r.top) * c.height / Math.max(r.height, 1)];
        };
        const handlers = [];
        const on = (target, kind, f, options) => {
            target.addEventListener(kind, f, options);
            handlers.push(() => target.removeEventListener(kind, f, options));
        };
        const keydown = (e) => {
            // a key an input method takes: its composition says what it does
            if (e.isComposing || e.keyCode === 229) return;
            const code = KEYS[e.code] ?? 0;
            push(KEY, code, 1, e.repeat ? 1 : 0, modsOf(e));
            // in a page around it, Tab leaves the program (which hears of
            // it; the focus going lets the key go)
            if (this.embedded && e.code === "Tab") { w.held.add(code); return; }
            if (e.key.length >= 1 && [...e.key].length === 1 && !e.ctrlKey && !e.metaKey) {
                push(TEXT, e.key.codePointAt(0));
            }
            w.held.add(code);
            // keys the page would act on (scrolling, the find bar, tabbing
            // away) are the program's
            if (!e.ctrlKey && !e.metaKey && !(e.code.startsWith("F") && e.code.length <= 3)) e.preventDefault();
        };
        const keyup = (e) => {
            if (e.isComposing || e.keyCode === 229) return;
            const code = KEYS[e.code] ?? 0;
            w.held.delete(code);
            push(KEY, code, 0, 0, modsOf(e));
            e.preventDefault();
        };
        on(c, "keydown", keydown);
        on(c, "keyup", keyup);
        // the focus is the window's while on the canvas or its text field
        const ours = (el) => el === c || (el && el === w.input);
        const focus = (e) => { if (!ours(e.relatedTarget)) push(FOCUS, 1); };
        const blur = (e) => {
            if (ours(e.relatedTarget)) return;
            // keys held when the focus went stay down otherwise
            for (const code of w.held) push(KEY, code, 0, 0, 0);
            w.held.clear();
            push(FOCUS, 0);
        };
        // the text field an input method types into (made the first time a
        // program says where text goes): keys as on the canvas, and what it
        // composes
        w.makeInput = () => {
            const t = document.createElement("textarea");
            t.setAttribute("autocomplete", "off");
            t.setAttribute("autocapitalize", "off");
            t.setAttribute("spellcheck", "false");
            t.setAttribute("aria-hidden", "true");
            Object.assign(t.style, { position: "fixed", margin: "0", padding: "0 2px", border: "none", outline: "none", resize: "none",
                overflow: "hidden", whiteSpace: "nowrap", pointerEvents: "none", zIndex: "10", font: "inherit", lineHeight: "1" });
            document.body.appendChild(t);
            on(t, "keydown", keydown);
            on(t, "keyup", keyup);
            on(t, "focus", focus);
            on(t, "blur", blur);
            on(t, "compositionstart", () => { if (!w.inline) t.style.opacity = "1"; });
            const compose = (text) => {
                if (text === (w.composition ?? "")) return;
                w.composition = text;
                w.compositionCaret = new TextEncoder().encode(text).length;
                push(COMPOSITION);
            };
            on(t, "compositionupdate", (e) => compose(e.data ?? ""));
            on(t, "compositionend", (e) => {
                t.style.opacity = "0";
                compose("");
                for (const ch of e.data ?? "") push(TEXT, ch.codePointAt(0));
                t.value = "";
            });
            on(t, "input", (e) => { if (!e.isComposing) t.value = ""; });
            handlers.push(() => t.remove());
            return t;
        };
        // fingers and pens: their own events; the first finger and the pen
        // act as the mouse too (marked as theirs)
        const sourceOf = (e) => e.pointerType === "touch" ? FROM_FINGER : e.pointerType === "pen" ? FROM_PEN : FROM_MOUSE;
        const finger = (e, phase) => {
            const [x, y] = where(e);
            push(FINGER, e.pointerId, phase, x, y, e.pressure > 0 ? e.pressure : phase === 0 || phase === 1 ? 1 : 0);
        };
        const pen = (e, phase) => {
            const [x, y] = where(e);
            // tip 1, barrel 2, eraser 32 (Pointer Events' buttons)
            const eraser = (e.buttons & 32) !== 0 || e.button === 5;
            const barrels = (e.buttons & 2 ? 1 : 0) | (e.buttons & 4 ? 2 : 0);
            w.penButtons = barrels;
            push(PEN, phase, x, y, e.pressure ?? 0, e.tiltX ?? 0, e.tiltY ?? 0, e.twist ?? 0, (eraser ? 1 : 0) | barrels << 1, e.pointerId);
        };
        const actsAsMouse = (e) => e.pointerType !== "touch" || e.isPrimary;
        on(c, "pointermove", (e) => {
            if (e.pointerType === "touch") finger(e, 1);
            if (e.pointerType === "pen") {
                const barrels = (e.buttons & 2 ? 1 : 0) | (e.buttons & 4 ? 2 : 0);
                pen(e, barrels !== (w.penButtons ?? 0) ? PEN_BUTTON : PEN_MOVED);
            }
            if (!actsAsMouse(e)) return;
            const [x, y] = where(e);
            // where it comes back into the canvas moves it by 0
            const fresh = !w.last && !w.locked;
            const dx = fresh ? 0 : e.movementX * devicePixelRatio, dy = fresh ? 0 : e.movementY * devicePixelRatio;
            if (dx === 0 && dy === 0 && w.last && w.last[0] === x && w.last[1] === y) return;
            w.last = [x, y];
            push(MOTION, x, y, dx, dy, sourceOf(e));
        });
        on(c, "pointerenter", (e) => { if (e.pointerType === "pen") pen(e, PEN_NEAR); });
        on(c, "pointerleave", (e) => { if (e.pointerType === "pen") pen(e, PEN_AWAY); });
        on(c, "pointercancel", (e) => {
            if (e.pointerType === "touch") finger(e, 3);
            if (actsAsMouse(e)) {
                const [x, y] = where(e);
                push(BUTTON_EVENT, 1, 0, x, y, 1, sourceOf(e));
            }
        });
        on(c, "pointerleave", (e) => { if (e.pointerType === "touch") return; if (!w.locked) w.last = null; push(POINTER_INSIDE, 0); });
        on(c, "pointerenter", () => push(POINTER_INSIDE, 1));
        // files and text dragged onto the canvas: the files are read before
        // the program hears of the drop (a page sees their names, not paths)
        let dragAt = null;
        const takes = (e) => [...(e.dataTransfer?.types ?? [])].some((t) => t === "Files" || t === "text/plain" || t === "text/uri-list");
        const over = (e) => {
            if (!takes(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            const at = where(e);
            if (!dragAt || dragAt[0] !== at[0] || dragAt[1] !== at[1]) push(DRAG_OVER, ...at);
            dragAt = at;
        };
        on(c, "dragenter", over);
        on(c, "dragover", over);
        on(c, "dragleave", (e) => {
            if (!dragAt || c.contains(e.relatedTarget)) return;
            dragAt = null;
            push(DRAG_LEFT);
        });
        on(c, "drop", (e) => {
            if (!takes(e)) return;
            e.preventDefault();
            const at = where(e);
            dragAt = null;
            const files = [...(e.dataTransfer.files ?? [])];
            const text = files.length ? "" : e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("text/uri-list");
            this.readFiles(files, text).then((got) => {
                w.files = got;
                push(DROP, ...at);
            });
        });
        on(c, "pointerdown", (e) => {
            if (e.isTrusted) (w.textOn ? w.input : c).focus({ preventScroll: true });
            if (e.pointerType === "touch") finger(e, 0);
            if (e.pointerType === "pen") pen(e, e.button === 0 || e.button === 5 ? PEN_DOWN : PEN_BUTTON);
            if (e.isTrusted) c.setPointerCapture?.(e.pointerId);     // (a made-up event has no pointer to hold)
            e.preventDefault();
            if (!actsAsMouse(e)) return;
            const [x, y] = where(e);
            // the click count: the browser's when it gives one (pointer events
            // mostly don't), else counted here (500 ms, 4 CSS pixels apart)
            const c0 = w.clicks;
            const again = c0 && c0.button === e.button && e.timeStamp - c0.at <= 500 &&
                Math.abs(e.clientX - c0.x) <= 4 && Math.abs(e.clientY - c0.y) <= 4;
            const count = e.detail > 0 ? e.detail : again ? c0.count + 1 : 1;
            w.clicks = { button: e.button, at: e.timeStamp, x: e.clientX, y: e.clientY, count };
            push(BUTTON_EVENT, BUTTON[e.button === 5 ? 0 : e.button] ?? e.button + 1, 1, x, y, count, sourceOf(e));
        });
        on(c, "pointerup", (e) => {
            if (e.pointerType === "touch") finger(e, 2);
            if (e.pointerType === "pen") pen(e, e.button === 0 || e.button === 5 ? PEN_UP : PEN_BUTTON);
            if (!actsAsMouse(e)) return;
            const [x, y] = where(e);
            push(BUTTON_EVENT, BUTTON[e.button === 5 ? 0 : e.button] ?? e.button + 1, 0, x, y, 1, sourceOf(e));
        });
        on(c, "contextmenu", (e) => e.preventDefault());
        on(c, "wheel", (e) => {
            if (this.embedded && !e.pretend && !this.owns(document.activeElement)) return;   // the page scrolls
            // a notch is about 100 pixels, or 3 lines
            const scale = e.deltaMode === 1 ? 1 / 3 : e.deltaMode === 2 ? 1 : 1 / 100;
            push(WHEEL, -e.deltaX * scale + 0, -e.deltaY * scale + 0);
            e.preventDefault();
        }, { passive: false });
        on(c, "focus", focus);
        on(c, "blur", blur);
        on(document, "pointerlockchange", () => {
            // the lock ended (Escape, or the focus went): the program
            // sees `captured` false, and captures again when it wants
            if (document.pointerLockElement !== c && w.locked) w.wantCapture = false;
            w.locked = document.pointerLockElement === c;
        });
        on(window, "pagehide", () => push(QUIT));
        let fit = () => {
            // a fixed size keeps its CSS pixels (scaled) or stays one
            // canvas pixel a screen pixel
            if (w.normal) {
                const width = Math.max(1, Math.round(w.normal[0] * devicePixelRatio));
                const height = Math.max(1, Math.round(w.normal[1] * devicePixelRatio));
                if (width !== c.width || height !== c.height) {
                    c.width = width;
                    c.height = height;
                    push(RESIZED, width, height);
                }
                c.style.width = `${w.normal[0]}px`;
                c.style.height = `${w.normal[1]}px`;
            } else {
                c.style.width = `${c.width / devicePixelRatio}px`;
                c.style.height = `${c.height / devicePixelRatio}px`;
            }
        };
        // devicePixelRatio changes with the zoom and the monitor: a media
        // query for the current one says when it stops matching, and each
        // poll looks too (not every change fires the query)
        w.rescale = () => {
            if (devicePixelRatio === w.scale) return;
            w.scale = devicePixelRatio;
            push(SCALE, w.scale);
            fit();
        };
        let query = null;
        const watch = () => {
            query?.removeEventListener("change", changed);
            query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
            query.addEventListener("change", changed);
        };
        const changed = () => {
            watch();
            w.rescale();
        };
        watch();
        handlers.push(() => query?.removeEventListener("change", changed));
        if (resizable) {
            fit = () => {
                const r = c.getBoundingClientRect();
                const width = Math.max(1, Math.round(r.width * devicePixelRatio));
                const height = Math.max(1, Math.round(r.height * devicePixelRatio));
                if (width !== c.width || height !== c.height) {
                    c.width = width;
                    c.height = height;
                    push(RESIZED, width, height);
                }
            };
            if (typeof ResizeObserver !== "undefined") {
                const observer = new ResizeObserver(fit);
                observer.observe(c);
                handlers.push(() => observer.disconnect());
            }
            on(window, "resize", fit);
            queueMicrotask(fit);
        }
        w.stop = () => handlers.forEach((h) => h());
    }

    gesture() {
        for (const w of this.windows) {
            if (!w) continue;
            if (w.wantCapture && document.pointerLockElement !== w.canvas) w.canvas.requestPointerLock?.()?.catch?.(() => { });
            if (w.wantFullscreen && !document.fullscreenElement) w.canvas.requestFullscreen?.()?.catch?.(() => { });
        }
        this.startSound();
        this.startListening();
    }

    // Pixels 0xRRGGBB (little-endian: bytes B, G, R, x) to the canvas's RGBA.
    present(id, address, width, height) {
        const w = this.windows[id];
        if (!w || width === 0 || height === 0) return;
        const ctx = w.ctx ?? (w.ctx = w.canvas.getContext("2d"));
        if (!ctx) return;
        if (!w.image || w.image.width !== width || w.image.height !== height) {
            w.image = ctx.createImageData(width, height);
        }
        const from = new Uint32Array(this.memory.buffer, address, width * height);
        const to = new Uint32Array(w.image.data.buffer);
        const show = () => {
            const { width: cw, height: ch } = w.canvas;
            if (cw === width && ch === height) return ctx.putImageData(w.image, 0, 0);
            // a picture of another size fills the window
            const other = w.other ?? (w.other = document.createElement("canvas"));
            if (other.width !== width || other.height !== height) {
                other.width = width;
                other.height = height;
            }
            other.getContext("2d").putImageData(w.image, 0, 0);
            ctx.imageSmoothingEnabled = false;
            ctx.clearRect(0, 0, cw, ch);
            ctx.drawImage(other, 0, 0, cw, ch);
        };
        if (w.transparent) {
            // premultiplied 0xAARRGGBB to the canvas's straight RGBA
            for (let i = 0; i < from.length; i++) {
                const p = from[i];
                const a = p >>> 24;
                if (a === 0) { to[i] = 0; continue; }
                const k = 255 / a;
                const r = Math.min(255, Math.round(((p >>> 16) & 0xff) * k));
                const g = Math.min(255, Math.round(((p >>> 8) & 0xff) * k));
                const b = Math.min(255, Math.round((p & 0xff) * k));
                to[i] = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
            }
            show();
            return;
        }
        for (let i = 0; i < from.length; i++) {
            const p = from[i];
            // RGBA in memory is 0xAABBGGRR as a little-endian u32
            to[i] = 0xff000000 | ((p & 0xff) << 16) | (p & 0xff00) | ((p >>> 16) & 0xff);
        }
        show();
    }

    async startSound() {
        const want = this.soundWanted;
        if (!want) return;
        if (this.sound) {
            if (this.sound.context.state !== "running") await this.sound.context.resume().catch(() => { });
            return;
        }
        if (this.startingSound) return;
        this.startingSound = true;
        try {
            const context = new AudioContext({ sampleRate: want.rate, latencyHint: "interactive" });
            await context.audioWorklet.addModule(this.workletUrl);
            const node = new AudioWorkletNode(context, "media-sound", { numberOfInputs: 0, outputChannelCount: [2] });
            const sound = { context, node, ...want, sent: 0, played: 0 };
            node.port.onmessage = (e) => { sound.played = e.data; };
            node.connect(context.destination);
            if (this.soundWanted !== want) { context.close().catch(() => { }); return; }   // stopped meanwhile
            this.sound = sound;
            if (context.state !== "running") await context.resume().catch(() => { });
        } catch (e) {
            console.warn("media: no sound:", e);
        } finally {
            this.startingSound = false;
        }
    }

    // An event of the page's (not of one window): the first window's.
    tell(record) {
        const w = this.windows.find((w) => w);
        if (w && w.events.length < 4096) w.events.push(record);
    }

    // How the page should look: [known, dark, accent (-1: none), flags (1 high
    // contrast, 2 reduce motion), text scale (the browser's font size over 16 px)].
    readLook() {
        const dark = matchMedia("(prefers-color-scheme: dark)").matches;
        const light = matchMedia("(prefers-color-scheme: light)").matches;
        const contrast = matchMedia("(prefers-contrast: more)").matches || matchMedia("(forced-colors: active)").matches;
        // CSS's AccentColor, where the browser has it (Firefox, Safari)
        let accent = -1;
        if (CSS.supports?.("color", "AccentColor")) {
            const probe = document.createElement("div");
            probe.style.cssText = "color: AccentColor; display: none";
            document.body.appendChild(probe);
            const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(probe).color);
            probe.remove();
            if (m) accent = (Number(m[1]) << 16) | (Number(m[2]) << 8) | Number(m[3]);
        }
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        const size = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        return [dark || light ? 1 : 0, dark ? 1 : 0, accent, (contrast ? 1 : 0) | (still ? 2 : 0), size / 16];
    }

    lookChanged() {
        if (!this.watchingLook) return;
        const look = this.readLook();
        if (this.look && look.every((v, i) => v === this.look[i])) return;
        this.look = look;
        this.tell([APPEARANCE, ...look]);
    }

    // The browser's list; `tell`: a `.sound_devices` event to each window.
    async findSoundDevices(tell) {
        try {
            this.soundDevices = (await this.mediaDevices?.enumerateDevices?.()) ?? [];
        } catch {
            this.soundDevices = [];
        }
        if (tell) this.tell([SOUND_DEVICES]);
    }

    // A camera: the browser asks the person first. `index` in the list of
    // cameras, -1 for the browser's choice. States as media.CameraState:
    // 0 starting, 1 on, 2 denied, 3 gone.
    openCamera(index, width, height, fps) {
        const video = document.createElement("video");
        video.muted = true;
        video.playsInline = true;
        const c = { video, stream: null, state: 0, fresh: false, canvas: null, context: null, time: -1 };
        const id = this.cameras.length;
        this.cameras.push(c);
        const list = this.soundDevices.filter((d) => d.kind === "videoinput");
        const asked = { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps } };
        if (index >= 0 && list[index]?.deviceId) asked.deviceId = { exact: list[index].deviceId };
        const start = this.mediaDevices?.getUserMedia?.({ video: asked, audio: false });
        if (!start) { c.state = 3; return id; }
        start.then((stream) => {
            if (c.state === 3) { for (const t of stream.getTracks()) t.stop(); return; }
            c.stream = stream;
            for (const t of stream.getTracks()) t.addEventListener("ended", () => { c.state = 3; });
            video.srcObject = stream;
            const each = () => { c.fresh = true; video.requestVideoFrameCallback(each); };
            if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(each);
            video.play().catch(() => { });
            this.findSoundDevices(false);      // names now
        }).catch((e) => {
            c.error = e?.name;
            c.state = e?.name === "NotAllowedError" || e?.name === "SecurityError" ? 2 : 3;
        });
        return id;
    }

    // The newest picture into the program's memory as 0xFFRRGGBB pixels,
    // when it is `width` x `height`; false when none came since the last.
    cameraFrame(id, out, width, height) {
        const c = this.cameras[id];
        const v = c?.video;
        if (!v || c.state >= 2 || v.readyState < 2 || v.videoWidth !== width || v.videoHeight !== height || width === 0) return false;
        if (v.requestVideoFrameCallback) {
            if (!c.fresh) return false;
            c.fresh = false;
        } else {
            if (v.currentTime === c.time) return false;
            c.time = v.currentTime;
        }
        if (!c.canvas || c.canvas.width !== width || c.canvas.height !== height) {
            c.canvas = new OffscreenCanvas(width, height);
            c.context = c.canvas.getContext("2d", { willReadFrequently: true });
        }
        c.context.drawImage(v, 0, 0);
        const rgba = new Uint32Array(c.context.getImageData(0, 0, width, height).data.buffer);
        const o = new Uint32Array(this.memory.buffer, out, width * height);
        for (let i = 0; i < rgba.length; i++) {
            const p = rgba[i];       // 0xAABBGGRR as little-endian bytes R G B A
            o[i] = 0xff000000 | (p & 0xff) << 16 | (p & 0xff00) | (p >>> 16 & 0xff);
        }
        c.state = 1;
        return true;
    }

    closeCamera(id) {
        const c = this.cameras[id];
        if (!c) return;
        for (const t of c.stream?.getTracks() ?? []) t.stop();
        c.video.srcObject = null;
        c.state = 3;
        this.cameras[id] = null;
    }

    // The microphone: the browser asks the person first (and which one).
    async startListening() {
        const want = this.listenWanted;
        if (!want) return;
        if (this.mic) {
            if (this.mic.context.state !== "running") await this.mic.context.resume().catch(() => { });
            return;
        }
        if (this.startingListen) return;
        this.startingListen = true;
        try {
            const stream = await this.mediaDevices.getUserMedia({
                audio: { channelCount: want.channels, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
            });
            if (this.listenWanted !== want) {
                stream.getTracks().forEach((t) => t.stop());
                return;
            }
            const context = new AudioContext({ sampleRate: want.rate, latencyHint: "interactive" });
            await context.audioWorklet.addModule(this.workletUrl);
            const source = context.createMediaStreamSource(stream);
            const node = new AudioWorkletNode(context, "media-listen", { numberOfInputs: 1, numberOfOutputs: 1, processorOptions: { channels: want.channels } });
            const listen = { context, stream, node, ...want, queue: [] };
            node.port.onmessage = (e) => {
                listen.queue.push(e.data);
                if (listen.queue.length > 64) listen.queue.shift();    // the program isn't taking them
            };
            source.connect(node);
            node.connect(context.destination);      // it outputs silence: connected so it runs
            this.mic = listen;
            if (context.state !== "running") await context.resume().catch(() => { });
            this.findSoundDevices(true);            // the names come with the permission
        } catch (e) {
            console.warn("media: no microphone:", e);
        } finally {
            this.startingListen = false;
        }
    }

    stopListening() {
        const l = this.mic;
        if (!l) return;
        l.stream.getTracks().forEach((t) => t.stop());
        l.context.close();
        this.mic = null;
    }

    // What the microphone heard since the last frame, to the program.
    giveHeard() {
        const l = this.mic;
        if (!l || !this.program?.exports.media_heard) return;
        while (l.queue.length > 0) {
            const block = l.queue.shift();
            const frames = block.length / l.channels;
            const at = this.program.exports.media_heard_space(frames) >>> 0;
            if (at === 0) return;
            new Float32Array(this.memory.buffer, at, block.length).set(block);
            this.program.exports.media_heard(frames);
        }
    }

    // Keeps the worklet `latency` + a frame ahead, asking the program for
    // what it lacks.
    feedSound(frameSeconds) {
        const s = this.sound;
        if (!s || s.context.state !== "running" || !this.program) return;
        const want = Math.round(s.rate * (Math.max(s.latency, 0.05) + Math.min(frameSeconds, 0.25)));
        let need = want - (s.sent - s.played);
        if (need > s.rate) {
            // far behind (the page slept): start again from now
            s.node.port.postMessage("clear");
            s.sent = s.played;
            need = want;
        }
        while (need > 0) {
            const n = Math.min(need, 8192);
            const at = this.program.exports.media_sound(n) >>> 0;
            const block = new Float32Array(this.memory.buffer, at, n * s.channels).slice();
            s.node.port.postMessage({ channels: s.channels, block }, [block.buffer]);
            s.sent += n;
            need -= n;
        }
    }
}
