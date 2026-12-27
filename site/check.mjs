// The built site (site/build.sh) in Chrome: every page loads without an
// error or a dead link, fits a computer and a phone, and its program runs;
// the pretend hardware reaches the programs, once asked for; the keyboard
// drawn is the person's; the home page's panel follows what is used;
// a tutorial's program plays, and can be changed.
//
//     PLAYWRIGHT=.../playwright-core/index.mjs CHROME=/usr/bin/google-chrome node site/check.mjs _site [pictures-folder]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const playwright = await import(process.env.PLAYWRIGHT || "playwright");
const chromium = playwright.chromium ?? playwright.default.chromium;
const root = path.resolve(process.argv[2] ?? "_site"), pictures = process.argv[3];
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const server = http.createServer((ask, answer) => {
    const name = decodeURIComponent(new URL(ask.url, "http://x").pathname), file = path.join(root, name.endsWith("/") ? `${name}index.html` : name);
    if (!file.startsWith(root) || !fs.existsSync(file)) { answer.writeHead(404).end(); return; }
    answer.writeHead(200, { "Content-Type": TYPES[path.extname(file).slice(1)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(answer);
}).listen(0, "127.0.0.1");
await new Promise((go) => server.once("listening", go));
const site = `http://127.0.0.1:${server.address().port}/`;

let failed = 0, checks = 0;
const check = (what, good, more = "") => { checks++; if (!good) { failed++; console.log(`FAILED: ${what} ${more}`); } };
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
const DESK = { viewport: { width: 1280, height: 900 } }, PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
async function open(name, look = DESK, before) {
    const context = await browser.newContext(look), page = await context.newPage();
    page.on("pageerror", (e) => check(`${name}: no error`, false, e.message));
    page.on("response", (r) => { if (r.status() >= 400) check(`${name}: finds its files`, false, r.url()); });
    if (before) await page.addInitScript(before);
    await page.goto(site + name);
    return page;
}
const until = (page, what, arg) => page.waitForFunction(what, arg, { timeout: 15000 }).then(() => true, () => false);
const runs = (page) => until(page, () => document.querySelector(".app canvas") && document.querySelector(".wait").hidden);
// the program's picture, as a number that changes with it
const picture = (page) => page.evaluate(async () => {
    await new Promise((go) => setTimeout(go, 250));
    const c = document.querySelector(".app canvas"), copy = new OffscreenCanvas(c.width, c.height).getContext("2d");
    copy.drawImage(c, 0, 0);
    let sum = 7;
    for (const v of new Uint32Array(copy.getImageData(0, 0, c.width, c.height).data.buffer)) sum = Math.imul(sum, 31) + v | 0;
    return sum;
});
const keep = (page, name) => pictures && page.screenshot({ path: path.join(pictures, `${name}.png`), fullPage: true });
const simulate = (page) => page.locator(".sim summary").click();
const signed = (page) => page.locator(".tag").isVisible();

const pages = fs.readdirSync(root, { recursive: true }).map((f) => String(f).replaceAll("\\", "/")).filter((f) => f.endsWith(".html"));
const ids = new Map();
const has = (file, id) => {
    if (!ids.has(file)) ids.set(file, new Set([...fs.readFileSync(file, "utf8").matchAll(/ id="([^"]+)"/g)].map((m) => m[1])));
    return ids.get(file).has(id);
};
async function visit(name) {
    const html = fs.readFileSync(path.join(root, name), "utf8");
    for (const [, link] of html.matchAll(/ (?:href|src)="([^"]+)"/g)) {
        if (/^(https?:|mailto:|data:)/.test(link)) continue;
        const [to, hash] = link.split("#");
        let file = to ? path.join(root, path.dirname(name), to) : path.join(root, name);
        if (to.endsWith("/")) file = path.join(file, "index.html");
        check(`${name}: ${link} exists`, fs.existsSync(file));
        if (hash && fs.existsSync(file)) check(`${name}: ${link} is there`, has(file, hash));
    }
    for (const size of [DESK, PHONE]) {
        const page = await open(name, size), { width } = size.viewport;
        if (html.includes("data-bench=")) check(`${name}: its program runs at ${width} pixels`, await runs(page));
        check(`${name}: fits ${width} pixels`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.context().close();
    }
}
const waiting = [...pages];
await Promise.all([1, 2, 3, 4].map(async () => { while (waiting.length) await visit(waiting.shift()); }));

// every pretend device shows, does what its buttons say, and goes again
for (const [name, count] of [["test/gamepad.html", 7], ["test/joystick.html", 2]]) {
    const page = await open(name);
    await runs(page);
    check(`${name}: nothing is simulated by itself`, !await signed(page) && !await page.locator("[data-kind]").first().isVisible());
    await simulate(page);
    const none = await picture(page), chips = page.locator("[data-kind]");
    check(`${name}: ${count} devices to plug in`, await chips.count() === count);
    for (let i = 0; i < count; i++) {
        const kind = await chips.nth(i).getAttribute("data-kind");
        await chips.nth(i).click();
        const rest = await picture(page);
        check(`${name}: ${kind} shows`, rest !== none);
        check(`${name}: ${kind} is marked as simulated`, await signed(page));
        const hold = page.locator(".hands .keys button:not(.play)").first();
        await hold.dispatchEvent("keydown", { key: " " });
        const pressed = await picture(page);
        check(`${name}: ${kind} presses`, pressed !== rest);
        await keep(page, `${path.basename(name, ".html")}-${kind}`);
        await hold.dispatchEvent("keyup", { key: " " });
        const slider = page.locator(".faults input").first();
        await slider.evaluate((s) => { s.value = 0.3; s.dispatchEvent(new Event("input")); });
        check(`${name}: ${kind} moves by its slider`, await picture(page) !== pressed);
        await chips.nth(i).click();
        check(`${name}: ${kind} goes`, await until(page, () => document.querySelector(".tag").hidden && !document.querySelector(".hands *")));
    }
    await chips.first().click();
    await until(page, () => !document.querySelector(".tag").hidden);
    await simulate(page);
    check(`${name}: closing the line unplugs`, await until(page, () => document.querySelector(".tag").hidden));
    await page.context().close();
}
for (const [name, button] of [["keyboard", 0], ["mouse", 0], ["touch", 0], ["touch", 1], ["sound", 0], ["sound", 1], ["camera", 0]]) {
    const page = await open(`test/${name}.html`);
    await runs(page);
    await simulate(page);
    const before = await picture(page), play = page.locator(".sim button").nth(button);
    await play.click();
    await page.waitForTimeout(1500);
    check(`test/${name}: button ${button + 1} shows on the screen`, await picture(page) !== before);
    check(`test/${name}: button ${button + 1} is marked as simulated`, await signed(page));
    await keep(page, `${name}-${button + 1}`);
    await play.click();
    check(`test/${name}: button ${button + 1} stops`, await until(page, () => document.querySelector(".tag").hidden));
    await page.context().close();
}
{   // a finger rubs the whole area, up and down too, and the page stays
    const page = await open("test/touch.html", PHONE);
    await runs(page);
    check("test/touch: rubbing doesn't scroll", await page.evaluate(() => getComputedStyle(document.querySelector(".app canvas")).touchAction) === "none");
    await page.context().close();
}
// the keyboard drawn: told by Chrome's keyboard map, else by the language
const AZERTY = () => {
    const rows = { Digit: "&é\"'(-è_çà", KeyQ: "azertyuiop", KeyA: "qsdfghjklm", KeyZ: "wxcvbn,;:!" };
    const codes = { Digit: "1234567890".split("").map((d) => `Digit${d}`), KeyQ: "QWERTYUIOP".split("").map((k) => `Key${k}`), KeyA: [..."ASDFGHJKL"].map((k) => `Key${k}`).concat("Semicolon"), KeyZ: [..."ZXCVBNM"].map((k) => `Key${k}`).concat("Comma", "Period", "Slash") };
    const map = new Map([["Backquote", "²"], ["Minus", ")"], ["Equal", "="], ["BracketLeft", "^"], ["BracketRight", "$"], ["Quote", "ù"], ["Backslash", "*"], ["IntlBackslash", "<"]]);
    for (const row in rows) codes[row].forEach((code, i) => map.set(code, rows[row][i]));
    Object.defineProperty(navigator, "keyboard", { value: { getLayoutMap: async () => map, lock: async () => {}, unlock() {} } });
};
const UNTOLD = () => Object.defineProperty(navigator, "keyboard", { value: undefined });
{
    const drawn = {};
    for (const [as, locale, before] of [["english", "en-US", UNTOLD], ["told", "en-US", AZERTY], ["guessed", "fr-FR", UNTOLD]]) {
        const page = await open("test/keyboard.html", { ...DESK, locale }, before);
        await runs(page);
        await page.waitForTimeout(600);
        drawn[as] = await page.evaluate(() => {
            // the keys only: not the title, which says where the layout comes from
            const c = document.querySelector(".app canvas"), copy = new OffscreenCanvas(c.width, c.height).getContext("2d");
            copy.drawImage(c, 0, 0);
            const top = Math.round(c.height * 0.17), all = copy.getImageData(0, top, c.width, Math.round(c.height * 0.5)).data;
            let sum = 7;
            for (const v of new Uint32Array(all.buffer)) sum = Math.imul(sum, 31) + v | 0;
            return sum;
        });
        await keep(page, `keyboard-${as}`);
        if (as === "english") {
            const before = await picture(page);
            await page.keyboard.press("Space");
            check("test/keyboard: the first key counts, without a click", await picture(page) !== before && await page.evaluate(() => document.activeElement?.tagName === "TEXTAREA" && scrollY === 0));
        }
        await page.context().close();
    }
    check("test/keyboard: an AZERTY keyboard is drawn", drawn.told !== drawn.english);
    check("test/keyboard: a French browser that tells nothing gets it too", drawn.guessed === drawn.told);
}
{   // the panel: what is real, following what is used
    const phone = await open("index.html", PHONE);
    await runs(phone);
    check("home: a phone starts with its screen", await phone.locator('[data-of="touch"][aria-pressed="true"]').count() === 1);
    check("home: and still scrolls", await phone.evaluate(() => getComputedStyle(document.querySelector(".app canvas")).touchAction) === "pan-y");
    await phone.context().close();
    const page = await open("index.html"), jack = (of) => page.locator(`[data-of="${of}"]`);
    await runs(page);
    check("home: starts with the keyboard", await jack("keyboard").getAttribute("aria-pressed") === "true");
    check("home: nothing is simulated", !await signed(page) && !await page.locator(".sim").evaluate((d) => d.open));
    check("home: the page stays at its top", await page.evaluate(() => scrollY) === 0);
    await page.mouse.move(200, 200);
    check("home: the mouse's lamp", await until(page, () => document.querySelector('[data-of="mouse"]').classList.contains("lit")));
    await page.keyboard.press("k");
    check("home: a key lights the keyboard's lamp", await until(page, () => document.querySelector('[data-of="keyboard"][aria-pressed="true"].lit')));
    await runs(page);
    for (const of of ["mouse", "joystick", "touch", "sound", "camera", "window", "gamepad"]) {
        await jack(of).click();
        check(`home: ${of} runs`, await until(page, (of) => document.querySelector(`[data-of="${of}"][aria-pressed="true"]`) && document.querySelector(".wait").hidden && document.querySelectorAll(".app canvas").length === 1, of));
        await page.waitForTimeout(200);
    }
    // away from the screen the program rests
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.locator("button.theme").click();
    check("home: light and dark", await page.evaluate(() => document.documentElement.classList.contains("dark")));
    await page.locator("h2").first().click();
    await page.keyboard.press("/");
    await page.keyboard.type("rumble");
    check("home: the search finds", await until(page, () => document.querySelectorAll("#search-found a").length > 0));
    await page.context().close();
}
{   // a real controller
    const page = await open("index.html", DESK, () => {
        window.real = [];
        navigator.getGamepads = () => window.real;
    });
    await runs(page);
    await page.evaluate(() => {
        const pad = { id: "Xbox Wireless Controller (STANDARD GAMEPAD)", index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
        window.real = [pad];
        dispatchEvent(Object.assign(new Event("gamepadconnected"), { gamepad: pad }));
    });
    check("home: a real controller lights its lamp", await until(page, () => document.querySelector('[data-of="gamepad"]').classList.contains("lit")));
    check("home: and its test", await until(page, () => document.querySelector('[data-of="gamepad"][aria-pressed="true"]')));
    check("home: and nothing is simulated", !await signed(page));
    await keep(page, "home-real");
    await page.context().close();
    for (const [what, of, use] of [
        ["a pen near the page", "touch", async (page) => {
            const chrome = await page.context().newCDPSession(page);
            for (const x of [200, 210]) await chrome.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 200, pointerType: "pen" });
        }],
        ["a wheel", "joystick", (page) => page.evaluate(() => {
            const pad = { id: "Wheel", index: 0, connected: true, mapping: "", axes: [0, 0], buttons: [{ pressed: true, touched: true, value: 1 }] };
            window.real = [pad];
        })],
    ]) {
        const page = await open("index.html", DESK, () => {
            window.real = [];
            navigator.getGamepads = () => window.real;
        });
        await runs(page);
        await use(page);
        check(`home: ${what} brings its test`, await until(page, (of) => document.querySelector(`[data-of="${of}"][aria-pressed="true"]`), of));
        await page.context().close();
    }
    const test = await open("test/gamepad.html");
    await runs(test);
    await simulate(test);
    await test.locator("[data-kind]").first().click();
    await until(test, () => !document.querySelector(".tag").hidden);
    await test.evaluate(() => dispatchEvent(Object.assign(new Event("gamepadconnected"), { gamepad: { mapping: "standard" } })));
    check("test/gamepad: a real controller sends the pretend one away", await until(test, () => document.querySelector(".tag").hidden && !document.querySelector(".sim").open));
    await test.context().close();
}

// the steps of the tutorial play, and rest when the page is used
for (const n of [1, 2, 3, 4, 5, 6]) {
    const name = `tutorials/game-${n}.html`, page = await open(name), play = page.locator(".start");
    check(`${name}: shows a picture and waits`, await runs(page) && await play.waitFor({ timeout: 15000 }).then(() => true, () => false));
    const rest = await picture(page);
    check(`${name}: rests`, await picture(page) === rest);
    await play.click();
    await page.keyboard.down("ArrowLeft");
    if (n > 1) check(`${name}: plays`, await picture(page) !== rest);
    await page.keyboard.up("ArrowLeft");
    await page.locator("h1").click();
    check(`${name}: pauses`, await play.isVisible());
    await keep(page, `game-${n}`);
    await page.context().close();
}
// the last one is changed: built in the page, its mistakes told
{
    const name = "tutorials/game-6.html", page = await open(name), area = page.locator(".editor textarea");
    const said = (text) => page.waitForFunction((text) => document.querySelector(".said").textContent.includes(text), text, { timeout: 60000 }).then(() => true, () => false);
    await runs(page);
    const source = await area.inputValue();
    check(`${name}: no mark of the site in the program`, !source.includes("//#"));
    await area.fill(source.replace("media.seconds()", "media.secondz()"));
    check(`${name}: a mistake is told`, await said("'secondz'"));
    check(`${name}: with its line`, await said("Line "));
    await area.fill(source.replace("0xe8743b", "0x40c0ff"));
    check(`${name}: a change is built`, await said("your version"));
    await keep(page, "game-changed");
    await page.locator("button", { hasText: "Undo my changes" }).click();
    check(`${name}: and undone`, await said("as it was") && await area.inputValue() === source);
    await page.context().close();
}

await browser.close();
server.close();
console.log(`${checks - failed} of ${checks} checks pass, ${pages.length} pages`);
process.exit(failed ? 1 : 0);
