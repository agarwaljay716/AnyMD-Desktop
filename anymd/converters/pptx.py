"""PowerPoint presentations: one section per slide."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Iterator

import pptx
from lxml import etree
from pptx.enum.shapes import MSO_SHAPE_TYPE, PP_PLACEHOLDER
from pptx.oxml.ns import qn

from . import markdown as md
from .base import Converted, Progress
from .office import check_package

_TITLES = (PP_PLACEHOLDER.TITLE, PP_PLACEHOLDER.CENTER_TITLE, PP_PLACEHOLDER.VERTICAL_TITLE)
_SKIPPED = (PP_PLACEHOLDER.SLIDE_NUMBER, PP_PLACEHOLDER.FOOTER, PP_PLACEHOLDER.DATE)
# Text in these placeholders has bullets unless a paragraph turns them off.
_BULLETED = (PP_PLACEHOLDER.BODY, PP_PLACEHOLDER.OBJECT, PP_PLACEHOLDER.VERTICAL_BODY)
_MONO_FONT = re.compile(r"courier|mono|consol|menlo|lucida console|cascadia", re.I)


def convert(path: Path, progress: Progress) -> Converted:
    check_package(path, "ppt/", "PowerPoint")
    presentation = pptx.Presentation(str(path))
    slides = list(presentation.slides)
    sections: list[str] = []
    raw: list[str] = []
    has_text = False
    for number, slide in enumerate(slides, start=1):
        progress(number - 1, len(slides), f"Slide {number} of {len(slides)}")
        section, slide_raw = _slide(slide, number)
        sections.append(section)
        raw.extend(slide_raw)
        has_text = has_text or any(text.strip() for text in slide_raw)
    # Headings alone would hide the fact that nothing was found.
    markdown = "\n\n".join(sections) if has_text else ""
    return Converted(markdown, "\n".join(raw))


def _slide(slide, number: int) -> tuple[str, list[str]]:
    raw: list[str] = []
    title_shape = next(
        (shape for shape in slide.placeholders if shape.placeholder_format.type in _TITLES),
        None,
    )
    title = ""
    if title_shape is not None and title_shape.has_text_frame:
        title = " ".join(title_shape.text_frame.text.split())
        if title:
            raw.append(title)
    heading = f"## Slide {number}"
    parts = [f"{heading}: {md.escape_text(title)}" if title else heading]

    for shape in _shapes(slide.shapes):
        if title_shape is not None and shape.shape_id == title_shape.shape_id:
            continue
        text, plain = _shape(shape)
        if text:
            parts.append(text)
        if plain:
            raw.append(plain)

    if slide.has_notes_slide:
        frame = slide.notes_slide.notes_text_frame
        notes = _text(frame.paragraphs, bulleted=False) if frame is not None else ""
        if notes:
            parts.append("### Speaker notes\n\n" + notes)
            raw.append(frame.text)
    return "\n\n".join(parts), raw


def _shapes(shapes) -> Iterator:
    """Yield shapes from top to bottom, then from left to right."""

    def position(shape) -> tuple[int, int]:
        # Shapes that start at almost the same height count as one row.
        return (shape.top or 0) // 250_000, shape.left or 0

    for shape in sorted(shapes, key=position):
        if shape.is_placeholder and shape.placeholder_format.type in _SKIPPED:
            continue
        if _type(shape) == MSO_SHAPE_TYPE.GROUP:
            yield from _shapes(shape.shapes)
        else:
            yield shape


def _type(shape):
    try:
        return shape.shape_type
    except NotImplementedError:  # python-pptx does not know every shape type.
        return None


def _shape(shape) -> tuple[str, str]:
    """Return (Markdown, plain text) for one shape."""
    if getattr(shape, "has_table", False) and shape.has_table:
        return _table(shape.table)
    if getattr(shape, "has_chart", False) and shape.has_chart:
        return _chart(shape.chart)
    if shape.has_text_frame:
        placeholder = shape.placeholder_format.type if shape.is_placeholder else None
        text = _text(shape.text_frame.paragraphs, placeholder in _BULLETED)
        if text:
            return text, shape.text_frame.text
    diagram = _diagram(shape)
    if diagram:
        items = "\n".join(f"- {md.escape_text(text)}" for text in diagram)
        return items, "\n".join(diagram)

    names = [n for n in shape._element.iter() if str(n.tag).endswith("}cNvPr")]
    description = " ".join((names[0].get("descr") or "").split()) if names else ""
    pictures = (MSO_SHAPE_TYPE.PICTURE, MSO_SHAPE_TYPE.PLACEHOLDER)
    if description and _type(shape) in pictures:
        text = f"[Image: {md.escape_text(description)}]"
        return text, text
    return "", ""


def _text(paragraphs, bulleted: bool) -> str:
    parts: list[str] = []
    previous_item = False
    counters: dict[int, int] = {}
    code: list[str] = []

    def add(text: str, is_item: bool) -> None:
        nonlocal previous_item
        if parts:
            parts.append("\n" if is_item and previous_item else "\n\n")
        parts.append(text)
        previous_item = is_item

    def flush_code() -> None:
        if code:
            add(md.code_block("\n".join(code)), False)
            code.clear()

    for paragraph in paragraphs:
        segments = _segments(paragraph)
        plain = "".join(segment.text for segment in segments)
        if not plain.strip():
            continue
        if all(segment.code for segment in segments if segment.text.strip()):
            code.append(plain)
            continue
        flush_code()

        level = paragraph.level
        text = md.render(segments).strip()
        lines = [" ".join(line.split()) for line in text.split("\n")]
        lines = [line for line in lines if line]
        kind = _bullet_kind(paragraph, bulleted)
        for deeper in [key for key in counters if key > level]:
            del counters[deeper]
        if kind:
            if kind == "number":
                counters[level] = counters.get(level, _first_number(paragraph) - 1) + 1
                marker = f"{counters[level]}."
            else:
                counters.pop(level, None)
                marker = "-"
            indent = "    " * level
            add(f"{indent}{marker} " + f"  \n{indent}    ".join(lines), True)
        else:
            counters.clear()
            add(md.escape_block_start("  \n".join(lines)), False)
    flush_code()
    return "".join(parts)


def _bullet_kind(paragraph, default: bool) -> str:
    properties = paragraph._p.find(qn("a:pPr"))
    if properties is not None:
        if properties.find(qn("a:buNone")) is not None:
            return ""
        if properties.find(qn("a:buAutoNum")) is not None:
            return "number"
        if any(properties.find(qn(name)) is not None for name in ("a:buChar", "a:buBlip")):
            return "bullet"
    return "bullet" if default or paragraph.level > 0 else ""


def _first_number(paragraph) -> int:
    start = paragraph._p.find(qn("a:pPr")).find(qn("a:buAutoNum")).get("startAt")
    return int(start) if start and start.isdigit() else 1


def _segments(paragraph) -> list[md.Segment]:
    runs = {id(run._r): run for run in paragraph.runs}
    segments: list[md.Segment] = []
    # Runs, line breaks and fields must be read in their original order.
    for child in paragraph._p:
        if child.tag == qn("a:br"):
            segments.append(md.Segment("\n"))
        elif child.tag == qn("a:fld"):
            segments.append(md.Segment(child.findtext(qn("a:t")) or ""))
        elif child.tag == qn("a:r"):
            run = runs.get(id(child))
            if run is None:
                segments.append(md.Segment(child.findtext(qn("a:t")) or ""))
                continue
            try:
                link = run.hyperlink.address or ""
            except KeyError:  # The link points to a missing relationship.
                link = ""
            segments.append(
                md.Segment(
                    run.text,
                    bold=bool(run.font.bold),
                    italic=bool(run.font.italic),
                    code=bool(_MONO_FONT.search(run.font.name or "")),
                    link=link,
                )
            )
    return segments


def _table(table) -> tuple[str, str]:
    rows: list[list[str]] = []
    raw: list[str] = []
    for row in table.rows:
        cells = []
        for cell in row.cells:
            if cell.is_spanned:
                cells.append("")
                continue
            texts = [md.render(_segments(p)).strip() for p in cell.text_frame.paragraphs]
            cells.append("\n".join(text for text in texts if text))
        rows.append(cells)
        raw.append("\t".join(cell.text for cell in row.cells))
    return md.table(rows), "\n".join(raw)


def _chart(chart) -> tuple[str, str]:
    """Write the numbers behind a chart as a table."""
    rows: list[list[str]] = []
    try:
        plot = chart.plots[0]
        series = list(plot.series)
        rows.append(["", *(str(item.name or "") for item in series)])
        values = [list(item.values) for item in series]
        for index, category in enumerate(plot.categories):
            row = [str(category)]
            for column in values:
                value = column[index] if index < len(column) else None
                row.append("" if value is None else f"{value:g}")
            rows.append(row)
    except (AttributeError, IndexError, KeyError, NotImplementedError, TypeError, ValueError):
        rows = []  # Some chart types have no categories.
    title = ""
    if chart.has_title and chart.chart_title.has_text_frame:
        title = " ".join(chart.chart_title.text_frame.text.split())
    rendered = md.table([[md.escape_text(cell) for cell in row] for row in rows])
    text = "\n\n".join(part for part in (md.escape_text(title), rendered) if part)
    raw = "\n".join([title, *("\t".join(row) for row in rows)]).strip()
    return text, raw


def _diagram(shape) -> list[str]:
    """Return the text of a SmartArt diagram."""
    ids = next(
        (node for node in shape._element.iter() if str(node.tag).endswith("/diagram}relIds")),
        None,
    )
    relation = ids.get(qn("r:dm")) if ids is not None else None
    if not relation or relation not in shape.part.rels:
        return []
    parser = etree.XMLParser(resolve_entities=False, no_network=True)
    root = etree.fromstring(shape.part.rels[relation].target_part.blob, parser)
    texts = []
    for paragraph in root.iter(qn("a:p")):
        text = "".join(node.text or "" for node in paragraph.iter(qn("a:t")))
        if text.strip():
            texts.append(" ".join(text.split()))
    return texts
