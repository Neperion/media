// Plays examples/camera.nox in headless Chrome with its pretend camera:
// pictures come (mirrored, the camera's name in the title), and a
// refused camera is `.denied`.
//
//     nox build --target wasm32-freestanding -O fast examples/camera.nox -o examples/web/camera.wasm
//     (serve examples/web with js/media.js, js/media-sound.js and nox.js beside it)
//     node tests/page-camera.mjs http://127.0.0.1:8771/index.html?program=camera
import { createRequire } from "node:module";
const require = createRequire("/opt/node-tools/");
const { chromium } = require("playwright");
const url = process.argv[2] ?? "http://127.0.0.1:8771/index.html?program=camera";
let failed = 0;
const check = (ok, what) => { if (!ok) { console.log("FAILED:", what); failed++; } };

const pixel = (page, x, y) => page.evaluate(([x, y]) => {
    const c = document.querySelector("canvas");
    const g = document.createElement("canvas");
    g.width = c.width;
    g.height = c.height;
    const x2 = g.getContext("2d");
    x2.drawImage(c, 0, 0);
    return [...x2.getImageData(x, y, 1, 1).data];
}, [x, y]);

for (const allow of [true, false]) {
    const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", `--use-fake-ui-for-media-stream${allow ? "" : "=deny"}`] });
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const logs = [];
    page.on("pageerror", (e) => logs.push("PAGE ERROR " + e.message));
    await page.goto(url);
    await page.waitForTimeout(2500);
    const states = await page.evaluate(() => noxMedia.cameras.filter(Boolean).map((c) => c.state));
    if (allow) {
        const title = await page.title();
        console.log("title:", title, "states:", states);
        check(states[0] === 1, "the camera is on");
        check(/^fake_device_0 640x480$/.test(title), "its name and size in the title");
        // Chrome's pretend picture is green, with brighter corner squares
        const [r, g, b] = await pixel(page, 320, 400);
        check(g > 100 && r < 80 && b < 80, `a green picture (${r}, ${g}, ${b})`);
    } else {
        console.log("refused: states:", states);
        check(states[0] === 2, "refused: .denied");
        const [r, g, b] = await pixel(page, 2, 2);
        check(r === 96 && g === 0 && b === 0, `refused: dark red (${r}, ${g}, ${b})`);
    }
    check(logs.length === 0, logs.join("\n"));
    await browser.close();
}
console.log(failed === 0 ? "page camera: all passed" : `page camera: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
