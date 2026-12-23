import pymupdf
import pytest

from anymd.converters import convert
from anymd.errors import CorruptFileError, PasswordProtectedError

BODY = "This is a line of normal body text, number"


def add_body(page, x, y, count, label="", size=11):
    for number in range(count):
        page.insert_text((x, y + number * 14), f"{BODY} {label}{number}", fontsize=size)


def test_headings_and_lists(folder):
    source = folder / "headings é.pdf"
    with pymupdf.open() as document:
        page = document.new_page()
        page.insert_text((72, 120), "Main Title", fontsize=24)
        page.insert_text((72, 160), "Section One", fontsize=16)
        add_body(page, 72, 190, 6)
        page.insert_text((72, 300), "- first item", fontsize=11)
        page.insert_text((90, 314), "- nested item", fontsize=11)
        page.insert_text((72, 328), "- last item", fontsize=11)
        document.save(str(source))
    markdown = convert(source).markdown
    assert "# Main Title\n\n## Section One\n\n" in markdown
    assert "- first item\n    - nested item\n- last item" in markdown


def test_two_columns_are_read_one_after_the_other(folder):
    source = folder / "columns.pdf"
    with pymupdf.open() as document:
        page = document.new_page()
        page.insert_text((72, 130), "A Title Across Both Columns Of This Page", fontsize=22)
        for number in range(10):
            y = 170 + number * 14
            page.insert_text((60, y), f"Left column text line {number}", fontsize=10)
            page.insert_text((320, y), f"Right column text line {number}", fontsize=10)
        document.save(str(source))
    markdown = convert(source).markdown
    order = [
        markdown.index(text)
        for text in ("A Title", "Left column text line 0", "Left column text line 9",
                     "Right column text line 0", "Right column text line 9")
    ]
    assert order == sorted(order)


def test_repeated_headers_and_page_numbers_are_removed(folder):
    source = folder / "repeated.pdf"
    with pymupdf.open() as document:
        for number in range(1, 5):
            page = document.new_page()
            page.insert_text((72, 40), "ACME Confidential", fontsize=9)
            add_body(page, 72, 150, 5, label=f"{number}-")
            page.insert_text((280, 810), f"Page {number} of 4", fontsize=9)
        document.save(str(source))
    markdown = convert(source).markdown
    assert "ACME" not in markdown
    assert "of 4" not in markdown
    assert "4-4" in markdown


def test_ruled_table(folder):
    source = folder / "table.pdf"
    rows = [["Name", "City"], ["Asha", "Delhi"], ["Ben", "Berlin"]]
    with pymupdf.open() as document:
        page = document.new_page()
        for index in range(4):
            y = 200 + index * 24
            page.draw_line((72, y), (372, y))
        for index in range(3):
            x = 72 + index * 150
            page.draw_line((x, 200), (x, 272))
        for r, row in enumerate(rows):
            for c, text in enumerate(row):
                page.insert_text((80 + c * 150, 216 + r * 24), text, fontsize=11)
        document.save(str(source))
    assert "| Name | City |\n| --- | --- |\n| Asha | Delhi |" in convert(source).markdown


def test_scanned_page_uses_ocr(folder):
    source = folder / "scan.pdf"
    with pymupdf.open() as typed, pymupdf.open() as scanned:
        page = typed.new_page()
        page.insert_text((72, 120), "Quarterly Report", fontsize=26)
        add_body(page, 72, 170, 5)
        image = page.get_pixmap(dpi=200).tobytes("png")
        target = scanned.new_page()
        target.insert_image(target.rect, stream=image)
        scanned.save(str(source))
    result = convert(source)
    assert "Quarterly Report" in result.markdown
    assert "normal body text" in result.markdown
    assert any("OCR" in note for note in result.notes)


def test_password(folder):
    source = folder / "locked.pdf"
    with pymupdf.open() as document:
        add_body(document.new_page(), 72, 150, 2)
        document.save(
            str(source),
            encryption=pymupdf.PDF_ENCRYPT_AES_256,
            owner_pw="owner",
            user_pw="user",
        )
    with pytest.raises(PasswordProtectedError):
        convert(source)


def test_corrupt(folder):
    source = folder / "broken.pdf"
    source.write_bytes(b"this is not a pdf at all")
    with pytest.raises(CorruptFileError):
        convert(source)
