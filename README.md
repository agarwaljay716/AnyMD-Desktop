# AnyMD Web

AnyMD Web is a browser-based document converter that turns supported files into clean, editable Markdown. Drop in files, review the result, make quick edits, and download Markdown as a single file, a ZIP, or one combined document.

Everything runs locally in your browser. Your files are never uploaded.

> Looking for the Windows right-click desktop app (PDF/DOCX/PPTX/TXT with OCR support)? See [AnyMD Desktop](https://github.com/agarwaljay716/AnyMD-Desktop). This repository is the web converter and does not modify the desktop app.

## Features

- **Local-only conversion** – files are read and converted in the browser tab; no account, API key, or upload required.
- **Batch conversion** – add multiple files at once (up to 100 files per batch, 50 MB per file).
- **Preview and edit** – inspect rendered Markdown, switch to the raw editor, copy, reset edits, or reconvert.
- **Flexible export** – download a single `.md` file, download all converted files as `anymd-markdown.zip`, or merge successful results into one combined Markdown document.
- **Safe handling** – file contents are validated (not just extensions), ZIP-based formats are checked for unsafe paths/zip-bomb limits, HTML/scripts are sanitized, and output names are normalized.
- **Honest output** – unsupported or unconvertible content (images, charts, footnotes, DRM, etc.) is reported with notes instead of guessed text.

## Supported formats

| Category | Extensions |
| --- | --- |
| Documents | `.docx`, `.odt`, `.rtf`, `.txt`, `.html`, `.htm` |
| Spreadsheets | `.xlsx`, `.ods`, `.csv`, `.tsv` |
| Presentations | `.pptx`, `.odp` |
| Developer files | `.json`, `.jsonl`, `.xml`, `.yaml`, `.yml`, `.toml`, `.ini`, `.log`, `.css`, `.scss`, `.js`, `.jsx`, `.ts`, `.tsx`, `.py`, `.java`, `.c`, `.cpp`, `.h`, `.hpp`, `.rs`, `.go`, `.php`, `.sql`, `.sh`, `.bash`, `.ps1`, `.rb`, `.mdx` |
| E-books | `.epub` (DRM-protected books are reported, never bypassed) |
| Emails | `.eml`, `.mbox` |
| Subtitles | `.srt`, `.vtt` |

## Not yet supported

| Format | Reason |
| --- | --- |
| PDF | Use [AnyMD Desktop](https://github.com/agarwaljay716/AnyMD-Desktop), which includes layout analysis and OCR. |
| PNG, JPG, WEBP, BMP, TIFF, GIF, SVG | Image conversion needs an OCR engine, which is not bundled yet. |
| DOC, PPT, XLS | Legacy binary Office formats. Save as DOCX, PPTX, or XLSX first. |
| MOBI, AZW3, FB2, MSG | No reliable in-browser parser has been integrated yet. |
| MP3, WAV, MP4, MKV and other audio/video | Needs speech-to-text. A transcription interface exists, but no engine is bundled. |

## Known limitations

- **RTF:** text, paragraphs, bold/italic only (no tables, lists, or images).
- **Embedded images:** images in Word/PowerPoint/ODF/EPUB become placeholders with alt text; image files are not embedded.
- **PPTX order:** slide text follows file order, which can differ from visual order. Charts/SmartArt are placeholders.
- **Spreadsheets:** XLSX/ODS show calculated values; formulas are listed below each sheet. Only dates and percentages use spreadsheet display formats.
- **ODT footnotes:** footnotes in ODT are not included.
- **Email attachments:** attachments are listed, not converted.
- **Large tables:** CSV/TSV/XLSX/ODS tables show the first 1,000 rows as a preview until **Convert all rows** is used.

## Limits

- 50 MB per file
- 100 files per batch
- ZIP-based formats (DOCX/XLSX/PPTX/ODF/EPUB): up to 20,000 entries and 300 MB expanded

## Development

### Tech stack

- React 19 + TypeScript
- Vite
- Tailwind CSS
- Browser-side parsing libraries (`mammoth`, `jszip`, `turndown`, `react-markdown`)

### Commands

```bash
npm install
npm run dev                 # start local dev server
npm run build               # production build -> dist/
npm run preview             # preview production build
npx vitest run              # run tests
npx tsc --noEmit            # type check
```

## Project structure

```text
src/
  components/   UI (converter, preview, format guide)
  engine/       conversion pipeline and format converters
  utils/        shared UI utilities
```

The conversion engine follows a simple pipeline: identify format -> validate content -> convert -> normalize Markdown -> report safe errors.

## Privacy and safety

- Conversion runs on-device in the browser.
- The app does not upload your files.
- Code/data files are converted as quoted content (not executed).
- HTML is sanitized; remote images are not loaded by the preview.
- ZIP archives are inspected with size/entry/path safety checks.

## Related project

- **AnyMD Desktop (Windows):** https://github.com/agarwaljay716/AnyMD-Desktop
  - Right-click Explorer integration
  - PDF/DOCX/PPTX/TXT conversion
  - OCR for scanned PDFs
  - Offline desktop workflow
