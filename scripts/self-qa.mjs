import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("/workspace/site10-research/enc/node_modules/playwright");

const ORIGIN = "https://bracefold.vercel.app";
const QA_DIR = "/workspace/tier1-portfolio/visual-qa/self/bracefold-v1";
const INDEXNOW_KEY = "8b0688f92a1ebe9278ed9249a7948dda";
mkdirSync(QA_DIR, { recursive: true });
const ROUTES = ["/", "/json-validator", "/json-viewer", "/json-to-csv", "/csv-to-json", "/json-to-yaml", "/json-to-typescript", "/json-diff", "/json-minify", "/json-escape", "/about", "/privacy"];

const httpTargets = [
  ...ROUTES.map((r) => ({ path: r, expect: 200 })),
  { path: "/_vercel/insights/script.js", expect: 200 },
  { path: "/googled280c06165bba41b.html", expect: 200 },
  { path: "/og.jpg", expect: 200 },
  { path: "/favicon.svg", expect: 200 },
  { path: "/manifest.webmanifest", expect: 200 },
  { path: "/robots.txt", expect: 200 },
  { path: "/sitemap.xml", expect: 200 },
  { path: "/" + INDEXNOW_KEY + ".txt", expect: 200 },
  { path: "/sw.js", expect: 200 },
  { path: "/DESIGN.md", expect: 404 },
  { path: "/definitely-missing-page-404-check", expect: 404 },
];
const httpFailures = [];
let swContainsCache = false;
let missingStyled = false;
const httpLog = [];
for (const t of httpTargets) {
  const res = await fetch(ORIGIN + t.path, { redirect: "follow" });
  httpLog.push(res.status + " " + t.path);
  if (res.status !== t.expect) httpFailures.push(t.path + ": expected " + t.expect + ", got " + res.status);
  if (t.path === "/sw.js") swContainsCache = (await res.text()).includes("bracefold-v1-20261228");
  if (t.path.includes("definitely-missing")) missingStyled = (await res.text()).includes("Page Not Found");
}
const sm = await (await fetch(ORIGIN + "/sitemap.xml")).text();
const smUrls = [...sm.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
console.log(httpLog.join("\n"));
console.log("HTTP", httpFailures.length ? httpFailures.join("; ") : "ALL PASS");
console.log("SW", swContainsCache ? "PASS" : "FAIL", "404 styled", missingStyled, "sitemap urls", smUrls.length);

// metadata uniqueness
const meta = { titles: [], descs: [], h1s: [], canon: [] };
for (const r of ROUTES) {
  const html = await (await fetch(ORIGIN + r)).text();
  meta.titles.push((html.match(/<title>(.*?)<\/title>/) || [])[1]);
  meta.descs.push((html.match(/name="description" content="(.*?)"/) || [])[1]);
  meta.h1s.push((html.match(/<h1>(.*?)<\/h1>/) || [])[1]);
  meta.canon.push((html.match(/rel="canonical" href="(.*?)"/) || [])[1]);
}
const uniq = (a) => new Set(a).size;
console.log("META unique titles/desc/h1/canonical", uniq(meta.titles), uniq(meta.descs), uniq(meta.h1s), uniq(meta.canon));

const browser = await chromium.launch({ executablePath: "/opt/google/chrome/chrome" });
const viewports = [
  { name: "1440", width: 1440, height: 900 },
  { name: "375", width: 375, height: 812 },
  { name: "320", width: 320, height: 640 },
];
const issues = [];
const rows = [];

async function inspect(page, route, vp, menu) {
  return page.evaluate(({ route, vp, menu }) => {
    const visible = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };
    const cta = document.querySelector(".btn-primary");
    const ctaBox = cta ? cta.getBoundingClientRect() : null;
    const controls = [...document.querySelectorAll("button, a.btn, .pill, .tab, .chip, .menu-toggle, .related a, .mobile-drawer a, summary")].filter(visible);
    const buttons = [...document.querySelectorAll("button, .btn, .pill, .tab")].filter(visible);
    const rights = buttons.map((b) => b.getBoundingClientRect().right);
    const heights = controls.map((b) => b.getBoundingClientRect().height);
    let minFont = 99;
    let minFontEl = "";
    for (const el of document.querySelectorAll("body *")) {
      if (!visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > 0 && fs < minFont) { minFont = fs; minFontEl = el.tagName + "." + el.className; }
    }
    const native = document.querySelectorAll('select, input[type="range"], input[type="date"], input[type="time"], input[type="color"]').length;
    return {
      route, vp, menu,
      ctaBottom: ctaBox ? Math.round(ctaBox.bottom * 10) / 10 : null,
      ctaText: cta ? cta.textContent.trim() : null,
      maxRight: rights.length ? Math.round(Math.max(...rights) * 10) / 10 : 0,
      minTouch: heights.length ? Math.round(Math.min(...heights) * 10) / 10 : 0,
      minFont, minFontEl,
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      native,
      ls: localStorage.length,
    };
  }, { route, vp, menu });
}

for (const vp of viewports) {
  for (const route of ROUTES) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, acceptDownloads: true });
    const page = await context.newPage();
    const consoleErrors = [], pageErrors = [], failed = [], external = [];
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
    page.on("pageerror", (e) => pageErrors.push(String(e)));
    page.on("requestfailed", (req) => failed.push(req.url() + " " + (req.failure()?.errorText || "")));
    page.on("request", (req) => {
      const u = req.url();
      if (!u.startsWith(ORIGIN) && !u.startsWith("data:") && !u.startsWith("blob:")) external.push(u);
    });
    page.on("response", (res) => { if (res.status() >= 400) failed.push(res.status() + " " + res.url()); });
    await page.goto(ORIGIN + route, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    const closed = await inspect(page, route, vp.name, "closed");
    Object.assign(closed, { consoleErrors: consoleErrors.slice(), pageErrors: pageErrors.slice(), failed: failed.slice(), external: external.slice() });
    rows.push(closed);
    if (vp.width <= 768) {
      const toggle = page.locator("#menu-toggle");
      if (await toggle.isVisible()) {
        await toggle.click();
        await page.waitForTimeout(150);
        const opened = await inspect(page, route, vp.name, "open");
        Object.assign(opened, { consoleErrors: consoleErrors.slice(), pageErrors: pageErrors.slice(), failed: failed.slice(), external: external.slice() });
        rows.push(opened);
        await toggle.click();
      }
    }
    if (route === "/" && vp.name === "1440") await page.screenshot({ path: QA_DIR + "/home-1440.png" });
    if (route === "/" && vp.name === "375") await page.screenshot({ path: QA_DIR + "/home-375.png" });
    if (route === "/" && vp.name === "320") await page.screenshot({ path: QA_DIR + "/home-320.png" });
    if (route === "/json-diff" && vp.name === "1440") await page.screenshot({ path: QA_DIR + "/json-diff-1440.png", fullPage: true });
    if (route === "/json-viewer" && vp.name === "1440") await page.screenshot({ path: QA_DIR + "/json-viewer-1440.png" });
    if (route === "/about" && vp.name === "320") await page.screenshot({ path: QA_DIR + "/about-320.png" });
    if (route === "/privacy" && vp.name === "320") await page.screenshot({ path: QA_DIR + "/privacy-320.png" });
    await context.close();
  }
}

for (const r of rows) {
  const bad = [];
  if (r.overflow) bad.push("overflow " + r.scroll + ">" + r.inner);
  if (r.native) bad.push("native " + r.native);
  if (r.minFont < 12) bad.push("font " + r.minFont + " " + r.minFontEl);
  if (r.minTouch < 44) bad.push("touch " + r.minTouch);
  if (r.vp === "320" && r.maxRight > 320) bad.push("maxRight " + r.maxRight);
  if (r.ctaBottom == null || r.ctaBottom > 360) bad.push("cta " + r.ctaBottom);
  if (r.consoleErrors.length) bad.push("console " + r.consoleErrors.join(" | "));
  if (r.pageErrors.length) bad.push("page " + r.pageErrors.join(" | "));
  if (r.failed.length) bad.push("failed " + r.failed.join(" | "));
  if (r.external.length) bad.push("external " + r.external.join(" | "));
  if (r.ls !== 0) bad.push("ls " + r.ls);
  if (bad.length) issues.push(r.route + " " + r.vp + " " + r.menu + ": " + bad.join("; "));
}
const cta = {}, maxCta = {};
for (const vp of ["1440", "375", "320"]) {
  cta[vp] = rows.find((r) => r.route === "/" && r.vp === vp && r.menu === "closed")?.ctaBottom;
  maxCta[vp] = Math.max(...rows.filter((r) => r.vp === vp).map((r) => r.ctaBottom || 0));
}
const r320 = rows.filter((r) => r.vp === "320");
const layout = {
  rows: rows.length,
  ctaHome: cta, ctaMaxAllRows: maxCta,
  maxRight320: Math.max(...r320.map((r) => r.maxRight)),
  minTouch: Math.min(...rows.map((r) => r.minTouch)),
  minFont: Math.min(...rows.map((r) => r.minFont)),
  overflowRows: rows.filter((r) => r.overflow).length,
  overflowAboutPrivacy: rows.filter((r) => r.overflow && (r.route === "/about" || r.route === "/privacy")).length,
  aboutPrivacyScroll: rows.filter((r) => r.route === "/about" || r.route === "/privacy").map((r) => r.vp + " " + r.menu + " " + r.scroll + "/" + r.inner),
  nativeTotal: rows.reduce((a, r) => a + r.native, 0),
  lsNonZeroRows: rows.filter((r) => r.ls !== 0).length,
};
console.log("LAYOUT", JSON.stringify(layout, null, 1));
console.log("ISSUES", issues.length);
for (const i of issues) console.log(" -", i);

// ---------- Functional ----------
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
const funcErrors = [];
page.on("pageerror", (e) => funcErrors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") funcErrors.push(m.text()); });
const F = {};
await page.goto(ORIGIN + "/", { waitUntil: "networkidle" });
F.ls0 = await page.evaluate(() => localStorage.length);

const broken = '{\n  // service config\n  name: \'Bracefold\',\n  docs: "https://example.com/a//b",\n  tags: ["json", "tree",],\n}';
await page.fill("#input", broken);
F.invalid = await page.evaluate(() => ({ status: document.querySelector("#status-main").textContent.trim(), detail: document.querySelector("#fault-detail").textContent, caret: !document.querySelector("#fault-box").hidden }));
await page.click("#btn-repair");
await page.waitForTimeout(200);
F.repaired = await page.evaluate(() => ({ status: document.querySelector("#status-main").textContent.trim(), detail: document.querySelector("#fault-detail").textContent, input: document.querySelector("#input").value, output: document.querySelector("#output").dataset.raw }));
await page.screenshot({ path: QA_DIR + "/home-1440-repaired.png" });
await page.click('[data-view="tree"]');
await page.waitForTimeout(150);
F.treeNodes = await page.locator("#tree .tnode").count();
await page.locator('#tree .tnode[data-path="$.tags[1]"]').click();
await page.waitForTimeout(200);
F.pathCopy = await page.evaluate(async () => ({ readout: document.querySelector("#path-readout").textContent.trim(), clip: await navigator.clipboard.readText().catch(() => "n/a") }));
await page.screenshot({ path: QA_DIR + "/home-1440-tree.png" });
F.lsAfterUse = await page.evaluate(() => localStorage.length);

// sort + indent
await page.click('[data-indent="4"]');
await page.click('[data-sort="1"]');
F.sorted = await page.evaluate(() => document.querySelector("#output").dataset.raw.split("\n").slice(0, 3));
await page.click("#btn-minify");
F.minified = await page.evaluate(() => document.querySelector("#input").value);

// PNG card (repaired mode)
await page.click("#btn-sample");
const [png] = await Promise.all([page.waitForEvent("download"), page.click("#btn-png")]);
await png.saveAs(QA_DIR + "/exported-card-1200x630.png");
F.pngName = png.suggestedFilename();

// share
await page.click("#btn-share");
await page.waitForTimeout(200);
F.shareHash = await page.evaluate(() => location.hash);
F.shareDecoded = Buffer.from(F.shareHash.slice(3), "base64url").toString();
await page.goto(ORIGIN + "/#s=!!!broken", { waitUntil: "networkidle" });
await page.reload({ waitUntil: "networkidle" });
F.damaged = await page.evaluate(() => { const n = document.querySelector("#hash-notice"); return { text: n.textContent, shown: n.classList.contains("show"), status: document.querySelector("#status-main").textContent.trim() }; });
await page.screenshot({ path: QA_DIR + "/damaged-hash-1440.png" });
await page.goto(ORIGIN + "/" + F.shareHash, { waitUntil: "networkidle" });
await page.reload({ waitUntil: "networkidle" });
F.restored = await page.evaluate(() => ({ notice: document.querySelector("#hash-notice").textContent, indent4: document.querySelector('[data-indent="4"]').getAttribute("aria-pressed"), sort: document.querySelector('[data-sort="1"]').getAttribute("aria-pressed"), treeSelected: document.querySelector('[data-view="tree"]').getAttribute("aria-selected") }));

// save snippet
await page.click("#btn-save");
F.lsSaved = await page.evaluate(() => ({ len: localStorage.length, keys: Object.keys(localStorage), snippets: document.querySelectorAll("#snippet-list li").length }));

// validator pinpoint
await page.goto(ORIGIN + "/json-validator", { waitUntil: "networkidle" });
await page.fill("#input", '{\n  "a": 1,\n  "b": [1, 2,]\n}');
F.validator = await page.evaluate(() => ({ status: document.querySelector("#status-main").textContent.trim(), caret: document.querySelector("#fault-box").textContent }));
await page.screenshot({ path: QA_DIR + "/json-validator-error-1440.png" });

// viewer path with bracket key
await page.goto(ORIGIN + "/json-viewer", { waitUntil: "networkidle" });
await page.fill("#input", '{"a":{"b":[{"c":1}]},"odd key":{"x.y":2}}');
F.viewerDefaultTree = await page.evaluate(() => document.querySelector('[data-view="tree"]').getAttribute("aria-selected"));
await page.locator('#tree .tnode[data-path="$.a.b[0].c"]').click();
const p1 = await page.evaluate(async () => navigator.clipboard.readText().catch(() => "n/a"));
await page.locator('#tree .tnode[data-path="$[\\"odd key\\"][\\"x.y\\"]"]').click();
const p2 = await page.evaluate(async () => navigator.clipboard.readText().catch(() => "n/a"));
F.viewerPaths = [p1, p2];
await page.click('[data-depth="1"]');
F.depth1Rows = await page.locator("#tree .trow").count();
await page.fill("#tree-search", "odd");
F.searchVisible = await page.locator("#tree .trow:not(.hidden)").count();

// diff
await page.goto(ORIGIN + "/json-diff", { waitUntil: "networkidle" });
await page.fill("#input-a", '{"a":1,"b":2,"c":{"d":1}}');
await page.fill("#input-b", '{"b":2,"a":3,"c":{},"e":5}');
F.diff = await page.evaluate(() => ({ status: document.querySelector("#status-main").textContent.trim(), summary: document.querySelector("#diff-summary").textContent.replace(/\s+/g, " ").trim(), items: [...document.querySelectorAll("#diff-list li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()) }));
await page.click('[data-order="sensitive"]');
F.diffOrder = await page.evaluate(() => document.querySelector("#status-main").textContent.trim());
await page.fill("#input-a", '{"a":1,"b":2}');
await page.fill("#input-b", '{"b":2,"a":1}');
F.diffOrderSensitive = await page.evaluate(() => document.querySelector("#diff-list").textContent.replace(/\s+/g, " ").trim());
await page.click('[data-order="independent"]');
F.diffOrderIndependent = await page.evaluate(() => document.querySelector("#status-main").textContent.trim());
const [pngDiff] = await Promise.all([page.waitForEvent("download"), page.click("#btn-png")]);
await pngDiff.saveAs(QA_DIR + "/exported-card-diff-1200x630.png");

// csv
await page.goto(ORIGIN + "/json-to-csv", { waitUntil: "networkidle" });
await page.fill("#input", '[{"id":1,"user":{"name":"A, B"}},{"id":2,"user":{"name":"C"}}]');
F.csv = await page.evaluate(() => ({ out: document.querySelector("#output").dataset.raw, tableRows: document.querySelectorAll("#csv-table tbody tr").length }));
await page.click('[data-delim=";"]');
F.csvSemi = await page.evaluate(() => document.querySelector("#output").dataset.raw);
const [csvDl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-download")]);
F.csvDownload = csvDl.suggestedFilename();

// csv to json
await page.goto(ORIGIN + "/csv-to-json", { waitUntil: "networkidle" });
await page.fill("#input", 'id,name,paid\n1,"Rao, Asha",true\n2,Liam,false');
F.csvToJson = await page.evaluate(() => document.querySelector("#output").dataset.raw);
await page.click('[data-shape="keyed"]');
F.csvKeyed = await page.evaluate(() => document.querySelector("#output").dataset.raw.slice(0, 60));

// yaml
await page.goto(ORIGIN + "/json-to-yaml", { waitUntil: "networkidle" });
await page.fill("#input", '{"name":"x","list":[1,2],"nested":{"ok":true}}');
F.yaml = await page.evaluate(() => document.querySelector("#output").dataset.raw);
await page.click("#btn-swap");
F.yamlBack = await page.evaluate(() => ({ dir: document.querySelector('[data-dir="yaml-json"]').getAttribute("aria-pressed"), out: document.querySelector("#output").dataset.raw }));

// ts
await page.goto(ORIGIN + "/json-to-typescript", { waitUntil: "networkidle" });
await page.fill("#input", '{"id":1,"items":[{"a":1},{"a":2,"b":"x"}]}');
await page.fill("#root-name", "Payload");
F.ts = await page.evaluate(() => document.querySelector("#output").dataset.raw);

// minify
await page.goto(ORIGIN + "/json-minify", { waitUntil: "networkidle" });
F.minify = await page.evaluate(() => ({ out: document.querySelector("#output").dataset.raw.slice(0, 80), orig: document.querySelector("#bytes-original").textContent, min: document.querySelector("#bytes-min").textContent, saved: document.querySelector("#bytes-saved").textContent }));

// escape
await page.goto(ORIGIN + "/json-escape", { waitUntil: "networkidle" });
await page.fill("#input", 'He said "hi"\nnext');
F.escape = await page.evaluate(() => document.querySelector("#output").dataset.raw);
await page.click('[data-escape="unescape"]');
await page.fill("#input", '"He said \\"hi\\"\\nnext"');
F.unescape = await page.evaluate(() => document.querySelector("#output").dataset.raw);

F.funcErrors = funcErrors;
console.log("FUNCTIONAL", JSON.stringify(F, null, 1));
writeFileSync(QA_DIR + "/qa-summary.json", JSON.stringify({ httpLog, httpFailures, swContainsCache, missingStyled, sitemapUrls: smUrls.length, layout, issues, rows, functional: F }, null, 2));
await browser.close();
