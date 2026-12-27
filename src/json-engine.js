// Bracefold JSON engine — 100% client-side, zero dependencies.
// Works as a browser <script> (window.BracefoldEngine) and as a Node ES module.

const IDENT_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function typeOf(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function lineColAt(text, index) {
  let line = 1, col = 1;
  const end = Math.min(index, text.length);
  for (let i = 0; i < end; i++) {
    if (text.charCodeAt(i) === 10) { line++; col = 1; } else col++;
  }
  return { line, col };
}

// ---------- Strict JSON parser with exact line/column errors ----------
function parseJson(text) {
  const src = String(text == null ? "" : text);
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  let depth = 0;
  const MAX_DEPTH = 512;

  function fail(message, at, hint) {
    const pos = Math.max(0, Math.min(at == null ? i : at, src.length));
    const lc = lineColAt(src, pos);
    const err = new Error(message);
    err.jsonError = { message, index: pos, line: lc.line, col: lc.col, hint: hint || "" };
    throw err;
  }
  function ws() {
    while (i < src.length) {
      const c = src.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i++; else break;
    }
  }
  function parseString() {
    const start = i;
    i++;
    let out = "";
    while (true) {
      if (i >= src.length) fail("Unterminated string: missing closing double quote", start, "Close the string with a double quote.");
      const c = src[i];
      const code = src.charCodeAt(i);
      if (c === '"') { i++; return out; }
      if (c === "\\") {
        const e = src[i + 1];
        if (e === undefined) fail("Unterminated escape sequence", i, "Finish the escape or remove the backslash.");
        if (e === '"' || e === "\\" || e === "/") out += e;
        else if (e === "b") out += "\b";
        else if (e === "f") out += "\f";
        else if (e === "n") out += "\n";
        else if (e === "r") out += "\r";
        else if (e === "t") out += "\t";
        else if (e === "u") {
          const hex = src.slice(i + 2, i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("Invalid \\u escape: expected 4 hex digits", i, "Use \\u followed by four hex digits, e.g. \\u00e9.");
          out += String.fromCharCode(parseInt(hex, 16));
          i += 4;
        } else fail("Invalid escape sequence \\" + e, i, "Valid escapes are \\\" \\\\ \\/ \\b \\f \\n \\r \\t \\uXXXX.");
        i += 2;
        continue;
      }
      if (code < 0x20) {
        if (code === 10) fail("Unterminated string: line break inside a string", i, "Strings cannot contain raw line breaks; use \\n.");
        fail("Unescaped control character in string", i, "Escape control characters, e.g. \\t.");
      }
      out += c;
      i++;
    }
  }
  function parseNumber() {
    const start = i;
    if (src[i] === "-") i++;
    if (src[i] === "0") {
      i++;
      if (/[0-9]/.test(src[i] || "")) fail("Leading zeros are not allowed in numbers", i, "Remove the leading zero.");
    } else if (/[1-9]/.test(src[i] || "")) {
      while (/[0-9]/.test(src[i] || "")) i++;
    } else {
      fail("Invalid number", start, "Numbers need at least one digit.");
    }
    if (src[i] === ".") {
      i++;
      if (!/[0-9]/.test(src[i] || "")) fail("Expected digit after decimal point", i, "Add digits after the decimal point.");
      while (/[0-9]/.test(src[i] || "")) i++;
    }
    if (src[i] === "e" || src[i] === "E") {
      i++;
      if (src[i] === "+" || src[i] === "-") i++;
      if (!/[0-9]/.test(src[i] || "")) fail("Expected digit in exponent", i, "Add digits after the exponent.");
      while (/[0-9]/.test(src[i] || "")) i++;
    }
    return Number(src.slice(start, i));
  }
  function parseValue() {
    ws();
    if (i >= src.length) fail("Unexpected end of input: expected a value", i, "Add a value here.");
    const c = src[i];
    if (c === "{") return parseObject();
    if (c === "[") return parseArray();
    if (c === '"') return parseString();
    if (c === "-" || (c >= "0" && c <= "9")) return parseNumber();
    if (src.startsWith("true", i)) { i += 4; return true; }
    if (src.startsWith("false", i)) { i += 5; return false; }
    if (src.startsWith("null", i)) { i += 4; return null; }
    if (c === "'") fail("Single-quoted strings are not valid JSON", i, "Use double quotes, or click Auto-Repair.");
    if (c === "/") fail("Comments are not valid JSON", i, "Remove the comment, or click Auto-Repair.");
    if (c === ",") fail("Unexpected comma", i, "Remove the extra comma.");
    if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      const word = src.slice(i, j);
      if (/^(True|False|TRUE|FALSE|None|NULL|Null|undefined|NaN|Infinity)$/.test(word)) fail("Unknown literal '" + word + "'", i, "JSON literals are lowercase: true, false, null.");
      fail("Unexpected token '" + word + "'", i, "Strings and keys must be in double quotes. Auto-Repair can fix unquoted keys.");
    }
    if (c === "}" || c === "]") fail("Unexpected '" + c + "'", i, "A value is missing here.");
    fail("Unexpected character '" + c + "'", i, "Check for stray characters.");
  }
  function checkDepth() {
    depth++;
    if (depth > MAX_DEPTH) fail("Nesting is too deep (limit " + MAX_DEPTH + ")", i, "Reduce nesting depth.");
  }
  function parseObject() {
    checkDepth();
    i++;
    const obj = {};
    ws();
    if (src[i] === "}") { i++; depth--; return obj; }
    while (true) {
      ws();
      if (i >= src.length) fail("Unexpected end of input: expected '}'", i, "Close the object with }.");
      if (src[i] === "}") fail("Trailing comma is not allowed in JSON", i, "Remove the comma before }, or click Auto-Repair.");
      if (src[i] !== '"') {
        if (src[i] === "'") fail("Single-quoted keys are not valid JSON", i, "Use double quotes, or click Auto-Repair.");
        if (/[A-Za-z0-9_$]/.test(src[i])) fail("Unquoted object key", i, "Wrap the key in double quotes, or click Auto-Repair.");
        fail("Expected a property name in double quotes", i, "Object keys must be double-quoted strings.");
      }
      const key = parseString();
      ws();
      if (src[i] !== ":") fail("Expected ':' after property name", i, "Add a colon between the key and its value.");
      i++;
      const value = parseValue();
      Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
      ws();
      if (src[i] === ",") { i++; continue; }
      if (src[i] === "}") { i++; depth--; return obj; }
      if (i >= src.length) fail("Unexpected end of input: expected '}'", i, "Close the object with }.");
      fail("Expected ',' or '}' after property value", i, "Separate properties with commas.");
    }
  }
  function parseArray() {
    checkDepth();
    i++;
    const arr = [];
    ws();
    if (src[i] === "]") { i++; depth--; return arr; }
    while (true) {
      ws();
      if (src[i] === "]") fail("Trailing comma is not allowed in JSON", i, "Remove the comma before ], or click Auto-Repair.");
      arr.push(parseValue());
      ws();
      if (src[i] === ",") { i++; continue; }
      if (src[i] === "]") { i++; depth--; return arr; }
      if (i >= src.length) fail("Unexpected end of input: expected ']'", i, "Close the array with ].");
      fail("Expected ',' or ']' after array value", i, "Separate array items with commas.");
    }
  }
  try {
    ws();
    if (i >= src.length) {
      const lc = { line: 1, col: 1 };
      return { ok: false, error: { message: "Input is empty", index: 0, line: lc.line, col: lc.col, hint: "Paste or type JSON, or click Load Sample." } };
    }
    const value = parseValue();
    ws();
    if (i < src.length) fail("Unexpected content after the end of the JSON value", i, "Remove the extra text, or wrap multiple values in an array.");
    return { ok: true, value };
  } catch (e) {
    if (e && e.jsonError) return { ok: false, error: e.jsonError };
    throw e;
  }
}

// ---------- Auto-Repair (JSON5/JS-literal style -> strict JSON) ----------
function autoRepair(input) {
  const src = String(input == null ? "" : input);
  const fixes = { comments: 0, singleQuotes: 0, unquotedKeys: 0, trailingCommas: 0, literals: 0, smartQuotes: 0 };
  let out = "";
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = src.length;

  function readDouble(quote) {
    // copy a double-quoted string verbatim
    let s = quote;
    i++;
    while (i < n) {
      const c = src[i];
      if (c === "\\") { s += c + (src[i + 1] === undefined ? "" : src[i + 1]); i += 2; continue; }
      s += c; i++;
      if (c === quote) break;
    }
    return s;
  }
  function escapeForDouble(ch) {
    if (ch === '"') return '\\"';
    if (ch === "\n") return "\\n";
    if (ch === "\r") return "\\r";
    if (ch === "\t") return "\\t";
    return ch;
  }
  function readSingle() {
    i++;
    let s = '"';
    while (i < n) {
      const c = src[i];
      if (c === "\\") {
        const e = src[i + 1];
        if (e === "'") { s += "'"; i += 2; continue; }
        if (e === '"') { s += '\\"'; i += 2; continue; }
        if (e === "\n") { i += 2; continue; }
        s += c + (e === undefined ? "" : e); i += 2; continue;
      }
      if (c === "'") { i++; break; }
      s += escapeForDouble(c); i++;
    }
    return s + '"';
  }
  function skipTrivia() {
    // returns text of whitespace (comments removed) — used for lookahead
    let j = i;
    let kept = "";
    while (j < n) {
      const c = src[j];
      if (c === " " || c === "\t" || c === "\n" || c === "\r") { kept += c; j++; continue; }
      if (c === "/" && src[j + 1] === "/") { j += 2; while (j < n && src[j] !== "\n") j++; continue; }
      if (c === "/" && src[j + 1] === "*") { j += 2; while (j < n && !(src[j] === "*" && src[j + 1] === "/")) j++; j += 2; continue; }
      break;
    }
    return { j, kept };
  }

  while (i < n) {
    const c = src[i];
    if (c === '"') { out += readDouble('"'); continue; }
    if (c === "'") { out += readSingle(); fixes.singleQuotes++; continue; }
    if ((c === "\u201C" || c === "\u201D")) {
      // smart-quoted string
      i++;
      let s = '"';
      while (i < n && src[i] !== "\u201C" && src[i] !== "\u201D") { s += escapeForDouble(src[i]); i++; }
      i++;
      out += s + '"';
      fixes.smartQuotes++;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") { i += 2; while (i < n && src[i] !== "\n") i++; fixes.comments++; continue; }
    if (c === "/" && src[i + 1] === "*") { i += 2; while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++; i += 2; fixes.comments++; out += " "; continue; }
    if (c === ",") {
      const save = i;
      i++;
      const look = skipTrivia();
      if (src[look.j] === "}" || src[look.j] === "]") {
        fixes.trailingCommas++;
        out += look.kept;
        i = look.j;
        continue;
      }
      i = save;
      out += c; i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$\-.]/.test(src[j])) j++;
      const word = src.slice(i, j);
      let k = j;
      while (k < n && /\s/.test(src[k])) k++;
      if (src[k] === ":") {
        out += JSON.stringify(word);
        fixes.unquotedKeys++;
        i = j;
        continue;
      }
      const map = { True: "true", TRUE: "true", False: "false", FALSE: "false", None: "null", NULL: "null", Null: "null", undefined: "null", NaN: "null", Infinity: "null" };
      if (map[word]) { out += map[word]; fixes.literals++; i = j; continue; }
      if (word === "true" || word === "false" || word === "null") { out += word; i = j; continue; }
      // bare word value: quote it
      out += JSON.stringify(word);
      fixes.unquotedKeys++;
      i = j;
      continue;
    }
    if (c === "+") { i++; continue; }
    out += c; i++;
  }
  const total = Object.values(fixes).reduce((a, b) => a + b, 0);
  return { text: out, fixes, total };
}

// ---------- Formatting, minify, sort keys ----------
function sortKeysDeep(v) {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      Object.defineProperty(o, k, { value: sortKeysDeep(v[k]), enumerable: true, writable: true, configurable: true });
    }
    return o;
  }
  return v;
}
function indentValue(indent) {
  if (indent === "tab" || indent === "\t") return "\t";
  const num = Number(indent);
  return Number.isFinite(num) && num >= 0 ? Math.min(8, Math.floor(num)) : 2;
}
function formatJson(value, indent, sort) {
  return JSON.stringify(sort ? sortKeysDeep(value) : value, null, indentValue(indent));
}
function minifyJson(value) {
  return JSON.stringify(value);
}
function byteLength(text) {
  return new TextEncoder().encode(String(text)).length;
}

// ---------- Structure stats & JSONPath ----------
function stats(value) {
  let nodes = 0, keys = 0, maxDepth = 0;
  const types = { object: 0, array: 0, string: 0, number: 0, boolean: 0, null: 0 };
  (function walk(v, d) {
    nodes++;
    if (d > maxDepth) maxDepth = d;
    const t = typeOf(v);
    types[t]++;
    if (t === "object") { const ks = Object.keys(v); keys += ks.length; for (const k of ks) walk(v[k], d + 1); }
    else if (t === "array") { for (const x of v) walk(x, d + 1); }
  })(value, 1);
  return { nodes, keys, maxDepth, types };
}

function childPath(parent, key, isIndex) {
  if (isIndex) return parent + "[" + key + "]";
  if (IDENT_RE.test(key)) return parent + "." + key;
  return parent + "[" + JSON.stringify(key) + "]";
}

function listPaths(value) {
  const out = [];
  (function walk(v, path, depth) {
    out.push({ path, type: typeOf(v), depth });
    if (Array.isArray(v)) v.forEach((x, idx) => walk(x, childPath(path, idx, true), depth + 1));
    else if (v && typeof v === "object") for (const k of Object.keys(v)) walk(v[k], childPath(path, k, false), depth + 1);
  })(value, "$", 0);
  return out;
}

function schemaSummary(value) {
  const s = stats(value);
  let fields = [];
  if (Array.isArray(value)) {
    const merged = new Map();
    for (const item of value) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        for (const k of Object.keys(item)) if (!merged.has(k)) merged.set(k, typeOf(item[k]));
      }
    }
    if (merged.size) fields = [...merged].map(([name, type]) => ({ name, type }));
    else fields = value.slice(0, 12).map((x, idx) => ({ name: "[" + idx + "]", type: typeOf(x) }));
    fields.rootType = "array[" + value.length + "]";
  } else if (value && typeof value === "object") {
    fields = Object.keys(value).map((k) => ({ name: k, type: typeOf(value[k]) + (typeOf(value[k]) === "array" ? "[" + value[k].length + "]" : "") }));
    fields.rootType = "object";
  } else {
    fields = [{ name: "$", type: typeOf(value) }];
    fields.rootType = typeOf(value);
  }
  return { nodes: s.nodes, keys: s.keys, depth: s.maxDepth, types: s.types, fields, rootType: fields.rootType };
}

// ---------- CSV ----------
function csvCell(v, delim) {
  let s;
  if (v === null || v === undefined) s = "";
  else if (typeof v === "object") s = JSON.stringify(v);
  else s = String(v);
  if (s.includes(delim) || s.includes('"') || s.includes("\n") || s.includes("\r") || /^\s|\s$/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function flattenInto(v, prefix, out) {
  if (v && typeof v === "object") {
    const entries = Array.isArray(v) ? v.map((x, idx) => [String(idx), x]) : Object.entries(v);
    if (!entries.length) { if (prefix) out[prefix] = Array.isArray(v) ? "[]" : "{}"; return; }
    for (const [k, x] of entries) flattenInto(x, prefix ? prefix + "." + k : k, out);
    return;
  }
  out[prefix || "value"] = v;
}
function jsonToCsv(value, options) {
  const opts = options || {};
  const delim = opts.delimiter === "tab" ? "\t" : (opts.delimiter || ",");
  const flatten = opts.flatten !== false;
  let rows;
  if (Array.isArray(value)) rows = value;
  else rows = [value];
  const records = rows.map((r) => {
    if (r && typeof r === "object" && !Array.isArray(r)) {
      if (!flatten) { const o = {}; for (const [k, x] of Object.entries(r)) o[k] = x; return o; }
      const o = {}; flattenInto(r, "", o); return o;
    }
    if (Array.isArray(r)) {
      if (!flatten) { const o = {}; r.forEach((x, idx) => { o[String(idx)] = x; }); return o; }
      const o = {}; flattenInto(r, "", o); return o;
    }
    return { value: r };
  });
  const headers = [];
  for (const rec of records) for (const k of Object.keys(rec)) if (!headers.includes(k)) headers.push(k);
  const lines = [headers.map((h) => csvCell(h, delim)).join(delim)];
  for (const rec of records) lines.push(headers.map((h) => csvCell(Object.prototype.hasOwnProperty.call(rec, h) ? rec[h] : "", delim)).join(delim));
  return { csv: lines.join("\r\n"), headers, rows: records };
}

function parseCsv(text, delimiter) {
  const src = String(text == null ? "" : text).replace(/^\uFEFF/, "");
  const delim = delimiter === "tab" ? "\t" : (delimiter || ",");
  const rows = [];
  let row = [], field = "", inQuotes = false, i = 0;
  while (i < src.length) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"' && field === "") { inQuotes = true; i++; continue; }
    if (c === delim) { row.push(field); field = ""; i++; continue; }
    if (c === "\r") { if (src[i + 1] === "\n") i++; row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
    if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
    field += c; i++;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}
function coerce(s) {
  if (s === "") return "";
  const t = s.trim();
  if (t === "true") return true;
  if (t === "false") return false;
  if (t === "null") return null;
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(t)) { const num = Number(t); if (Number.isFinite(num)) return num; }
  return s;
}
function csvToJson(text, options) {
  const opts = options || {};
  const rows = parseCsv(text, opts.delimiter);
  if (!rows.length) return [];
  const headers = rows[0].map((h, idx) => (h.trim() === "" ? "column" + (idx + 1) : h.trim()));
  const body = rows.slice(1);
  const objs = body.map((r) => {
    const o = {};
    headers.forEach((h, idx) => {
      const raw = idx < r.length ? r[idx] : "";
      Object.defineProperty(o, h, { value: opts.autoParse ? coerce(raw) : raw, enumerable: true, writable: true, configurable: true });
    });
    return o;
  });
  if (opts.keyed) {
    const map = {};
    objs.forEach((o, idx) => {
      const key = String(o[headers[0]] ?? idx);
      Object.defineProperty(map, key, { value: o, enumerable: true, writable: true, configurable: true });
    });
    return map;
  }
  return objs;
}

// ---------- YAML ----------
const YAML_RESERVED = /^(true|false|null|yes|no|on|off|y|n|~|True|False|TRUE|FALSE|Null|NULL|Yes|No|YES|NO|On|Off|ON|OFF)$/;
function yamlScalar(v) {
  if (v === null) return "null";
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  const s = String(v);
  const needsQuote = s === "" || YAML_RESERVED.test(s) || /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) || /^0x[0-9a-f]+$/i.test(s)
    || /^[\s]|[\s]$/.test(s) || /[:#\[\]{}&*!|>'"%@\x60,]/.test(s) || /^[-?](\s|$)/.test(s) || /[\n\r\t]/.test(s) || /^---$|^\.\.\.$/.test(s);
  return needsQuote ? JSON.stringify(s) : s;
}
function yamlKey(k) {
  return yamlScalar(String(k)) === String(k) && !String(k).includes(":") ? String(k) : JSON.stringify(String(k));
}
function jsonToYaml(value, indentSize) {
  const step = indentSize || 2;
  const lines = [];
  function emit(v, level, prefix) {
    const pad = " ".repeat(level * step);
    const t = typeOf(v);
    if (t === "object" || t === "array") {
      const entries = t === "array" ? v.map((x, idx) => [idx, x]) : Object.entries(v);
      if (!entries.length) { lines.push(pad + prefix + (prefix ? " " : "") + (t === "array" ? "[]" : "{}")); return; }
      if (prefix) lines.push(pad + prefix);
      const childLevel = prefix ? level + 1 : level;
      const cpad = " ".repeat(childLevel * step);
      for (const [k, x] of entries) {
        const head = t === "array" ? "-" : yamlKey(k) + ":";
        const xt = typeOf(x);
        if ((xt === "object" || xt === "array") && Object.keys(x).length) {
          lines.push(cpad + head);
          emit(x, childLevel + 1, "");
        } else if (xt === "object" || xt === "array") {
          lines.push(cpad + head + " " + (xt === "array" ? "[]" : "{}"));
        } else {
          lines.push(cpad + head + " " + yamlScalar(x));
        }
      }
      return;
    }
    lines.push(pad + prefix + (prefix ? " " : "") + yamlScalar(v));
  }
  emit(value, 0, "");
  return lines.join("\n") + "\n";
}

function parseYamlScalar(raw) {
  const s = raw.trim();
  if (s === "" || s === "~" || s === "null" || s === "Null" || s === "NULL") return null;
  if (s === "true" || s === "True" || s === "TRUE") return true;
  if (s === "false" || s === "False" || s === "FALSE") return false;
  if (s[0] === '"') { try { return JSON.parse(s); } catch { return s.slice(1, -1); } }
  if (s[0] === "'") return s.slice(1, -1).replace(/''/g, "'");
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  if (s === "[]") return [];
  if (s === "{}") return {};
  if (s[0] === "[" || s[0] === "{") { const f = parseFlow(s); if (f.ok) return f.value; }
  return s;
}
// minimal flow parser for [a, b] and {a: b}
function parseFlow(s) {
  let p = 0;
  function ws() { while (p < s.length && /\s/.test(s[p])) p++; }
  function scalarUntil(stops) {
    ws();
    if (s[p] === '"' || s[p] === "'") {
      const q = s[p]; let j = p + 1; let buf = s[p];
      while (j < s.length) { buf += s[j]; if (s[j] === "\\" && q === '"') { buf += s[j + 1] || ""; j += 2; continue; } if (s[j] === q) { j++; break; } j++; }
      p = j; return parseYamlScalar(buf);
    }
    let j = p;
    while (j < s.length && !stops.includes(s[j])) j++;
    const raw = s.slice(p, j); p = j;
    return parseYamlScalar(raw);
  }
  function node() {
    ws();
    if (s[p] === "[") {
      p++; const arr = []; ws();
      if (s[p] === "]") { p++; return arr; }
      while (p < s.length) { arr.push(node()); ws(); if (s[p] === ",") { p++; ws(); if (s[p] === "]") { p++; return arr; } continue; } if (s[p] === "]") { p++; return arr; } throw new Error("flow"); }
      throw new Error("flow");
    }
    if (s[p] === "{") {
      p++; const o = {}; ws();
      if (s[p] === "}") { p++; return o; }
      while (p < s.length) {
        const k = scalarUntil([":", ",", "}"]); ws();
        let v = null;
        if (s[p] === ":") { p++; v = node(); }
        Object.defineProperty(o, String(k), { value: v, enumerable: true, writable: true, configurable: true });
        ws(); if (s[p] === ",") { p++; ws(); if (s[p] === "}") { p++; return o; } continue; } if (s[p] === "}") { p++; return o; } throw new Error("flow");
      }
      throw new Error("flow");
    }
    return scalarUntil([",", "]", "}"]);
  }
  try { const v = node(); return { ok: true, value: v }; } catch { return { ok: false }; }
}

function splitYamlKey(content) {
  // find ": " or trailing ":" outside quotes
  let q = null;
  for (let j = 0; j < content.length; j++) {
    const c = content[j];
    if (q) { if (c === "\\" && q === '"') j++; else if (c === q) q = null; continue; }
    if ((c === '"' || c === "'") && j === 0) { q = c; continue; }
    if (c === ":" && (j + 1 === content.length || content[j + 1] === " ")) {
      return { key: content.slice(0, j), rest: content.slice(j + 1) };
    }
  }
  return null;
}
function stripYamlComment(line) {
  let q = null;
  for (let j = 0; j < line.length; j++) {
    const c = line[j];
    if (q) { if (c === "\\" && q === '"') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === "#" && (j === 0 || /\s/.test(line[j - 1]))) return line.slice(0, j);
  }
  return line;
}
function yamlToJson(text) {
  const rawLines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
  const lines = [];
  rawLines.forEach((raw, idx) => {
    if (/^\s*(---|\.\.\.)\s*$/.test(raw)) return;
    const stripped = stripYamlComment(raw).replace(/\s+$/, "");
    if (!stripped.trim()) return;
    const indent = stripped.match(/^ */)[0].length;
    lines.push({ indent, text: stripped.trim(), line: idx + 1 });
  });
  if (!lines.length) return { ok: false, error: { message: "Input is empty", line: 1, col: 1 } };
  let pos = 0;
  function parseBlock(indent) {
    const first = lines[pos];
    if (first.text === "-" || first.text.startsWith("- ")) return parseSeq(indent);
    if (splitYamlKey(first.text)) return parseMap(indent);
    pos++;
    return parseYamlScalar(first.text);
  }
  function parseSeq(indent) {
    const arr = [];
    while (pos < lines.length && lines[pos].indent === indent && (lines[pos].text === "-" || lines[pos].text.startsWith("- "))) {
      const ln = lines[pos];
      const rest = ln.text.slice(1).trim();
      pos++;
      if (rest === "") {
        if (pos < lines.length && lines[pos].indent > indent) arr.push(parseBlock(lines[pos].indent));
        else arr.push(null);
        continue;
      }
      const kv = splitYamlKey(rest);
      if (kv) {
        // inline first key of a mapping item: rewrite as a virtual map line
        const itemIndent = indent + (ln.text.length - ln.text.slice(1).trimStart().length);
        lines.splice(pos, 0, { indent: itemIndent, text: rest, line: ln.line });
        arr.push(parseMap(itemIndent));
        continue;
      }
      if ((rest === "-" || rest.startsWith("- ")) ) {
        const itemIndent = indent + (ln.text.length - ln.text.slice(1).trimStart().length);
        lines.splice(pos, 0, { indent: itemIndent, text: rest, line: ln.line });
        arr.push(parseSeq(itemIndent));
        continue;
      }
      arr.push(parseYamlScalar(rest));
    }
    return arr;
  }
  function parseMap(indent) {
    const o = {};
    while (pos < lines.length && lines[pos].indent === indent) {
      const ln = lines[pos];
      if (ln.text === "-" || ln.text.startsWith("- ")) break;
      const kv = splitYamlKey(ln.text);
      if (!kv) { pos++; continue; }
      pos++;
      const keyRaw = kv.key.trim();
      const key = String((keyRaw[0] === '"' || keyRaw[0] === "'") ? parseYamlScalar(keyRaw) : keyRaw);
      const rest = kv.rest.trim();
      let v;
      if (rest === "" || rest === "|" || rest === ">" || /^[|>][-+]?$/.test(rest)) {
        if (/^[|>]/.test(rest)) {
          const buf = [];
          let blockIndent = null;
          while (pos < lines.length && lines[pos].indent > indent) { buf.push(lines[pos]); pos++; }
          // block scalars lose comment stripping; acceptable for conversion
          v = buf.map((b) => b.text).join(rest[0] === ">" ? " " : "\n");
          void blockIndent;
        } else if (pos < lines.length && (lines[pos].indent > indent || (lines[pos].indent === indent && (lines[pos].text === "-" || lines[pos].text.startsWith("- "))))) {
          v = parseBlock(lines[pos].indent);
        } else v = null;
      } else v = parseYamlScalar(rest);
      Object.defineProperty(o, key, { value: v, enumerable: true, writable: true, configurable: true });
    }
    return o;
  }
  try {
    const value = parseBlock(lines[0].indent);
    return { ok: true, value };
  } catch (e) {
    return { ok: false, error: { message: "Could not parse YAML: " + e.message, line: 1, col: 1 } };
  }
}

// ---------- TypeScript ----------
function pascalCase(name) {
  const parts = String(name).split(/[^A-Za-z0-9]+/).filter(Boolean);
  let s = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  if (!s) s = "Root";
  if (/^[0-9]/.test(s)) s = "_" + s;
  return s;
}
function singular(name) {
  if (/ies$/i.test(name) && name.length > 3) return name.slice(0, -3) + "y";
  if (/(s|x|z|ch|sh)es$/i.test(name)) return name.slice(0, -2);
  if (/s$/i.test(name) && !/ss$/i.test(name) && name.length > 1) return name.slice(0, -1);
  return name + "Item";
}
function tsKey(k) {
  return IDENT_RE.test(k) ? k : JSON.stringify(k);
}
function jsonToTypeScript(value, options) {
  const opts = options || {};
  const rootName = pascalCase(opts.rootName || "Root");
  const merge = opts.merge !== false;
  const useType = opts.kind === "type";
  const decls = [];
  const used = new Set();
  function uniqueName(base) {
    let name = pascalCase(base);
    let k = 2;
    while (used.has(name)) name = pascalCase(base) + k++;
    used.add(name);
    return name;
  }
  function prim(v) {
    const t = typeOf(v);
    return t === "null" ? "null" : t;
  }
  function inferArray(arr, name) {
    if (!arr.length) return "unknown[]";
    const objs = arr.filter((x) => x && typeof x === "object" && !Array.isArray(x));
    if (merge && objs.length === arr.length) {
      return objectType(objs, singular(name)) + "[]";
    }
    const parts = [];
    for (const x of arr) {
      const t = infer(x, singular(name));
      if (!parts.includes(t)) parts.push(t);
    }
    const inner = parts.length === 1 ? parts[0] : "(" + parts.join(" | ") + ")";
    return /[ |]/.test(inner) && parts.length > 1 ? "(" + parts.join(" | ") + ")[]" : inner + "[]";
  }
  function objectType(objs, name) {
    const keys = [];
    const counts = new Map();
    const vals = new Map();
    for (const o of objs) {
      for (const k of Object.keys(o)) {
        if (!counts.has(k)) { counts.set(k, 0); vals.set(k, []); keys.push(k); }
        counts.set(k, counts.get(k) + 1);
        vals.get(k).push(o[k]);
      }
    }
    const iface = uniqueName(name);
    const lines = [];
    for (const k of keys) {
      const list = vals.get(k);
      const optional = merge && counts.get(k) < objs.length;
      let t;
      const objList = list.filter((x) => x && typeof x === "object" && !Array.isArray(x));
      const arrList = list.filter((x) => Array.isArray(x));
      if (merge && objList.length === list.length) t = objectType(objList, k);
      else if (merge && arrList.length === list.length) {
        const flat = arrList.flat();
        const flatObjs = flat.filter((x) => x && typeof x === "object" && !Array.isArray(x));
        if (flat.length && flatObjs.length === flat.length) t = objectType(flatObjs, singular(k)) + "[]";
        else t = inferArray(flat, k);
      } else {
        const parts = [];
        for (const x of list) { const it = infer(x, k); if (!parts.includes(it)) parts.push(it); }
        t = parts.join(" | ");
      }
      lines.push("  " + tsKey(k) + (optional ? "?" : "") + ": " + t + ";");
    }
    const body = lines.length ? "{\n" + lines.join("\n") + "\n}" : "Record<string, never>";
    decls.push({ name: iface, body });
    return iface;
  }
  function infer(v, name) {
    const t = typeOf(v);
    if (t === "object") return objectType([v], name);
    if (t === "array") return inferArray(v, name);
    return prim(v);
  }
  let rootType;
  const t = typeOf(value);
  if (t === "object") rootType = objectType([value], rootName);
  else if (t === "array") {
    const objs = value.filter((x) => x && typeof x === "object" && !Array.isArray(x));
    if (merge && value.length && objs.length === value.length) rootType = objectType(objs, singular(rootName)) + "[]";
    else rootType = inferArray(value, rootName);
  } else rootType = prim(value);
  // emit in dependency order: root first
  const rootDecl = decls.find((d) => d.name === rootType.replace(/\[\]$/, ""));
  const ordered = rootDecl ? [rootDecl, ...decls.filter((d) => d !== rootDecl)] : decls;
  const out = ordered.map((d) => useType ? "export type " + d.name + " = " + d.body + ";" : "export interface " + d.name + " " + d.body).join("\n\n");
  if (!ordered.length) return "export type " + rootName + " = " + rootType + ";";
  if (rootType.endsWith("[]") || !rootDecl) return out + "\n\nexport type " + rootName + " = " + rootType + ";";
  return out;
}

// ---------- Structural diff ----------
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeOf(a) !== typeOf(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, idx) => deepEqual(x, b[idx]));
  if (a && typeof a === "object") {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}
function diffJson(a, b, options) {
  const opts = options || {};
  const orderSensitive = opts.keyOrderIndependent === false;
  const changes = [];
  function rec(x, y, path) {
    const tx = typeOf(x), ty = typeOf(y);
    if (tx !== ty) { changes.push({ kind: "changed", path, before: x, after: y }); return; }
    if (tx === "object") {
      const kx = Object.keys(x), ky = Object.keys(y);
      for (const k of kx) {
        const p = childPath(path, k, false);
        if (!Object.prototype.hasOwnProperty.call(y, k)) changes.push({ kind: "removed", path: p, before: x[k] });
        else rec(x[k], y[k], p);
      }
      for (const k of ky) if (!Object.prototype.hasOwnProperty.call(x, k)) changes.push({ kind: "added", path: childPath(path, k, false), after: y[k] });
      if (orderSensitive) {
        const commonX = kx.filter((k) => ky.includes(k));
        const commonY = ky.filter((k) => kx.includes(k));
        if (commonX.join("\u0000") !== commonY.join("\u0000")) changes.push({ kind: "changed", path, note: "key order differs", before: commonX, after: commonY });
      }
      return;
    }
    if (tx === "array") {
      const len = Math.max(x.length, y.length);
      for (let idx = 0; idx < len; idx++) {
        const p = childPath(path, idx, true);
        if (idx >= y.length) changes.push({ kind: "removed", path: p, before: x[idx] });
        else if (idx >= x.length) changes.push({ kind: "added", path: p, after: y[idx] });
        else rec(x[idx], y[idx], p);
      }
      return;
    }
    if (x !== y) changes.push({ kind: "changed", path, before: x, after: y });
  }
  rec(a, b, "$");
  return {
    changes,
    added: changes.filter((c) => c.kind === "added").length,
    removed: changes.filter((c) => c.kind === "removed").length,
    changed: changes.filter((c) => c.kind === "changed").length,
    identical: changes.length === 0,
  };
}

// ---------- Escape / unescape ----------
function escapeJsonString(text) {
  return JSON.stringify(String(text == null ? "" : text));
}
function unescapeJsonString(text) {
  const s = String(text == null ? "" : text).trim();
  const candidate = s.startsWith('"') && s.endsWith('"') && s.length >= 2 ? s : '"' + s.replace(/"/g, '\\"') + '"';
  try { return { ok: true, text: JSON.parse(candidate) }; } catch (e) {
    try { return { ok: true, text: JSON.parse('"' + s.replace(/\\(?!["\\/bfnrtu])/g, "\\\\") + '"') }; } catch {
      return { ok: false, error: "Could not unescape: invalid escape sequence." };
    }
  }
}

// ---------- #s= config hash (settings only, never payloads) ----------
const SHARE_MODES = ["format", "validate", "tree", "csv", "yaml", "ts", "diff", "minify", "escape"];
function toB64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64Url(s) {
  if (!/^[A-Za-z0-9\-_]+$/.test(s)) throw new Error("bad alphabet");
  let b = s.replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const bin = atob(b);
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
function encodeShare(cfg) {
  const c = cfg || {};
  const o = {
    m: SHARE_MODES.includes(c.mode) ? c.mode : "format",
    i: ["2", "4", "tab"].includes(String(c.indent)) ? String(c.indent) : "2",
    s: c.sort ? 1 : 0,
    d: [",", ";", "tab"].includes(c.delimiter) ? c.delimiter : ",",
    y: c.direction === "yaml-json" ? "yj" : "jy",
    v: c.view === "tree" ? "t" : "f",
  };
  return toB64Url(JSON.stringify(o));
}
function decodeShare(hash) {
  try {
    let h = String(hash || "");
    if (h.startsWith("#")) h = h.slice(1);
    if (!h.startsWith("s=")) return { ok: false, reason: "no-share" };
    const raw = h.slice(2);
    if (!raw) return { ok: false, reason: "damaged" };
    const obj = JSON.parse(fromB64Url(raw));
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, reason: "damaged" };
    if (!SHARE_MODES.includes(obj.m)) return { ok: false, reason: "damaged" };
    return {
      ok: true,
      config: {
        mode: obj.m,
        indent: ["2", "4", "tab"].includes(String(obj.i)) ? String(obj.i) : "2",
        sort: obj.s === 1,
        delimiter: [",", ";", "tab"].includes(obj.d) ? obj.d : ",",
        direction: obj.y === "yj" ? "yaml-json" : "json-yaml",
        view: obj.v === "t" ? "tree" : "formatted",
      },
    };
  } catch {
    return { ok: false, reason: "damaged" };
  }
}

const BracefoldEngine = {
  parseJson, autoRepair, sortKeysDeep, formatJson, minifyJson, byteLength, stats, childPath, listPaths,
  schemaSummary, jsonToCsv, parseCsv, csvToJson, jsonToYaml, yamlToJson, jsonToTypeScript, diffJson, deepEqual,
  escapeJsonString, unescapeJsonString, encodeShare, decodeShare, lineColAt, typeOf,
};

if (typeof window !== "undefined") window.BracefoldEngine = BracefoldEngine;
export {
  parseJson, autoRepair, sortKeysDeep, formatJson, minifyJson, byteLength, stats, childPath, listPaths,
  schemaSummary, jsonToCsv, parseCsv, csvToJson, jsonToYaml, yamlToJson, jsonToTypeScript, diffJson, deepEqual,
  escapeJsonString, unescapeJsonString, encodeShare, decodeShare, lineColAt, typeOf,
};
export default BracefoldEngine;
