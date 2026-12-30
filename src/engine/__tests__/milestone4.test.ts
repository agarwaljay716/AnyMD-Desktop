// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ConversionError } from "../errors";
import { conv, enc, epub, zipOf } from "./fixtures";

const fails = async (p: Promise<unknown>, code?: string) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(ConversionError);
  if (code) expect((e as ConversionError).code).toBe(code);
  return e as ConversionError;
};

describe("EPUB", () => {
  const chapters = [
    { file: "ch1.xhtml", html: `<h1>Chapter One</h1><p>It began. <a href="https://example.com">site</a> <a href="ch2.xhtml#x">next</a></p><ul><li>a</li><li>b</li></ul><img src="img/a.png" alt="A map"/>` },
    { file: "ch2.xhtml", html: `<h1>Chapter Two</h1><p>नमस्ते दुनिया</p><blockquote><p>quoted</p></blockquote><script>evil()</script>` },
  ];
  it("keeps title, author, chapters, lists, links and Unicode", async () => {
    const r = await conv("b.epub", await epub(chapters));
    expect(r.markdown).toContain("# My Book");
    expect(r.markdown).toContain("**Author:** Jane Author");
    expect(r.markdown).toContain("## Chapter One");
    expect(r.markdown).toContain("## Chapter Two");
    expect(r.markdown).toContain("[site](https://example.com)");
    expect(r.markdown).not.toContain("ch2.xhtml");
    expect(r.markdown).toMatch(/-\s+a/);
    expect(r.markdown).toContain("*[Image: A map]*");
    expect(r.markdown).toContain("नमस्ते दुनिया");
    expect(r.markdown).toContain("> quoted");
    expect(r.markdown).not.toContain("evil");
    expect(r.markdown.indexOf("Chapter One")).toBeLessThan(r.markdown.indexOf("Chapter Two"));
  });
  it("reports DRM clearly and does not convert", async () => {
    const enc1 = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>`;
    const e = await fails(conv("b.epub", await epub(chapters, { "META-INF/encryption.xml": enc1 })), "drm");
    expect(e.message).toMatch(/DRM/);
    await fails(conv("b.epub", await epub(chapters, { "META-INF/rights.xml": "<rights/>" })), "drm");
  });
  it("accepts font obfuscation (not DRM)", async () => {
    const e = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></EncryptedData></encryption>`;
    expect((await conv("b.epub", await epub(chapters, { "META-INF/encryption.xml": e }))).markdown).toContain("Chapter One");
  });
  it("rejects empty, corrupt and mismatched files", async () => {
    await fails(conv("b.epub", await epub([{ file: "a.xhtml", html: "" }])), "no-content");
    await fails(conv("b.epub", await zipOf({ "x.txt": "x" })), "corrupt");
    await fails(conv("b.epub", enc("not a zip")), "mismatch");
  });
});

describe("EML", () => {
  const eml = [
    "From: =?UTF-8?B?4KSw4KS+4KSu?= <ram@example.com>",
    "To: Sita <sita@example.com>",
    "Subject: =?UTF-8?Q?Caf=C3=A9_menu?=",
    "Date: Mon, 1 Jan 2024 10:00:00 +0000",
    'Content-Type: multipart/mixed; boundary="BND"',
    "",
    "--BND",
    'Content-Type: multipart/alternative; boundary="ALT"',
    "",
    "--ALT",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "Hello =E0=A4=A8=E0=A4=AE=E0=A4=B8=E0=A5=8D=E0=A4=A4=E0=A5=87,",
    "second line",
    "--ALT",
    "Content-Type: text/html; charset=utf-8",
    "",
    "<p>HTML version</p>",
    "--ALT--",
    "--BND",
    'Content-Type: application/pdf; name="report.pdf"',
    'Content-Disposition: attachment; filename="report.pdf"',
    "Content-Transfer-Encoding: base64",
    "",
    "JVBERi0xLjQK",
    "--BND--",
    "",
  ].join("\r\n");
  it("extracts subject, sender, recipient, date, body and attachments", async () => {
    const r = await conv("m.eml", eml);
    expect(r.markdown).toContain("# Café menu");
    expect(r.markdown).toContain("**From:** राम");
    expect(r.markdown).toContain("&lt;ram@example.com&gt;");
    expect(r.markdown).toContain("**To:** Sita");
    expect(r.markdown).toContain("**Date:** Mon, 1 Jan 2024");
    expect(r.markdown).toContain("Hello नमस्ते,");
    expect(r.markdown).not.toContain("HTML version");
    expect(r.markdown).toContain("## Attachments");
    expect(r.markdown).toContain("report.pdf (application/pdf, 9 B)");
  });
  it("converts HTML-only mail", async () => {
    const r = await conv("m.eml", "Subject: Hi\r\nContent-Type: text/html\r\n\r\n<h2>Hello</h2><p>World <script>x()</script></p>");
    expect(r.markdown).toContain("Hello");
    expect(r.markdown).not.toContain("x()");
  });
  it("rejects empty and non-email files", async () => {
    await fails(conv("m.eml", ""), "empty");
    await fails(conv("m.eml", "just some prose without headers at all"), "mismatch");
    await fails(conv("m.eml", await zipOf({ a: "b" })), "mismatch");
  });
});

describe("MBOX", () => {
  const mbox = `From a@x Mon Jan 1 00:00:00 2024\nSubject: One\nFrom: a@x\n\nFirst body\n>From quoted\n\nFrom b@x Tue Jan 2 00:00:00 2024\nSubject: Two\nFrom: b@x\n\nSecond body नमस्ते\n`;
  it("splits messages and unescapes >From", async () => {
    const r = await conv("box.mbox", mbox);
    expect(r.markdown).toContain("## 1. One");
    expect(r.markdown).toContain("## 2. Two");
    expect(r.markdown).toContain("First body");
    expect(r.markdown).toContain("From quoted");
    expect(r.notes[0]).toMatch(/2 message/);
  });
  it("rejects non-mbox", async () => {
    await fails(conv("box.mbox", "hello"), "mismatch");
  });
});

describe("SRT / VTT", () => {
  it("converts SRT with timestamps and formatting", async () => {
    const srt = "1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>Hello</i> नमस्ते\r\nsecond line\r\n\r\n2\r\n00:01:05,250 --> 00:01:07,000\r\nBye\r\n";
    const r = await conv("a.srt", srt);
    expect(r.markdown).toContain("**[00:00:01.000 → 00:00:03.500]**");
    expect(r.markdown).toContain("*Hello* नमस्ते  \nsecond line");
    expect(r.markdown).toContain("**[00:01:05.250 → 00:01:07.000]**  \nBye");
    expect(r.notes[0]).toMatch(/2 subtitle cue/);
  });
  it("converts VTT with speakers, notes, identifiers and settings", async () => {
    const vtt = `WEBVTT - title\n\nNOTE a comment\n\nSTYLE\n::cue { color: red }\n\nintro\n00:00.000 --> 00:02.000 align:start\n<v Alice>Hi <c.loud>there</c></v>\n\n00:02.000 --> 00:04.000\n<v Bob>Hello &amp; welcome</v>\n`;
    const r = await conv("a.vtt", vtt);
    expect(r.markdown).toContain("**[00:00:00.000 → 00:00:02.000]** **Alice:**  \nHi there");
    expect(r.markdown).toContain("**Bob:**  \nHello & welcome");
    expect(r.markdown).not.toContain("comment");
    expect(r.markdown).not.toContain("color: red");
  });
  it("rejects invalid, empty and mismatched files", async () => {
    await fails(conv("a.vtt", "00:00.000 --> 00:01.000\nx"), "mismatch");
    await fails(conv("a.srt", "just words"), "no-content");
    await fails(conv("a.srt", ""), "empty");
    await fails(conv("a.srt", await zipOf({ a: "b" })), "mismatch");
  });
});
