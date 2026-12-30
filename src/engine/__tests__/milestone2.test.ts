// @vitest-environment jsdom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { ConversionError } from "../errors";
import { bodyShape, conv, docx, enc, odf, pptx, titleShape, wp, xlsx, zipOf } from "./fixtures";

const fails = async (p: Promise<unknown>, code?: string) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(ConversionError);
  if (code) expect((e as ConversionError).code).toBe(code);
  return e as ConversionError;
};

describe("DOCX", () => {
  const body =
    wp("Main Title", "Heading1") +
    wp("Intro नमस्ते paragraph.") +
    wp("Sub heading", "Heading2") +
    `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>bullet one</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>step one</w:t></w:r></w:p>` +
    `<w:p><w:hyperlink r:id="rId9"><w:r><w:t>a link</w:t></w:r></w:hyperlink></w:p>` +
    `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>H1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>H2</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>a</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>b</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;
  it("keeps headings, paragraphs, lists, links, tables, Unicode", async () => {
    const r = await conv("d.docx", await docx(body));
    expect(r.markdown).toContain("# Main Title");
    expect(r.markdown).toContain("## Sub heading");
    expect(r.markdown).toContain("Intro नमस्ते paragraph.");
    expect(r.markdown).toMatch(/-\s+bullet one/);
    expect(r.markdown).toMatch(/1\.\s+step one/);
    expect(r.markdown).toContain("[a link](https://example.com/)");
    expect(r.markdown).toContain("| H1 | H2 |");
    expect(r.markdown).toContain("| a | b |");
  });
  it("rejects empty documents", async () => {
    await fails(conv("d.docx", await docx("")), "no-content");
  });
  it("rejects a corrupted file", async () => {
    const good = await docx(body);
    await fails(conv("d.docx", good.slice(0, 40)));
    await fails(conv("d.docx", enc("this is not a zip")), "mismatch");
  });
  it("rejects a ZIP that is not a DOCX", async () => {
    await fails(conv("d.docx", await zipOf({ "hello.txt": "x" })), "corrupt");
  });
  it("detects password-protected (OLE) files and old formats", async () => {
    const ole = new Uint8Array(2048);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await fails(conv("d.docx", ole), "mismatch");
    const marker = Array.from("EncryptedPackage").flatMap((c) => [c.charCodeAt(0), 0]);
    ole.set(marker, 600);
    await fails(conv("d.docx", ole), "encrypted");
  });
});

describe("RTF", () => {
  const rtf = String.raw`{\rtf1\ansi\deff0{\fonttbl{\f0 Arial;}}{\colortbl;\red0\green0\blue0;}\pard Hello \b bold\b0  and \i italic\i0 .\par Caf\'e9 \u8211? Hindi \u2344?\u2350?\u2360?\u2381?\u2340?\u2375?\par {\*\generator Skip;}Second line\line next\par}`;
  it("extracts text, paragraphs, emphasis and Unicode escapes", async () => {
    const r = await conv("d.rtf", rtf);
    expect(r.markdown).toContain("Hello **bold** and *italic*.");
    expect(r.markdown).toContain("Café –");
    expect(r.markdown).toContain("नमस्ते");
    expect(r.markdown).toContain("Second line");
    expect(r.markdown).not.toContain("Skip");
    expect(r.markdown).not.toContain("Arial");
    expect(r.markdown).toMatch(/Hello[\s\S]*\n\nCafé/);
  });
  it("rejects non-RTF content and empty RTF", async () => {
    await fails(conv("d.rtf", "plain text"), "mismatch");
    await fails(conv("d.rtf", String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}}}`), "no-content");
  });
});

describe("ODT", () => {
  const body = `<text:h text:outline-level="1">Title</text:h><text:p>Para with <text:span text:style-name="B">bold</text:span> and <text:a xlink:href="https://example.org">link</text:a>. नमस्ते</text:p><text:list text:style-name="L1"><text:list-item><text:p>one</text:p></text:list-item><text:list-item><text:p>two</text:p><text:list><text:list-item><text:p>nested</text:p></text:list-item></text:list></text:list-item></text:list><table:table><table:table-row><table:table-cell><text:p>A</text:p></table:table-cell><table:table-cell><text:p>B</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>1</text:p></table:table-cell><table:table-cell><text:p>2</text:p></table:table-cell></table:table-row></table:table>`;
  const auto = `<style:style style:name="B" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style><text:list-style style:name="L1"><text:list-level-style-number/></text:list-style>`;
  it("converts headings, emphasis, links, numbered lists and tables", async () => {
    const r = await conv("d.odt", await odf("text", body, auto));
    expect(r.markdown).toContain("# Title");
    expect(r.markdown).toContain("**bold**");
    expect(r.markdown).toContain("[link](https://example.org)");
    expect(r.markdown).toContain("नमस्ते");
    expect(r.markdown).toContain("1. one");
    expect(r.markdown).toContain("2. two");
    expect(r.markdown).toContain("nested");
    expect(r.markdown).toContain("| A | B |");
    expect(r.markdown).toContain("| 1 | 2 |");
  });
  it("rejects wrong mimetype, empty documents and corrupt files", async () => {
    await fails(conv("d.odt", await odf("spreadsheet", "<table:table/>")), "mismatch");
    await fails(conv("d.odt", await odf("text", "")), "no-content");
    await fails(conv("d.odt", enc("nope")), "mismatch");
  });
});

describe("PPTX", () => {
  it("makes each slide a section with title, bullets, notes of images", async () => {
    const pic = `<p:pic><p:nvPicPr><p:cNvPr id="9" name="P" descr="A bar chart"/></p:nvPicPr></p:pic>`;
    const tbl = `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:p><a:r><a:t>H</a:t></a:r></a:p></a:txBody></a:tc></a:tr><a:tr><a:tc><a:txBody><a:p><a:r><a:t>v</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const r = await conv("s.pptx", await pptx([titleShape("Welcome") + bodyShape(["First point", "Second ‑ नमस्ते"]) + pic, titleShape("Data") + tbl, bodyShape(["Untitled slide text"])]));
    expect(r.markdown).toContain("## Slide 1: Welcome");
    expect(r.markdown).toContain("- First point");
    expect(r.markdown).toContain("- Second ‑ नमस्ते");
    expect(r.markdown).toContain("*[Image: A bar chart]*");
    expect(r.markdown).toContain("## Slide 2: Data");
    expect(r.markdown).toContain("| H |");
    expect(r.markdown).toContain("## Slide 3\n");
    expect(r.markdown.indexOf("Slide 1")).toBeLessThan(r.markdown.indexOf("Slide 3"));
  });
  it("rejects corrupt, empty and mismatched files", async () => {
    await fails(conv("s.pptx", await zipOf({ "ppt/presentation.xml": "<p:presentation xmlns:p='x'><broken" })), "corrupt");
    await fails(conv("s.pptx", await pptx([])), "no-content");
    await fails(conv("s.pptx", await pptx([titleShape("")])), "no-content");
    await fails(conv("s.pptx", enc("hello")), "mismatch");
  });
});

describe("XLSX", () => {
  it("converts sheets, headers, shared strings, formulas and dates", async () => {
    const styles = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="9"/></cellXfs></styleSheet>`;
    const s1 = `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>` +
      `<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2"><v>10</v></c><c r="C2" s="1"><v>45292</v></c><c r="D2" s="2"><v>0.25</v></c></row>` +
      `<row r="3"><c r="A3" t="s"><v>5</v></c><c r="B3"><f>SUM(B2:B2)*2</f><v>20</v></c></row>`;
    const s2 = `<row r="1"><c r="A1" t="inlineStr"><is><t>x | y</t></is></c></row><row r="2"><c r="A2" t="b"><v>1</v></c></row>`;
    const r = await conv("b.xlsx", await xlsx([s1, s2], ["Sales", "Other & अन्य".replace("&", "and")], ["Item", "Qty", "Date", "Pct", "Apples", "Total"], styles));
    expect(r.markdown).toContain("## Sales");
    expect(r.markdown).toContain("## Other and अन्य");
    expect(r.markdown).toContain("| Item | Qty | Date | Pct |");
    expect(r.markdown).toContain("| Apples | 10 | 2024-01-01 | 25% |");
    expect(r.markdown).toContain("| Total | 20 |");
    expect(r.markdown).toContain("`B3`: `=SUM(B2:B2)*2`");
    expect(r.markdown).toContain("x \\| y");
    expect(r.markdown).toContain("TRUE");
    expect(r.notes.join(" ")).toMatch(/formula/);
  });
  it("previews big sheets and supports full conversion", async () => {
    let rows = `<row r="1"><c r="A1" t="inlineStr"><is><t>n</t></is></c></row>`;
    for (let i = 2; i <= 3000; i++) rows += `<row r="${i}"><c r="A${i}"><v>${i}</v></c></row>`;
    const f = await xlsx([rows], ["Big"]);
    const p = await conv("b.xlsx", f);
    expect(p.truncated).toBe(true);
    expect(p.markdown).not.toContain("| 3000 |");
    expect((await conv("b.xlsx", f, { fullTables: true })).markdown).toContain("| 3000 |");
  });
  it("rejects empty, corrupt and mismatched files", async () => {
    await fails(conv("b.xlsx", await xlsx(["<row r='1'/>"], ["E"])), "no-content");
    await fails(conv("b.xlsx", await zipOf({ "x.txt": "1" })), "corrupt");
    await fails(conv("b.xlsx", enc("a,b\n1,2")), "mismatch");
  });
});

describe("ODS / ODP", () => {
  it("converts ODS sheets with formulas", async () => {
    const body = `<table:table table:name="Budget"><table:table-row><table:table-cell office:value-type="string"><text:p>Item</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>Cost</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell office:value-type="string"><text:p>Tea</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="3" table:formula="of:=[.B3]+1"><text:p>3</text:p></table:table-cell></table:table-row></table:table><table:table table:name="Two"><table:table-row><table:table-cell office:value-type="string"><text:p>नमस्ते</text:p></table:table-cell></table:table-row></table:table>`;
    const r = await conv("b.ods", await odf("spreadsheet", body));
    expect(r.markdown).toContain("## Budget");
    expect(r.markdown).toContain("| Item | Cost |");
    expect(r.markdown).toContain("| Tea | 3 |");
    expect(r.markdown).toContain("## Two");
    expect(r.markdown).toContain("नमस्ते");
    expect(r.markdown).toMatch(/`B2`: `=B3\+1`/);
  });
  it("rejects empty ODS", async () => {
    await fails(conv("b.ods", await odf("spreadsheet", "")), "no-content");
  });
  it("converts ODP slides", async () => {
    const body = `<draw:page draw:name="p1"><draw:frame presentation:class="title"><draw:text-box><text:p>Hello deck</text:p></draw:text-box></draw:frame><draw:frame presentation:class="outline"><draw:text-box><text:p>Point A</text:p><text:p>Point B</text:p></draw:text-box></draw:frame></draw:page>`;
    const r = await conv("p.odp", await odf("presentation", body));
    expect(r.markdown).toContain("## Slide 1: Hello deck");
    expect(r.markdown).toContain("- Point A");
    expect(r.markdown).toContain("- Point B");
  });
});

describe("archive safety", () => {
  it("refuses archives that declare an unsafe uncompressed size", async () => {
    const z = new JSZip();
    z.file("word/document.xml", "<w:document/>");
    z.file("huge.bin", "0".repeat(2_000_000));
    const data = await z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    // Lower the limit for the test to avoid allocating hundreds of MB.
    const { LIMITS } = await import("../types");
    const old = LIMITS.maxZipUncompressed;
    LIMITS.maxZipUncompressed = 1_000_000;
    try {
      await fails(conv("a.docx", data), "too-large");
    } finally {
      LIMITS.maxZipUncompressed = old;
    }
  });
  it("blocks path traversal inside e-book packages", async () => {
    const { safeJoin } = await import("../zip");
    expect(() => safeJoin("OEBPS", "../../etc/passwd")).toThrow();
    expect(safeJoin("OEBPS", "../a.xhtml")).toBe("a.xhtml");
  });
});
