"""Offline English OCR.

PyMuPDF contains the Tesseract engine, so only the language file is bundled.
"""

from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Iterator

import pymupdf

from ..errors import ConversionError
from ..paths import assets_dir

MAX_PIXELS = 40_000_000


@contextmanager
def _in_assets_folder() -> Iterator[None]:
    """Work inside the assets folder while OCR runs.

    Tesseract may fail to open paths with non-English letters, such as a
    Windows user name. A relative path avoids that problem.
    """
    previous = os.getcwd()
    os.chdir(assets_dir())
    try:
        yield
    finally:
        os.chdir(previous)


def recognize(pixmap: pymupdf.Pixmap) -> pymupdf.Document:
    """Run OCR and return a one-page PDF that contains the recognized text."""
    if not (assets_dir() / "tessdata" / "eng.traineddata").is_file():
        raise ConversionError("The OCR data is missing. Please reinstall AnyMD.")
    with _in_assets_folder():
        data = pixmap.pdfocr_tobytes(language="eng", tessdata="tessdata")
    return pymupdf.open(stream=data, filetype="pdf")


def render_page(page: pymupdf.Page) -> pymupdf.Pixmap:
    """Render a page for OCR at 300 dpi, or less for very large pages."""
    dpi = 300
    pixels = page.rect.width * page.rect.height * (dpi / 72) ** 2
    if pixels > MAX_PIXELS:
        dpi = max(72, int(dpi * (MAX_PIXELS / pixels) ** 0.5))
    return page.get_pixmap(dpi=dpi, colorspace=pymupdf.csRGB, alpha=False)
