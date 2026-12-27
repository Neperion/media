// A tutorial's page: its program runs in the panel, and its code, at the
// end of the page, can be changed. The first change fetches the compiler
// (play/): each version is built in the page and takes the program's place.
// The program rests until the screen is clicked, and when it is left.
import { load } from "./run/nox.js";
import { Media } from "./run/media.js";

const here = new URL(".", import.meta.url).href;
const encoder = new TextEncoder(), decoder = new TextDecoder();
const once = (make) => { let made; return () => made ??= make(); };
const bytesOf = async (name) => {
    const r = await fetch(here + name);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.arrayBuffer();
};
const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
};

// ---------------------------------------------------------------- the panel

const unit = document.querySelector("[data-program]"), screen = unit.querySelector(".screen");
const wait = unit.querySelector(".wait");
let app = unit.querySelector(".app"), media = null, serial = 0;
const play = el("button", { type: "button", className: "start", hidden: true }, "Play");
const HINT = "Click Play, then use the program. Click outside to pause it.";
const said = el("p", { className: "said", role: "status" }, HINT);
const undo = el("button", { type: "button", hidden: true }, "Undo my changes");
screen.append(play);
unit.append(el("div", { className: "under" }, said, undo));

const canvas = () => media?.windows.find((w) => w)?.canvas;
function rest() {
    if (!media || !play.hidden) return;
    media.pause();
    play.hidden = false;
}
function go() {
    if (!media) return;
    play.hidden = true;
    media.resume();
    canvas()?.focus({ preventScroll: true });
}
play.onclick = go;
document.addEventListener("pointerdown", (e) => { if (!unit.contains(e.target)) rest(); });

// Runs `module` in place of what ran.
async function run(module, playing) {
    const box = el("div", { className: "app" }), next = new Media(box, { embedded: true });
    media?.stop();
    media = null;
    app.replaceWith(box);
    app = box;
    const program = await load(module, next.imports());
    media = next;
    await next.start(program);
    wait.hidden = true;
    play.hidden = true;
    // (a moment first, so that there is something to see)
    if (!playing) setTimeout(() => { if (media === next && !box.contains(document.activeElement)) rest(); }, 1200);
}

const first = once(async () => WebAssembly.compile(await bytesOf(`run/${unit.dataset.program}.wasm`)));
first().then((module) => run(module, false)).catch((e) => { console.error(e); wait.textContent = "This didn't load. Reload the page to try again."; });

// ------------------------------------------------------------- the compiler

const compiler = once(() => new Promise((resolve, reject) => {
    const worker = new Worker(`${here}play/worker.js`), waiting = new Map();
    let next = 0;
    worker.onmessage = ({ data }) => {
        if (data.failed) reject(new Error(data.failed));
        else if (data.ready) resolve((args, files, read) => new Promise((done) => {
            waiting.set(++next, done);
            worker.postMessage({ id: next, args, files, read });
        }));
        else { waiting.get(data.id)(data); waiting.delete(data.id); }
    };
    worker.onerror = (e) => reject(new Error(e.message || "the worker stopped"));
}));

const colours = once(async () => {
    const { instance } = await WebAssembly.instantiate(await bytesOf("play/highlight.wasm"), { nox: { write() { } } });
    const x = instance.exports;
    x.main();
    return (text) => {
        const code = encoder.encode(text), at = x.source(code.length);
        new Uint8Array(x.memory.buffer, at, code.length).set(code);
        const length = x.colour();
        return decoder.decode(new Uint8Array(x.memory.buffer, x.html(), length));
    };
});

// --------------------------------------------------------------- the editor

const heading = document.getElementById("the-whole-program");
let pre = heading;
while (!pre.matches("pre")) pre = pre.nextElementSibling;
const code = pre.querySelector("code"), start = code.textContent.replace(/\n*$/, "\n");
const area = el("textarea", { spellcheck: false, autocapitalize: "off", autocomplete: "off", wrap: "off", value: start });
area.setAttribute("aria-label", "The program: Escape, then Tab, leaves it");
pre.classList.add("editor");
const both = el("div", { className: "both" });
code.replaceWith(both);
both.append(code, area);
let built = start, timer, leaving = false;

function say(text, wrong = false) {
    said.textContent = text;
    said.classList.toggle("wrong", wrong);
}
async function paint() {
    const text = area.value;
    code.textContent = text;           // (in one colour, until the colours are here)
    try {
        const html = (await colours())(text);
        if (text === area.value) code.innerHTML = html;
    } catch (e) { console.error(e); }
}
function changed() {
    undo.hidden = area.value === start;
    paint();
    clearTimeout(timer);
    timer = setTimeout(build, 500);
}
async function build() {
    const text = area.value, mine = ++serial;
    if (text === built) { say(HINT); return; }
    try {
        let module;
        if (text === start) module = await first();
        else {
            say(compiler.ready ? "Building" : "Fetching the compiler");
            const compile = await compiler();
            compiler.ready = true;
            if (mine !== serial) return;
            say("Building");
            const made = await compile(["build", "main.nox", "--target", "wasm32-freestanding", "-O", "debug", "-o", "main.wasm"], { "main.nox": text }, ["main.wasm"]);
            if (mine !== serial) return;
            if (made.code !== 0 || !made.files["main.wasm"]) { say(errors(made.err || made.out), true); return; }
            module = await WebAssembly.compile(made.files["main.wasm"]);
        }
        if (mine !== serial) return;
        await run(module, true);
        built = text;
        say(text === start ? "Back to the program as it was." : "This is your version.");
    } catch (e) { console.error(e); if (mine === serial) say(`It stopped: ${e.message}`, true); }
}
// the compiler's words about this file
function errors(text) {
    const own = text.trimEnd().split(/\n(?=\S+?:\d+:\d+: )/).filter((m) => m.startsWith("main.nox:") && !/^\S+ warning:/.test(m));
    return (own.length ? own.slice(0, 2).join("\n").replace(/\n\d+ errors?$/, "") : text.trimEnd()).replace(/main\.nox:(\d+):\d+: /g, "Line $1: ");
}
undo.onclick = () => { area.value = start; changed(); };
area.addEventListener("input", changed);
area.addEventListener("focus", () => { colours(); }, { once: true });
area.addEventListener("keydown", (e) => {
    e.stopPropagation();                // (`/` would open the search)
    if (e.key === "Escape") { leaving = true; return; }
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !leaving) {
        e.preventDefault();
        area.setRangeText("    ", area.selectionStart, area.selectionEnd, "end");
        changed();
    }
    if (e.key !== "Tab") leaving = false;
});
