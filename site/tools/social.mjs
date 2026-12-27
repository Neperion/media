// The picture other sites show for a link to this one (site/static/social.png):
// the home page's top, 1200 by 630, taken from the built site.
//     PLAYWRIGHT=... CHROME=... node site/tools/social.mjs http://127.0.0.1:8000/
const playwright = await import(process.env.PLAYWRIGHT || "playwright");
const chromium = playwright.chromium ?? playwright.default.chromium;
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(process.argv[2]);
await page.addStyleTag({ content: `
    header.top { position: static; border: 0; padding: 2.2rem 3.4rem 0; }
    header.top > :not(.logo), .lead { display: none !important; }
    header.top .logo img { height: 2.6rem; } header.top .logo .name { font-size: 1.9rem; }
    .home { width: calc(100% - 6.8rem); padding-top: 1.5rem; } h1 { font-size: 3.4rem !important; margin-bottom: 1.4rem !important; } .unit { zoom: .7; }` });
await page.waitForFunction(() => document.querySelector(".wait").hidden);
await page.locator('[data-of="gamepad"]').dispatchEvent("click");
await page.locator('.sim [data-kind="dualsense"]').waitFor({ state: "attached" });
await page.locator(".sim summary").dispatchEvent("click");
await page.locator('[data-kind="dualsense"]').dispatchEvent("click");
for (const button of ["Triangle", "R1"]) await page.locator(".sim button", { hasText: new RegExp(`^${button}$`) }).dispatchEvent("keydown", { key: " " });
await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
await page.waitForTimeout(900);
await page.screenshot({ path: new URL("../static/social.png", import.meta.url).pathname });
await browser.close();
