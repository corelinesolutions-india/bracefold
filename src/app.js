/* Bracefold app — all processing happens in this browser tab. */
(function () {
  "use strict";
  const E = window.BracefoldEngine;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const mode = document.body.dataset.mode || "format";
  const STORE_KEY = "bracefold.snippets.v1";
  const PREF_KEY = "bracefold.prefs.v1";

  const SAMPLE = {
    service: "orders-api",
    version: 3,
    docs: "https://example.com/docs/orders",
    region: "ap-south-1",
    active: true,
    owner: null,
    orders: [
      { id: 1041, customer: { name: "Asha Rao", city: "Kolkata" }, total: 1299.5, paid: true, items: [{ sku: "KB-01", qty: 1 }, { sku: "MS-07", qty: 2 }] },
      { id: 1042, customer: { name: "Liam Chen", city: "Singapore" }, total: 240, paid: false, items: [{ sku: "HD-22", qty: 1 }] },
      { id: 1043, customer: { name: "Noah Silva", city: "Lisbon" }, total: 78.25, paid: true, items: [] }
    ],
    limits: { "rate per minute": 600, burst: 50 }
  };
  const SAMPLE_TEXT = JSON.stringify(SAMPLE, null, 2);
  const BROKEN_SAMPLE = [
    "{",
    "  // service metadata",
    "  service: 'orders-api',",
    "  docs: \"https://example.com/docs/orders\",",
    "  region: \"ap-south-1\",",
    "  orders: [",
    "    { id: 1041, paid: true, },",
    "    { id: 1042, paid: false }",
    "  ],",
    "}"
  ].join("\n");
  const SAMPLE_CSV = "id,name,city,total,paid\r\n1041,Asha Rao,Kolkata,1299.5,true\r\n1042,\"Chen, Liam\",Singapore,240,false\r\n1043,Noah Silva,Lisbon,78.25,true";
  const SAMPLE_YAML = "service: orders-api\nversion: 3\nactive: true\nowner: null\nregions:\n  - ap-south-1\n  - eu-west-1\nlimits:\n  burst: 50\n  rate: 600\n";
  const DIFF_LEFT = JSON.stringify({ service: "orders-api", version: 2, region: "ap-south-1", retries: 3, orders: [{ id: 1041, paid: false }, { id: 1042, paid: true }] }, null, 2);
  const DIFF_RIGHT = JSON.stringify({ version: 3, service: "orders-api", region: "ap-south-1", timeoutMs: 8000, orders: [{ id: 1041, paid: true }, { id: 1042, paid: true }, { id: 1043, paid: false }] }, null, 2);
  const ESCAPE_SAMPLE = "Line one\nLine two with \"quotes\" and a tab\there\nPath: C:\\data\\orders.json";

  const state = {
    indent: "2",
    sort: false,
    view: mode === "tree" ? "tree" : "formatted",
    delimiter: ",",
    flatten: true,
    autoParse: true,
    keyed: false,
    direction: "json-yaml",
    tsKind: "interface",
    tsMerge: true,
    keyOrderIndependent: true,
    escapeMode: "escape",
    repaired: false,
    lastValue: undefined,
    lastValid: false,
    diffResult: null,
  };

  // ---------- helpers ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove();
      return ok;
    }
  }
  function download(filename, content, type) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: type || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fmtNum(n) { return new Intl.NumberFormat("en-US").format(n); }
  function shortVal(v) {
    let s;
    try { s = JSON.stringify(v); } catch { s = String(v); }
    if (s === undefined) s = String(v);
    return s.length > 80 ? s.slice(0, 77) + "…" : s;
  }
  function setPressed(group, attr, value) {
    $$(("[" + attr + "]"), group || document).forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === String(value))));
  }

  // ---------- prefs (only after explicit interaction) ----------
  let interacted = false;
  function savePrefs() {
    if (!interacted) return;
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify({ indent: state.indent, sort: state.sort, delimiter: state.delimiter, view: state.view }));
    } catch { /* storage unavailable */ }
  }
  function markInteracted() { interacted = true; }

  // ---------- syntax highlight ----------
  function highlight(json) {
    const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\],:]/g;
    let out = "";
    let last = 0;
    let m;
    while ((m = re.exec(json))) {
      out += esc(json.slice(last, m.index));
      const tok = m[0];
      if (m[1] !== undefined) {
        if (m[2] !== undefined) out += '<span class="tok-key">' + esc(m[1]) + "</span>" + esc(m[2]);
        else out += '<span class="tok-str">' + esc(tok) + "</span>";
      } else if (m[3]) out += '<span class="tok-bool">' + tok + "</span>";
      else if (tok === "null") out += '<span class="tok-null">null</span>';
      else if (/^[{}\[\],:]$/.test(tok)) out += '<span class="tok-punc">' + tok + "</span>";
      else out += '<span class="tok-num">' + tok + "</span>";
      last = m.index + tok.length;
    }
    out += esc(json.slice(last));
    return out;
  }

  function updateGutter(textarea, gutter, faultLine) {
    if (!textarea || !gutter) return;
    const lines = textarea.value.split("\n").length;
    let html = "";
    for (let k = 1; k <= lines; k++) html += (k === faultLine ? '<span class="fault-line">' + k + "</span>" : String(k)) + "\n";
    gutter.innerHTML = html;
    gutter.scrollTop = textarea.scrollTop;
  }

  // ---------- status ----------
  function setStatus(kind, main, detail, tele) {
    const strip = $("#status-strip");
    if (!strip) return;
    strip.className = "status-strip " + kind;
    $("#status-main").innerHTML = main;
    const fd = $("#fault-detail");
    if (fd) fd.textContent = detail || "";
    const t = $("#telemetry");
    if (t) {
      if (tele) {
        t.innerHTML = '<span>Bytes <b>' + fmtNum(tele.bytes) + '</b></span><span>Nodes <b>' + fmtNum(tele.nodes) + '</b></span><span>Max depth <b>' + tele.depth + '</b></span><span>Keys <b>' + fmtNum(tele.keys) + "</b></span>";
      } else t.innerHTML = "";
    }
  }
  function teleFor(value, text) {
    const s = E.stats(value);
    return { bytes: E.byteLength(text), nodes: s.nodes, depth: s.maxDepth, keys: s.keys };
  }
  const ICON_OK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const ICON_BAD = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.5"/></svg>';

  function showFault(text, err) {
    const box = $("#fault-box");
    if (!box) return;
    if (!err) { box.hidden = true; return; }
    const lines = text.split("\n");
    const lineText = lines[err.line - 1] !== undefined ? lines[err.line - 1] : "";
    const shown = lineText.replace(/\t/g, "  ");
    const col = Math.max(1, err.col);
    box.hidden = false;
    box.innerHTML = "<pre>Line " + err.line + "  " + esc(shown) + "\n" + " ".repeat(String(err.line).length + 6 + col - 1) + '<span class="caret">^ ' + esc(err.message) + "</span></pre>";
  }

  // ---------- tree ----------
  const collapsed = new Set();
  let treeValue;
  let treeSearch = "";
  function renderTree() {
    const host = $("#tree");
    if (!host) return;
    if (!state.lastValid) {
      host.innerHTML = '<p class="tree-empty">The tree appears once the input is valid JSON. Fix the error or click Auto-Repair.</p>';
      return;
    }
    const v = treeValue;
    const q = treeSearch.trim().toLowerCase();
    let matches = 0;
    function label(key, isIndex) {
      if (key === null) return "";
      return isIndex ? '<span class="tk">[' + key + "]</span>: " : '<span class="tk">' + esc(JSON.stringify(key)) + "</span>: ";
    }
    function valueHtml(val) {
      const t = E.typeOf(val);
      if (t === "string") { const s = JSON.stringify(val); return '<span class="tv-str">' + esc(s.length > 120 ? s.slice(0, 117) + '…"' : s) + "</span>"; }
      if (t === "number") return '<span class="tv-num">' + String(val) + "</span>";
      if (t === "boolean") return '<span class="tv-bool">' + String(val) + "</span>";
      if (t === "null") return '<span class="tv-null">null</span>';
      return "";
    }
    function nodeMatches(key, val) {
      if (!q) return false;
      if (key !== null && String(key).toLowerCase().includes(q)) return true;
      const t = E.typeOf(val);
      if (t !== "object" && t !== "array" && String(val).toLowerCase().includes(q)) return true;
      return false;
    }
    function build(val, key, isIndex, path, depth) {
      const t = E.typeOf(val);
      const branch = t === "object" || t === "array";
      const self = nodeMatches(key, val);
      if (self) matches++;
      let childHtml = "";
      let childMatch = false;
      if (branch) {
        const entries = t === "array" ? val.map((x, i) => [i, x]) : Object.entries(val);
        const parts = entries.map(([k, x]) => {
          const r = build(x, k, t === "array", E.childPath(path, k, t === "array"), depth + 1);
          if (r.match) childMatch = true;
          return r.html;
        });
        childHtml = "<ul>" + parts.join("") + "</ul>";
      }
      const isCollapsed = collapsed.has(path) && !(q && childMatch);
      const count = branch ? (t === "array" ? "[" + val.length + "]" : "{" + Object.keys(val).length + "}") : "";
      const summary = branch ? '<span class="tcount">' + count + "</span>" : valueHtml(val);
      const hidden = q && !self && !childMatch ? " hidden" : "";
      const keyLabel = key === null ? '<span class="tk">$</span> ' : label(key, isIndex);
      const html = '<li><div class="trow' + hidden + '">' +
        '<button type="button" class="twist' + (branch ? "" : " leaf") + '" data-twist="' + esc(path) + '" aria-expanded="' + (!isCollapsed) + '" aria-label="' + (isCollapsed ? "Expand " : "Collapse ") + esc(path) + '"' + (branch ? "" : ' tabindex="-1"') + '><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>' +
        '<button type="button" class="tnode" data-path="' + esc(path) + '" title="Copy ' + esc(path) + '">' + keyLabel + summary + '<span class="tbadge">' + t + "</span></button></div>" +
        (branch && !isCollapsed ? childHtml : "") + "</li>";
      return { html, match: self || childMatch };
    }
    const root = build(v, null, false, "$", 0);
    host.innerHTML = "<ul>" + root.html + "</ul>";
    const cnt = $("#tree-matches");
    if (cnt) cnt.textContent = q ? matches + (matches === 1 ? " match" : " matches") : "";
  }
  function collapseToDepth(maxDepth) {
    collapsed.clear();
    if (!state.lastValid) return;
    for (const p of E.listPaths(treeValue)) {
      if ((p.type === "object" || p.type === "array") && p.depth >= maxDepth) collapsed.add(p.path);
    }
    renderTree();
  }

  // ---------- output helpers ----------
  function setOutput(text, highlightIt) {
    const out = $("#output");
    if (!out) return;
    if (highlightIt) out.innerHTML = "<code>" + highlight(text) + "</code>";
    else out.innerHTML = "<code>" + esc(text) + "</code>";
    out.dataset.raw = text;
  }
  function getOutput() {
    const out = $("#output");
    return out ? (out.dataset.raw || out.textContent || "") : "";
  }

  // ---------- main processing per mode ----------
  const input = $("#input");

  function processJson(opts) {
    const o = opts || {};
    const text = input ? input.value : "";
    const res = E.parseJson(text);
    const gutter = $("#gutter");
    if (!res.ok) {
      state.lastValid = false;
      state.lastValue = undefined;
      const e = res.error;
      if (text.trim() === "") {
        setStatus("idle", "Waiting for JSON", "Paste JSON, open a .json file, or click Load Sample.", null);
        showFault("", null);
      } else {
        setStatus("bad", ICON_BAD + "Syntax Error · Line " + e.line + ", Col " + e.col, e.message + (e.hint ? " " + e.hint : ""), null);
        showFault(text, e);
      }
      updateGutter(input, gutter, text.trim() ? e.line : 0);
      if ($("#output")) setOutput("", false);
      renderTree();
      if (mode === "csv") renderCsvTable(null);
      return false;
    }
    state.lastValid = true;
    state.lastValue = res.value;
    treeValue = res.value;
    showFault("", null);
    updateGutter(input, gutter, 0);
    const label = state.repaired ? "Repaired · Valid JSON" : "Valid JSON";
    setStatus("ok", ICON_OK + label, "", teleFor(res.value, text));

    if (mode === "format" || mode === "validate" || mode === "tree") {
      setOutput(E.formatJson(res.value, state.indent, state.sort), true);
      renderTree();
    } else if (mode === "minify") {
      const min = E.minifyJson(res.value);
      setOutput(min, true);
      const ob = E.byteLength(text), mb = E.byteLength(min);
      $("#bytes-original").textContent = fmtNum(ob) + " B";
      $("#bytes-min").textContent = fmtNum(mb) + " B";
      $("#bytes-saved").textContent = ob ? (Math.max(0, (1 - mb / ob) * 100)).toFixed(1) + "%" : "0%";
    } else if (mode === "csv") {
      const r = E.jsonToCsv(res.value, { delimiter: state.delimiter, flatten: state.flatten });
      setOutput(r.csv, false);
      renderCsvTable(r);
    } else if (mode === "yaml") {
      if (state.direction === "json-yaml") setOutput(E.jsonToYaml(res.value), false);
    } else if (mode === "ts") {
      const rootName = ($("#root-name") && $("#root-name").value.trim()) || "Root";
      setOutput(E.jsonToTypeScript(res.value, { rootName, merge: state.tsMerge, kind: state.tsKind }), false);
    }
    void o;
    return true;
  }

  function renderCsvTable(r) {
    const wrap = $("#csv-table");
    if (!wrap) return;
    if (!r) { wrap.innerHTML = '<p class="tree-empty">Table preview appears when the JSON is valid.</p>'; return; }
    const max = 50;
    let html = '<table class="data"><thead><tr>' + r.headers.map((h) => "<th>" + esc(h) + "</th>").join("") + "</tr></thead><tbody>";
    for (const rec of r.rows.slice(0, max)) {
      html += "<tr>" + r.headers.map((h) => {
        const v = Object.prototype.hasOwnProperty.call(rec, h) ? rec[h] : "";
        return "<td>" + esc(v !== null && typeof v === "object" ? JSON.stringify(v) : v === null ? "" : String(v)) + "</td>";
      }).join("") + "</tr>";
    }
    html += "</tbody></table>";
    if (r.rows.length > max) html += '<p class="tree-empty">Showing first ' + max + " of " + r.rows.length + " rows.</p>";
    wrap.innerHTML = html;
  }

  function processCsvToJson() {
    const text = input.value;
    updateGutter(input, $("#gutter"), 0);
    if (!text.trim()) { setStatus("idle", "Waiting for CSV", "Paste CSV or click Load Sample.", null); setOutput("", false); return; }
    const val = E.csvToJson(text, { delimiter: state.delimiter, autoParse: state.autoParse, keyed: state.keyed });
    state.lastValid = true;
    state.lastValue = val;
    const rows = Array.isArray(val) ? val.length : Object.keys(val).length;
    setStatus("ok", ICON_OK + "Converted " + fmtNum(rows) + (state.keyed ? " keyed records" : " rows"), "", teleFor(val, text));
    setOutput(E.formatJson(val, state.indent, state.sort), true);
  }

  function processYaml() {
    const text = input.value;
    updateGutter(input, $("#gutter"), 0);
    if (state.direction === "json-yaml") {
      const ok = processJson();
      $("#input-label").textContent = "JSON input";
      $("#output-label").textContent = "YAML output";
      return ok;
    }
    $("#input-label").textContent = "YAML input";
    $("#output-label").textContent = "JSON output";
    if (!text.trim()) { setStatus("idle", "Waiting for YAML", "Paste YAML or click Load Sample.", null); setOutput("", false); return false; }
    const r = E.yamlToJson(text);
    if (!r.ok) { state.lastValid = false; setStatus("bad", ICON_BAD + "YAML Error", r.error.message, null); setOutput("", false); return false; }
    state.lastValid = true;
    state.lastValue = r.value;
    setStatus("ok", ICON_OK + "Converted YAML to JSON", "", teleFor(r.value, text));
    setOutput(E.formatJson(r.value, state.indent, false), true);
    return true;
  }

  function processDiff() {
    const a = $("#input-a").value, b = $("#input-b").value;
    updateGutter($("#input-a"), $("#gutter-a"), 0);
    updateGutter($("#input-b"), $("#gutter-b"), 0);
    const list = $("#diff-list");
    const sum = $("#diff-summary");
    if (!a.trim() && !b.trim()) { setStatus("idle", "Waiting for two JSON documents", "Paste JSON on both sides or click Load Sample.", null); list.innerHTML = ""; sum.innerHTML = ""; return; }
    const ra = E.parseJson(a), rb = E.parseJson(b);
    if (!ra.ok || !rb.ok) {
      const side = !ra.ok ? "Left" : "Right";
      const e = !ra.ok ? ra.error : rb.error;
      setStatus("bad", ICON_BAD + side + " · Syntax Error · Line " + e.line + ", Col " + e.col, e.message + (e.hint ? " " + e.hint : ""), null);
      updateGutter(!ra.ok ? $("#input-a") : $("#input-b"), !ra.ok ? $("#gutter-a") : $("#gutter-b"), e.line);
      list.innerHTML = ""; sum.innerHTML = "";
      state.diffResult = null;
      return;
    }
    const d = E.diffJson(ra.value, rb.value, { keyOrderIndependent: state.keyOrderIndependent });
    state.diffResult = d;
    state.lastValid = true;
    state.lastValue = rb.value;
    if (d.identical) setStatus("ok", ICON_OK + "Semantically identical", state.keyOrderIndependent ? "Key order is ignored." : "", null);
    else setStatus("idle", d.changes.length + (d.changes.length === 1 ? " difference" : " differences"), "", null);
    sum.innerHTML = '<span class="chip add">+ ' + d.added + ' added</span><span class="chip rem">− ' + d.removed + ' removed</span><span class="chip chg">~ ' + d.changed + " changed</span>";
    if (!d.changes.length) { list.innerHTML = '<li><span class="kind">=</span><span><span class="dpath">$</span><span class="dval">No structural differences.</span></span></li>'; return; }
    list.innerHTML = d.changes.map((c) => {
      const sign = c.kind === "added" ? "+ Added" : c.kind === "removed" ? "− Removed" : "~ Changed";
      let val = "";
      if (c.note) val = '<span class="dval">' + esc(c.note) + ": <b>" + esc(c.before.join(", ")) + "</b> → <b>" + esc(c.after.join(", ")) + "</b></span>";
      else if (c.kind === "added") val = '<span class="dval"><b>' + esc(shortVal(c.after)) + "</b></span>";
      else if (c.kind === "removed") val = '<span class="dval"><b>' + esc(shortVal(c.before)) + "</b></span>";
      else val = '<span class="dval"><b>' + esc(shortVal(c.before)) + "</b> → <b>" + esc(shortVal(c.after)) + "</b></span>";
      return '<li class="' + c.kind + '"><span class="kind">' + sign + '</span><span><span class="dpath">' + esc(c.path) + "</span>" + val + "</span></li>";
    }).join("");
  }

  function processEscape() {
    const text = input.value;
    updateGutter(input, $("#gutter"), 0);
    if (state.escapeMode === "escape") {
      const out = E.escapeJsonString(text);
      setOutput(out, false);
      setStatus("ok", ICON_OK + "Escaped to a JSON string literal", "", { bytes: E.byteLength(out), nodes: 1, depth: 1, keys: 0 });
    } else {
      const r = E.unescapeJsonString(text);
      if (!r.ok) { setStatus("bad", ICON_BAD + "Unescape failed", r.error, null); setOutput("", false); return; }
      setOutput(r.text, false);
      const inner = E.parseJson(r.text);
      setStatus("ok", ICON_OK + (inner.ok ? "Unescaped · result is valid JSON" : "Unescaped"), "", { bytes: E.byteLength(r.text), nodes: inner.ok ? E.stats(inner.value).nodes : 1, depth: inner.ok ? E.stats(inner.value).maxDepth : 1, keys: inner.ok ? E.stats(inner.value).keys : 0 });
    }
  }

  function process() {
    if (mode === "csvjson") return processCsvToJson();
    if (mode === "yaml") return processYaml();
    if (mode === "diff") return processDiff();
    if (mode === "escape") return processEscape();
    return processJson();
  }

  // ---------- Auto-Repair ----------
  function repairTarget() {
    if (mode !== "diff") return input;
    const a = $("#input-a"), b = $("#input-b");
    if (a.value.trim() && !E.parseJson(a.value).ok) return a;
    if (b.value.trim() && !E.parseJson(b.value).ok) return b;
    return a;
  }
  function autoRepair() {
    markInteracted();
    const target = repairTarget();
    if (!target || !target.value.trim()) { toast("Nothing to repair yet"); return; }
    const before = E.parseJson(target.value);
    const r = E.autoRepair(target.value);
    const after = mode === "yaml" && state.direction === "yaml-json" ? { ok: false } : E.parseJson(r.text);
    if (after.ok) {
      const parsed = after.value;
      target.value = mode === "diff" ? E.formatJson(parsed, state.indent, false) : E.formatJson(parsed, state.indent, state.sort && mode !== "diff");
      state.repaired = !before.ok || r.total > 0;
      process();
      const f = r.fixes;
      const parts = [];
      if (f.trailingCommas) parts.push(f.trailingCommas + " trailing comma" + (f.trailingCommas > 1 ? "s" : ""));
      if (f.singleQuotes) parts.push(f.singleQuotes + " single-quoted string" + (f.singleQuotes > 1 ? "s" : ""));
      if (f.unquotedKeys) parts.push(f.unquotedKeys + " unquoted key" + (f.unquotedKeys > 1 ? "s" : ""));
      if (f.comments) parts.push(f.comments + " comment" + (f.comments > 1 ? "s" : ""));
      if (f.literals) parts.push(f.literals + " literal" + (f.literals > 1 ? "s" : ""));
      if (f.smartQuotes) parts.push(f.smartQuotes + " smart-quoted string" + (f.smartQuotes > 1 ? "s" : ""));
      const msg = parts.length ? "Auto-Repair fixed " + parts.join(", ") + "." : (before.ok ? "Already valid JSON; reformatted." : "Reformatted.");
      setStatus("ok", ICON_OK + (parts.length ? "Repaired · Valid JSON" : "Valid JSON"), msg, teleFor(parsed, target.value));
      toast(parts.length ? "Repaired" : "Valid JSON");
    } else {
      target.value = r.text;
      process();
      toast("Repair attempted; see the error");
    }
  }

  // ---------- view toggle ----------
  function applyView() {
    const fmt = $("#view-formatted"), tree = $("#view-tree");
    if (!fmt || !tree) return;
    const isTree = state.view === "tree";
    fmt.hidden = isTree;
    tree.hidden = !isTree;
    $$("[data-view]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === state.view)));
    if (isTree) renderTree();
  }

  // ---------- share config ----------
  function shareConfig() {
    markInteracted();
    const h = E.encodeShare({ mode: mode === "csvjson" ? "csv" : mode, indent: state.indent, sort: state.sort, delimiter: state.delimiter, direction: state.direction, view: state.view });
    const url = location.origin + location.pathname + "#s=" + h;
    history.replaceState(null, "", "#s=" + h);
    copyText(url).then((ok) => toast(ok ? "Config link copied (settings only)" : "Config link set in the address bar"));
  }
  function showNotice(text, ok) {
    const n = $("#hash-notice");
    if (!n) return;
    n.textContent = text;
    n.classList.add("show");
    n.classList.toggle("ok", !!ok);
  }
  function applyHash() {
    const h = location.hash || "";
    if (!h.startsWith("#s=")) return;
    const r = E.decodeShare(h);
    if (!r.ok) {
      showNotice("This shared config link is damaged or incomplete, so Bracefold loaded the default settings instead.", false);
      return;
    }
    const c = r.config;
    state.indent = c.indent;
    state.sort = c.sort;
    state.delimiter = c.delimiter;
    state.direction = c.direction;
    if (mode !== "tree") state.view = c.view;
    syncControls();
    showNotice("Loaded shared settings: indent " + (c.indent === "tab" ? "tab" : c.indent + " spaces") + (c.sort ? ", sorted keys" : "") + ". Your JSON stays on this device and is never part of the link.", true);
  }

  function syncControls() {
    setPressed(document, "data-indent", state.indent);
    $$("[data-sort]").forEach((b) => b.setAttribute("aria-pressed", String(state.sort)));
    setPressed(document, "data-delim", state.delimiter);
    setPressed(document, "data-dir", state.direction);
    setPressed(document, "data-flatten", state.flatten ? "on" : "off");
    setPressed(document, "data-autoparse", state.autoParse ? "on" : "off");
    setPressed(document, "data-shape", state.keyed ? "keyed" : "array");
    setPressed(document, "data-tskind", state.tsKind);
    setPressed(document, "data-merge", state.tsMerge ? "on" : "off");
    setPressed(document, "data-order", state.keyOrderIndependent ? "independent" : "sensitive");
    setPressed(document, "data-escape", state.escapeMode);
    applyView();
  }

  // ---------- snippets (localStorage only on Save Snippet click) ----------
  function readSnippets() {
    try { const raw = localStorage.getItem(STORE_KEY); const arr = raw ? JSON.parse(raw) : []; return Array.isArray(arr) ? arr : []; } catch { return []; }
  }
  function renderSnippets() {
    const list = $("#snippet-list");
    if (!list) return;
    const arr = readSnippets();
    const empty = $("#snippet-empty");
    if (empty) empty.hidden = arr.length > 0;
    list.innerHTML = arr.map((s, idx) => '<li><button type="button" class="btn" data-load-snippet="' + idx + '">' + esc(s.name) + '</button><button type="button" class="btn" data-del-snippet="' + idx + '" aria-label="Delete snippet ' + esc(s.name) + '">Delete</button></li>').join("");
  }
  function saveSnippet() {
    const src = mode === "diff" ? $("#input-a") : input;
    if (!src || !src.value.trim()) { toast("Nothing to save yet"); return; }
    const arr = readSnippets();
    const name = "Snippet " + (arr.length + 1);
    arr.unshift({ name, text: src.value.slice(0, 200000), at: Date.now() });
    try { localStorage.setItem(STORE_KEY, JSON.stringify(arr.slice(0, 5))); toast("Saved " + name + " in this browser"); } catch { toast("Could not save snippet"); }
    renderSnippets();
  }

  // ---------- PNG schema card ----------
  const CARD_TITLES = {
    format: "JSON Schema Summary",
    validate: "JSON Validation Summary",
    tree: "JSON Tree Summary",
    csv: "JSON to CSV Schema Summary",
    csvjson: "CSV to JSON Schema Summary",
    yaml: "YAML Conversion Schema Summary",
    ts: "TypeScript Interface Summary",
    diff: "JSON Diff Summary",
    minify: "JSON Minified Schema Summary",
    escape: "JSON String Escape Summary",
  };
  function cardModel() {
    const title = CARD_TITLES[mode] || "JSON Schema Summary";
    if (mode === "diff") {
      const d = state.diffResult;
      return {
        heading: title + (d ? " · " + d.changes.length + (d.changes.length === 1 ? " Difference" : " Differences") : ""),
        status: d ? (d.identical ? "Semantically identical" : "Structural differences found") : "No comparison yet",
        stats: d ? [["Added", d.added], ["Removed", d.removed], ["Changed", d.changed], ["Key order", state.keyOrderIndependent ? "Ignored" : "Checked"]] : [],
        fields: d ? d.changes.slice(0, 8).map((c) => ({ name: c.path, type: c.kind })) : [],
        fieldLabel: "Changed paths (types only)",
      };
    }
    if (!state.lastValid || state.lastValue === undefined) {
      return { heading: title, status: "No valid JSON loaded", stats: [], fields: [], fieldLabel: "Top-level fields" };
    }
    const v = state.lastValue;
    const s = E.schemaSummary(v);
    const src = mode === "diff" ? "" : (input ? input.value : "");
    const bytes = E.byteLength(mode === "minify" ? E.minifyJson(v) : src);
    return {
      heading: title + " · " + s.nodes + (s.nodes === 1 ? " Node" : " Nodes") + " · Depth " + s.depth,
      status: state.repaired ? "Repaired · Valid" : "Valid",
      stats: [["Bytes", fmtNum(bytes)], ["Nodes", fmtNum(s.nodes)], ["Keys", fmtNum(s.keys)], ["Max depth", s.depth]],
      fields: s.fields.slice(0, 8),
      fieldLabel: "Top-level fields and inferred types",
      types: s.types,
    };
  }
  async function drawCard() {
    try { await document.fonts.ready; } catch { /* ignore */ }
    const c = document.createElement("canvas");
    c.width = 1200; c.height = 630;
    const g = c.getContext("2d");
    const m = cardModel();
    g.fillStyle = "#0D1518"; g.fillRect(0, 0, 1200, 630);
    g.strokeStyle = "#162529"; g.lineWidth = 1;
    for (let x = 0; x <= 1200; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, 630); g.stroke(); }
    for (let y = 0; y <= 630; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(1200, y + 0.5); g.stroke(); }
    // card
    g.fillStyle = "#142024"; g.strokeStyle = "#24363C"; g.lineWidth = 2;
    roundRect(g, 40, 40, 1120, 550, 14); g.fill(); g.stroke();
    // header rule
    g.fillStyle = "#2DD4BF"; g.fillRect(40, 40, 8, 550);
    // brand
    g.fillStyle = "#2DD4BF";
    g.font = '700 26px "Geologica", sans-serif';
    g.fillText("{ Bracefold }", 80, 96);
    g.fillStyle = "#94A8B0";
    g.font = '500 18px "Fira Code", monospace';
    g.textAlign = "right";
    g.fillText("structure & types only · no values", 1120, 94);
    g.textAlign = "left";
    // heading
    g.fillStyle = "#E6EEF1";
    let size = 44;
    g.font = "700 " + size + 'px "Geologica", sans-serif';
    while (g.measureText(m.heading).width > 1040 && size > 26) { size -= 2; g.font = "700 " + size + 'px "Geologica", sans-serif'; }
    g.fillText(m.heading, 80, 168);
    // status
    const okColor = /Valid|identical/.test(m.status) ? "#34D399" : "#FBBF24";
    g.fillStyle = okColor;
    g.font = '600 22px "Fira Code", monospace';
    g.fillText(m.status, 80, 210);
    // stats row
    const statsY = 240;
    m.stats.forEach((st, idx) => {
      const x = 80 + idx * 265;
      g.fillStyle = "#0A1013"; g.strokeStyle = "#24363C"; g.lineWidth = 1.5;
      roundRect(g, x, statsY, 245, 92, 8); g.fill(); g.stroke();
      g.fillStyle = "#94A8B0"; g.font = '500 17px "Onest", sans-serif';
      g.fillText(String(st[0]), x + 18, statsY + 32);
      g.fillStyle = "#E6EEF1"; g.font = '600 34px "Fira Code", monospace';
      g.fillText(String(st[1]), x + 18, statsY + 74);
    });
    // fields
    const fy = 372;
    g.fillStyle = "#94A8B0"; g.font = '500 17px "Onest", sans-serif';
    g.fillText(m.fieldLabel, 80, fy);
    const fields = m.fields;
    if (!fields.length) {
      g.fillStyle = "#94A8B0"; g.font = '400 20px "Fira Code", monospace';
      g.fillText("—", 80, fy + 40);
    }
    fields.forEach((f, idx) => {
      const col = idx % 2, row = Math.floor(idx / 2);
      const x = 80 + col * 530;
      const y = fy + 22 + row * 40;
      g.fillStyle = "#0A1013"; g.strokeStyle = "#24363C";
      roundRect(g, x, y, 510, 32, 6); g.fill(); g.stroke();
      g.fillStyle = "#7dd3fc"; g.font = '500 18px "Fira Code", monospace';
      let name = String(f.name);
      while (g.measureText(name).width > 340 && name.length > 3) name = name.slice(0, -2);
      if (name !== String(f.name)) name += "…";
      g.fillText(name, x + 12, y + 23);
      g.fillStyle = f.type === "added" ? "#34D399" : f.type === "removed" ? "#F87171" : f.type === "changed" ? "#FBBF24" : "#FBBF24";
      g.font = '500 18px "Fira Code", monospace';
      g.textAlign = "right";
      g.fillText(String(f.type), x + 498, y + 23);
      g.textAlign = "left";
    });
    // footer
    g.strokeStyle = "#24363C"; g.beginPath(); g.moveTo(80, 548); g.lineTo(1120, 548); g.stroke();
    g.fillStyle = "#94A8B0"; g.font = '500 18px "Fira Code", monospace';
    g.fillText("bracefold.vercel.app · processed in your browser", 80, 576);
    return c;
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  async function downloadPng() {
    markInteracted();
    const c = await drawCard();
    c.toBlob((blob) => {
      if (blob) { download("bracefold-schema-summary.png", blob, "image/png"); toast("PNG schema card downloaded"); }
    }, "image/png");
  }

  // ---------- samples ----------
  function loadSample() {
    markInteracted();
    state.repaired = false;
    if (mode === "diff") { $("#input-a").value = DIFF_LEFT; $("#input-b").value = DIFF_RIGHT; }
    else if (mode === "validate") input.value = BROKEN_SAMPLE;
    else if (mode === "csvjson") input.value = SAMPLE_CSV;
    else if (mode === "yaml") input.value = state.direction === "yaml-json" ? SAMPLE_YAML : SAMPLE_TEXT;
    else if (mode === "escape") input.value = state.escapeMode === "escape" ? ESCAPE_SAMPLE : JSON.stringify(ESCAPE_SAMPLE);
    else if (mode === "minify") input.value = JSON.stringify(SAMPLE, null, 4);
    else input.value = SAMPLE_TEXT;
    process();
  }

  function downloadOutput() {
    markInteracted();
    let text = getOutput();
    let name = "bracefold.json", type = "application/json";
    if (mode === "csv") { name = "bracefold.csv"; type = "text/csv;charset=utf-8"; }
    else if (mode === "yaml" && state.direction === "json-yaml") { name = "bracefold.yaml"; type = "text/yaml;charset=utf-8"; }
    else if (mode === "ts") { name = "bracefold.ts"; type = "text/plain;charset=utf-8"; }
    else if (mode === "escape") { name = "bracefold.txt"; }
    else if (mode === "diff") {
      const d = state.diffResult;
      text = d ? d.changes.map((c) => (c.kind === "added" ? "+ " : c.kind === "removed" ? "- " : "~ ") + c.path + (c.note ? " (" + c.note + ")" : "")).join("\n") : "";
      name = "bracefold-diff.txt";
    }
    if (!text) { toast("Nothing to download yet"); return; }
    download(name, text, type);
  }

  // ---------- events ----------
  function bind() {
    const menuBtn = $("#menu-toggle");
    if (menuBtn) menuBtn.addEventListener("click", () => {
      const d = $("#mobile-drawer");
      const open = d.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.textContent = open ? "Close" : "Menu";
    });

    const primary = $("#btn-primary");
    if (primary) primary.addEventListener("click", () => {
      markInteracted();
      if (mode === "format" || mode === "tree" || mode === "validate") {
        if (input.value.trim() && !E.parseJson(input.value).ok) { process(); return; }
        if (state.lastValid) input.value = E.formatJson(state.lastValue, state.indent, state.sort);
      }
      process();
      if (mode === "tree") { state.view = "tree"; applyView(); }
    });
    const repairBtn = $("#btn-repair");
    if (repairBtn) repairBtn.addEventListener("click", autoRepair);
    const minifyBtn = $("#btn-minify");
    if (minifyBtn) minifyBtn.addEventListener("click", () => {
      markInteracted();
      if (mode === "diff") return;
      process();
      if (state.lastValid && mode !== "csv" && mode !== "ts" && !(mode === "yaml") && mode !== "escape" && mode !== "csvjson") {
        const min = E.minifyJson(state.lastValue);
        input.value = min;
        process();
        if ($("#output") && (mode === "format" || mode === "tree" || mode === "validate")) setOutput(min, true);
        toast("Minified");
      }
    });
    const copyBtn = $("#btn-copy");
    if (copyBtn) copyBtn.addEventListener("click", () => {
      let text = getOutput();
      if (mode === "diff") { const d = state.diffResult; text = d ? d.changes.map((c) => (c.kind === "added" ? "+ " : c.kind === "removed" ? "- " : "~ ") + c.path).join("\n") : ""; }
      if (!text && input) text = input.value;
      if (!text) { toast("Nothing to copy yet"); return; }
      copyText(text).then((ok) => toast(ok ? "Output copied" : "Copy failed"));
    });
    const sampleBtn = $("#btn-sample");
    if (sampleBtn) sampleBtn.addEventListener("click", loadSample);
    const pngBtn = $("#btn-png");
    if (pngBtn) pngBtn.addEventListener("click", downloadPng);
    const dlBtn = $("#btn-download");
    if (dlBtn) dlBtn.addEventListener("click", downloadOutput);
    const shareBtn = $("#btn-share");
    if (shareBtn) shareBtn.addEventListener("click", shareConfig);
    const saveBtn = $("#btn-save");
    if (saveBtn) saveBtn.addEventListener("click", saveSnippet);
    const clearBtn = $("#btn-clear");
    if (clearBtn) clearBtn.addEventListener("click", () => {
      markInteracted();
      if (mode === "diff") { $("#input-a").value = ""; $("#input-b").value = ""; }
      else input.value = "";
      state.repaired = false;
      process();
    });
    const swapBtn = $("#btn-swap");
    if (swapBtn) swapBtn.addEventListener("click", () => {
      markInteracted();
      if (mode === "diff") { const a = $("#input-a"), b = $("#input-b"); const t = a.value; a.value = b.value; b.value = t; process(); return; }
      const out = getOutput();
      state.direction = state.direction === "json-yaml" ? "yaml-json" : "json-yaml";
      if (out) input.value = out;
      syncControls();
      process();
    });

    $$("[data-indent]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.indent = b.dataset.indent; syncControls(); process(); savePrefs(); }));
    $$("[data-sort]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.sort = !state.sort; syncControls(); process(); savePrefs(); }));
    $$("[data-delim]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.delimiter = b.dataset.delim; syncControls(); process(); savePrefs(); }));
    $$("[data-flatten]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.flatten = b.dataset.flatten === "on"; syncControls(); process(); }));
    $$("[data-autoparse]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.autoParse = b.dataset.autoparse === "on"; syncControls(); process(); }));
    $$("[data-shape]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.keyed = b.dataset.shape === "keyed"; syncControls(); process(); }));
    $$("[data-dir]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.direction = b.dataset.dir; syncControls(); process(); }));
    $$("[data-tskind]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.tsKind = b.dataset.tskind; syncControls(); process(); }));
    $$("[data-merge]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.tsMerge = b.dataset.merge === "on"; syncControls(); process(); }));
    $$("[data-order]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.keyOrderIndependent = b.dataset.order === "independent"; syncControls(); process(); }));
    $$("[data-escape]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.escapeMode = b.dataset.escape; syncControls(); process(); }));
    $$("[data-view]").forEach((b) => b.addEventListener("click", () => { markInteracted(); state.view = b.dataset.view; applyView(); savePrefs(); }));
    $$("[data-depth]").forEach((b) => b.addEventListener("click", () => {
      markInteracted();
      const d = b.dataset.depth;
      if (d === "all") collapsed.clear(); else collapseToDepth(Number(d));
      if (d === "all") renderTree();
      setPressed(document, "data-depth", d);
    }));
    const search = $("#tree-search");
    if (search) search.addEventListener("input", () => { treeSearch = search.value; renderTree(); });
    const rootName = $("#root-name");
    if (rootName) rootName.addEventListener("input", () => { markInteracted(); process(); });

    const tree = $("#tree");
    if (tree) tree.addEventListener("click", (ev) => {
      const tw = ev.target.closest("[data-twist]");
      if (tw && !tw.classList.contains("leaf")) {
        const p = tw.dataset.twist;
        if (collapsed.has(p)) collapsed.delete(p); else collapsed.add(p);
        renderTree();
        const again = $$("[data-twist]").find((x) => x.dataset.twist === p);
        if (again) again.focus();
        return;
      }
      const node = ev.target.closest("[data-path]");
      if (node) {
        const p = node.dataset.path;
        copyText(p).then(() => {
          const ro = $("#path-readout");
          if (ro) ro.innerHTML = 'Copied path <code id="copied-path">' + esc(p) + "</code>";
          node.classList.add("copied");
          toast("Copied " + p);
        });
      }
    });

    $$("textarea.code").forEach((ta) => {
      ta.addEventListener("input", () => { markInteracted(); state.repaired = false; process(); });
      ta.addEventListener("scroll", () => {
        const g = ta.id === "input-a" ? $("#gutter-a") : ta.id === "input-b" ? $("#gutter-b") : $("#gutter");
        if (g) g.scrollTop = ta.scrollTop;
      });
      ta.addEventListener("keydown", (ev) => {
        if (ev.key === "Tab") {
          ev.preventDefault();
          const s = ta.selectionStart, e = ta.selectionEnd;
          ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(e);
          ta.selectionStart = ta.selectionEnd = s + 2;
          process();
        }
      });
    });
    $$('input[type="file"]').forEach((fi) => fi.addEventListener("change", () => {
      const f = fi.files && fi.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        markInteracted();
        const target = fi.dataset.target ? $(fi.dataset.target) : input;
        target.value = String(reader.result || "");
        state.repaired = false;
        process();
        toast("Opened " + f.name);
      };
      reader.readAsText(f);
      fi.value = "";
    }));
    const snipList = $("#snippet-list");
    if (snipList) snipList.addEventListener("click", (ev) => {
      const load = ev.target.closest("[data-load-snippet]");
      const del = ev.target.closest("[data-del-snippet]");
      const arr = readSnippets();
      if (load) {
        const s = arr[Number(load.dataset.loadSnippet)];
        if (s) { (mode === "diff" ? $("#input-a") : input).value = s.text; process(); toast("Loaded " + s.name); }
      }
      if (del) {
        arr.splice(Number(del.dataset.delSnippet), 1);
        try { localStorage.setItem(STORE_KEY, JSON.stringify(arr)); } catch { /* ignore */ }
        renderSnippets();
      }
    });
    window.addEventListener("hashchange", () => { applyHash(); process(); });
  }

  function init() {
    bind();
    applyHash();
    // restore saved prefs only if the user saved them earlier (read-only)
    try {
      const raw = localStorage.getItem(PREF_KEY);
      if (raw && !(location.hash || "").startsWith("#s=")) {
        const p = JSON.parse(raw);
        if (["2", "4", "tab"].includes(String(p.indent))) state.indent = String(p.indent);
        state.sort = !!p.sort;
      }
    } catch { /* ignore */ }
    syncControls();
    if (mode === "about" || mode === "privacy" || mode === "404") return;
    // Pre-load a working sample so the tool never looks empty (no storage writes).
    if (mode === "diff") { $("#input-a").value = DIFF_LEFT; $("#input-b").value = DIFF_RIGHT; }
    else if (mode === "csvjson") input.value = SAMPLE_CSV;
    else if (mode === "escape") input.value = ESCAPE_SAMPLE;
    else if (mode === "minify") input.value = JSON.stringify(SAMPLE, null, 4);
    else if (input) input.value = SAMPLE_TEXT;
    process();
    renderSnippets();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
  }
})();
