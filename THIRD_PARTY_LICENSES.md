# Third-party licenses

The full license texts are in the `licenses` folder. The installer copies them
to the program folder as well.

## Read this before you share AnyMD: PyMuPDF

PyMuPDF and the MuPDF library inside it are available under **two** licenses:

1. **GNU AGPL 3.0**, free of charge. If you give the program to other people,
   you must license the whole program under the AGPL and offer them its complete
   source code.
2. **A commercial license from [Artifex](https://artifex.com/licensing/)**. You
   need it to share AnyMD without publishing your source code.

This project uses the first option, so AnyMD Desktop is licensed under the AGPL
3.0 (see `LICENSE`). Using it on your own PC creates no obligations. If the code
is reused in the AnyMD web app, the AGPL applies there too, including for people
who only use it over a network.

This is a summary, not legal advice.

## Included in the installed program

| Component | Version | License |
| --- | --- | --- |
| PyMuPDF and MuPDF | 1.28.2 | AGPL 3.0 or Artifex commercial |
| Tesseract OCR engine (inside MuPDF) | as built by PyMuPDF | Apache 2.0 |
| Tesseract English data, `tessdata_fast` | main branch, December 2026 | Apache 2.0 |
| Leptonica (inside MuPDF) | as built by PyMuPDF | BSD 2-Clause |
| python-docx | 1.2.0 | MIT |
| python-pptx | 1.0.2 | MIT |
| tiktoken and the cl100k_base vocabulary | 0.14.0 | MIT |
| regex | 2026.12.19 | Apache 2.0 and CNRI Python |
| lxml, with libxml2 and libxslt | 6.2.1 | BSD 3-Clause and MIT |
| Pillow | 13.0.0 | MIT-CMU |
| XlsxWriter | 3.3.7 | BSD 2-Clause |
| typing_extensions | 4.16.0 | PSF 2.0 |
| Python | 3.12 | PSF 2.0 |
| Tcl/Tk | 8.6 | Tcl/Tk license (BSD style) |
| PyInstaller start program | 6.22.3 | GPL 2.0 with an exception that allows any license for built programs |

## Used only for building or testing

| Component | Version | License |
| --- | --- | --- |
| Inno Setup | 6.7.3 | Inno Setup license |
| pytest | 9.2.0 | MIT |
| requests, urllib3, certifi, idna, charset-normalizer | see `requirements.txt` | Apache 2.0, MIT, MPL 2.0, BSD, MIT |

tiktoken lists `requests` as a dependency, so pip installs it. The finished
program does not contain it, because AnyMD never downloads anything.
