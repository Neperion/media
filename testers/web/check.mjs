// Opens each tester in headless Chrome, plays it a little (a made-up
// gamepad, keys, the mouse) and keeps a picture of each:
//     node testers/web/check.mjs [http://127.0.0.1:8772/index.html] [out-folder] [device-pixel-ratio]
import { createRequire } from "node:module";
const require = createRequire("/opt/node-tools/");
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://127.0.0.1:8772/index.html";
const out = process.argv[3] ?? "/tmp";
const dpr = Number(process.argv[4] ?? "1");
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: dpr, permissions: ["clipboard-read", "clipboard-write"] });
await context.addInitScript(() => {
    window.fakePads = [];
    window.rumbles = [];
    const button = (v) => ({ pressed: v > 0.5, touched: v > 0, value: v });
    window.fakePad = (state) => {
        if (!state) { window.fakePads = []; return; }
        const buttons = Array.from({ length: 17 }, (_, i) => button(state.buttons?.[i] ?? 0));
        const vibrationActuator = { playEffect: (kind, effect) => { window.rumbles.push([kind, effect.strongMagnitude, effect.weakMagnitude, effect.duration]); return Promise.resolve("complete"); } };
        window.fakePads = [{ id: "Xbox Wireless Controller (STANDARD GAMEPAD)", index: 0, connected: true, mapping: "standard", axes: state.axes ?? [0, 0, 0, 0], buttons, vibrationActuator }];
    };
    navigator.getGamepads = () => window.fakePads;
});
let failed = 0;
for (const name of ["gamepad", "keyboard", "mouse", "sound", "window"]) {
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
        await page.evaluate(() => fakePad({ buttons: { 0: 1, 5: 1, 14: 1, 7: 0.8 }, axes: [0.6, -0.4, -0.3, 0.7] }));
        await page.waitForTimeout(400);
        const both = await page.$$eval("canvas", () => 0);
        void both;
    }
    if (name === "keyboard") {
        for (const k of ["KeyH", "KeyE", "KeyL", "KeyL", "KeyO", "Space", "KeyN", "KeyO", "KeyX"]) await page.keyboard.press(k);
        await page.keyboard.down("ShiftLeft");
        await page.keyboard.down("KeyA");
        await page.waitForTimeout(200);
    }
    if (name === "mouse") {
        for (let i = 0; i < 40; i++) { await page.mouse.move(150 + i * 10, 250 + Math.sin(i / 5) * 80); await page.waitForTimeout(8); }
        await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up();
        await page.mouse.click(500, 400, { button: "right" });
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(150);
    }
    if (name === "sound") {
        await page.keyboard.down("KeyA"); await page.keyboard.down("KeyD"); await page.keyboard.down("KeyG");
        await page.waitForTimeout(500);
    }
    if (name === "window") {
        await page.setViewportSize({ width: 1100, height: 720 });
        await page.waitForTimeout(400);
    }
    await page.screenshot({ path: `${out}/page-${name}.png` });
    const errors = logs.filter((l) => /error|panic|trap/i.test(l));
    if (errors.length) { failed++; console.log(name, errors); } else { console.log(name, "ok"); }
    await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
