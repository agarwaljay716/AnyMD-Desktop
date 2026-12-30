# Changelog

All notable changes to AnyMD Desktop are documented in this file.

## [1.1.0] - 2026-12-30

### Added
- In-app "Choose files to convert..." button (native Windows file picker, multi-select) for desktop use without right-click.
- About section in settings window (version and GitHub repository link).

### Changed
- Bumped application/installer version metadata to 1.1.0.
- Updated README for release/install clarity (system requirements, privacy/security, in-app conversion instructions).

### Fixed
- GitHub Actions Windows installer workflow: removed unsupported `png/jpg/jpeg` context-menu checks so CI matches actual supported formats (PDF/DOCX/PPTX/TXT).

## [1.0.0] - 2026-12-30

### Added
- Official Windows 1.0.0 release of AnyMD Desktop.
- Right-click Explorer conversion for PDF, DOCX, PPTX, and TXT files ("Convert to Markdown with AnyMD").
- Local/offline conversion (no internet, no account, no API key required).
- PDF text extraction with OCR fallback for scanned pages (bundled English Tesseract data via PyMuPDF).
- DOCX and PPTX text/structure extraction; plain text/Markdown-safe text handling for TXT.
- Two conversion modes: Standard (default) and Smart Optimization (safe whitespace/artifact cleanup, no wording/code changes).
- Output saved as Markdown (`.md`) next to the original file (or a configured folder), with non-overwriting names (`name (2).md`, etc.).
- Automatic clipboard copy of converted Markdown (configurable).
- Multi-file selection handling (single worker, per-file outputs, combined clipboard document).
- Progress window with cancel, and corner notification with open/show-in-folder actions.
- Settings window (mode, output location, auto-copy).
- Per-user Windows installer (Inno Setup) with Start Menu entry and clean uninstall.
- PyInstaller-packaged Windows executable and built-in self-test (`--self-test`).
- Automated tests and GitHub Actions Windows build workflow.

### Security / Privacy
- Files are processed locally; no document content is uploaded by the app.
- No macros/scripts are executed; converters read document content only.
- User settings/logs stored in per-user AppData locations; converted files are not deleted on uninstall.

### Known limitations
- Supported input formats: PDF, DOCX, PPTX, TXT only.
- OCR language is English only (bundled).
- PDF layout/heading/table detection is heuristic and may be imperfect on unusual layouts.
- Pictures are not embedded into Markdown; Word headers/footers are not included.
- Legacy `.doc`/`.ppt` are not supported (save as `.docx`/`.pptx`).
- Windows installer is unsigned; SmartScreen may show a warning.
