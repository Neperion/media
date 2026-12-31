// Plays tests/page/window.nox in headless Chrome: the picture, keys, the
// mouse, touch, the clipboard, a wake, the title, a new size and sound.
// Needs Playwright (PLAYWRIGHT: where its index.mjs is, else the package
// `playwright`) and a Chrome (CHROME: its path, else Playwright's own).
//
//   nox build --target wasm32-freestanding -O fast tests/page/window.nox -o /tmp/window.wasm
//   node tests/page/window.mjs NOX.JS /tmp/window.wasm
//
// NOX.JS: the compiler's lib/js/nox.js. Exits 1 if a check failed.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [noxPath, program] = process.argv.slice(2);
const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>media</title>
<style>html, body { margin: 0; height: 100%; } #app { position: fixed; inset: 0; }</style></head>
<body><div id="app"></div>
<script type="module">
import { Media } from "./media.js";
import { load } from "./nox.js";
window.media = new Media(document.getElementById("app"));
await media.start(await load(fetch("window.wasm"), media.imports()));
</script></body></html>`;

const files = new Map([
    ["/page.html", ["text/html", Buffer.from(PAGE)]],
    ["/nox.js", ["text/javascript", fs.readFileSync(noxPath)]],
    ["/media.js", ["text/javascript", fs.readFileSync(path.join(root, "js/media.js"))]],
    ["/media-sound.js", ["text/javascript", fs.readFileSync(path.join(root, "js/media-sound.js"))]],
    ["/window.wasm", ["application/wasm", fs.readFileSync(program)]],
]);

// (a server of its own: Playwright's routes don't reach the sound's worklet)
const server = http.createServer((request, answer) => {
    const file = files.get(request.url);
    answer.writeHead(file ? 200 : 404, { "Content-Type": file?.[0] ?? "text/plain" });
    answer.end(file?.[1] ?? "");
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));

const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ viewport: { width: 640, height: 400 }, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] });
const page = await context.newPage();
const lines = [];
page.on("console", (m) => lines.push(m.text()));
page.on("pageerror", (e) => lines.push(`[page error] ${e.message}`));
await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
await page.waitForSelector("canvas", { timeout: 20000 });

let fails = 0;
const ok = (cond, what) => {
    console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
    if (!cond) fails++;
};
// waits until the program printed a line that `want` matches
const printed = async (want, what) => {
    const until = Date.now() + 5000;
    while (Date.now() < until && !lines.some((l) => want.test(l))) await page.waitForTimeout(10);
    ok(lines.some((l) => want.test(l)), what);
};
const pixel = (x, y) => page.evaluate(([x, y]) => Array.from(document.querySelector("canvas").getContext("2d").getImageData(x, y, 1, 1).data).join(), [x, y]);
const quarters = async (w, h, what) => {
    await page.waitForFunction(([w, h]) => { const c = document.querySelector("canvas"); return c.width === w && c.height === h; }, [w, h]);
    await page.waitForTimeout(100);
    const got = [await pixel(3, 3), await pixel(w - 3, 3), await pixel(3, h - 3), await pixel(w - 3, h - 3), await pixel(w / 2 - 3, h / 2 - 3)];
    ok(got.join(" ") === "255,0,0,255 0,255,0,255 0,0,255,255 255,255,255,255 255,0,0,255", `${what}: ${got.join(" ")}`);
};

await quarters(640, 400, "a picture of two by two pixels fills the window");
await page.setViewportSize({ width: 800, height: 500 });
await printed(/resized.*800.*500/, "a new size is told");
await quarters(800, 500, "and the picture fills that");
await page.mouse.move(200, 100);
await printed(/motion.*200.*100/, "the mouse moves");
await page.mouse.click(250, 120);
await printed(/button.*left.*down = true/, "a button goes down");
await printed(/button.*left.*down = false/, "and up");
await page.mouse.wheel(0, 100);
await printed(/wheel/, "the wheel turns");
await page.keyboard.press("a");
await printed(/key = \.a\b.*down = true/, "a key goes down");
await printed(/text.*'a'/, "and types its letter");
await page.keyboard.press("w");
await printed(/woken/, "a wake");
await page.keyboard.press("t");
await page.waitForFunction(() => document.title === "Größe", null, { timeout: 5000 }).then(() => ok(true, "the title"), () => ok(false, "the title"));
await page.keyboard.press("Control+C");
await page.waitForTimeout(200);
const copied = await page.evaluate(() => navigator.clipboard.readText());
ok(copied === "copied ünï", `copied: ${copied}`);
await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "from elsewhere ✓");
    document.querySelector("canvas").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    document.querySelector("canvas").dispatchEvent(new KeyboardEvent("keydown", { code: "KeyV", key: "v", ctrlKey: true, bubbles: true }));
});
await printed(/pasted: from elsewhere ✓/, "pasted");
await page.touchscreen.tap(300, 200);
await printed(/finger.*down/, "a finger comes down");
await printed(/finger.*up/, "and lifts");
await page.waitForTimeout(300);
const sound = await page.evaluate(() => { const s = window.media.sound; return s ? { state: s.context.state, sent: s.sent } : null; });
ok(sound?.sent > 0, `sound: ${JSON.stringify(sound)}`);
const wrong = lines.filter((l) => /page error|panic/i.test(l));
ok(wrong.length === 0, `no errors${wrong.length ? ": " + wrong.join("; ") : ""}`);
await browser.close();
server.close();
if (fails) {
    console.log(`${fails} failed. The program printed:\n${lines.join("\n")}`);
    process.exit(1);
}
