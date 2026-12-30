# AnyMD Desktop v1.0.0 — Release Audit (Phase 1)

Date: 2026-12-30
Audited repo: `C:\Users\agarw\AppData\Local\Temp\opencode\AnyMD-Desktop-repo` (clone of https://github.com/agarwaljay716/AnyMD-Desktop.git)
Branch: `main` @ `c090d6d` (clean)

## Workspace note (important)
The active VS Code workspace (`E:\open-anymd-desktop-project`) contains a different project: a Vite/React web converter named "AnyMD" (single-file browser app). It is NOT the Windows desktop app. The actual AnyMD Desktop project is the Python/Tkinter repo above. All release work must target the desktop repo.

## What the project is (actual)
- **Product:** Windows right-click Markdown converter ("Convert to Markdown with AnyMD" Explorer context menu).
- **Framework:** Python 3.12 + Tkinter (stdlib GUI). No Electron/Tauri.
- **Entry point:** `run_anymd.py` -> `anymd.main:main`.
- **Packaging:** PyInstaller (`AnyMD.spec`, onedir, windowed) + Inno Setup (`installer/AnyMD.iss`) producing `AnyMD-Setup-<version>.exe`.
- **Version:** `1.0.0` in `anymd/__init__.py` (spec/installer/readme all reference it).
- **Supported formats (actual, registered):** `.pdf`, `.docx`, `.pptx`, `.txt` (see `anymd/converters/__init__.py`).
- **Core features:** content-checked conversion, PDF OCR (PyMuPDF/Tesseract eng tessdata bundled), Smart Optimization mode, token counts (tiktoken vocab bundled), safe output naming (no overwrite), clipboard copy, multi-file selection coalescing (named pipe), worker process (responsive UI + cancel), settings window, corner notification, self-test mode, structured logs.
- **Install model:** per-user, no admin, HKCU SystemFileAssociations context-menu entries, Start Menu "AnyMD Settings" shortcut, clean uninstall removes settings/logs/menu entries.
- **CI:** `.github/workflows/build.yml` builds installer on windows-latest, installs/checks/uninstalls, uploads artifact; separate unsigned Win11 menu package job.

## Audit findings (gaps / risks)

### Release blockers / must-fix
1. **CI install-check bug:** workflow checks registry entries for `png,jpg,jpeg` in addition to supported types, but the installer only registers `pdf,docx,pptx,txt`. This will fail the "Install, check the menu entries and uninstall" step.
2. **No CHANGELOG.md** for the v1.0.0 release.
3. **No explicit "About" section** (version shown only as footer text; no GitHub link / clear About block).
4. **No in-app way to pick files to convert** when launched directly (double-click opens Settings only). The release brief expects a real desktop-app feel (native file dialog / drag-and-drop). Adding a minimal "Convert files..." action with native open dialog (and optional drag-and-drop) is feasible without redesign.
5. **README** is good but should be tightened for release (clear system requirements, explicit supported/unsupported list, privacy/security note, SmartScreen unsigned note already present, troubleshooting). Needs "Official Windows Release v1.0.0" framing.
6. **.gitignore** should be verified (exclude build/dist/.venv/.tools/release artifacts, __pycache__, etc.).

### Confirmed OK
- Version consistent (1.0.0).
- License present (AGPL-3.0) + THIRD_PARTY_LICENSES.md + licenses/ dir.
- No secrets/.env/API keys in source.
- Safe file handling (content checks, no macro execution, no code execution, safe names, no overwrite, fallback output dir).
- Local-only conversion; no network calls in conversion path.
- Unsigned installer honestly documented.
- Uninstaller removes menu entries/settings/logs; keeps converted files.
- App data stored in %APPDATA%/AnyMD and %LOCALAPPDATA%/AnyMD (not install dir).
- Self-test and pytest suite exist.

### Out of scope / not to claim
- Formats beyond PDF/DOCX/PPTX/TXT (no CSV/JSON/XML/HTML/RTF/ODT/EPUB/image OCR-as-image etc.). Do NOT claim.
- No Markdown editor/preview UI (converter product). Do NOT invent.
- No Google auth/cloud. Do NOT add.
- No code signing (no cert). Document SmartScreen warning.
- Windows 10/11 testing can only be claimed if actually executed on those OSes; this environment is Windows but OS version must be verified.

## Packaging decision
Keep existing stack: **PyInstaller 6.11 + Inno Setup 6** (per-user). This matches the codebase, produces a real Windows installer, bundles Python runtime (no user Python needed). No framework change.

## Implementation plan (small sequential checkpoints)
- **C1 (audit):** this report. [DONE]
- **C2 (critical fixes):** fix CI type-list bug; add .gitignore; add CHANGELOG.md; tighten README for v1.0.0 release (requirements, privacy, supported formats, SmartScreen, troubleshooting).
- **C3 (desktop UX):** add "Convert files..." button (native file dialog, multi-select) + drag-and-drop onto settings window; add About section (name, version, GitHub link, license note). Keep design consistent.
- **C4 (verify):** run pytest locally; run self-test; build exe (PyInstaller) and smoke-test; attempt installer build if Inno Setup available/downloadable.
- **C5 (release prep):** confirm version metadata consistency, commit stable milestones, push/tag v1.0.0, create GitHub release with verified installer asset. (Only after C4 passes and asset is real.)
- **C6 (report):** final delivery report with honest test results.

## Risks
- Building a signed-quality installer in this environment may be limited (Inno Setup download/network). 
- I cannot truthfully claim Windows 10+11 manual GUI testing unless performed; will report exactly what was tested.
- Drag-and-drop in Tkinter on Windows uses tkdnd or windnd; adding a dependency conflicts with "no unnecessary dependencies". Prefer native file dialog button (no dep) and only add drag-and-drop if it works with stdlib/ctypes; otherwise document.
