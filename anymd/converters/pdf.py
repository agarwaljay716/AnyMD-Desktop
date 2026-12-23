"""PDF files: typed text, tables and scanned pages.

The work has four steps:

1. Read every page into `Line` objects. Scanned pages go through OCR first.
2. Remove headers, footers and page numbers that repeat across pages.
3. Put the lines of each page into reading order, column by column.
4. Build headings, lists, code, tables and paragraphs from the lines.
"""

from __future__ import annotations

import logging
import math
import re
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from pathlib import Path

import pymupdf

from ..errors import (
    ConversionError,
    CorruptFileError,
    NoTextError,
    PasswordProtectedError,
)
from . import markdown as md
from . import ocr
from .base import Converted, Progress

log = logging.getLogger(__name__)

# Leaving out TEXT_PRESERVE_LIGATURES turns the "fi" ligature into two letters.
_TEXT_FLAGS = pymupdf.TEXT_PRESERVE_WHITESPACE | pymupdf.TEXT_MEDIABOX_CLIP
# Style bits of a text span, as documented by PyMuPDF.
_FLAG_SUPERSCRIPT = 1
_FLAG_ITALIC = 2
_FLAG_MONOSPACED = 8
_FLAG_BOLD = 16

_BULLET = re.compile(r"^\s*([•◦▪▫‣●○■□∙·➢➤✓✔❖\uf0b7\uf0a7\uf0d8\uf076\uf0fc]|[-–*](?=\s))\s*")
_NUMBER = re.compile(r"^\s*(\d{1,3}[.)])(?=\s|$)\s*")
_LETTER = re.compile(r"^\s*(\([a-zA-Z0-9]{1,4}\)|[a-z][.)]|[A-Z]\)|[ivx]{2,5}[.)])(?=\s|$)\s*")
_BOLD_NAME = re.compile(r"bold|black|heavy|semibold|demi", re.I)
_ITALIC_NAME = re.compile(r"italic|oblique", re.I)
_MONO_NAME = re.compile(r"cour|mono|consol|menlo|typewriter|cmtt", re.I)
_PAGE_NUMBER = re.compile(
    r"^\W*(?:page|p\.|pg\.?)?\s*(\d{1,4})(?:\s*(?:/|of)\s*\d{1,4})?\W*$", re.I
)
_CLEAR_PAGE_NUMBER = re.compile(
    r"^\W*(?:page\s*\d{1,4}(?:\s*(?:/|of)\s*\d{1,4})?|\d{1,4}\s*(?:/|of)\s*\d{1,4})\W*$",
    re.I,
)
_CJK = re.compile(r"[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]")
_SENTENCE_END = (".", "!", "?", ":", ";", "。", "！", "？", "।", "…", '."', ".”", ".)")
_EDGE = 0.12  # Headers and footers sit in the top and bottom 12% of a page.


@dataclass
class Line:
    segments: list[md.Segment]
    x0: float
    y0: float
    x1: float
    y1: float
    size: float
    page: int = 0
    table: str = ""  # Finished Markdown when this "line" stands for a table.
    is_ocr: bool = False
    col_left: float = 0.0
    col_right: float = 0.0

    @property
    def text(self) -> str:
        return "".join(segment.text for segment in self.segments)

    @property
    def middle(self) -> float:
        return (self.y0 + self.y1) / 2

    def all_have(self, attribute: str) -> bool:
        visible = [s for s in self.segments if s.text.strip()]
        return bool(visible) and all(getattr(s, attribute) for s in visible)


@dataclass
class PageText:
    number: int
    height: float
    lines: list[Line]
    raw_text: str
    is_ocr: bool = False


@dataclass
class Block:
    kind: str  # heading, paragraph, item, code or table
    segments: list[md.Segment] = field(default_factory=list)
    level: int = 0
    marker: str = ""
    text: str = ""
    lines: list[Line] = field(default_factory=list)


def convert(path: Path, progress: Progress) -> Converted:
    pymupdf.TOOLS.mupdf_display_errors(False)
    pymupdf.TOOLS.mupdf_display_warnings(False)
    try:
        document = pymupdf.open(path, filetype="pdf")
    except Exception as error:
        raise CorruptFileError(
            "The PDF could not be opened. It may be damaged or incomplete."
        ) from error

    with document:
        if document.needs_pass:
            raise PasswordProtectedError(
                "The PDF is password-protected. Save a copy without a password, "
                "then convert that copy."
            )
        total = document.page_count
        if total == 0:
            raise CorruptFileError("The PDF has no pages. It may be damaged.")

        pages: list[PageText] = []
        failed: list[int] = []
        for index in range(total):
            progress(index, total, f"Page {index + 1} of {total}")
            try:
                pages.append(_read_page(document, index, progress))
            except (ConversionError, MemoryError):
                raise
            except Exception:  # One damaged page must not lose the others.
                log.exception("Page %d could not be read", index + 1)
                failed.append(index + 1)
        progress(total, total, "Building Markdown")

    if len(failed) == total:
        raise CorruptFileError("No page of the PDF could be read. It may be damaged.")
    raw_text = "\n".join(page.raw_text for page in pages)
    if not raw_text.strip():
        raise NoTextError("No readable text was found in this PDF.")

    notes = []
    scanned = sum(page.is_ocr for page in pages)
    if scanned:
        notes.append(f"Text recognition (OCR) was used on {_pages(scanned)}.")
    if failed:
        numbers = ", ".join(map(str, failed[:8])) + (", …" if len(failed) > 8 else "")
        notes.append(f"Damaged pages were skipped: {numbers}.")
    return Converted(pages_to_markdown(pages), raw_text, notes)


def _pages(count: int) -> str:
    return "1 page" if count == 1 else f"{count} pages"


# --- Step 1: read pages ------------------------------------------------------


def _read_page(document: pymupdf.Document, index: int, progress: Progress) -> PageText:
    page = document[index]
    raw_text = page.get_text(flags=_TEXT_FLAGS)
    if _needs_ocr(page, raw_text):
        total = document.page_count
        progress(index, total, f"Recognizing text on page {index + 1} of {total}")
        with ocr.recognize(ocr.render_page(page)) as recognized:
            result = read_ocr_page(recognized[0], index)
        if _letters(result.raw_text) > _letters(raw_text):
            return result

    links = [
        (pymupdf.Rect(link["from"]), link["uri"])
        for link in page.get_links()
        if link.get("uri")
    ]
    lines = _read_lines(page, index, links)
    tables = _ruled_tables(page, index)
    lines = [line for line in lines if not any(_inside(line, t) for t in tables)]
    return PageText(index, page.rect.height, lines + tables, raw_text)


def read_ocr_page(page: pymupdf.Page, number: int) -> PageText:
    """Turn a page made by ocr.recognize() into lines."""
    lines = _read_lines(page, number, [])
    for line in lines:
        line.is_ocr = True
        # OCR cannot tell styles apart, so ignore the font of the text layer.
        line.segments = [md.Segment(line.text)]
    raw_text = page.get_text(flags=_TEXT_FLAGS)
    return PageText(number, page.rect.height, lines, raw_text, is_ocr=True)


def _letters(text: str) -> int:
    return sum(character.isalnum() for character in text)


def _needs_ocr(page: pymupdf.Page, text: str) -> bool:
    letters = _letters(text)
    unreadable = text.count("\ufffd")
    if unreadable > 20 and unreadable > letters * 0.3:
        return True  # The fonts have no usable character map.
    if letters >= 80:
        return False
    area = abs(page.rect) or 1.0
    covered = sum(
        abs(pymupdf.Rect(image["bbox"]) & page.rect) for image in page.get_image_info()
    )
    # A few letters on a full-page image are usually a stamp from a scanner app.
    if covered / area > (0.3 if letters < 16 else 0.8):
        return True
    # Some programs export text as drawn shapes.
    return letters == 0 and len(page.get_cdrawings()) > 30


def _read_lines(page: pymupdf.Page, number: int, links: list) -> list[Line]:
    lines: list[Line] = []
    rotated: list[Line] = []
    for block in page.get_text("dict", flags=_TEXT_FLAGS)["blocks"]:
        for raw in block.get("lines", []):
            line = _make_line(raw, number, links)
            if line is None:
                continue
            horizontal = abs(raw["dir"][1]) < 0.1 and raw["dir"][0] > 0
            (lines if horizontal else rotated).append(line)
    lines = _join_rows(lines)
    if rotated:
        # Sideways text has no place in the reading order, so it goes last.
        bottom = page.rect.height
        for offset, line in enumerate(rotated):
            line.y0 = bottom + offset * 3 * line.size
            line.y1 = line.y0 + line.size
            line.x0, line.x1 = 0.0, page.rect.width
        lines.extend(rotated)
    return lines


def _make_line(raw: dict, number: int, links: list) -> Line | None:
    segments: list[md.Segment] = []
    sizes: Counter[float] = Counter()
    for span in raw["spans"]:
        text = span["text"]
        if not text:
            continue
        font, flags = span["font"], span["flags"]
        x0, y0, x1, y1 = span["bbox"]
        center = pymupdf.Point((x0 + x1) / 2, (y0 + y1) / 2)
        link = next((uri for rect, uri in links if center in rect), "")
        segments.append(
            md.Segment(
                text,
                bold=bool(flags & _FLAG_BOLD) or bool(_BOLD_NAME.search(font)),
                italic=bool(flags & _FLAG_ITALIC)
                or bool(_ITALIC_NAME.search(font)),
                code=bool(flags & _FLAG_MONOSPACED)
                or bool(_MONO_NAME.search(font)),
                superscript=bool(flags & _FLAG_SUPERSCRIPT),
                link=link,
            )
        )
        sizes[round(span["size"] * 2) / 2] += len(text.strip())
    if not "".join(segment.text for segment in segments).strip():
        return None
    if all(s.superscript for s in segments if s.text.strip()):
        for segment in segments:
            segment.superscript = False
    x0, y0, x1, y1 = raw["bbox"]
    size = sizes.most_common(1)[0][0] or max(1.0, y1 - y0)
    return Line(segments, x0, y0, x1, y1, size, page=number)


def _rows(lines: list[Line]) -> list[list[Line]]:
    """Group lines that stand beside each other, from top to bottom."""
    rows: list[list[Line]] = []
    for line in sorted(lines, key=lambda item: (item.middle, item.x0)):
        if rows:
            first = rows[-1][0]
            limit = 0.4 * min(line.y1 - line.y0, first.y1 - first.y0)
            if not line.table and not first.table and line.middle - first.middle < limit:
                rows[-1].append(line)
                continue
        rows.append([line])
    for row in rows:
        row.sort(key=lambda item: item.x0)
    return rows


def _join_rows(lines: list[Line]) -> list[Line]:
    """Join parts of one text line that the PDF stores separately."""
    joined: list[Line] = []
    for row in _rows(lines):
        current = row[0]
        for part in row[1:]:
            gap = part.x0 - current.x1
            limit = max(current.size, part.size)
            if _is_lone_marker(current.text):
                limit *= 4
            if gap < limit:
                if gap > 0.1 * part.size and not current.text.endswith(" "):
                    current.segments.append(md.Segment(" "))
                current.segments.extend(part.segments)
                current.x1 = max(current.x1, part.x1)
                current.y0 = min(current.y0, part.y0)
                current.y1 = max(current.y1, part.y1)
                if not _is_lone_marker(current.text):
                    current.size = max(current.size, part.size)
            else:
                joined.append(current)
                current = part
        joined.append(current)
    return joined


def _is_lone_marker(text: str) -> bool:
    return any(
        (match := pattern.match(text)) and not text[match.end() :].strip()
        for pattern in (_BULLET, _NUMBER, _LETTER)
    )


# --- Tables ------------------------------------------------------------------


def _ruled_tables(page: pymupdf.Page, number: int) -> list[Line]:
    """Find tables drawn with lines or filled cells."""
    drawings = len(page.get_cdrawings())
    if not 0 < drawings < 20_000:
        return []
    try:
        found = page.find_tables().tables
    except Exception:  # A table finder error must not lose the page text.
        log.exception("Table search failed on page %d", number + 1)
        return []

    tables: list[Line] = []
    for item in found:
        rows = [[_cell_text(cell) for cell in row] for row in item.extract()]
        cells = [cell for row in rows for cell in row]
        filled = sum(bool(cell) for cell in cells)
        columns = max((len(row) for row in rows), default=0)
        if len(rows) < 2 or columns < 2 or filled < max(3, 0.3 * len(cells)):
            continue  # A frame around normal text is not a table.
        rendered = md.table(rows)
        if rendered:
            tables.append(_table_line(rendered, item.bbox, number))
    return tables


def _table_line(rendered: str, bbox, number: int, is_ocr: bool = False) -> Line:
    x0, y0, x1, y1 = bbox
    return Line([], x0, y0, x1, y1, 10.0, page=number, table=rendered, is_ocr=is_ocr)


def _cell_text(cell: str | None) -> str:
    return md.escape_text(" ".join((cell or "").split()))


def _inside(line: Line, table: Line) -> bool:
    x = (line.x0 + line.x1) / 2
    return table.x0 <= x <= table.x1 and table.y0 <= line.middle <= table.y1


def _find_borderless_tables(lines: list[Line]) -> list[Line]:
    """Replace groups of aligned rows with short cells by one table line."""
    result: list[Line] = []
    group: list[list[Line]] = []

    def flush() -> None:
        if _is_table(group):
            cells = [cell for row in group for cell in row]
            bbox = (
                min(c.x0 for c in cells),
                min(c.y0 for c in cells),
                max(c.x1 for c in cells),
                max(c.y1 for c in cells),
            )
            rendered = md.table([[_cell_text(c.text) for c in row] for row in group])
            result.append(_table_line(rendered, bbox, cells[0].page, cells[0].is_ocr))
        else:
            result.extend(cell for row in group for cell in row)
        group.clear()

    for row in _rows(lines):
        if len(row) < 2 or any(cell.table for cell in row):
            flush()
            result.extend(row)
            continue
        if group and not _same_grid(group[-1], row):
            flush()
        group.append(row)
    flush()
    return result


def _same_grid(above: list[Line], row: list[Line]) -> bool:
    if len(above) != len(row):
        return False
    if row[0].y0 - above[0].y1 > 2.5 * row[0].size:
        return False
    return all(
        abs(a.x0 - b.x0) < 5
        or abs(a.x1 - b.x1) < 5
        or abs((a.x0 + a.x1) - (b.x0 + b.x1)) < 10
        for a, b in zip(above, row)
    )


def _is_table(group: list[list[Line]]) -> bool:
    if len(group) < 3:
        return False
    cells = [cell.text.strip() for row in group for cell in row]
    if any(_BULLET.match(cell) for cell in cells):
        return False
    # Long cells mean that this is normal text in columns.
    limit = 30 if len(group[0]) > 2 else 20
    return statistics.mean(map(len, cells)) <= limit


# --- Step 2: repeated headers and footers ------------------------------------


def _remove_repeated(pages: list[PageText], body_size: float) -> None:
    total = len(pages)
    exact: dict[tuple, set[int]] = defaultdict(set)
    counting: dict[tuple, set[int]] = defaultdict(set)
    keys: dict[int, tuple[tuple, list[tuple]]] = {}

    for index, page in enumerate(pages):
        for line in page.lines:
            if line.table or not _at_edge(line, page):
                continue
            text = " ".join(line.text.casefold().split())
            at_top = line.middle < page.height / 2
            exact_key = (text, at_top)
            # A number that grows with each page has a constant distance to
            # the page index, for example "Report, page 7".
            pattern = re.sub(r"\d+", "#", text)
            count_keys = [
                (pattern, at_top, position, int(number) - page.number)
                for position, number in enumerate(re.findall(r"\d{1,9}", text))
            ]
            exact[exact_key].add(index)
            for key in count_keys:
                counting[key].add(index)
            keys[id(line)] = (exact_key, count_keys)

    needed = max(2, math.ceil(total * 0.3))
    for page in pages:
        kept = []
        for line in page.lines:
            if id(line) in keys:
                exact_key, count_keys = keys[id(line)]
                repeated = total > 1 and len(exact[exact_key]) >= needed
                # Large text such as "Chapter 1" is a heading, not a footer.
                small = line.size <= body_size * 1.15
                counts = total > 1 and small and any(
                    len(counting[key]) >= needed for key in count_keys
                )
                stated = bool(_CLEAR_PAGE_NUMBER.match(line.text)) and small
                lone = total > 1 and _is_page_index(line, page) and small
                if repeated or counts or stated or lone:
                    continue
            kept.append(line)
        page.lines = kept


def _at_edge(line: Line, page: PageText) -> bool:
    return line.y1 < page.height * _EDGE or line.y0 > page.height * (1 - _EDGE)


def _is_page_index(line: Line, page: PageText) -> bool:
    match = _PAGE_NUMBER.match(line.text)
    return bool(match) and int(match.group(1)) == page.number + 1


# --- Step 3: reading order ---------------------------------------------------


def _reading_order(lines: list[Line], depth: int = 0) -> list[Line]:
    gutter = _find_gutter(lines) if len(lines) >= 6 and depth < 4 else None
    if gutter is None:
        return _single_column(lines)

    ordered: list[Line] = []
    columns: list[Line] = []
    wide: list[Line] = []

    def flush_columns() -> None:
        left = [line for line in columns if (line.x0 + line.x1) / 2 < gutter]
        right = [line for line in columns if (line.x0 + line.x1) / 2 >= gutter]
        ordered.extend(_reading_order(left, depth + 1))
        ordered.extend(_reading_order(right, depth + 1))
        columns.clear()

    def flush_wide() -> None:
        ordered.extend(_single_column(wide))
        wide.clear()

    # Lines that cross the gutter, such as a title, split the page into bands.
    for line in sorted(lines, key=lambda item: item.middle):
        if line.x0 < gutter - 2 and line.x1 > gutter + 2:
            flush_columns()
            wide.append(line)
        else:
            flush_wide()
            columns.append(line)
    flush_columns()
    flush_wide()
    return ordered


def _single_column(lines: list[Line]) -> list[Line]:
    if not lines:
        return []
    left = min(line.x0 for line in lines)
    right = max(line.x1 for line in lines)
    ordered = [line for row in _rows(lines) for line in row]
    for line in ordered:
        line.col_left, line.col_right = left, right
    return ordered


def _find_gutter(lines: list[Line]) -> float | None:
    """Return the x position of an empty strip between two text columns."""
    left = min(line.x0 for line in lines)
    right = max(line.x1 for line in lines)
    width = right - left
    if width < 100:
        return None

    size = statistics.median(line.size for line in lines)
    allowed = 0.35 * len(lines)
    step = 2.0
    runs: list[tuple[int, float, float]] = []  # (crossings, -width, center)
    start = position = left + 0.15 * width
    previous: int | None = None
    end = left + 0.85 * width
    while position <= end + step:
        crossing = (
            sum(line.x0 < position < line.x1 for line in lines) if position <= end else None
        )
        if crossing != previous:
            if previous is not None and previous <= allowed:
                length = position - start
                if length >= max(6.0, 0.7 * size):
                    runs.append((previous, -length, (start + position - step) / 2))
            start, previous = position, crossing
        position += step

    for _, _, center in sorted(runs):
        if _separates_columns(lines, center):
            return center
    return None


def _separates_columns(lines: list[Line], x: float) -> bool:
    sides = (
        [line for line in lines if line.x1 <= x + 2],
        [line for line in lines if line.x0 >= x - 2],
    )
    if any(len(side) < 3 for side in sides):
        return False
    # Real columns contain text. Markers or short values are not a column.
    for side in sides:
        texts = [line for line in side if not line.table]
        if texts and statistics.median(len(line.text.strip()) for line in texts) < 12:
            return False
    top = max(min(line.y0 for line in side) for side in sides)
    bottom = min(max(line.y1 for line in side) for side in sides)
    shorter = min(
        max(line.y1 for line in side) - min(line.y0 for line in side) for side in sides
    )
    return bottom - top > 0.5 * shorter


# --- Step 4: build Markdown --------------------------------------------------


def pages_to_markdown(pages: list[PageText]) -> str:
    typed = [line for page in pages if not page.is_ocr for line in page.lines]
    body_size = _body_size(typed)
    _remove_repeated(pages, body_size or 1000.0)

    lines: list[Line] = []
    for page in pages:
        lines.extend(_reading_order(_find_borderless_tables(page.lines)))
    typed = [line for line in lines if not line.is_ocr]
    builder = _Builder(
        body_size=body_size,
        levels=_heading_levels(typed, body_size),
        ocr_sizes={page.number: _body_size(page.lines) for page in pages if page.is_ocr},
        # In a document typed in one monospaced font, that font means nothing.
        use_code=_share(typed, "code") < 0.6,
        use_bold=_share(typed, "bold") < 0.6,
    )
    for index, line in enumerate(lines):
        builder.add(line, lines[index + 1] if index + 1 < len(lines) else None)
    return _write(builder.blocks)


def _body_size(lines: list[Line]) -> float:
    counts: Counter[float] = Counter()
    for line in lines:
        if not line.table:
            counts[line.size] += len(line.text.strip())
    return counts.most_common(1)[0][0] if counts else 0.0


def _share(lines: list[Line], attribute: str) -> float:
    total = marked = 0
    for line in lines:
        for segment in line.segments:
            length = len(segment.text.strip())
            total += length
            marked += length if getattr(segment, attribute) else 0
    return marked / total if total else 0.0


def _heading_levels(lines: list[Line], body_size: float) -> list[float]:
    """Return heading font sizes from large to small. The index is the level."""
    counts: Counter[float] = Counter()
    for line in lines:
        if not line.table:
            counts[line.size] += len(line.text.strip())
    total = sum(counts.values())
    sizes: list[float] = []
    for size in sorted(counts, reverse=True):
        if size < body_size * 1.12:
            break
        if total > 600 and counts[size] > 0.3 * total:
            continue  # That much text is not a heading.
        if not sizes or sizes[-1] - size > 0.75:
            sizes.append(size)
    return sizes[:5]


class _Builder:
    """Turns ordered lines into blocks."""

    def __init__(
        self,
        body_size: float,
        levels: list[float],
        ocr_sizes: dict[int, float],
        use_code: bool,
        use_bold: bool,
    ) -> None:
        self.blocks: list[Block] = []
        self._body_size = body_size
        self._levels = levels
        self._ocr_sizes = ocr_sizes
        self._use_code = use_code
        self._use_bold = use_bold
        self._indents: list[float] = []
        self._previous: Line | None = None

    def add(self, line: Line, following: Line | None) -> None:
        if not self._use_code or not self._use_bold:
            line.segments = [
                replace(s, code=s.code and self._use_code, bold=s.bold and self._use_bold)
                for s in line.segments
            ]
        previous, self._previous = self._previous, line
        if line.table:
            self._indents = []
            self.blocks.append(Block("table", text=line.table))
            return
        if line.all_have("code"):
            self._add_code(line, previous)
            return

        level = self._heading_level(line, previous, following)
        if level:
            self._add_heading(line, previous, level)
            return
        if self._add_item(line, previous):
            return

        last = self.blocks[-1] if self.blocks else None
        if last and last.kind == "item" and self._continues_item(line, previous, last):
            _append(last, line)
        elif last and last.kind == "paragraph" and self._continues(line, previous, last):
            _append(last, line)
        else:
            self._indents = []
            self.blocks.append(Block("paragraph", _copy(line), lines=[line]))

    # Headings

    def _heading_level(
        self, line: Line, previous: Line | None, following: Line | None
    ) -> int:
        text = line.text.strip()
        if not any(character.isalpha() for character in text) or len(text) > 200:
            return 0
        if _BULLET.match(text):
            return 0
        if line.is_ocr:
            base = self._ocr_sizes.get(line.page) or line.size
            ratio = line.size / base
            if len(text) > 80 or ratio < 1.35:
                return 0
            return 1 if ratio >= 1.9 else 2
        for index, size in enumerate(self._levels):
            if line.size >= size - 0.75:
                return index + 1

        # A short bold line on its own is a heading in the body text size.
        if not line.all_have("bold") or len(text) > 90:
            return 0
        if text.endswith((".", ",", ";", ":")) or line.size < self._body_size * 0.95:
            return 0
        if previous and _adjacent(previous, line) and previous.all_have("bold"):
            if not (self.blocks and self.blocks[-1].kind == "heading"):
                return 0
        if following and _adjacent(line, following) and following.all_have("bold"):
            return 0
        return min(6, len(self._levels) + 1)

    def _add_heading(self, line: Line, previous: Line | None, level: int) -> None:
        self._indents = []
        last = self.blocks[-1] if self.blocks else None
        wrapped = (
            last is not None
            and last.kind == "heading"
            and last.level == level
            and previous is not None
            and _adjacent(previous, line)
            and abs(previous.size - line.size) < 0.75
            and not _NUMBER.match(line.text)
        )
        if wrapped:
            _append(last, line)
        else:
            self.blocks.append(Block("heading", _copy(line), level=level, lines=[line]))

    # Lists

    def _add_item(self, line: Line, previous: Line | None) -> bool:
        text = line.text
        marker = ""
        match = _BULLET.match(text)
        if match:
            marker = "-"
        elif match := _NUMBER.match(text):
            marker = match.group(1)
        elif match := _LETTER.match(text):
            marker = f"- {match.group(1)}"
        if not marker or match is None or not text[match.end() :].strip():
            return False
        if marker[0].isdigit() and self._is_wrapped_number(line, previous):
            return False

        x = line.x0 - line.col_left
        while self._indents and x < self._indents[-1] - 3:
            self._indents.pop()
        if not self._indents or x > self._indents[-1] + 3:
            self._indents.append(x)
        self.blocks.append(
            Block(
                "item",
                _drop_prefix(line.segments, match.end()),
                level=len(self._indents) - 1,
                marker=marker,
                lines=[line],
            )
        )
        return True

    def _is_wrapped_number(self, line: Line, previous: Line | None) -> bool:
        """A sentence may wrap just before a number, such as '… in version\n3. It'."""
        last = self.blocks[-1] if self.blocks else None
        return bool(
            last
            and last.kind == "paragraph"
            and previous
            and _adjacent(previous, line)
            and _is_full(previous)
            and not previous.text.rstrip().endswith(_SENTENCE_END)
        )

    def _continues_item(self, line: Line, previous: Line | None, item: Block) -> bool:
        if previous is None:
            return False
        first = item.lines[0]
        shift = (line.x0 - line.col_left) - (first.x0 - first.col_left)
        if _jumped(previous, line):
            return shift > 2 and _starts_lower(line) and not _ends_sentence(previous)
        if not _adjacent(previous, line):
            return False
        return shift > 2 or (_is_full(previous) and not _ends_sentence(previous))

    # Paragraphs and code

    def _continues(self, line: Line, previous: Line | None, block: Block) -> bool:
        if previous is None:
            return False
        if _jumped(previous, line):
            return _starts_lower(line) and not _ends_sentence(previous)
        if min(line.y1, previous.y1) - max(line.y0, previous.y0) > 0.5 * line.size:
            return True  # Both parts stand on the same row.
        if not _adjacent(previous, line):
            return False
        if abs(line.size - previous.size) > 0.15 * previous.size:
            return False
        if _ends_sentence(previous):
            # A short last line or a first-line indent starts a new paragraph.
            if line.x0 > previous.x0 + 0.9 * line.size and len(block.lines) > 1:
                return False
            return _is_full(previous)
        return True

    def _add_code(self, line: Line, previous: Line | None) -> None:
        self._indents = []
        last = self.blocks[-1] if self.blocks else None
        near = previous is not None and (
            _jumped(previous, line) or line.y0 - previous.y1 < 2.5 * line.size
        )
        if last and last.kind == "code" and near:
            last.lines.append(line)
        else:
            self.blocks.append(Block("code", lines=[line]))


def _jumped(previous: Line, line: Line) -> bool:
    """True when the text goes on in a new column or on a new page."""
    return line.page != previous.page or line.y0 < previous.y0 - previous.size


def _adjacent(previous: Line, line: Line) -> bool:
    if _jumped(previous, line) or previous.table or line.table:
        return False
    return line.y0 - previous.y1 < 0.65 * max(line.size, previous.size)


def _is_full(line: Line) -> bool:
    """True when the line reaches close to the right edge of its column."""
    return line.x1 > line.col_right - 0.2 * (line.col_right - line.col_left)


def _ends_sentence(line: Line) -> bool:
    return line.text.rstrip().endswith(_SENTENCE_END)


def _starts_lower(line: Line) -> bool:
    text = line.text.strip()
    return bool(text) and text[0].islower()


def _copy(line: Line) -> list[md.Segment]:
    return [replace(segment) for segment in line.segments]


def _drop_prefix(segments: list[md.Segment], length: int) -> list[md.Segment]:
    result = []
    for segment in segments:
        if length >= len(segment.text):
            length -= len(segment.text)
            continue
        result.append(replace(segment, text=segment.text[length:]))
        length = 0
    return result


def _append(block: Block, line: Line) -> None:
    """Add a wrapped line, repairing words that were split at the line end."""
    new = _copy(line)
    before = "".join(segment.text for segment in block.segments).rstrip()
    after = line.text.lstrip()
    while block.segments and not block.segments[-1].text.strip():
        block.segments.pop()
    last = block.segments[-1]
    last.text = last.text.rstrip()
    if new:
        new[0].text = new[0].text.lstrip()

    split_word = len(before) > 1 and before[-2].isalpha() and after[:1].islower()
    if before.endswith("\u00ad") or (before.endswith(("-", "\u2010")) and split_word):
        last.text = last.text[:-1]
    elif not (before and after and _CJK.match(before[-1]) and _CJK.match(after[0])):
        last.text += " "
    block.segments.extend(new)
    block.lines.append(line)


def _write(blocks: list[Block]) -> str:
    parts: list[str] = []
    previous = ""
    for block in blocks:
        if block.kind == "heading":
            text = "#" * block.level + " " + _one_line(block, ignore_bold=True)
        elif block.kind == "item":
            text = "    " * block.level + f"{block.marker} {_one_line(block)}"
        elif block.kind == "code":
            text = _write_code(block.lines)
        elif block.kind == "table":
            text = block.text
        else:
            text = md.escape_block_start(_one_line(block))
        if parts:
            parts.append("\n" if block.kind == previous == "item" else "\n\n")
        parts.append(text)
        previous = block.kind
    return "".join(parts)


def _one_line(block: Block, ignore_bold: bool = False) -> str:
    text = md.render(block.segments, ignore_bold=ignore_bold)
    return re.sub(r"[ \t\u00a0]+", " ", text).strip()


def _write_code(lines: list[Line]) -> str:
    """Rebuild the indentation of code from the position of each line."""
    left = min(line.x0 for line in lines)
    output = []
    previous: Line | None = None
    for line in lines:
        text = line.text.replace("\u00a0", " ").rstrip()
        width = (line.x1 - line.x0) / max(1, len(line.text))
        if previous and not _jumped(previous, line):
            if line.y0 - previous.y1 > 0.8 * line.size:
                output.append("")
        spaces = round((line.x0 - left) / width) if width > 0 else 0
        output.append(" " * spaces + text)
        previous = line
    return md.code_block("\n".join(output))
