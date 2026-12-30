# AnyMD Web Release Notes

This release packages the AnyMD browser converter as a local-first, privacy-friendly web app for converting supported files to Markdown.

## Highlights

- **Browser-based conversion:** convert files to Markdown directly in the browser with no upload or account required.
- **Batch workflow:** add multiple files, track conversion status, and process them in a queued flow.
- **Preview + editing:** view rendered Markdown, edit the raw output, copy results, reset edits, or reconvert the original file.
- **Export options:** download a single `.md`, download all converted results as a ZIP, or combine converted files into one Markdown document.
- **Safety-first handling:** validates file content, protects against unsafe ZIP paths/zip-bomb limits, sanitizes HTML, and uses safe output filenames.

## Supported in this release

- **Documents:** DOCX, ODT, RTF, TXT, HTML/HTM
- **Spreadsheets:** XLSX, ODS, CSV, TSV
- **Presentations:** PPTX, ODP
- **Developer/data files:** JSON, JSONL, XML, YAML/YML, TOML, INI, LOG, CSS/SCSS, JS/JSX, TS/TSX, PY, Java, C/C++, H/HPP, RS, Go, PHP, SQL, SH/Bash, PS1, RB, MDX
- **E-books:** EPUB (DRM-protected files are reported, not bypassed)
- **Emails:** EML, MBOX
- **Subtitles:** SRT, VTT

## Known limitations

- PDF and image OCR are not included in the web converter (use [AnyMD Desktop](https://github.com/agarwaljay716/AnyMD-Desktop) for PDF/OCR workflows).
- Legacy Office binaries (`.doc`, `.ppt`, `.xls`) must be saved as modern formats first.
- Media transcription (audio/video) is not bundled.
- RTF conversion is limited to basic text/paragraphs and bold/italic.
- Embedded images/charts/SmartArt may be represented as placeholders or notes.
- Large spreadsheet/table conversions preview the first 1,000 rows unless "Convert all rows" is selected.

## Operational limits

- Max file size: 50 MB
- Max batch size: 100 files
- ZIP-based formats: max 20,000 entries / 300 MB expanded content

## Verification

Run the standard checks before publishing:

```bash
npm install
npx tsc --noEmit
npx vitest run
npm run build
```
