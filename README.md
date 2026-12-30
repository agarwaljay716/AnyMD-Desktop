# AnyMD

AnyMD is a desktop app for converting supported files into clean, editable Markdown. Open the app, drop in files, review the result, make quick edits, and export Markdown as a single file, a ZIP, or one combined document.

Conversion runs locally on your device. Your files are never uploaded.

## Features

- **Local-only conversion** – files are read and converted on your machine; no account, API key, or upload required.
- **Desktop app workflow** – run AnyMD as a Windows desktop app (Electron) instead of using a web converter.
- **Batch conversion** – add multiple files at once (up to 100 files per batch, 50 MB per file).
- **Preview and edit** – inspect rendered Markdown, switch to the raw editor, copy, reset edits, or reconvert.
- **Flexible export** – download a single `.md` file, export all converted files as `anymd-markdown.zip`, or merge successful results into one combined Markdown document.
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
| PDF | PDF layout/OCR is not included in this app build yet. |
| PNG, JPG, WEBP, BMP, TIFF, GIF, SVG | Image conversion needs an OCR engine, which is not bundled yet. |
| DOC, PPT, XLS | Legacy binary Office formats. Save as DOCX, PPTX, or XLSX first. |
| MOBI, AZW3, FB2, MSG | No reliable parser has been integrated yet. |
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

- Electron (desktop shell)
- React 19 + TypeScript
- Vite
- Tailwind CSS
- Local parsing libraries (`mammoth`, `jszip`, `turndown`, `react-markdown`)

### Install

```bash
npm install
```

### Run

```bash
npm run dev          # run the Vite UI in the browser (dev only)
npm run app:dev      # run Vite + Electron desktop app in development
npm run app:start    # build UI and launch Electron
```

### Build

```bash
npm run build        # build the UI into dist/
npm run app:pack     # build unpacked desktop app (electron-builder --dir)
npm run app:dist     # build Windows installer (NSIS)
```

### Tests / checks

```bash
npx vitest run
npx tsc --noEmit
```

## Project structure

```text
electron/       Electron main/preload process
src/
  components/   UI (converter, preview, format guide)
  engine/       conversion pipeline and format converters
  utils/        shared UI utilities
```

The conversion engine follows a simple pipeline: identify format -> validate content -> convert -> normalize Markdown -> report safe errors.

## Privacy and safety

- Conversion runs on-device.
- The app does not upload your files.
- Code/data files are converted as quoted content (not executed).
- HTML is sanitized; remote images are not loaded by the preview.
- ZIP archives are inspected with size/entry/path safety checks.
