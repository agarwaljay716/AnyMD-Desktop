"""Checks that a finished build works: `AnyMD.exe --self-test report.txt`."""

from __future__ import annotations

import tempfile
import traceback
from pathlib import Path
from typing import Callable

from . import VERSION
from .output import save_markdown
from .pipeline import convert_file
from .settings import MODE_SMART


def run_self_test(report: Path) -> int:
    checks: list[tuple[str, Callable[[Path], None]]] = [
        ("TXT with a non-English name", _check_text),
        ("DOCX", _check_docx),
        ("PPTX", _check_pptx),
        ("PDF", _check_pdf),
        ("PNG with OCR", _check_ocr),
        ("Worker process", _check_worker),
    ]
    lines = [f"AnyMD {VERSION} self-test"]
    failed = False
    with tempfile.TemporaryDirectory(prefix="AnyMD self test ") as folder:
        for name, check in checks:
            try:
                check(Path(folder))
                lines.append(f"PASS  {name}")
            except Exception:
                failed = True
                lines.append(f"FAIL  {name}\n{traceback.format_exc()}")
    lines.append("RESULT: FAILED" if failed else "RESULT: PASSED")
    report.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return 1 if failed else 0


def _expect(text: str, *parts: str) -> None:
    for part in parts:
        if part not in text:
            raise AssertionError(f"{part!r} is missing in {text[:500]!r}")


def _check_text(folder: Path) -> None:
    source = folder / "मेरी फ़ाइल résumé.txt"
    source.write_bytes("Grüße\r\n日本語\r\n".encode("utf-16"))
    result = convert_file(str(source), MODE_SMART)
    _expect(result.markdown, "Grüße\n日本語\n")
    if result.tokens_after < 1:
        raise AssertionError("No tokens were counted")
    saved = save_markdown(source, result.markdown)
    _expect(saved.read_text(encoding="utf-8"), "日本語")


def _check_docx(folder: Path) -> None:
    import docx

    document = docx.Document()
    document.add_heading("Plan", level=1)
    document.add_paragraph("First", style="List Bullet")
    source = folder / "plan one.docx"
    document.save(str(source))
    _expect(convert_file(str(source), MODE_SMART).markdown, "# Plan", "- First")


def _check_pptx(folder: Path) -> None:
    import pptx

    presentation = pptx.Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[1])
    slide.shapes.title.text = "Launch"
    slide.placeholders[1].text = "Ready"
    source = folder / "launch.pptx"
    presentation.save(str(source))
    _expect(convert_file(str(source), MODE_SMART).markdown, "Slide 1: Launch", "- Ready")


def _sample_pdf(folder: Path) -> Path:
    import pymupdf

    source = folder / "sample.pdf"
    with pymupdf.open() as document:
        page = document.new_page()
        page.insert_text((72, 90), "Annual Report", fontsize=26)
        for number in range(8):
            text = "This is a line of normal body text for the test."
            page.insert_text((72, 140 + number * 14), text, fontsize=11)
        document.save(str(source))
    return source


def _check_pdf(folder: Path) -> None:
    result = convert_file(str(_sample_pdf(folder)), MODE_SMART)
    _expect(result.markdown, "# Annual Report", "normal body text")


def _check_ocr(folder: Path) -> None:
    import pymupdf

    image = folder / "scan.png"
    with pymupdf.open(str(_sample_pdf(folder))) as document:
        document[0].get_pixmap(dpi=200).save(str(image))
    _expect(convert_file(str(image), MODE_SMART).markdown, "Annual Report", "body text")


def _check_worker(folder: Path) -> None:
    import time

    from .pipeline import FileResult
    from .worker import Worker

    source = folder / "worker.txt"
    source.write_text("hello", encoding="utf-8")
    worker = Worker()
    try:
        worker.start_file(str(source), MODE_SMART)
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            for message in worker.poll():
                if isinstance(message, FileResult):
                    _expect(message.markdown, "hello")
                    return
            time.sleep(0.05)
        raise AssertionError("The worker process did not answer")
    finally:
        worker.stop()
