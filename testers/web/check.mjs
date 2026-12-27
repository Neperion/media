// Opens each tester in headless Chrome, plays it a little (a made-up
// gamepad, keys, the mouse) and keeps a picture of each:
//     node testers/web/check.mjs [http://127.0.0.1:8772/index.html] [out-folder] [device-pixel-ratio] [pad id]
// (the pad id as Chrome writes it, e.g. "DualSense Wireless Controller
// (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)"; an Xbox pad by default)
import { createRequire } from "node:module";
const require = createRequire("/opt/node-tools/");
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://127.0.0.1:8772/index.html";
const out = process.argv[3] ?? "/tmp";
const dpr = Number(process.argv[4] ?? "1");
const padId = process.argv[5] ?? "Xbox Wireless Controller (STANDARD GAMEPAD)";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const context = await browser.newContext({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: dpr, permissions: ["clipboard-read", "clipboard-write", "microphone", "camera", "notifications"] });
await context.addInitScript((padId) => {
    window.fakePads = [];
    window.rumbles = [];
    const button = (v) => ({ pressed: v > 0.5, touched: v > 0, value: v });
    window.fakePad = (state) => {
        if (!state) { window.fakePads = []; return; }
        const buttons = Array.from({ length: 18 }, (_, i) => button(state.buttons?.[i] ?? 0));
        const vibrationActuator = { playEffect: (kind, effect) => { window.rumbles.push([kind, effect.strongMagnitude, effect.weakMagnitude, effect.duration]); return Promise.resolve("complete"); } };
        window.fakePads = [{ id: padId, index: 0, connected: true, mapping: "standard", axes: state.axes ?? [0, 0, 0, 0], buttons, vibrationActuator }];
    };
    // a pad with no standard layout: only a joystick, raw
    window.fakeStick = (state) => {
        const buttons = Array.from({ length: 13 }, (_, i) => button(state.buttons?.[i] ?? 0));
        window.fakePads = [{ id: "Thrustmaster T300RS Racing wheel (Vendor: 044f Product: b66e)", index: 0, connected: true, mapping: "", axes: state.axes, buttons }];
    };
    navigator.getGamepads = () => window.fakePads;
    // what the testers show as notifications and put on the clipboard
    window.shownNotes = [];
    if (window.Notification) {
        const Real = window.Notification;
        window.Notification = class extends Real {
            constructor(title, options) { super(title, options); window.shownNotes.push([title, options?.body ?? "", Boolean(options?.icon)]); }
            static get permission() { return "granted"; }
            static requestPermission() { return Promise.resolve("granted"); }
        };
    }
    window.clipWrites = [];
    if (navigator.clipboard?.write) {
        const write = navigator.clipboard.write.bind(navigator.clipboard);
        navigator.clipboard.write = (items) => { window.clipWrites.push(items.flatMap((i) => i.types)); return write(items); };
    }
}, padId);
let failed = 0;
for (const name of ["gamepad", "keyboard", "mouse", "sound", "window", "files", "joystick", "camera", "touch"]) {
    const page = await context.newPage();
    const logs = [];

    page.on("console", (m) => logs.push(m.text()));
    page.on("pageerror", (e) => logs.push("PAGE ERROR " + e.message));
    await page.goto(base + "#" + name);
    await page.waitForTimeout(900);
    const canvas = await page.$("canvas");
    if (!canvas) { console.log(name, "no canvas", logs); failed++; continue; }
    await canvas.click({ position: { x: 5, y: 5 } });
    if (name === "gamepad") {
        await page.evaluate(() => fakePad({ buttons: { 0: 1, 5: 1, 14: 1, 7: 0.8, 17: 1 }, axes: [0.6, -0.4, -0.3, 0.7] }));
        await page.waitForTimeout(400);
        const both = await page.$$eval("canvas", () => 0);
        void both;
    }
    if (name === "keyboard") {
        for (const k of ["KeyH", "KeyE", "KeyL", "KeyL", "KeyO", "Space", "KeyN", "KeyO", "KeyX"]) await page.keyboard.press(k);
        await page.keyboard.down("ShiftLeft");
        await page.keyboard.down("KeyA");
        await page.waitForTimeout(200);
        await page.keyboard.up("KeyA");
        await page.keyboard.up("ShiftLeft");
        // the tester says where its caret is: keys go through a text field
        // there, and an input method's composition ends up typed
        const field = await page.evaluate(() => document.activeElement.tagName);
        if (field !== "TEXTAREA") logs.push("FAIL the keys don't go to the text field: " + field);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.imeSetComposition", { text: "にほん", selectionStart: 3, selectionEnd: 3 });
        await page.waitForTimeout(100);
        await cdp.send("Input.insertText", { text: "日本" });
        await page.waitForTimeout(200);
    }
    if (name === "mouse") {
        for (let i = 0; i < 40; i++) { await page.mouse.move(150 + i * 10, 250 + Math.sin(i / 5) * 80); await page.waitForTimeout(8); }
        await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up();
        await page.mouse.click(500, 400, { button: "right" });
        await page.mouse.wheel(0, -120);
        // a double click in the play area (the tester says so under the counts)
        await page.mouse.click(400, 300, { clickCount: 2, delay: 30 });
        // the pointer-shapes card: over "Hand" the canvas shows CSS's pointer
        // (the card sits at the bottom: "Hand" 206 px from the left, 91 up)
        const box = await canvas.boundingBox();
        await page.mouse.move(box.x + 206, box.y + box.height - 91);
        await page.waitForTimeout(150);
        await page.mouse.move(box.x + 207, box.y + box.height - 91);
        await page.waitForTimeout(150);
        const look = await page.$eval("canvas", (c) => c.style.cursor);
        if (look !== "pointer") logs.push("FAIL cursor over Hand: " + look);
        await page.waitForTimeout(150);
    }
    if (name === "sound") {
        // the microphone (Chrome's made-up one: a beep) and a mixer pad, by
        // where they sit on the 1180 x 760 page
        await page.mouse.click(173, 483);
        await page.waitForTimeout(100);
        await page.mouse.click(797, 449);
        await page.waitForTimeout(800);
        await page.keyboard.down("KeyA"); await page.keyboard.down("KeyD"); await page.keyboard.down("KeyG");
        await page.waitForTimeout(500);
    }
    if (name === "files") {
        // a file chosen with "Open files…" (Playwright answers the chooser),
        // then two files dropped on the canvas: a picture and some text
        const box = await canvas.boundingBox();
        const [chooser] = await Promise.all([
            page.waitForEvent("filechooser", { timeout: 3000 }).catch(() => null),
            page.mouse.click(box.x + 75, box.y + 108),
        ]);
        if (!chooser) logs.push("FAIL no file chooser");
        else await chooser.setFiles({ name: "chosen.txt", mimeType: "text/plain", buffer: Buffer.from("Chosen in the page.\n") });
        await page.waitForTimeout(400);
        const gif = [...(await import("node:fs")).readFileSync(new URL("../../tests/images/anim.gif", import.meta.url))];
        await page.evaluate(async ([gif, x, y]) => {
            const c = document.querySelector("canvas");
            const dt = new DataTransfer();
            dt.items.add(new File([new Uint8Array(gif)], "anim.gif", { type: "image/gif" }));
            dt.items.add(new File(["Hello from a drop.\n"], "note.txt", { type: "text/plain" }));
            const fire = (type) => c.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
            fire("dragenter"); fire("dragover");
            await new Promise((r) => setTimeout(r, 200));
            fire("drop");
        }, [gif, box.x + 600, box.y + 400]);
        await page.waitForTimeout(700);
        const got = await page.evaluate(() => window.noxMedia.windows[1]?.files?.names?.join(",") ?? "");
        if (got !== "anim.gif,note.txt") logs.push("FAIL dropped files: " + got);
    }
    if (name === "joystick") {
        await page.evaluate(() => fakeStick({ buttons: { 2: 1, 7: 1 }, axes: [-0.4, 1, -0.6, 0.2, 0, 0] }));
        await page.waitForTimeout(600);
    }
    if (name === "camera") {
        // Chrome's made-up camera, once "Turn on" is pressed
        await page.mouse.click(1105, 100);
        await page.waitForTimeout(1500);
        const width = await page.evaluate(() => window.noxMedia.cameras[1]?.video.videoWidth ?? 0);
        if (!width) logs.push("FAIL the camera didn't start");
    }
    if (name === "touch") {
        const cdp = await page.context().newCDPSession(page);
        for (let i = 0; i < 24; i++) {
            const touchPoints = [0, 1, 2].map((n) => ({ x: 200 + n * 180 + i * 6, y: 250 + n * 90 + Math.sin(i / 4 + n) * 60, id: n, force: 0.5 }));
            await cdp.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints });
            await page.waitForTimeout(16);
        }
        await page.evaluate(() => {
            const c = document.querySelector("canvas");
            for (let i = 0; i < 30; i++) c.dispatchEvent(new PointerEvent(i ? "pointermove" : "pointerdown", { bubbles: true, cancelable: true, pointerId: 77, pointerType: "pen", isPrimary: true, clientX: 300 + i * 12, clientY: 620 - i * 3, pressure: i / 30, tiltX: 30, tiltY: -12, twist: 40, buttons: 1, button: 0 }));
        });
        await page.waitForTimeout(100);
    }
    if (name === "window") {
        await page.setViewportSize({ width: 1100, height: 720 });
        await page.waitForTimeout(400);
        // the message box: the browser's confirm, answered Yes
        let asked = "";
        page.once("dialog", async (d) => { asked = d.type() + ": " + d.message(); await d.accept(); });
        await page.mouse.click(345, 452);
        await page.waitForTimeout(300);
        if (!asked.startsWith("confirm")) logs.push("FAIL no confirm from the message box: " + asked);
        // its own pointer: a CSS url() cursor on the canvas
        await page.mouse.click(465, 452);
        await page.waitForTimeout(200);
        const cursor = await page.$eval("canvas", (c) => c.style.cursor);
        if (!cursor.startsWith("url(")) logs.push("FAIL the pointer picture: " + cursor.slice(0, 40));
        await page.mouse.click(465, 452);
        // a notification, with its icon
        await page.mouse.click(166, 491);
        await page.waitForTimeout(300);
        const notes = await page.evaluate(() => window.shownNotes);
        if (notes.length !== 1 || notes[0][0] !== "Window tester" || !notes[0][2]) logs.push("FAIL the notification: " + JSON.stringify(notes));
        // a picture, HTML and text on the clipboard; then what is there
        await page.mouse.click(828, 622);
        await page.waitForTimeout(300);
        const writes = await page.evaluate(() => window.clipWrites);
        const types = (writes[0] ?? []).join(",");
        if (!types.includes("image/png") || !types.includes("text/html") || !types.includes("text/plain")) logs.push("FAIL the clipboard's kinds: " + types);
        await page.mouse.click(960, 622);
        await page.mouse.move(600, 600);
        await page.waitForTimeout(300);
    }
    await page.screenshot({ path: `${out}/page-${name}.png` });
    const errors = logs.filter((l) => /error|panic|trap|^FAIL/i.test(l));
    if (errors.length) { failed++; console.log(name, errors); } else { console.log(name, "ok"); }
    await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
