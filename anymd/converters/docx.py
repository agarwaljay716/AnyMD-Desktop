"""Word documents."""

from __future__ import annotations

import re
from collections import defaultdict
from pathlib import Path
from typing import Iterator

import docx
from docx.oxml.ns import qn
from lxml import etree

from . import markdown as md
from .base import Converted, Progress
from .office import check_package

_CODE_STYLE = re.compile(r"code|preformatted|verbatim|source|plain text", re.I)
_QUOTE_STYLE = re.compile(r"quote|block text", re.I)
_MONO_FONT = re.compile(r"courier|mono|consol|menlo|lucida console|cascadia", re.I)
_HEADING_STYLE = re.compile(r"^heading (\d)$", re.I)
_LIST_STYLE = re.compile(r"^list (?:bullet|number) ([2-5])$", re.I)
_OFF = ("0", "false", "off", "none")

# Containers whose children are normal document content.
_WRAPPERS = {qn("w:ins"), qn("w:smartTag"), qn("w:customXml"), qn("w:moveTo")}
_MATH = "{http://schemas.openxmlformats.org/officeDocument/2006/math}"
_ALTERNATE = "{http://schemas.openxmlformats.org/markup-compatibility/2006}"
_TEXT_BOX = qn("w:txbxContent")


def convert(path: Path, progress: Progress) -> Converted:
    check_package(path, "word/", "Word")
    document = docx.Document(str(path))
    return _Reader(document, progress).read()


def _is_on(element) -> bool | None:
    """Read an on/off property. None means that it is not set."""
    if element is None:
        return None
    return (element.get(qn("w:val")) or "true").lower() not in _OFF


class _Reader:
    def __init__(self, document, progress: Progress) -> None:
        self._document = document
        self._part = document.part
        self._progress = progress
        self._styles = _Styles(document.styles.element)
        self._numbering = _Numbering(document.part)
        self._raw: list[str] = []
        self._notes_used: list[tuple[str, str]] = []
        self._field_stack: list[dict] = []

    def read(self) -> Converted:
        body = self._document.element.body
        blocks = self._blocks(body, report=True)
        blocks.extend(self._note_blocks())
        return Converted(_join(blocks), "\n".join(self._raw))

    # Blocks are (kind, text) pairs.

    def _blocks(self, container, report: bool = False) -> list[tuple[str, str]]:
        blocks: list[tuple[str, str]] = []
        elements = list(_flatten(container))
        for index, element in enumerate(elements):
            if report and index % 50 == 0:
                self._progress(index, len(elements), "Reading document")
            if element.tag == qn("w:p"):
                blocks.extend(self._paragraph(element))
            elif element.tag == qn("w:tbl"):
                blocks.extend(self._table(element))
        return blocks

    def _paragraph(self, element) -> list[tuple[str, str]]:
        properties = element.find(qn("w:pPr"))
        style_id = _value(properties, "w:pStyle")
        style = self._styles.name(style_id)
        segments = self._inline(element)
        plain = "".join(segment.text for segment in segments)
        self._raw.append(plain)

        boxes: list[tuple[str, str]] = []
        for box in _text_boxes(element):
            boxes.extend(self._blocks(box))

        list_info = self._list_info(properties, style_id)
        if not plain.strip():
            # A blank line inside code has meaning. Other blank lines do not.
            blank = [("code", "")] if _CODE_STYLE.search(style) else []
            return blank + boxes

        visible = [segment for segment in segments if segment.text.strip()]
        all_code = all(segment.code for segment in visible)
        level = self._heading_level(properties, style_id, style)
        if level:
            text = md.render(segments, ignore_bold=True)
            block = ("heading", "#" * level + " " + " ".join(text.split()))
        elif _CODE_STYLE.search(style) or (all_code and list_info is None):
            block = ("code", plain)
        elif list_info is not None:
            number_id, list_level, depth = list_info
            marker = self._numbering.marker(number_id, list_level)
            text = _soft_breaks(md.render(segments).strip())
            indent = "    " * depth
            text = text.replace("\n", "\n" + indent + "    ")
            block = ("item", f"{indent}{marker} {text}")
        elif _QUOTE_STYLE.search(style):
            text = _soft_breaks(md.render(segments, ignore_bold=False).strip())
            block = ("quote", "> " + text.replace("\n", "\n> "))
        else:
            lines = _soft_breaks(md.render(segments).strip())
            block = ("paragraph", md.escape_block_start(lines))
        return [block] + boxes

    def _heading_level(self, properties, style_id: str, style: str) -> int:
        match = _HEADING_STYLE.match(style)
        if match:
            return min(6, max(1, int(match.group(1))))
        if style.lower() == "title":
            return 1
        if style.lower() == "subtitle":
            return 2
        outline = _value(properties, "w:outlineLvl") or self._styles.inherited(
            style_id, "w:pPr", "w:outlineLvl"
        )
        # Level 9 means body text.
        return min(6, int(outline) + 1) if outline.isdigit() and int(outline) < 9 else 0

    def _list_info(self, properties, style_id: str) -> tuple[str, int, int] | None:
        """Return (numbering id, level, depth) when the paragraph is a list item."""
        own = properties.find(qn("w:numPr")) if properties is not None else None
        inherited = self._styles.inherited_element(style_id, "w:pPr", "w:numPr")
        number_id = _value(own, "w:numId") or _value(inherited, "w:numId")
        if not number_id or number_id == "0":
            return None
        level = _value(own, "w:ilvl") or _value(inherited, "w:ilvl") or "0"
        number_level = min(8, int(level)) if level.isdigit() else 0
        # "List Bullet 2" is indented by its style and not by its level.
        match = _LIST_STYLE.match(self._styles.name(style_id))
        depth = int(match.group(1)) - 1 if match and not number_level else number_level
        return number_id, number_level, depth

    # Inline content

    def _inline(self, element, link: str = "") -> list[md.Segment]:
        segments: list[md.Segment] = []
        for child in element:
            tag = child.tag
            if tag == qn("w:r"):
                segments.extend(self._run(child, link))
            elif tag == qn("w:hyperlink"):
                segments.extend(self._inline(child, self._link_target(child) or link))
            elif tag == qn("w:fldSimple"):
                target = _field_link(child.get(qn("w:instr")) or "")
                segments.extend(self._inline(child, target or link))
            elif tag in _WRAPPERS:
                segments.extend(self._inline(child, link))
            elif tag == qn("w:sdt"):
                content = child.find(qn("w:sdtContent"))
                if content is not None:
                    segments.extend(self._inline(content, link))
            elif isinstance(tag, str) and tag.startswith(_MATH):
                text = "".join(node.text or "" for node in child.iter(_MATH + "t"))
                segments.append(md.Segment(text))
        return segments

    def _link_target(self, element) -> str:
        relation = element.get(qn("r:id"))
        if not relation or relation not in self._part.rels:
            return ""
        target = self._part.rels[relation].target_ref
        anchor = element.get(qn("w:anchor"))
        return f"{target}#{anchor}" if anchor and "#" not in target else target

    def _run(self, run, link: str) -> list[md.Segment]:
        style = self._run_style(run)
        segments: list[md.Segment] = []

        def add(text: str) -> None:
            field_link = next((f["link"] for f in self._field_stack if f["link"]), "")
            segments.append(md.Segment(text, link=link or field_link, **style))

        for child in run:
            tag = child.tag
            if tag == qn("w:fldChar"):
                self._field(child.get(qn("w:fldCharType")))
            elif tag == qn("w:instrText"):
                if self._field_stack:
                    self._field_stack[-1]["code"] += child.text or ""
            elif tag == qn("w:t"):
                add(child.text or "")
            elif tag == qn("w:tab"):
                add("\t")
            elif tag in (qn("w:br"), qn("w:cr")):
                if child.get(qn("w:type")) in (None, "textWrapping"):
                    add("\n")
            elif tag == qn("w:noBreakHyphen"):
                add("-")
            elif tag == qn("w:sym"):
                code = child.get(qn("w:char")) or ""
                try:
                    add(chr(int(code, 16)))
                except ValueError:
                    pass
            elif tag in (qn("w:footnoteReference"), qn("w:endnoteReference")):
                kind = "footnotes" if tag == qn("w:footnoteReference") else "endnotes"
                self._notes_used.append((kind, child.get(qn("w:id")) or ""))
                # A private marker survives escaping and is replaced at the end.
                add(f"\ue000{len(self._notes_used)}\ue001")
            elif tag in (qn("w:drawing"), qn("w:pict"), qn("w:object")):
                for description in _image_descriptions(child):
                    add(f"[Image: {description}]")
        return segments

    def _field(self, kind: str | None) -> None:
        if kind == "begin":
            self._field_stack.append({"code": "", "link": ""})
        elif kind == "separate" and self._field_stack:
            field = self._field_stack[-1]
            field["link"] = _field_link(field["code"])
        elif kind == "end" and self._field_stack:
            self._field_stack.pop()

    def _run_style(self, run) -> dict:
        properties = run.find(qn("w:rPr"))
        style_id = _value(properties, "w:rStyle")

        def flag(name: str) -> bool:
            own = _is_on(properties.find(qn(name))) if properties is not None else None
            if own is None:
                own = _is_on(self._styles.inherited_element(style_id, "w:rPr", name))
            return bool(own)

        fonts = properties.find(qn("w:rFonts")) if properties is not None else None
        if fonts is None:
            fonts = self._styles.inherited_element(style_id, "w:rPr", "w:rFonts")
        font = (fonts.get(qn("w:ascii")) or "") if fonts is not None else ""
        name = self._styles.name(style_id)
        return {
            "bold": flag("w:b"),
            "italic": flag("w:i"),
            "strike": flag("w:strike"),
            "superscript": _value(properties, "w:vertAlign") == "superscript",
            "code": bool(_CODE_STYLE.search(name) or _MONO_FONT.search(font)),
        }

    # Tables

    def _table(self, element) -> list[tuple[str, str]]:
        rows: list[list[str]] = []
        table_rows = list(_children(element, "w:tr"))
        all_cells = [cell for row in table_rows for cell in _children(row, "w:tc")]
        if len(all_cells) == 1:
            # A one-cell table is a frame, often around code or a remark.
            return self._blocks(all_cells[0])
        for row in table_rows:
            cells: list[str] = []
            for cell in _children(row, "w:tc"):
                properties = cell.find(qn("w:tcPr"))
                span = _value(properties, "w:gridSpan")
                merge = properties.find(qn("w:vMerge")) if properties is not None else None
                continues = merge is not None and merge.get(qn("w:val")) != "restart"
                cells.append("" if continues else self._cell(cell))
                cells.extend([""] * (int(span) - 1 if span.isdigit() else 0))
            rows.append(cells)
        rendered = md.table(rows)
        return [("table", rendered)] if rendered else []

    def _cell(self, cell) -> str:
        """Render a cell on one line, because Markdown cells have no blocks."""
        parts: list[str] = []
        raw_start = len(self._raw)
        for element in _flatten(cell):
            if element.tag == qn("w:tbl"):
                for row in _children(element, "w:tr"):
                    texts = [self._cell(inner) for inner in _children(row, "w:tc")]
                    parts.append(" / ".join(text for text in texts if text))
                continue
            properties = element.find(qn("w:pPr"))
            segments = self._inline(element)
            self._raw.append("".join(segment.text for segment in segments))
            text = md.render(segments).strip()
            info = self._list_info(properties, _value(properties, "w:pStyle"))
            if text and info is not None:
                marker = self._numbering.marker(info[0], info[1])
                text = f"{'•' if marker == '-' else marker} {text}"
            if text:
                parts.append(text)
        raw = " ".join(self._raw[raw_start:])
        del self._raw[raw_start:]
        self._raw.append(raw)
        return "\n".join(parts)

    # Footnotes and endnotes

    def _note_blocks(self) -> list[tuple[str, str]]:
        notes = {kind: self._load_notes(kind) for kind in ("footnotes", "endnotes")}
        blocks = []
        for number, (kind, note_id) in enumerate(self._notes_used, start=1):
            text = notes[kind].get(note_id, "").strip()
            self._raw.append(text)
            blocks.append(("note", f"[^{number}]: {md.escape_text(text)}"))
        return blocks

    def _load_notes(self, kind: str) -> dict[str, str]:
        for relation in self._part.rels.values():
            if relation.is_external or not relation.reltype.endswith("/" + kind):
                continue
            parser = etree.XMLParser(resolve_entities=False, no_network=True)
            root = etree.fromstring(relation.target_part.blob, parser)
            return {
                note.get(qn("w:id")) or "": " ".join(
                    "".join(node.text or "" for node in paragraph.iter(qn("w:t")))
                    for paragraph in note.iter(qn("w:p"))
                )
                for note in root
            }
        return {}


class _Styles:
    """Looks up style names and properties, following "based on" links."""

    def __init__(self, element) -> None:
        self._styles = {
            style.get(qn("w:styleId")): style for style in element.iter(qn("w:style"))
        }
        self._default = next(
            (
                style_id
                for style_id, style in self._styles.items()
                if style.get(qn("w:type")) == "paragraph"
                and _is_on_value(style.get(qn("w:default")))
            ),
            "",
        )

    def name(self, style_id: str) -> str:
        style = self._styles.get(style_id)
        # Built-in style names are English in every language version of Word.
        return _value(style, "w:name") if style is not None else ""

    def inherited(self, style_id: str, group: str, name: str) -> str:
        element = self.inherited_element(style_id, group, name)
        return (element.get(qn("w:val")) or "") if element is not None else ""

    def inherited_element(self, style_id: str, group: str, name: str):
        seen = set()
        while style_id and style_id in self._styles and style_id not in seen:
            seen.add(style_id)
            style = self._styles[style_id]
            properties = style.find(qn(group))
            if properties is not None:
                element = properties.find(qn(name))
                if element is not None:
                    return element
            style_id = _value(style, "w:basedOn")
        return None


def _is_on_value(value: str | None) -> bool:
    return value is not None and value.lower() not in _OFF


class _Numbering:
    """Works out list markers and counts numbered items."""

    def __init__(self, part) -> None:
        self._formats: dict[str, dict[int, tuple[str, int]]] = {}
        self._counter_key: dict[str, str] = {}
        self._counts: dict[str, dict[int, int]] = defaultdict(dict)
        root = next(
            (
                relation.target_part.element
                for relation in part.rels.values()
                if not relation.is_external and relation.reltype.endswith("/numbering")
            ),
            None,
        )
        if root is None:
            return
        abstract = {
            item.get(qn("w:abstractNumId")): _levels(item)
            for item in root.findall(qn("w:abstractNum"))
        }
        for number in root.findall(qn("w:num")):
            number_id = number.get(qn("w:numId")) or ""
            abstract_id = _value(number, "w:abstractNumId")
            formats = dict(abstract.get(abstract_id, {}))
            overridden = False
            for override in number.findall(qn("w:lvlOverride")):
                level = int(override.get(qn("w:ilvl")) or 0)
                formats.update(_levels(override))
                start = _value(override, "w:startOverride")
                if start.isdigit():
                    formats[level] = (formats.get(level, ("decimal", 1))[0], int(start))
                    overridden = True
            self._formats[number_id] = formats
            # Lists share a count unless they are told to start again.
            self._counter_key[number_id] = (
                f"num:{number_id}" if overridden else f"abstract:{abstract_id}"
            )

    def marker(self, number_id: str, level: int) -> str:
        """Return the Markdown marker for the next item."""
        kind, start = self._formats.get(number_id, {}).get(level, ("bullet", 1))
        counts = self._counts[self._counter_key.get(number_id, number_id)]
        for deeper in [key for key in counts if key > level]:
            del counts[deeper]
        if kind in ("bullet", "none"):
            return "-"
        counts[level] = counts.get(level, start - 1) + 1
        return f"{counts[level]}."


def _levels(element) -> dict[int, tuple[str, int]]:
    result = {}
    for level in element.findall(qn("w:lvl")):
        start = _value(level, "w:start")
        result[int(level.get(qn("w:ilvl")) or 0)] = (
            _value(level, "w:numFmt") or "decimal",
            int(start) if start.isdigit() else 1,
        )
    return result


def _value(parent, name: str) -> str:
    element = parent.find(qn(name)) if parent is not None else None
    return (element.get(qn("w:val")) or "") if element is not None else ""


def _flatten(container) -> Iterator:
    """Yield paragraphs and tables, including those in content controls."""
    for child in container:
        if child.tag in (qn("w:p"), qn("w:tbl")):
            yield child
        elif child.tag == qn("w:sdt"):
            content = child.find(qn("w:sdtContent"))
            if content is not None:
                yield from _flatten(content)
        elif child.tag in _WRAPPERS:
            yield from _flatten(child)


def _children(element, name: str) -> Iterator:
    for child in element:
        if child.tag == qn(name):
            yield child
        elif child.tag == qn("w:sdt"):
            content = child.find(qn("w:sdtContent"))
            if content is not None:
                yield from _children(content, name)
        elif child.tag in _WRAPPERS:
            yield from _children(child, name)


def _text_boxes(paragraph) -> Iterator:
    """Yield text boxes once. Word stores a second copy for old versions."""
    for box in paragraph.iter(_TEXT_BOX):
        inside_fallback = nested = False
        for parent in box.iterancestors():
            if parent is paragraph:
                break
            inside_fallback |= parent.tag == _ALTERNATE + "Fallback"
            nested |= parent.tag == _TEXT_BOX
        if not inside_fallback and not nested:
            yield box


def _image_descriptions(element) -> Iterator[str]:
    if next(element.iter(_TEXT_BOX), None) is not None:
        return
    for node in element.iter():
        if isinstance(node.tag, str) and node.tag.endswith("}docPr"):
            description = " ".join((node.get("descr") or "").split())
            if description:
                yield description


def _field_link(code: str) -> str:
    match = re.match(r'\s*HYPERLINK\s+"([^"]+)"', code, re.I)
    return match.group(1) if match else ""


def _soft_breaks(text: str) -> str:
    """Write a line break inside a paragraph as a Markdown hard break."""
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    return "  \n".join(line for line in lines if line)


def _join(blocks: list[tuple[str, str]]) -> str:
    parts: list[str] = []
    code: list[str] = []

    def add(kind: str, text: str, previous: str) -> None:
        tight = kind == previous and kind in ("item", "note")
        joiner = "\n>\n" if kind == previous == "quote" else "\n" if tight else "\n\n"
        if parts:
            parts.append(joiner)
        parts.append(text)

    previous = ""
    for kind, text in [*blocks, ("end", "")]:
        if kind == "code":
            code.append(text)
            continue
        if code:
            joined = "\n".join(code).strip("\n")
            if joined.strip():
                add("code", md.code_block(joined), previous)
                previous = "code"
            code = []
        if kind != "end":
            add(kind, text, previous)
            previous = kind
    return re.sub("\ue000(\\d+)\ue001", r"[^\1]", "".join(parts))
