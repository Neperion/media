// Plays examples/web in headless Chrome: picture, events, sound.
import { createRequire } from "node:module";
const require = createRequire("/opt/node-tools/");
const { chromium } = require("playwright");
const url = process.argv[2] ?? "http://127.0.0.1:8771/index.html";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ viewport: { width: 800, height: 450 }, permissions: ["clipboard-read", "clipboard-write"] });
// a gamepad the test moves (headless Chrome has none): fakePad(state) or null
await context.addInitScript(() => {
    window.fakePads = [];
    window.rumbles = [];
    const button = (v) => ({ pressed: v > 0.5, touched: v > 0, value: v });
    window.fakePad = (state) => {
        if (!state) { window.fakePads = []; return; }
        const buttons = Array.from({ length: 17 }, (_, i) => button(state.buttons?.[i] ?? 0));
        const vibrationActuator = { playEffect: (kind, effect) => { window.rumbles.push([kind, effect.strongMagnitude, effect.weakMagnitude, effect.duration]); return Promise.resolve("complete"); } };
        window.fakePads = [{ id: "Test Pad (STANDARD GAMEPAD)", index: 0, connected: true, mapping: "standard", axes: state.axes ?? [0, 0, 0, 0], buttons, vibrationActuator }];
    };
    navigator.getGamepads = () => window.fakePads;
});
const page = await context.newPage();
const logs = [];
page.on("console", (m) => logs.push(m.text()));
page.on("pageerror", (e) => logs.push("PAGE ERROR " + e.message));
await page.goto(url);
await page.waitForTimeout(800);
const canvas = await page.$("canvas");
console.log("canvas:", await canvas.evaluate((c) => [c.width, c.height]));
await page.mouse.move(200, 100);
await page.mouse.move(250, 120);
// out of the canvas and back in somewhere else: that move is by 0
await page.evaluate(() => document.querySelector("canvas").dispatchEvent(new PointerEvent("pointerleave")));
await page.mouse.move(400, 300);
await page.mouse.click(250, 120);
await page.keyboard.press("a");
await page.keyboard.press("Shift+B");
await page.mouse.wheel(0, -100);
// the clipboard: Ctrl+C puts a line on it, Ctrl+V prints what a paste brought
await page.keyboard.press("Control+C");
await page.waitForTimeout(200);
console.log("clipboard after Ctrl+C:", JSON.stringify(await page.evaluate(() => navigator.clipboard.readText())));
await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "pasted\r\nline 2 ✓");
    document.querySelector("canvas").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
});
await page.evaluate(() => document.querySelector("canvas").dispatchEvent(new KeyboardEvent("keydown", { code: "KeyV", key: "v", ctrlKey: true, bubbles: true })));
await page.waitForTimeout(600);
const px = await canvas.evaluate((c) => Array.from(c.getContext("2d").getImageData(c.width - 2, c.height - 2, 1, 1).data));
console.log("pixel bottom right:", px);
const sound = await page.evaluate(() => { const s = window.noxMedia.sound; return s ? { state: s.context.state, sent: s.sent, played: s.played } : null; });
console.log("sound:", JSON.stringify(sound));
await page.screenshot({ path: "/tmp/md/web-shot.png" });
// a gamepad: plugged in, south pressed (hello rumbles), the left stick and
// the right trigger moved, let go, unplugged
await page.evaluate(() => fakePad({}));
await page.waitForTimeout(100);
await page.evaluate(() => fakePad({ buttons: { 0: 1, 7: 0.25 }, axes: [0.5, -1, 0, 0] }));
await page.waitForTimeout(100);
await page.evaluate(() => fakePad({}));
await page.waitForTimeout(100);
await page.evaluate(() => fakePad(null));
await page.waitForTimeout(100);
console.log("rumbles:", JSON.stringify(await page.evaluate(() => window.rumbles)));
// the screen's scale: devicePixelRatio 2, then back to 1; and a fixed
// canvas of 100 × 50 normal pixels (WindowOptions.scaled) beside
const fixed = await page.evaluate(() => window.noxMedia.openWindow("fixed", 100, 50, false, true));
const cdp = await context.newCDPSession(page);
await cdp.send("Emulation.setDeviceMetricsOverride", { width: 800, height: 450, deviceScaleFactor: 2, mobile: false });
await page.waitForTimeout(300);
console.log("canvas at scale 2:", await canvas.evaluate((c) => [c.width, c.height]));
console.log("scaled fixed canvas at scale 2:", JSON.stringify(await page.evaluate((id) => {
    const w = window.noxMedia.windows[id];
    w.rescale();                        // what a poll does
    const r = [w.canvas.width, w.canvas.height, w.canvas.style.width, w.events.map((e) => e.join(" "))];
    window.noxMedia.closeWindow(id);
    document.querySelector("canvas").focus();       // (opening it took the keyboard)
    return r;
}, fixed)));
await cdp.send("Emulation.clearDeviceMetricsOverride");
await page.waitForTimeout(300);
await page.setViewportSize({ width: 640, height: 400 });
await page.waitForTimeout(300);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
console.log("running after escape:", await page.evaluate(() => window.noxMedia.running));
console.log(logs.join("\n"));
await browser.close();
