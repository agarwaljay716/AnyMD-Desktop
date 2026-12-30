// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import App from "../../App";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function waitFor(check: () => boolean, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });
  }
  throw new Error("timeout waiting for UI");
}

const button = (label: string | RegExp) =>
  Array.from(host.querySelectorAll("button")).find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? ""))) as HTMLButtonElement | undefined;

describe("converter UI", () => {
  it("converts a batch, isolates failures, and supports preview/edit/reset", async () => {
    await act(async () => root.render(<App />));
    expect(host.textContent).toContain("Drop files here");
    expect(host.textContent).toContain("No files yet");

    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    const files = [
      new File(["# Hello\n\nनमस्ते"], "notes.txt", { type: "text/plain" }),
      new File(["a,b\n1,2\n"], "table.csv", { type: "text/csv" }),
      new File(["MZ"], "program.exe"),
      new File([""], "empty.txt"),
    ];
    Object.defineProperty(input, "files", { value: files, configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });

    await waitFor(() => !host.textContent!.includes("Converting…") && !host.textContent!.includes("Waiting"));
    const text = host.textContent!;
    expect(text).toContain("notes.txt");
    expect(text).toContain("table.csv");
    expect(text).toContain("Converted");
    expect(text).toContain(".exe files are not supported");
    expect(text).toContain("The file is empty.");

    // Counters: total 4, converted 2, failed 2, pending 0.
    const stats = host.querySelector(".rounded-xl.border.bg-slate-900")!.textContent!;
    expect(stats).toMatch(/Total\s*4/);
    expect(stats).toMatch(/Converted\s*2/);
    expect(stats).toMatch(/Failed\s*2/);
    expect(stats).toMatch(/Pending\s*0/);
    expect(button("Download all (.zip)")!.disabled).toBe(false);
    expect(button("Combine into one .md")!.disabled).toBe(false);

    // The first file is selected: preview renders Markdown.
    expect(host.querySelector(".md-preview h1")?.textContent).toBe("Hello");
    expect(host.textContent).toContain("नमस्ते");

    // Edit, then reset.
    await act(async () => button("edit")!.click());
    const ta = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.value).toContain("# Hello");
    expect(button("Reset edits")!.disabled).toBe(true);
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(ta, "# Changed");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button("Reset edits")!.disabled).toBe(false);
    expect(host.textContent).toContain("edited");
    await act(async () => button("Reset edits")!.click());
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toContain("# Hello");

    // Remove a file.
    await act(async () => (host.querySelector('button[aria-label="Remove program.exe"]') as HTMLButtonElement).click());
    expect(host.textContent).not.toContain("program.exe");
  });

  it("lists only implemented formats and never advertises PDF/images/audio as supported", async () => {
    await act(async () => root.render(<App />));
    const supported = host.querySelector("#formats")!.textContent!;
    expect(supported).toContain(".docx");
    expect(supported).toContain(".epub");
    expect(supported).toContain("Not available yet");
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).not.toMatch(/\.(pdf|png|mp3|mp4)\b/);
  });

  it("offers a complete-table conversion for large CSV files", async () => {
    await act(async () => root.render(<App />));
    const rows = ["id,v", ...Array.from({ length: 2500 }, (_, i) => `${i},${i}`)].join("\n");
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File([rows], "big.csv")], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitFor(() => !!button("Convert all rows"));
    expect(host.textContent).toContain("showing the first 1,000 of 2,500");
    await act(async () => button("Convert all rows")!.click());
    await waitFor(() => !button("Convert all rows") && !host.textContent!.includes("Converting…"));
    await act(async () => button("edit")!.click());
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toContain("| 2499 | 2499 |");
  });
});
