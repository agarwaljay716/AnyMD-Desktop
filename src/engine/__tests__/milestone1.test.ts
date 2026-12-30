// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ConversionError } from "../errors";
import { conv, enc, zipOf } from "./fixtures";

const fails = async (p: Promise<unknown>, code?: string) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(ConversionError);
  if (code) expect((e as ConversionError).code).toBe(code);
  return e as ConversionError;
};

describe("TXT", () => {
  it("keeps plain text and Unicode (Hindi, emoji)", async () => {
    const r = await conv("notes.txt", "नमस्ते दुनिया\nHello 🌍 – “quotes”\n");
    expect(r.markdown).toContain("नमस्ते दुनिया");
    expect(r.markdown).toContain("🌍");
  });
  it("rejects empty and whitespace-only files", async () => {
    await fails(conv("a.txt", ""), "empty");
    await fails(conv("a.txt", "   \n  \n"), "empty");
  });
  it("decodes UTF-16 with BOM", async () => {
    const bytes = new Uint8Array([0xff, 0xfe, ...Array.from("Hi ☃").flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
    expect((await conv("u.txt", bytes)).markdown).toContain("Hi ☃");
  });
  it("falls back to Windows-1252 and tells the user", async () => {
    const r = await conv("l.txt", new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x20, 0x80]));
    expect(r.markdown).toContain("café €");
    expect(r.notes.join(" ")).toMatch(/Windows-1252/);
  });
  it("rejects binary content with a text extension", async () => {
    await fails(conv("x.txt", new Uint8Array([1, 2, 3, 0, 0, 9, 200, 0, 5])), "mismatch");
  });
});

describe("source code", () => {
  it("fences code and preserves indentation and # comments", async () => {
    const code = "def f():\n    # comment\n    # comment\n    return 1\n";
    const r = await conv("a.py", code);
    expect(r.markdown).toContain("```python\ndef f():\n    # comment\n    # comment\n    return 1\n```");
  });
  it("uses a longer fence when the code contains backticks", async () => {
    const r = await conv("a.js", "const s = `x`;\n```\nbad\n```\n");
    expect(r.markdown).toContain("````javascript");
  });
  it("maps languages", async () => {
    expect((await conv("a.ts", "let a: number = 1")).markdown).toContain("```typescript");
    expect((await conv("a.rs", "fn main() {}")).markdown).toContain("```rust");
    expect((await conv("a.sh", "echo hi")).markdown).toContain("```bash");
    expect((await conv("a.yml", "a: 1")).markdown).toContain("```yaml");
  });
  it("never executes script content", async () => {
    (globalThis as Record<string, unknown>).__pwned = false;
    await conv("a.js", "globalThis.__pwned = true");
    expect((globalThis as Record<string, unknown>).__pwned).toBe(false);
  });
  it("rejects a PDF/ZIP renamed to .py", async () => {
    await fails(conv("a.py", enc("%PDF-1.4 binary")), "mismatch");
    await fails(conv("a.js", new Uint8Array([0x50, 0x4b, 3, 4, 1, 1])), "mismatch");
  });
});

describe("JSON / JSONL / XML", () => {
  it("keeps JSON exactly, including big numbers", async () => {
    const src = '{"id": 12345678901234567890, "nested": {"a": [1,2,3]}}';
    const r = await conv("d.json", src);
    expect(r.markdown).toContain(src);
    expect(r.markdown).toContain("```json");
  });
  it("warns about invalid JSON but keeps content", async () => {
    const r = await conv("d.json", '{"a": ');
    expect(r.markdown).toContain('{"a":');
    expect(r.notes.join(" ")).toMatch(/not valid/);
  });
  it("handles JSONL and reports bad lines", async () => {
    const r = await conv("d.jsonl", '{"a":1}\n{"b":2}\nnot json\n');
    expect(r.markdown).toContain("not json");
    expect(r.notes.join(" ")).toMatch(/1 line/);
  });
  it("keeps XML", async () => {
    const r = await conv("d.xml", '<?xml version="1.0"?><a><b x="1">é</b></a>');
    expect(r.markdown).toContain("```xml");
    expect(r.markdown).toContain('<b x="1">é</b>');
    expect(r.notes).toHaveLength(0);
    expect((await conv("bad.xml", "<a><b></a>")).notes.join(" ")).toMatch(/not well-formed/);
  });
});

describe("CSV / TSV", () => {
  it("builds a table with quoted fields, commas, quotes and newlines", async () => {
    const r = await conv("d.csv", 'name,note\n"Smith, J","said ""hi"""\n"multi\nline",ok\n');
    expect(r.markdown).toContain("| name | note |");
    expect(r.markdown).toContain('| Smith, J | said "hi" |');
    expect(r.markdown).toContain("| multi<br>line | ok |");
  });
  it("escapes pipes and handles CRLF and BOM", async () => {
    const r = await conv("d.csv", "\uFEFFa,b\r\nx|y,2\r\n");
    expect(r.markdown).toContain("| a | b |");
    expect(r.markdown).toContain("x\\|y");
  });
  it("handles TSV and Unicode", async () => {
    const r = await conv("d.tsv", "नाम\tशहर\nराम\tदिल्ली\n");
    expect(r.markdown).toContain("| नाम | शहर |");
    expect(r.markdown).toContain("| राम | दिल्ली |");
  });
  it("pads ragged rows and notes it", async () => {
    const r = await conv("d.csv", "a,b,c\n1,2\n");
    expect(r.markdown).toContain("| 1 | 2 |  |");
    expect(r.notes.join(" ")).toMatch(/different number of columns/);
  });
  it("previews large files and converts everything on request", async () => {
    const rows = ["id,v"];
    for (let i = 0; i < 5000; i++) rows.push(`${i},${i * 2}`);
    const text = rows.join("\n");
    const preview = await conv("big.csv", text);
    expect(preview.truncated).toBe(true);
    expect(preview.markdown.split("\n").filter((l) => l.startsWith("| ")).length).toBe(1002); // header + separator + 1000 rows
    const full = await conv("big.csv", text, { fullTables: true });
    expect(full.truncated).toBeFalsy();
    expect(full.markdown).toContain("| 4999 | 9998 |");
  });
});

describe("HTML", () => {
  it("converts structure and removes active content", async () => {
    const html = `<html><head><title>T</title><script>alert(1)</script></head><body><h1>Head</h1><p>Hi <a href="https://x.dev/a b">link</a> <a href="javascript:alert(1)">bad</a></p><ul><li>one</li><li>two</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><pre><code>x = 1</code></pre><img src="javascript:alert(1)" alt="evil"><script>bad()</script></body></html>`;
    const r = await conv("p.html", html);
    expect(r.markdown).toContain("# Head");
    expect(r.markdown).toContain("[link](https://x.dev/a%20b)");
    expect(r.markdown).not.toContain("javascript:");
    expect(r.markdown).not.toContain("alert");
    expect(r.markdown).not.toContain("bad()");
    expect(r.markdown).toContain("-   one");
    expect(r.markdown).toContain("| A | B |");
    expect(r.markdown).toContain("| 1 | 2 |");
    expect(r.markdown).toContain("x = 1");
  });
  it("rejects a binary file renamed to .html", async () => {
    await fails(conv("a.html", await zipOf({ "a.txt": "x" })), "mismatch");
  });
});

describe("manager", () => {
  it("rejects unsupported and extension-less files", async () => {
    await fails(conv("a.exe", "MZ"), "unsupported");
    await fails(conv("a.pdf", "x"), "unsupported");
    await fails(conv("README", "x"), "unsupported");
  });
  it("rejects files over the size limit", async () => {
    await fails(conv("a.txt", new Uint8Array(50 * 1024 * 1024 + 1).fill(97)), "too-large");
  });
  it("never leaks stack traces or internal paths in messages", async () => {
    const e = await fails(conv("a.docx", await zipOf({ "x.txt": "not docx" })));
    expect(e.message).not.toMatch(/at |\.ts|node_modules|\/home/);
  });
  it("normalises output (no triple blank lines) but keeps code intact", async () => {
    const r = await conv("a.py", "a = 1\n\n\n\n\nb = 2   \n");
    expect(r.markdown).toContain("a = 1\n\n\n\n\nb = 2   \n```");
    const t = await conv("a.txt", "x\n\n\n\n\ny");
    expect(t.markdown).toBe("x\n\ny\n");
  });
});
