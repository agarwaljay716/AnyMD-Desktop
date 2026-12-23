import pymupdf
import pytest
from PIL import Image

from anymd.converters import convert
from anymd.errors import CorruptFileError, NoTextError


@pytest.mark.parametrize("extension", ["png", "jpg", "jpeg"])
def test_ocr(folder, extension):
    source = folder / f"photo größe.{extension}"
    with pymupdf.open() as document:
        page = document.new_page(width=500, height=200)
        page.insert_text((40, 80), "Invoice number 48213", fontsize=24)
        pixmap = page.get_pixmap(dpi=200)
    Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples).save(source)
    assert "Invoice number 48213" in convert(source).markdown


def test_blank_image(folder):
    source = folder / "blank.png"
    Image.new("RGB", (400, 300), "white").save(source)
    with pytest.raises(NoTextError):
        convert(source)


def test_corrupt_image(folder):
    source = folder / "broken.png"
    source.write_bytes(b"\x89PNG\r\n\x1a\nnot really")
    with pytest.raises(CorruptFileError):
        convert(source)
