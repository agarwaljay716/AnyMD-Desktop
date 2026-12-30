import { useState } from "react";
import Converter from "./components/Converter";
import FormatGuide from "./components/FormatGuide";
import { cn } from "./utils/cn";

const REPO = "https://github.com/agarwaljay716/AnyMD-Desktop";
const DOWNLOAD = `${REPO}/releases/latest/download/AnyMD-Setup-1.0.0.exe`;

const guarantees = [
  { t: "Local by default", d: "Files are read and converted inside your browser tab. Nothing is uploaded, and no account or key is needed." },
  { t: "Content is checked, not just the name", d: "The real file contents must match the extension. A renamed binary file is rejected with a clear message." },
  { t: "Nothing is executed", d: "Code is only quoted in a code block. Macros and scripts in documents are ignored, and HTML is stripped of scripts and active content." },
  { t: "Archive bomb protection", d: "DOCX, XLSX, PPTX, ODF and EPUB files are ZIP archives. Entry counts and expanded size are limited, and unsafe internal paths are refused." },
  { t: "Honest output", d: "Anything that can’t be converted (images, charts, footnotes, DRM) is reported in a note. Nothing is invented." },
  { t: "Safe downloads", d: "Output names are sanitised against path traversal and reserved names, and duplicates get (2), (3)… suffixes." },
];

const faqs = [
  { q: "Is my data uploaded anywhere?", a: "No. Conversion happens on your device. The page makes no network requests with your files, and the preview never loads remote images." },
  { q: "Why isn’t PDF (or image OCR) in the web converter?", a: "Reliable PDF layout analysis and OCR need heavier engines. The AnyMD Desktop app already includes both, so use it for PDFs and scans. Image OCR in the browser is on the roadmap and will be opt-in." },
  { q: "What happens to very large tables?", a: "CSV, TSV, XLSX and ODS tables show the first 1,000 rows as a preview. Press “Convert all rows” for the complete table." },
  { q: "What about audio and video?", a: "They need speech-to-text. A pluggable transcription interface exists in the code, but no engine is bundled, so these files are not converted. A future engine would be local-first, and any cloud service would be opt-in and clearly disclosed." },
  { q: "Which licence applies?", a: "AnyMD Desktop is licensed under AGPL-3.0 and bundles PyMuPDF. This web converter does not use PyMuPDF." },
];

export default function App() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 antialiased selection:bg-indigo-500/40">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <a href="#top" className="flex items-center gap-2 font-semibold text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 text-sm font-bold">M↓</span>
            AnyMD
          </a>
          <nav className="hidden items-center gap-7 text-sm text-slate-400 md:flex">
            <a className="hover:text-white" href="#convert">Convert</a>
            <a className="hover:text-white" href="#formats">Formats</a>
            <a className="hover:text-white" href="#safety">Privacy</a>
            <a className="hover:text-white" href="#desktop">Desktop app</a>
            <a className="hover:text-white" href="#faq">FAQ</a>
          </nav>
          <a href={REPO} target="_blank" rel="noreferrer" className="rounded-lg border border-white/10 px-3 py-1.5 text-sm text-slate-300 hover:bg-white/5">
            GitHub ↗
          </a>
        </div>
      </header>

      <section id="top" className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.22),transparent_60%)]" />
        <div className="relative mx-auto max-w-4xl px-5 pb-10 pt-14 text-center sm:pt-20">
          <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Free · Private · Runs in your browser
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
            Any document in.{" "}
            <span className="bg-gradient-to-r from-violet-400 to-indigo-400 bg-clip-text text-transparent">Clean Markdown out.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-400">
            Upload Word, Excel, PowerPoint, OpenDocument, RTF, EPUB, emails, subtitles, data and code files. Preview, edit and download Markdown, one file or a whole batch.
          </p>
        </div>
      </section>

      <Converter />
      <FormatGuide />

      <section id="safety" className="border-y border-white/5 bg-white/[0.02] py-16">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-2xl font-bold text-white sm:text-3xl">Built to be trustworthy</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {guarantees.map((g) => (
              <div key={g.t} className="rounded-2xl border border-white/5 bg-white/[0.03] p-5">
                <h3 className="font-semibold text-white">{g.t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{g.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="desktop" className="mx-auto max-w-6xl px-5 py-16">
        <div className="grid items-center gap-8 rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-500/10 to-violet-500/5 p-8 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold text-white sm:text-3xl">Prefer the right-click experience?</h2>
            <p className="mt-3 text-slate-400">
              <b className="text-slate-200">AnyMD Desktop</b> for Windows adds “Convert to Markdown with AnyMD” to Explorer. It converts PDF (with OCR for scanned pages), DOCX, PPTX and TXT offline, and copies the result to your clipboard.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={DOWNLOAD} className="rounded-xl bg-gradient-to-r from-violet-500 to-indigo-600 px-5 py-2.5 font-semibold text-white hover:brightness-110">
                Download for Windows
              </a>
              <a href={REPO} target="_blank" rel="noreferrer" className="rounded-xl border border-white/10 px-5 py-2.5 font-medium hover:bg-white/5">
                View source
              </a>
            </div>
            <p className="mt-3 text-xs text-slate-500">64-bit Windows 10/11 · no admin rights · the installer is unsigned, so Windows may show a warning (More info → Run anyway)</p>
          </div>
          <ol className="space-y-3 text-sm text-slate-400">
            {["Run AnyMD-Setup-1.0.0.exe and allow it to run.", "Right-click a PDF, DOCX, PPTX or TXT file (Windows 11: Show more options).", "Choose “Convert to Markdown with AnyMD”.", "A .md file appears beside the original and the Markdown is on your clipboard."].map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-xs font-bold text-indigo-200">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl px-5 pb-20">
        <h2 className="text-2xl font-bold text-white sm:text-3xl">Questions</h2>
        <div className="mt-6 space-y-3">
          {faqs.map((f, i) => (
            <div key={f.q} className="rounded-xl border border-white/10 bg-white/[0.03]">
              <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-medium text-white">
                {f.q}
                <span className={cn("text-indigo-300 transition", open === i && "rotate-45")}>＋</span>
              </button>
              {open === i && <p className="px-5 pb-5 text-sm leading-relaxed text-slate-400">{f.a}</p>}
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-sm text-slate-500">
        <a className="text-indigo-300 hover:underline" href={REPO} target="_blank" rel="noreferrer">
          github.com/agarwaljay716/AnyMD-Desktop
        </a>
      </footer>
    </div>
  );
}
