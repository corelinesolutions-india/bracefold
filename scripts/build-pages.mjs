import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = "/workspace/tier1-portfolio/bracefold";
const ORIGIN = "https://bracefold.vercel.app";

const NAV = [
  ["/", "Format"],
  ["/json-viewer", "Tree"],
  ["/json-to-csv", "JSON → CSV"],
  ["/json-to-yaml", "YAML"],
  ["/json-to-typescript", "TypeScript"],
  ["/json-diff", "Diff"],
];
const ALL = [
  ["/", "JSON Formatter"],
  ["/json-validator", "JSON Validator"],
  ["/json-viewer", "JSON Tree Viewer"],
  ["/json-to-csv", "JSON to CSV"],
  ["/csv-to-json", "CSV to JSON"],
  ["/json-to-yaml", "JSON to YAML"],
  ["/json-to-typescript", "JSON to TypeScript"],
  ["/json-diff", "JSON Diff"],
  ["/json-minify", "JSON Minify"],
  ["/json-escape", "JSON Escape"],
  ["/about", "About"],
  ["/privacy", "Privacy"],
];

const MARK = '<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="6" fill="#0A1013" stroke="#24363C" stroke-width="1.5"/><path d="M12.5 7.5c-2.6 0-3 1.4-3 3.2v2.1c0 1.6-.7 2.6-2.3 3.2 1.6.6 2.3 1.6 2.3 3.2v2.1c0 1.8.4 3.2 3 3.2" fill="none" stroke="#2DD4BF" stroke-width="1.9" stroke-linecap="round"/><path d="M19.5 7.5c2.6 0 3 1.4 3 3.2v2.1c0 1.6.7 2.6 2.3 3.2-1.6.6-2.3 1.6-2.3 3.2v2.1c0 1.8-.4 3.2-3 3.2" fill="none" stroke="#2DD4BF" stroke-width="1.9" stroke-linecap="round"/><path d="M13.5 16h5" stroke="#FBBF24" stroke-width="1.9" stroke-linecap="round"/></svg>';

const I = {
  wrench: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.1L4 16.7 7.3 20l5.3-5.3a4 4 0 0 0 5.1-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></svg>',
  copy: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  download: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  file: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>',
};

function header(path) {
  const desk = NAV.map(([href, label]) => '<a href="' + href + '"' + (href === path ? ' aria-current="page"' : "") + ">" + label + "</a>").join("");
  const mob = ALL.map(([href, label]) => '<a href="' + href + '"' + (href === path ? ' aria-current="page"' : "") + ">" + label + "</a>").join("");
  return '<a class="skip-link" href="#main-content">Skip to main content</a>\n<header class="site-header">\n  <div class="container header-inner">\n    <a class="brand-link" href="/">' + MARK + '<span>Bracefold</span></a>\n    <nav class="desktop-nav" aria-label="Primary">' + desk + '</nav>\n    <button type="button" class="menu-toggle" id="menu-toggle" aria-expanded="false" aria-controls="mobile-drawer">Menu</button>\n  </div>\n  <nav class="mobile-drawer" id="mobile-drawer" aria-label="All pages"><div class="mobile-drawer-grid">' + mob + "</div></nav>\n</header>";
}
function footer() {
  return '<footer class="site-footer"><div class="container footer-inner"><div>Bracefold · JSON tools that run entirely in your browser · Nothing you paste is uploaded</div><nav class="footer-links" aria-label="Footer"><a href="/">Formatter</a><a href="/json-validator">Validator</a><a href="/json-diff">Diff</a><a href="/about">About</a><a href="/privacy">Privacy</a></nav></div></footer>';
}

const indentPills = '<div class="pill-group" role="group" aria-label="Indent"><button type="button" class="pill" data-indent="2" aria-pressed="true">2 sp</button><button type="button" class="pill" data-indent="4" aria-pressed="false">4 sp</button><button type="button" class="pill" data-indent="tab" aria-pressed="false">Tab</button></div>';
const sortPill = '<button type="button" class="pill" data-sort="1" aria-pressed="false">Sort Keys</button>';

function actionBar(p) {
  const btns = [];
  btns.push('<button type="button" class="btn btn-primary" id="btn-primary">' + p.primary + "</button>");
  if (p.repair !== false) btns.push('<button type="button" class="btn btn-repair" id="btn-repair">' + I.wrench + "Auto-Repair</button>");
  if (p.minify) btns.push('<button type="button" class="btn" id="btn-minify">Minify</button>');
  if (p.swap) btns.push('<button type="button" class="btn" id="btn-swap">' + p.swap + "</button>");
  btns.push('<button type="button" class="btn" id="btn-copy">' + I.copy + "Copy Output</button>");
  btns.push('<button type="button" class="btn" id="btn-sample">Load Sample</button>');
  btns.push('<button type="button" class="btn" id="btn-png">' + I.download + "Download PNG</button>");
  if (p.download) btns.push('<button type="button" class="btn" id="btn-download">' + I.download + p.download + "</button>");
  btns.push('<button type="button" class="btn" id="btn-share">Copy Config Link</button>');
  btns.push('<button type="button" class="btn" id="btn-save">Save Snippet</button>');
  if (p.indent !== false) btns.push(indentPills);
  if (p.sort) btns.push(sortPill);
  return '<div class="action-bar">' + btns.join("") + "</div>";
}

const statusStrip = '<div class="notice" id="hash-notice" role="status"></div>\n<div class="status-strip idle" id="status-strip" role="status" aria-live="polite"><span class="status-main" id="status-main">Waiting for JSON</span><span class="telemetry" id="telemetry"></span><span class="fault-detail" id="fault-detail"></span></div>';

function fileBtn(target, accept) {
  return '<label class="btn file-label">' + I.file + 'Open File<input type="file" accept="' + (accept || ".json,application/json,text/plain") + '"' + (target ? ' data-target="' + target + '"' : "") + ' aria-label="Open a local file" /></label>';
}

function inputPane(label, id, gutterId, accept) {
  return '<section class="pane" aria-label="' + label + '"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span><span id="' + (id === "input" ? "input-label" : id + "-label") + '">' + label + '</span></span><div class="pane-tools">' + fileBtn(id === "input" ? "" : "#" + id, accept) + (id === "input" ? '<button type="button" class="btn" id="btn-clear">Clear</button>' : "") + '</div></div><div class="code-wrap"><pre class="gutter" id="' + gutterId + '" aria-hidden="true">1</pre><textarea class="code" id="' + id + '" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="' + label + '" placeholder="Paste JSON here"></textarea></div>' + (id === "input" ? '<div class="fault-box" id="fault-box" hidden></div>' : "") + "</section>";
}

function outputPane(label, withTree) {
  const tabs = withTree ? '<div class="pill-group" role="tablist" aria-label="Output view"><button type="button" class="tab" role="tab" data-view="formatted" aria-selected="true">Formatted</button><button type="button" class="tab" role="tab" data-view="tree" aria-selected="false">Folding Tree</button></div>' : "";
  const tree = withTree ? '<div id="view-tree" hidden><div class="tree-tools"><label class="tree-search">' + I.search + '<input type="search" id="tree-search" placeholder="Search keys or values" aria-label="Search the tree" /></label><span id="tree-matches" class="option-label" aria-live="polite"></span><div class="pill-group" role="group" aria-label="Tree depth"><button type="button" class="pill" data-depth="1" aria-pressed="false">Depth 1</button><button type="button" class="pill" data-depth="2" aria-pressed="false">Depth 2</button><button type="button" class="pill" data-depth="all" aria-pressed="true">Expand All</button></div></div><div class="tree" id="tree" role="tree" aria-label="JSON folding tree"></div><div class="path-readout" id="path-readout" aria-live="polite">Click any node to copy its <code>$.path</code></div></div>' : "";
  return '<section class="pane" aria-label="' + label + '"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span><span id="output-label">' + label + '</span></span><div class="pane-tools">' + tabs + '</div></div><div id="view-formatted"><pre class="code-out" id="output" tabindex="0" aria-label="' + label + '"></pre></div>' + tree + "</section>";
}

function snippets() {
  return '<section class="snippets" aria-labelledby="snippets-title"><h2 id="snippets-title">Saved snippets</h2><p class="snippet-empty" id="snippet-empty">No snippets saved. Click Save Snippet to keep up to 5 payloads in this browser only.</p><ul class="snippet-list" id="snippet-list"></ul></section>';
}

function content(p) {
  const feats = p.features.map(([t, d]) => "<li><strong>" + t + "</strong>" + d + "</li>").join("");
  const faq = p.faq.map(([q, a]) => "<details><summary>" + q + "</summary><p>" + a + "</p></details>").join("");
  const rel = ALL.filter(([href]) => href !== p.path && href !== "/about" && href !== "/privacy").slice(0, 6).map(([href, label]) => '<li><a href="' + href + '">' + label + "</a></li>").join("");
  return '<div class="prose"><h2>' + p.aboutTitle + "</h2>" + p.about.map((x) => "<p>" + x + "</p>").join("") + '</div><h2>What this tool does</h2><ul class="feature-list">' + feats + '</ul><h2>Questions</h2><div class="faq prose">' + faq + '</div><h2>Related JSON tools</h2><ul class="related">' + rel + "</ul>";
}

function tool(p) {
  let body = "";
  if (p.mode === "diff") {
    body = '<div class="inspector">' + inputPane("Left JSON (original)", "input-a", "gutter-a") + inputPane("Right JSON (changed)", "input-b", "gutter-b") + "</div>" +
      '<section class="pane" style="margin-top:12px" aria-label="Structural diff"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span>Structural diff</span><div class="pane-tools diff-summary" id="diff-summary"></div></div>' +
      '<div class="option-row"><span class="option-label">Key order</span><div class="pill-group" role="group" aria-label="Key order handling"><button type="button" class="pill" data-order="independent" aria-pressed="true">Ignore Key Order</button><button type="button" class="pill" data-order="sensitive" aria-pressed="false">Check Key Order</button></div><button type="button" class="btn" id="btn-clear">Clear</button></div>' +
      '<ol class="diff-list" id="diff-list" aria-live="polite"></ol></section>';
  } else if (p.mode === "csv") {
    body = '<div class="inspector">' + inputPane("JSON input", "input", "gutter") +
      '<section class="pane" aria-label="CSV output"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span><span id="output-label">CSV output</span></span></div>' +
      '<div class="option-row"><span class="option-label">Delimiter</span><div class="pill-group" role="group" aria-label="CSV delimiter"><button type="button" class="pill" data-delim="," aria-pressed="true">Comma</button><button type="button" class="pill" data-delim=";" aria-pressed="false">Semicolon</button><button type="button" class="pill" data-delim="tab" aria-pressed="false">Tab</button></div><div class="pill-group" role="group" aria-label="Flatten nested objects"><button type="button" class="pill" data-flatten="on" aria-pressed="true">Flatten Nested</button><button type="button" class="pill" data-flatten="off" aria-pressed="false">Keep Nested</button></div></div>' +
      '<pre class="code-out" id="output" tabindex="0" aria-label="CSV output"></pre><div class="table-wrap" id="csv-table" aria-label="Table preview"></div></section></div>';
  } else if (p.mode === "csvjson") {
    body = '<div class="inspector">' + inputPane("CSV input", "input", "gutter", ".csv,text/csv,text/plain") +
      '<section class="pane" aria-label="JSON output"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span><span id="output-label">JSON output</span></span></div>' +
      '<div class="option-row"><span class="option-label">Delimiter</span><div class="pill-group" role="group" aria-label="CSV delimiter"><button type="button" class="pill" data-delim="," aria-pressed="true">Comma</button><button type="button" class="pill" data-delim=";" aria-pressed="false">Semicolon</button><button type="button" class="pill" data-delim="tab" aria-pressed="false">Tab</button></div><div class="pill-group" role="group" aria-label="Value parsing"><button type="button" class="pill" data-autoparse="on" aria-pressed="true">Parse Numbers</button><button type="button" class="pill" data-autoparse="off" aria-pressed="false">Keep Strings</button></div><div class="pill-group" role="group" aria-label="Output shape"><button type="button" class="pill" data-shape="array" aria-pressed="true">Array of Objects</button><button type="button" class="pill" data-shape="keyed" aria-pressed="false">Keyed Map</button></div></div>' +
      '<pre class="code-out" id="output" tabindex="0" aria-label="JSON output"></pre></section></div>';
  } else if (p.mode === "yaml") {
    body = '<div class="inspector">' + inputPane("JSON input", "input", "gutter", ".json,.yaml,.yml,text/plain") +
      '<section class="pane" aria-label="Converted output"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span><span id="output-label">YAML output</span></span></div>' +
      '<div class="option-row"><span class="option-label">Direction</span><div class="pill-group" role="group" aria-label="Conversion direction"><button type="button" class="pill" data-dir="json-yaml" aria-pressed="true">JSON → YAML</button><button type="button" class="pill" data-dir="yaml-json" aria-pressed="false">YAML → JSON</button></div></div>' +
      '<pre class="code-out" id="output" tabindex="0" aria-label="Converted output"></pre></section></div>';
  } else if (p.mode === "ts") {
    body = '<div class="inspector">' + inputPane("JSON input", "input", "gutter") +
      '<section class="pane" aria-label="TypeScript output"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span><span id="output-label">TypeScript output</span></span></div>' +
      '<div class="option-row"><label class="option-label" for="root-name">Root name</label><input class="text-field" id="root-name" type="text" value="Root" autocomplete="off" spellcheck="false" /><div class="pill-group" role="group" aria-label="Declaration kind"><button type="button" class="pill" data-tskind="interface" aria-pressed="true">interface</button><button type="button" class="pill" data-tskind="type" aria-pressed="false">type</button></div><div class="pill-group" role="group" aria-label="Array item merging"><button type="button" class="pill" data-merge="on" aria-pressed="true">Merge Array Items</button><button type="button" class="pill" data-merge="off" aria-pressed="false">Union Array Items</button></div></div>' +
      '<pre class="code-out" id="output" tabindex="0" aria-label="TypeScript output"></pre></section></div>';
  } else if (p.mode === "escape") {
    body = '<div class="inspector">' + inputPane("Text input", "input", "gutter", ".txt,.json,text/plain") +
      '<section class="pane" aria-label="Result"><div class="pane-head"><span class="pane-title"><span class="dot" aria-hidden="true"></span><span id="output-label">Result</span></span></div>' +
      '<div class="option-row"><div class="pill-group" role="group" aria-label="Escape direction"><button type="button" class="pill" data-escape="escape" aria-pressed="true">Escape</button><button type="button" class="pill" data-escape="unescape" aria-pressed="false">Unescape</button></div></div>' +
      '<pre class="code-out" id="output" tabindex="0" aria-label="Result"></pre></section></div>';
  } else if (p.mode === "minify") {
    body = '<div class="byte-compare" aria-label="Byte-size comparison"><div class="byte-cell"><span>Original</span><b id="bytes-original">0 B</b></div><div class="byte-cell"><span>Minified</span><b id="bytes-min">0 B</b></div><div class="byte-cell saved"><span>Reduction</span><b id="bytes-saved">0%</b></div></div>' +
      '<div class="inspector">' + inputPane("JSON input", "input", "gutter") + outputPane("Minified JSON", false) + "</div>";
  } else {
    body = '<div class="inspector">' + inputPane("JSON input", "input", "gutter") + outputPane(p.mode === "validate" ? "Validated output" : "Output", true) + "</div>";
  }
  return actionBar(p) + "\n" + statusStrip + "\n" + body + "\n" + snippets() + "\n" + content(p);
}

function head(p) {
  const url = ORIGIN + (p.path === "/" ? "/" : p.path);
  const faqLd = p.faq ? '<script type="application/ld+json">' + JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: p.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a.replace(/<[^>]+>/g, "") } })) }) + "<\/script>" : "";
  const appLd = '<script type="application/ld+json">' + JSON.stringify({ "@context": "https://schema.org", "@type": "WebApplication", name: p.h1 + " — Bracefold", url, applicationCategory: "DeveloperApplication", operatingSystem: "Any", description: p.desc, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } }) + "<\/script>";
  return '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>' + p.title + '</title>\n  <meta name="description" content="' + p.desc + '" />\n  <link rel="canonical" href="' + url + '" />\n  <meta name="google-site-verification" content="tOJptyvaE9GlFDanRX7YAf15_Y9Ti-y9KfUM5iKymT0" />\n  <meta name="theme-color" content="#0D1518" />\n  <meta property="og:type" content="website" />\n  <meta property="og:site_name" content="Bracefold" />\n  <meta property="og:title" content="' + p.title + '" />\n  <meta property="og:description" content="' + p.desc + '" />\n  <meta property="og:url" content="' + url + '" />\n  <meta property="og:image" content="' + ORIGIN + '/og.jpg" />\n  <meta property="og:image:width" content="1200" />\n  <meta property="og:image:height" content="630" />\n  <meta name="twitter:card" content="summary_large_image" />\n  <meta name="twitter:title" content="' + p.title + '" />\n  <meta name="twitter:description" content="' + p.desc + '" />\n  <meta name="twitter:image" content="' + ORIGIN + '/og.jpg" />\n  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n  <link rel="manifest" href="/manifest.webmanifest" />\n  <link rel="preload" as="font" type="font/woff2" href="/fonts/geologica-latin-700-normal.woff2" crossorigin />\n  <link rel="preload" as="font" type="font/woff2" href="/fonts/onest-latin-400-normal.woff2" crossorigin />\n  <link rel="stylesheet" href="/assets/styles.css" />\n  ' + appLd + "\n  " + faqLd + '\n  <script defer src="/_vercel/insights/script.js"><\/script>\n</head>\n<body data-mode="' + p.mode + '">\n';
}
function scripts() {
  return '<script type="module" src="/src/json-engine.js"><\/script>\n<script src="/src/app.js" defer><\/script>\n<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>\n</body>\n</html>\n';
}

const privacyFaq = null;
const pages = [
  {
    path: "/", file: "index.html", mode: "format", primary: "Format JSON", minify: true, sort: true, download: "Download .json",
    title: "JSON Formatter, Validator &amp; Tree Viewer — Bracefold",
    h1: "JSON Formatter, Validator &amp; Tree Viewer",
    desc: "Format, validate, and explore JSON in a folding brace tree with exact line and column error pinpoint and one-click Auto-Repair. Runs entirely in your browser.",
    lede: "Paste JSON to format it, pinpoint syntax errors by line and column, and fold through the tree. Nothing is uploaded.",
    aboutTitle: "A JSON formatter that keeps your payloads on your device",
    about: ["Bracefold parses JSON with its own strict parser, so every syntax error comes with the exact line and column plus a caret under the faulty character. When the input is JSON-like but not strict, such as copied JavaScript objects or config files with comments, Auto-Repair fixes trailing commas, single quotes, unquoted keys, and comments without touching text inside strings, including URLs like <code>https://example.com</code>.", "The Folding Tree view turns any document into a collapsible brace tree. Click a node to copy its JSONPath, search keys and values, or collapse to a chosen depth."],
    features: [["Exact error pinpoint", "Line and column numbers with a caret under the fault, plus a plain-language hint."], ["One-click Auto-Repair", "Trailing commas, single quotes, unquoted keys, // and /* */ comments."], ["Folding tree with JSONPath", "Collapse objects and arrays, search nodes, and copy paths like $.orders[0].customer.name."], ["Indent and sort controls", "2 spaces, 4 spaces, or tabs, with optional alphabetical key sorting."], ["Private by design", "Parsing, repair, and export happen in your browser tab."], ["Schema summary PNG", "Export a 1200×630 card of structure and field types, never raw values."]],
    faq: [["Does Bracefold upload my JSON?", "No. Formatting, validation, repair, and conversion all run in your browser. Nothing is sent to a server."], ["What does Auto-Repair fix?", "It removes trailing commas and comments, converts single-quoted strings to double quotes, and quotes unquoted object keys."], ["How do I copy a JSONPath?", "Open the Folding Tree view and click any node. Its path, such as $.orders[0].id, is copied to your clipboard."]],
  },
  {
    path: "/json-validator", file: "json-validator.html", mode: "validate", primary: "Validate JSON", minify: true, sort: true, download: "Download .json",
    title: "JSON Validator &amp; Syntax Pinpoint Debugger — Bracefold",
    h1: "JSON Validator &amp; Syntax Pinpoint Debugger",
    desc: "Validate JSON online and see the exact line and column of every syntax error, with a caret under the fault and one-click Auto-Repair for common mistakes.",
    lede: "Check whether JSON is valid and jump straight to the line and column of any syntax error.",
    aboutTitle: "Find the exact character that breaks your JSON",
    about: ["A validator is only useful if it tells you where to look. Bracefold reports the line and column of the first syntax error, highlights that line in the gutter, and draws a caret under the offending character with a hint such as “Trailing comma is not allowed” or “Unquoted object key”.", "Common mistakes from JavaScript objects, Python dicts, and JSONC config files can be fixed with Auto-Repair, which then re-validates the result."],
    features: [["Line and column errors", "Every error names its exact position in the input."], ["Fault caret", "The failing line is shown with a caret under the problem character."], ["Clear diagnostics", "Messages explain trailing commas, single quotes, unquoted keys, comments, and bad escapes."], ["Auto-Repair", "Fix common non-strict JSON in one click and validate again."], ["Strict JSON rules", "Follows RFC 8259: no leading zeros, no comments, double quotes only."], ["Runs locally", "Validation happens in your browser with no upload."]],
    faq: [["Why is my JSON invalid?", "Common causes are trailing commas, single quotes, unquoted keys, comments, missing commas, and unescaped quotes inside strings. The error message names the cause."], ["Does the validator accept comments?", "Strict JSON does not allow comments. Click Auto-Repair to strip // and /* */ comments safely."], ["Are line and column numbers counted from 1?", "Yes. Both line and column start at 1."]],
  },
  {
    path: "/json-viewer", file: "json-viewer.html", mode: "tree", primary: "View as Tree", minify: true, sort: true, download: "Download .json",
    title: "JSON Viewer &amp; JSONPath Finder — Bracefold",
    h1: "Interactive JSON Tree Viewer &amp; JSONPath Finder",
    desc: "View JSON as a collapsible folding tree, search keys and values, collapse by depth, and click any node to copy its exact JSONPath. Free and browser-side.",
    lede: "Open JSON as a folding tree, search it, and click any node to copy its JSONPath.",
    aboutTitle: "Explore nested JSON without scrolling through raw text",
    about: ["The tree viewer opens directly in Folding Tree mode. Objects and arrays show their child counts, values are colored by type, and each branch folds with its chevron.", "Every node knows its JSONPath. Keys that are plain identifiers use dot notation such as <code>$.orders[0].id</code>, while keys with spaces or dots use bracket notation such as <code>$[\"odd key\"]</code>."],
    features: [["Collapsible brace tree", "Fold and unfold any object or array."], ["Depth controls", "Collapse to Depth 1, Depth 2, or Expand All."], ["Live search", "Filter the tree by key or value while keeping matching branches visible."], ["Click to copy JSONPath", "Dot and bracket notation chosen automatically."], ["Type badges", "Object, array, string, number, boolean, and null are labelled."], ["Private viewing", "Your JSON never leaves the browser."]],
    faq: [["How is the JSONPath written?", "The root is $. Object keys use .key when they are identifiers and [\"key\"] otherwise. Array items use [index]."], ["Can I search inside the tree?", "Yes. Type in the search box to show only nodes whose key or value matches, along with their parent branches."], ["Does the viewer upload files?", "No. Opened files are read locally with the browser FileReader."]],
  },
  {
    path: "/json-to-csv", file: "json-to-csv.html", mode: "csv", primary: "Convert to CSV", repair: true, download: "Download .csv", indent: false,
    title: "JSON to CSV Converter &amp; Table Preview — Bracefold",
    h1: "JSON to CSV Converter &amp; Table Preview",
    desc: "Convert JSON arrays and objects to CSV with dot-notation flattening, comma, semicolon, or tab delimiters, RFC 4180 quoting, and a table preview. Browser-side.",
    lede: "Turn JSON into CSV with nested fields flattened to dot notation and a live table preview.",
    aboutTitle: "Flatten nested JSON into spreadsheet-ready CSV",
    about: ["Bracefold converts an array of objects into rows and collects every key as a column, including keys that appear only in some records. Nested objects and arrays are flattened with dot notation, so <code>customer.city</code> becomes its own column.", "Values containing the delimiter, quotes, or line breaks are quoted according to RFC 4180. Choose comma, semicolon, or tab as the delimiter."],
    features: [["Dot-notation flattening", "Nested objects and arrays become columns like user.name or tags.0."], ["Delimiter pills", "Comma, semicolon, or tab."], ["RFC 4180 quoting", "Commas, quotes, and line breaks are escaped correctly."], ["Table preview", "See the rows in a scrollable table before downloading."], ["Union of keys", "Columns include keys from every record."], ["No uploads", "Conversion runs locally."]],
    faq: [["How are nested objects handled?", "They are flattened with dot notation by default. Choose Keep Nested to store nested values as JSON text instead."], ["Can I use semicolons for European spreadsheets?", "Yes. Pick the Semicolon delimiter pill."], ["What if records have different keys?", "All keys are collected into the header, and missing values are left empty."]],
  },
  {
    path: "/csv-to-json", file: "csv-to-json.html", mode: "csvjson", primary: "Convert to JSON", repair: false, download: "Download .json",
    title: "CSV to JSON Converter — Bracefold",
    h1: "CSV to JSON Converter",
    desc: "Convert CSV to JSON with an RFC 4180 parser, optional number and boolean parsing, and array-of-objects or keyed-map output. Free, private, and browser-side.",
    lede: "Turn CSV rows into JSON objects, with quoted fields, delimiters, and type parsing handled for you.",
    aboutTitle: "Convert spreadsheet exports into clean JSON",
    about: ["The CSV parser follows RFC 4180, so quoted fields may contain commas, quotes, and line breaks. The first row becomes the object keys.", "Choose whether numbers, booleans, and null are parsed into real JSON types, and whether the output is an array of objects or a map keyed by the first column."],
    features: [["RFC 4180 parsing", "Handles quoted fields, escaped quotes, and embedded line breaks."], ["Type parsing", "Optionally convert numbers, true, false, and null."], ["Output shape", "Array of objects or a keyed map using the first column."], ["Delimiter pills", "Comma, semicolon, or tab."], ["Indent controls", "2 spaces, 4 spaces, or tabs."], ["Private", "Your CSV stays in the browser."]],
    faq: [["Does the first row become the keys?", "Yes. The header row supplies the property names for each JSON object."], ["Can I keep numbers as strings?", "Yes. Choose Keep Strings to leave every value as text."], ["What does Keyed Map do?", "It returns an object whose keys are the values of the first column."]],
  },
  {
    path: "/json-to-yaml", file: "json-to-yaml.html", mode: "yaml", primary: "Convert to YAML", swap: "Swap Direction", download: "Download Output",
    title: "JSON to YAML &amp; YAML to JSON Converter — Bracefold",
    h1: "JSON to YAML &amp; YAML to JSON Converter",
    desc: "Convert JSON to YAML or YAML to JSON in your browser. Handles nested objects, lists, quoted strings, and flow collections, with a Swap Direction button.",
    lede: "Convert between JSON and YAML in either direction, with nesting preserved.",
    aboutTitle: "Move configuration between JSON and YAML",
    about: ["JSON to YAML produces clean block-style YAML with two-space indentation, quoting strings only when YAML would otherwise misread them. YAML to JSON reads block mappings, lists, nested lists of mappings, quoted scalars, and flow collections such as <code>[a, b]</code>.", "Use Swap Direction to move the output back into the input and convert the other way."],
    features: [["Both directions", "JSON → YAML and YAML → JSON."], ["Safe quoting", "Strings that look like numbers, booleans, or null are quoted."], ["Nested structures", "Objects and arrays keep their nesting."], ["Flow collections", "Inline [a, b] lists and {a: b} maps are read."], ["Swap Direction", "Send output back to the input in one click."], ["Private", "Conversion runs locally."]],
    faq: [["Does the converter support YAML anchors?", "No. It supports common block mappings, lists, scalars, and flow collections used in configuration files."], ["Are comments preserved?", "Comments are ignored during conversion because JSON has no comments."], ["Can I convert YAML to JSON?", "Yes. Choose the YAML → JSON direction pill or click Swap Direction."]],
  },
  {
    path: "/json-to-typescript", file: "json-to-typescript.html", mode: "ts", primary: "Generate TypeScript", download: "Download .ts",
    title: "JSON to TypeScript Interface Generator — Bracefold",
    h1: "JSON to TypeScript Interface Generator",
    desc: "Generate TypeScript interfaces or types from JSON, with a custom root name, nested interfaces, and optional fields merged across array items. Browser-side.",
    lede: "Turn a JSON sample into TypeScript interfaces with nested types and optional fields.",
    aboutTitle: "Infer TypeScript types from real JSON samples",
    about: ["Bracefold walks the JSON and creates an interface for every object, naming nested interfaces after their keys. Arrays of objects are merged so that keys missing from some items become optional fields marked with <code>?</code>.", "Choose interface or type declarations and set the root name."],
    features: [["Nested interfaces", "Each nested object becomes its own named interface."], ["Optional field merging", "Keys missing from some array items become optional."], ["interface or type", "Pick the declaration style."], ["Custom root name", "Name the root interface to match your code."], ["Safe property names", "Keys that are not identifiers are quoted."], ["Private", "Your JSON sample never leaves the browser."]],
    faq: [["How are optional fields detected?", "When array items are merged, any key that is absent from at least one item is marked optional."], ["What about empty arrays?", "They are typed as unknown[] because no item type can be inferred."], ["Can I download the result?", "Yes. Click Download .ts to save the generated declarations."]],
  },
  {
    path: "/json-diff", file: "json-diff.html", mode: "diff", primary: "Compare JSON", swap: "Swap Sides", indent: false,
    title: "JSON Diff Checker — Structural JSON Compare — Bracefold",
    h1: "Structural JSON Diff Checker",
    desc: "Compare two JSON documents structurally and see added, removed, and changed paths. Key order is ignored by default. Free, private, and browser-side.",
    lede: "Compare two JSON documents by structure and see exactly which paths were added, removed, or changed.",
    aboutTitle: "Compare JSON by meaning, not by text lines",
    about: ["A text diff flags reformatting and reordered keys as changes. Bracefold parses both documents and compares them structurally, listing each added, removed, or changed path such as <code>$.orders[2]</code> with its before and after values.", "Key order is ignored by default; switch to Check Key Order if ordering matters for your use case."],
    features: [["Structural comparison", "Whitespace and formatting never count as differences."], ["Path-level results", "Each difference names its JSONPath."], ["Added, removed, changed", "Color-coded and labelled with + − ~ signs."], ["Key order option", "Ignore or check object key order."], ["Syntax pinpoint", "Invalid input on either side reports its line and column."], ["Private", "Both documents stay in your browser."]],
    faq: [["Does key order matter?", "Not by default. {\"a\":1,\"b\":2} and {\"b\":2,\"a\":1} are identical unless you choose Check Key Order."], ["How are arrays compared?", "Arrays are compared by index, so inserted items shift later indexes."], ["Can I export the diff?", "Yes. Copy Output copies the list of changed paths, and Download saves it as text."]],
  },
  {
    path: "/json-minify", file: "json-minify.html", mode: "minify", primary: "Minify JSON", minify: true, download: "Download .json", indent: false,
    title: "JSON Minifier &amp; Byte-Size Comparator — Bracefold",
    h1: "JSON Minifier &amp; Byte-Size Comparator",
    desc: "Minify JSON by stripping whitespace and compare original versus minified byte size with the percentage reduction. Validates syntax and runs in your browser.",
    lede: "Strip whitespace from JSON and see how many bytes you save.",
    aboutTitle: "Shrink JSON payloads without changing their meaning",
    about: ["Minifying removes insignificant whitespace between tokens while keeping the data identical. Bracefold validates the input first, so broken JSON is reported with its line and column instead of producing corrupt output.", "The byte comparator shows the original size, the minified size, and the percentage reduction in UTF-8 bytes."],
    features: [["One-click minify", "Removes whitespace outside strings."], ["Byte comparison", "Original and minified UTF-8 byte counts."], ["Reduction percentage", "See how much smaller the payload became."], ["Validation first", "Invalid JSON shows its line and column."], ["Auto-Repair", "Fix common mistakes before minifying."], ["Private", "Minifying runs locally."]],
    faq: [["Does minifying change the data?", "No. Only whitespace between tokens is removed; strings keep their spaces."], ["How is size measured?", "In UTF-8 bytes using TextEncoder."], ["Can I format it again?", "Yes. Use the 2 sp, 4 sp, or Tab indent pills on the formatter."]],
  },
  {
    path: "/json-escape", file: "json-escape.html", mode: "escape", primary: "Escape Text", repair: false, download: "Download .txt", indent: false,
    title: "JSON String Escape &amp; Unescape Tool — Bracefold",
    h1: "JSON String Escape &amp; Unescape Tool",
    desc: "Escape multiline text into a valid JSON string literal, or unescape stringified JSON back into readable text. Free, private, and runs in your browser.",
    lede: "Escape text into a JSON string literal, or unescape a stringified JSON value.",
    aboutTitle: "Put arbitrary text safely inside JSON strings",
    about: ["Escaping converts quotes, backslashes, line breaks, and tabs into JSON escape sequences and wraps the result in double quotes, producing a valid JSON string literal.", "Unescaping reverses the process, turning a JSON string literal or stringified JSON back into plain text."],
    features: [["Escape", "Quotes, backslashes, newlines, tabs, and control characters."], ["Unescape", "Decode escape sequences back to text."], ["Valid output", "Escaped output is a valid JSON string literal."], ["Unicode safe", "Keeps Unicode characters intact."], ["Copy and download", "Copy the result or save it as text."], ["Private", "Text is processed locally."]],
    faq: [["What characters get escaped?", "Double quotes, backslashes, line breaks, tabs, and other control characters."], ["Can I unescape stringified JSON?", "Yes. Choose Unescape and paste the string literal."], ["Does escaping upload my text?", "No. Everything runs in your browser."]],
  },
];

const staticPages = [
  {
    path: "/about", file: "about.html", mode: "about",
    title: "About Bracefold — Browser-Side JSON Tools",
    h1: "About Bracefold",
    desc: "How Bracefold parses, validates, repairs, and converts JSON entirely in your browser, including its repair rules and zero-upload security architecture.",
    body: '<div class="action-bar"><a class="btn btn-primary" href="/">Format JSON</a><a class="btn" href="/json-validator">Validate JSON</a><a class="btn" href="/privacy">Privacy Policy</a></div><div class="prose"><h2>What Bracefold is</h2><p>Bracefold is a free JSON formatter, validator, folding tree viewer, structural diff checker, and CSV, YAML, and TypeScript converter. Every tool runs in your browser with plain JavaScript and no external libraries or APIs.</p><h2>Parser and error pinpoint</h2><p>Bracefold uses its own strict JSON parser that follows RFC 8259. When parsing fails, it reports the exact line and column, highlights the line, and shows a caret under the faulty character. Example error text: <code>{"orders":[1,2,]}</code> reports a trailing comma.</p><h2>Auto-Repair rules</h2><p>Auto-Repair scans the text character by character and tracks whether it is inside a string. Outside strings it removes <code>//</code> and <code>/* */</code> comments and trailing commas, converts single-quoted strings to double quotes, and quotes unquoted keys. Inside strings nothing changes, so URLs such as <code>https://example.com/path//file</code> stay intact.</p><h2>Zero-upload architecture</h2><p>There is no server-side processing. Files opened with Open File are read locally. The Content Security Policy only allows resources from this site.</p><h2>Contact</h2><p>Bracefold is part of a small portfolio of free browser utilities. See the <a href="/privacy">Privacy Policy</a> for details on local storage.</p></div>',
  },
  {
    path: "/privacy", file: "privacy.html", mode: "privacy",
    title: "Privacy Policy — Bracefold",
    h1: "Privacy Policy",
    desc: "Bracefold privacy policy: JSON payloads never leave your browser, no cookies are set, and local storage is written only when you save a snippet or change settings.",
    body: '<div class="action-bar"><a class="btn btn-primary" href="/">Format JSON</a><a class="btn" href="/about">About Bracefold</a></div><div class="prose"><h2>Your payloads stay in your browser</h2><p>All JSON, CSV, and YAML you paste or open is processed locally. Bracefold does not upload payloads to any server.</p><h2>Cookies</h2><p>Bracefold does not set cookies.</p><h2>Local storage</h2><p>On a fresh visit nothing is written to <code>localStorage</code>. Settings such as indent width are saved only after you change them, and snippets are saved only when you click <strong>Save Snippet</strong>. Saved snippets stay in this browser and can be deleted from the Saved snippets list.</p><h2>Share links</h2><p>Copy Config Link creates a <code>#s=</code> link that encodes settings such as mode, indent, and delimiter only. Your JSON is never placed in the link.</p><h2>Analytics</h2><p>Bracefold uses Vercel Web Analytics to count page views. It does not use cookies and does not collect the content you paste.</p><h2>Offline use</h2><p>A service worker caches the site files so the tools can work offline after the first visit.</p></div>',
  },
];

for (const p of pages) {
  const html = head(p) + header(p.path) + '\n<main id="main-content"><div class="container">\n<div class="intro"><h1>' + p.h1 + '</h1><p class="lede">' + p.lede + "</p></div>\n" + tool(p) + "\n</div></main>\n" + footer() + "\n" + scripts();
  writeFileSync(resolve(ROOT, p.file), html);
}
for (const p of staticPages) {
  const html = head(p) + header(p.path) + '\n<main id="main-content"><div class="container">\n<div class="intro"><h1>' + p.h1 + "</h1></div>\n" + p.body + "\n</div></main>\n" + footer() + "\n" + scripts();
  writeFileSync(resolve(ROOT, p.file), html);
}
const nf = { path: "/404", mode: "404", title: "Page Not Found — Bracefold", h1: "Page Not Found", desc: "The requested page could not be found on Bracefold." };
writeFileSync(resolve(ROOT, "404.html"), head(nf) + header("") + '\n<main id="main-content"><div class="container">\n<div class="intro"><h1>Page Not Found</h1><p class="lede">That address does not match a Bracefold tool.</p></div>\n<div class="action-bar"><a class="btn btn-primary" href="/">Format JSON</a><a class="btn" href="/json-validator">JSON Validator</a></div>\n</div></main>\n' + footer() + "\n" + scripts());

const routes = [...pages.map((p) => p.path), ...staticPages.map((p) => p.path)];
writeFileSync(resolve(ROOT, "sitemap.xml"), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + routes.map((r) => "  <url>\n    <loc>" + ORIGIN + (r === "/" ? "/" : r) + "</loc>\n    <changefreq>weekly</changefreq>\n    <priority>" + (r === "/" ? "1.0" : "0.8") + "</priority>\n  </url>").join("\n") + "\n</urlset>\n");
console.log("built", routes.length, "pages");
