// @vitest-environment jsdom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { ConversionError } from "../errors";
import { buildZip, combineMarkdown, safeFileName, uniqueNames } from "../output";
import { FORMATS, unavailableReason } from "../registry";
import { listProviders, segmentsToMarkdown } from "../transcription";
import { conv } from "./fixtures";

describe("output names and archives", () => {
  it("makes safe names and blocks path traversal", () => {
    expect(safeFileName("../../etc/passwd.txt")).toBe("passwd.md");
    expect(safeFileName("C:\\Users\\me\\a:b*c?.docx")).toBe("a_b_c_.md");
    expect(safeFileName("CON.txt")).toBe("converted_CON.md");
    expect(safeFileName("...hidden.txt")).toBe("hidden.md");
    expect(safeFileName("नमस्ते रिपोर्ट.docx")).toBe("नमस्ते रिपोर्ट.md");
    expect(safeFileName(".txt")).toMatch(/\.md$/);
    expect(safeFileName("x".repeat(500) + ".txt").length).toBeLessThanOrEqual(123);
  });
  it("prevents filename collisions", () => {
    expect(uniqueNames(["a.md", "A.md", "b.md", "a.md"])).toEqual(["a.md", "A (2).md", "b.md", "a (3).md"]);
  });
  it("zips results with intact content and unique names", async () => {
    const md = "# T\n\nनमस्ते | “x”\n";
    const blob = await buildZip([
      { name: "a.docx", markdown: md },
      { name: "a.txt", markdown: "second\n" },
      { name: "../evil.csv", markdown: "third\n" },
    ]);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(["a (2).md", "a.md", "evil.md"]);
    expect(await zip.file("a.md")!.async("string")).toBe(md);
  });
  it("combines only on request with labelled sources", () => {
    const out = combineMarkdown([
      { name: "a.txt", markdown: "A\n" },
      { name: "b.txt", markdown: "B\n" },
    ]);
    expect(out).toContain("<!-- Source: a.txt -->");
    expect(out).toContain("<!-- Source: b.txt -->");
    expect(out.indexOf("A\n")).toBeLessThan(out.indexOf("B\n"));
  });
});

describe("multiple files and unsupported formats", () => {
  it("converts files independently; a failure does not affect others", async () => {
    const results = await Promise.allSettled([conv("a.txt", "ok one"), conv("b.txt", ""), conv("c.csv", "x,y\n1,2"), conv("d.exe", "MZ")]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled", "rejected"]);
  });
  it("explains formats that are not available instead of faking them", async () => {
    for (const name of ["a.pdf", "a.png", "a.mp3", "a.mp4", "a.doc", "a.mobi"]) {
      const e = await conv(name, "data").then(() => null, (x) => x);
      expect(e).toBeInstanceOf(ConversionError);
      expect(e.code).toBe("unsupported");
      expect(e.message.length).toBeGreaterThan(30);
    }
    expect(unavailableReason("mp3")).toMatch(/transcript/);
  });
  it("only lists formats with a converter and no duplicates", () => {
    const exts = FORMATS.map((f) => f.ext);
    expect(new Set(exts).size).toBe(exts.length);
    for (const bad of ["pdf", "png", "mp3", "doc", "xls", "ppt", "mobi"]) expect(exts).not.toContain(bad);
  });
});

describe("transcription foundation", () => {
  it("has no provider by default and builds Markdown from segments", () => {
    expect(listProviders()).toHaveLength(0);
    expect(segmentsToMarkdown("T", [{ start: 65, end: 70, text: "hi", speaker: "A" }])).toContain("**[00:01:05]** **A:** hi");
  });
});
