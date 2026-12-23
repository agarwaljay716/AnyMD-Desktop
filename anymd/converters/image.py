"""PNG and JPEG images, read with OCR."""

from __future__ import annotations

import io
from pathlib import Path

import pymupdf
from PIL import Image, ImageOps, UnidentifiedImageError

from ..errors import CorruptFileError, NoTextError
from . import ocr
from .base import Converted, Progress
from .pdf import pages_to_markdown, read_ocr_page

# Large photos are shrunk after loading, so Pillow's size guard is not needed
# for normal files. It still blocks images that would exhaust the memory.
Image.MAX_IMAGE_PIXELS = 200_000_000
_SMALL_SIDE = 1600


def convert(path: Path, progress: Progress) -> Converted:
    progress(0, 2, "Reading image")
    png = _prepare(path)
    progress(1, 2, "Recognizing text")
    pixmap = pymupdf.Pixmap(png)
    pixmap.set_dpi(300, 300)
    with ocr.recognize(pixmap) as document:
        page = read_ocr_page(document[0], number=0)
    if not any(character.isalnum() for character in page.raw_text):
        raise NoTextError("No readable text was found in this image.")
    return Converted(markdown=pages_to_markdown([page]), raw_text=page.raw_text)


def _prepare(path: Path) -> bytes:
    """Return the image as an upright RGB PNG of a size that suits OCR."""
    try:
        with Image.open(path, formats=("PNG", "JPEG")) as image:
            image.load()
            image = ImageOps.exif_transpose(image)
            if image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info:
                rgba = image.convert("RGBA")
                background = Image.new("RGBA", rgba.size, "white")
                image = Image.alpha_composite(background, rgba)
            image = image.convert("RGB")
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as error:
        raise CorruptFileError(
            "The image could not be read. It may be damaged or not a real PNG or JPEG."
        ) from error
    except Image.DecompressionBombError as error:
        raise CorruptFileError("The image is too large to be processed safely.") from error

    pixels = image.width * image.height
    scale = 1.0
    if pixels > ocr.MAX_PIXELS:
        scale = (ocr.MAX_PIXELS / pixels) ** 0.5
    elif max(image.size) < _SMALL_SIDE:
        scale = 2.0  # Screenshots have small letters. OCR reads larger ones better.
    if scale != 1.0:
        size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(size, Image.Resampling.LANCZOS)

    buffer = io.BytesIO()
    image.save(buffer, "PNG", compress_level=1)
    return buffer.getvalue()
