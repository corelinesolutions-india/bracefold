import assert from "node:assert/strict";
import {
  parseJson, autoRepair, formatJson, minifyJson, sortKeysDeep, listPaths, childPath,
  jsonToCsv, csvToJson, jsonToYaml, yamlToJson, jsonToTypeScript, diffJson,
  encodeShare, decodeShare, escapeJsonString, unescapeJsonString, schemaSummary,
} from "../src/json-engine.js";

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("PASS", name); }

test("validator pinpoints line/col for trailing comma, missing comma, single quotes", () => {
  const a = parseJson('{\n  "a": 1,\n  "b": [1, 2,]\n}');
  assert.equal(a.ok, false);
  assert.equal(a.error.line, 3);
  assert.equal(a.error.col, 14);
  assert.match(a.error.message, /Trailing comma/);
  const b = parseJson('{\n  "a": 1\n  "b": 2\n}');
  assert.equal(b.ok, false);
  assert.equal(b.error.line, 3);
  assert.equal(b.error.col, 3);
  const c = parseJson('{\n  "a": \'x\'\n}');
  assert.equal(c.error.line, 2);
  assert.equal(c.error.col, 8);
  assert.match(c.error.message, /Single-quoted/);
  const d = parseJson('{\n  name: 1\n}');
  assert.equal(d.error.line, 2); assert.equal(d.error.col, 3);
  assert.equal(parseJson('{"a":1}').ok, true);
  assert.equal(parseJson('[1, {"b": [true, false, null, -1.5e3]}]').ok, true);
  assert.equal(parseJson('{"a":01}').ok, false);
  assert.equal(parseJson('{"a":"\\q"}').ok, false);
  assert.equal(parseJson('{"a":1} x').ok, false);
  assert.deepEqual(parseJson('{"__proto__": {"x": 1}}').value["__proto__"], { x: 1 });
});

test("auto-repair fixes trailing commas, single quotes, unquoted keys, comments, preserves URLs", () => {
  const src = "{\n  // header comment\n  name: 'Bracefold',\n  docs: \"https://example.com/a//b?x=1\", /* block */\n  note: 'it\\'s, fine',\n  list: [1, 2, 3,],\n  nested: {a: {b: 'https://x.y//z',},},\n}";
  const r = autoRepair(src);
  const p = parseJson(r.text);
  assert.equal(p.ok, true, r.text);
  assert.equal(p.value.docs, "https://example.com/a//b?x=1");
  assert.equal(p.value.name, "Bracefold");
  assert.equal(p.value.note, "it's, fine");
  assert.deepEqual(p.value.list, [1, 2, 3]);
  assert.equal(p.value.nested.a.b, "https://x.y//z");
  assert.ok(r.fixes.comments >= 2);
  assert.ok(r.fixes.trailingCommas >= 3);
  assert.ok(r.fixes.singleQuotes >= 3);
  assert.ok(r.fixes.unquotedKeys >= 3);
  const keep = autoRepair('{"s": "a,}", "t": ",]"}');
  assert.equal(keep.text, '{"s": "a,}", "t": ",]"}');
});

test("JSONPath dot and bracket notation, format/minify/sort keys", () => {
  const v = { a: { b: [{ c: 1 }] }, "odd key": { "x.y": 2 }, "quote\"k": 1 };
  const paths = listPaths(v).map((p) => p.path);
  assert.ok(paths.includes("$.a.b[0].c"));
  assert.ok(paths.includes('$["odd key"]["x.y"]'));
  assert.ok(paths.includes('$["quote\\"k"]'));
  assert.equal(childPath("$", 0, true), "$[0]");
  assert.equal(formatJson({ b: 1 }, "2", false), '{\n  "b": 1\n}');
  assert.equal(formatJson({ b: 1 }, "4", false), '{\n    "b": 1\n}');
  assert.equal(formatJson({ b: 1 }, "tab", false), '{\n\t"b": 1\n}');
  assert.equal(minifyJson({ a: [1, 2], b: "x y" }), '{"a":[1,2],"b":"x y"}');
  assert.equal(JSON.stringify(sortKeysDeep({ b: 1, a: { d: 1, c: [{ z: 1, y: 2 }] } })), '{"a":{"c":[{"y":2,"z":1}],"d":1},"b":1}');
});

test("JSON <-> CSV with nested flattening and quoting", () => {
  const r = jsonToCsv([{ id: 1, user: { name: "A, B", tags: ["x", "y"] }, note: 'say "hi"' }, { id: 2, user: { name: "C" } }]);
  assert.equal(r.csv.split("\r\n")[0], "id,user.name,user.tags.0,user.tags.1,note");
  assert.ok(r.csv.includes('"A, B"'));
  assert.ok(r.csv.includes('"say ""hi"""'));
  const semi = jsonToCsv([{ a: "x;y" }], { delimiter: ";" });
  assert.equal(semi.csv, 'a\r\n"x;y"');
  const back = csvToJson('id,name,total,paid\r\n1,"Rao, Asha",12.5,true\r\n2,"Quote ""q""",3,false', { autoParse: true });
  assert.deepEqual(back, [{ id: 1, name: "Rao, Asha", total: 12.5, paid: true }, { id: 2, name: 'Quote "q"', total: 3, paid: false }]);
  const strings = csvToJson("id,n\n1,2", { autoParse: false });
  assert.deepEqual(strings, [{ id: "1", n: "2" }]);
  const keyed = csvToJson("id,n\na,1\nb,2", { autoParse: true, keyed: true });
  assert.deepEqual(keyed, { a: { id: "a", n: 1 }, b: { id: "b", n: 2 } });
  const multi = csvToJson('a,b\n"line1\nline2",2');
  assert.equal(multi[0].a, "line1\nline2");
});

test("JSON <-> YAML round trip", () => {
  const v = { name: "orders", version: 3, active: true, owner: null, regions: ["ap-south-1", "eu-west-1"], limits: { burst: 50, "rate per minute": 600 }, items: [{ id: 1, tags: ["a", "b"] }, { id: 2 }], tricky: "true", num: "42", url: "https://example.com" };
  const y = jsonToYaml(v);
  const back = yamlToJson(y);
  assert.equal(back.ok, true);
  assert.deepEqual(back.value, v);
  const parsed = yamlToJson("# comment\nname: test\nitems:\n  - id: 1\n    tags: [a, b]\n  - id: 2\nnested:\n  deep:\n    x: true\nlist:\n  - 1\n  - two\n");
  assert.deepEqual(parsed.value, { name: "test", items: [{ id: 1, tags: ["a", "b"] }, { id: 2 }], nested: { deep: { x: true } }, list: [1, "two"] });
});

test("JSON -> TypeScript interfaces with optional merge", () => {
  const ts = jsonToTypeScript({ id: 1, user: { name: "a" }, items: [{ a: 1 }, { a: 2, b: "x" }] }, { rootName: "Root" });
  assert.match(ts, /export interface Root \{/);
  assert.match(ts, /user: User;/);
  assert.match(ts, /items: Item\[\];/);
  assert.match(ts, /b\?: string;/);
  const ty = jsonToTypeScript({ a: 1 }, { rootName: "Cfg", kind: "type" });
  assert.match(ty, /export type Cfg = \{/);
  const arr = jsonToTypeScript([{ a: 1 }], { rootName: "Rows" });
  assert.match(arr, /export type Rows = \w+\[\];/);
});

test("structural diff: added/removed/changed and key-order independence", () => {
  const d = diffJson({ a: 1, b: 2, c: { d: 1 }, arr: [1, 2] }, { b: 2, a: 3, c: {}, e: 5, arr: [1, 2, 3] });
  const kinds = Object.fromEntries(d.changes.map((c) => [c.path, c.kind]));
  assert.equal(kinds["$.a"], "changed");
  assert.equal(kinds["$.c.d"], "removed");
  assert.equal(kinds["$.e"], "added");
  assert.equal(kinds["$.arr[2]"], "added");
  assert.equal(d.added, 2); assert.equal(d.removed, 1); assert.equal(d.changed, 1);
  assert.equal(diffJson({ a: 1, b: 2 }, { b: 2, a: 1 }).identical, true);
  assert.equal(diffJson({ a: 1, b: 2 }, { b: 2, a: 1 }, { keyOrderIndependent: false }).identical, false);
  assert.equal(diffJson([1, { x: 1 }], [{ x: 1 }, 1]).identical, false);
});

test("#s= config hash encode/decode and damaged fallback", () => {
  const h = encodeShare({ mode: "tree", indent: "4", sort: true, delimiter: ";", view: "tree" });
  assert.match(h, /^[A-Za-z0-9\-_]+$/);
  const d = decodeShare("#s=" + h);
  assert.equal(d.ok, true);
  assert.equal(d.config.mode, "tree");
  assert.equal(d.config.indent, "4");
  assert.equal(d.config.sort, true);
  assert.equal(d.config.delimiter, ";");
  assert.equal(d.config.view, "tree");
  assert.equal(decodeShare("#s=!!!broken").ok, false);
  assert.equal(decodeShare("#s=").ok, false);
  assert.equal(decodeShare("#s=eyJtIjoiZXZpbCJ9").ok, false);
  assert.equal(decodeShare("#other").ok, false);
  const decoded = JSON.parse(Buffer.from(h, "base64url").toString());
  assert.deepEqual(Object.keys(decoded).sort(), ["d", "i", "m", "s", "v", "y"]);
});

test("escape/unescape and privacy-safe schema summary", () => {
  const e = escapeJsonString('a "b"\nc');
  assert.equal(e, '"a \\"b\\"\\nc"');
  assert.equal(unescapeJsonString(e).text, 'a "b"\nc');
  const s = schemaSummary({ secret: "TOPSECRETVALUE", n: 42, list: [{ a: 1 }] });
  const json = JSON.stringify(s);
  assert.ok(!json.includes("TOPSECRETVALUE"));
  assert.ok(!json.includes("42"));
  assert.deepEqual(s.fields.map((f) => f.type), ["string", "number", "array[1]"]);
});

console.log("ALL " + passed + " UNIT TESTS PASSED");
