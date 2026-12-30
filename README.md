# AnyMD Desktop

Right-click a file, choose **Convert to Markdown with AnyMD**, and you get a
`.md` file next to the original. The Markdown is also on your clipboard.

It works with PDF, DOCX, PPTX and TXT on 64-bit Windows 10 and 11. It needs no
internet, login or administrator rights.

## System requirements

- Windows 10 or Windows 11 (64-bit)
- No Python, Node.js, or admin rights required
- ~200 MB free disk space for installation (installer includes runtime and OCR data)

## Download

[![Download AnyMD for Windows](docs/download-button.svg)](https://github.com/agarwaljay716/AnyMD-Desktop/releases/latest/download/AnyMD-Setup-1.0.0.exe)

**New to GitHub?** You only need the green button above. You do not need an account, and you can ignore the files and code on this page.

The pictures below are simple illustrations, so your screen may look a little different.

### Step 1: Run the file you downloaded

If your browser says the file is not commonly downloaded, choose **Keep**.

![Double-click AnyMD-Setup-1.0.0.exe in the Downloads folder](docs/step-1-run.svg)

### Step 2: Allow it to run

The installer is not signed, so Windows may warn you. Continue only if you downloaded it from this page.

![Click More info, then Run anyway](docs/step-2-windows-warning.svg)

Then follow the installer until it finishes.

### Step 3: Convert a file

![Right-click a file, choose Show more options, then Convert to Markdown with AnyMD](docs/step-3-convert.svg)

### Step 4: Paste

![Press Ctrl and V to paste the Markdown](docs/step-4-paste.svg)

## How it works

```mermaid
flowchart TD
    A[Right-click one or more files] --> B[Convert to Markdown with AnyMD]
    B --> C{File type}
    C -->|PDF| D[Read text, OCR scanned pages]
    C -->|DOCX, PPTX, TXT| E[Read document content]
    D --> F{Conversion mode}
    E --> F
    F -->|Standard| G[Markdown]
    F -->|Smart Optimization| H[Remove artifacts and extra spacing]
    H --> G
    G --> I[Save .md file]
    I --> J{Auto-copy on?}
    J -->|Yes| K[Copy to clipboard]
    J -->|No| L[Show result message]
    K --> L
```

When several files are selected:

```mermaid
flowchart LR
    A[Selected files] --> B[First instance collects all paths]
    B --> C[One worker converts them]
    C --> D[One .md file for each]
    C --> E[One combined clipboard copy]
```

## 1. Build the installer

### On your PC

1. Extract the ZIP to a normal folder, such as `C:\AnyMD-Desktop`. Do not run it
   from inside the ZIP.
2. Double-click **`build.bat`**. If Windows shows "Windows protected your PC",
   choose **More info**, then **Run anyway**.
3. Wait for "Finished". The `release` folder opens with
   **`AnyMD-Setup-1.0.0.exe`** inside.

You need an internet connection for the build. The script does the rest:

- If 64-bit Python 3.12 is missing, it installs it for your user with `winget`.
  If that fails, install
  [Python 3.12](https://www.python.org/downloads/release/python-31210/) yourself
  and run `build.bat` again.
- It installs the pinned Python packages into a private `.venv` folder.
- It runs the tests, builds `AnyMD.exe` and runs a self-test on it.
- If Inno Setup 6 is missing, it downloads a private copy into `.tools`.

### On GitHub, without installing anything

1. Create a repository on GitHub and upload the contents of this folder,
   including the hidden `.github` folder.
2. Open **Actions**, choose **Build Windows installer**, then **Run workflow**.
   A push to `main` or `master` also starts it.
3. When it is green, open the run and download **AnyMD-Setup**.

The workflow also installs AnyMD on a clean Windows machine, checks the menu
entries, uninstalls it and checks that the entries are gone.

## 2. Install and use

1. Run `AnyMD-Setup-1.0.0.exe`.
2. Right-click a supported file and choose **Convert to Markdown with AnyMD**.
   On Windows 11 it is under **Show more options** (or press Shift+F10).
3. A message in the corner shows the result, with links to the file and folder.

To convert several files, select them all and right-click one of them. Each file
gets its own `.md` file. The clipboard gets one combined document with a heading
per file.

### Open the app

Open **AnyMD Settings** from the Start menu. You can convert files by right-clicking them in File Explorer, or use **Choose files to convert...** inside the app to pick files with the standard Windows file dialog.

### Settings

| Setting | Choices |
| --- | --- |
| Conversion mode | **Standard** (default) keeps the content as it is. **Smart Optimization** also removes invisible characters, repeated neighbours and extra spacing. It never changes wording or code. |
| Where to save | Beside the original (default), or always in one folder |
| Copy automatically | On (default) or off |

### Uninstall

Open Windows **Settings > Apps**, find **AnyMD Desktop** and choose
**Uninstall**. This removes the program, all menu entries, settings and logs.
Your converted files stay.

## 3. Test

Run `build.bat` once, then double-click `run_tests.bat` whenever you change the
code. The tests cover all file types, names with spaces and non-English letters,
damaged and password-protected files, and multiple selection.

The automatic tests cannot click in Explorer, so check this by hand once:

- [ ] One PDF, DOCX, PPTX and TXT each
- [ ] A file with spaces and Hindi letters in its name
- [ ] 20 files selected at once give one message and one combined copy
- [ ] Converting the same file twice gives `name.md` and `name (2).md`
- [ ] A long scanned PDF shows progress, and **Cancel** stops it
- [ ] After uninstalling, the menu entry is gone

## 4. Share

Send people only `AnyMD-Setup-1.0.0.exe`. They do not need Python.

- **Windows warning:** the installer is not signed, so SmartScreen may show
  "Windows protected your PC". People can choose **More info**, then **Run
  anyway**. A code signing certificate removes or reduces this warning.
- **License:** AnyMD contains PyMuPDF. If you share AnyMD, you must also offer
  its complete source code under the AGPL, or buy a commercial license from
  Artifex. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- **New version:** change `VERSION` in `anymd/__init__.py` and build again.

The entry in the first Windows 11 menu needs a certificate. The source and steps
are in [win11-menu/README.md](win11-menu/README.md).

## Problems

| Problem | Solution |
| --- | --- |
| `build.bat` stops | Read the message above "BUILD FAILED". Deleting `.venv` and starting again fixes many package problems. |
| The menu entry is missing | On Windows 11, look under **Show more options**. Otherwise restart Windows Explorer in Task Manager. |
| "No readable text was found" | The scan may be too blurred, or not in English. |
| Something else | See the log in `%LOCALAPPDATA%\AnyMD\Logs`. It has no document text, but can have file names. |

## Choices made where the request was open

- **No web app code:** the AnyMD ZIP was not attached, so the converters,
  optimizer and token counter are new.
- **OCR:** PyMuPDF already contains the Tesseract engine. Only its English data
  file is added, which keeps the installer small. Scanned PDFs still use it.
- **Tokens:** "before" is the plain text of the source and "after" is the final
  Markdown. Headings, tables and links add characters, so "after" can be higher.
- **Existing files:** `name (2).md`, `name (3).md` and so on are used.
- **Multiple files:** without code signing, Explorer starts one copy per file.
  The first copy collects all paths and the others close at once. One worker
  process then converts everything. The job ends when no new file has arrived
  for 1.5 seconds.
- **Two processes during a job:** the window and the conversion are separate, so
  the window never freezes and Cancel works at once.
- **Cancel:** finished files are kept and the clipboard is not changed.
- **Notification:** AnyMD draws its own message. It can show the token counts
  and links, and "Do not disturb" does not hide it.
- **Order:** files are sorted by name, with "part 2" before "part 10".
- **Latin-1:** such files are read as Windows-1252, which is Latin-1 plus curly
  quotes and the euro sign.
- **Repeated headers:** text in the top or bottom 12% of a PDF page is removed
  when it is on at least 30% of the pages, and on two or more.
- **Words split at a line end:** "exam-" and "ple" become "example" in PDFs. A
  real hyphen at that place is lost.
- **Extra content:** Word footnotes and text boxes, PowerPoint charts and
  SmartArt text, and image descriptions are included.
- **Settings and logs** are deleted by the uninstaller.

## Known limits

- PDFs contain no real structure, so headings, tables and columns are detected
  from the layout. Unusual layouts can be wrong.
- OCR reads English only. It cannot detect bold text or complex tables.
- Pictures are not copied into the Markdown.
- Word headers and footers are not included.
- Old `.doc` and `.ppt` files must be saved as `.docx` or `.pptx` first.
- There is no version for 32-bit Windows.

## Project folders

| Path | Content |
| --- | --- |
| `anymd/converters` | One module per file type |
| `anymd/services` | Smart Optimization and token counting |
| `anymd/ui` | Progress, notification and settings windows |
| `anymd/instance.py` | Collects a multi-file selection |
| `anymd/worker.py` | The process that converts the files |
| `assets` | Icon, OCR data and token vocabulary |
| `installer/AnyMD.iss` | Installer and menu entries |
| `win11-menu` | Optional Windows 11 main menu entry |
| `tests` | Automatic tests |
| `requirements*.txt` | Pinned packages, made from the `.in` files |

## Privacy and security

- Conversion runs locally on your computer. AnyMD does not upload your documents.
- No account, API key, or internet connection is required for conversion.
- AnyMD reads document content for conversion; it does not execute macros or embedded scripts.
- Settings and logs are stored per-user in `%APPDATA%\AnyMD` and `%LOCALAPPDATA%\AnyMD\Logs`.
- Uninstall removes the app, menu entries, settings, and logs. Converted Markdown files are not deleted.

## License

AnyMD Desktop is licensed under the GNU AGPL 3.0. See [LICENSE](LICENSE).
