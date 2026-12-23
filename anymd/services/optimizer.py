"""Smart Optimization: removes waste without changing any wording.

It removes invisible characters, adjacent duplicates and extra spacing. Fenced
code, indented code and inline code are left exactly as they are.
"""

from __future__ import annotations

import re

_FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
_LIST_ITEM = re.compile(r"^\s*(?:[-+*]|\d{1,9}[.)])\s+")
_TABLE_ROW = re.compile(r"^\s*\|.*\|\s*$")
_TABLE_RULE = re.compile(r"^\s*\|(?:\s*:?-+:?\s*\|)+\s*$")
_INLINE_CODE = re.compile(r"(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)")
_RTL = re.compile(r"[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]")

_ALWAYS_INVISIBLE = re.compile(
    r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u00ad\u180e\u200b\u2060-\u2064\ufeff]"
)
_DIRECTION_MARKS = re.compile(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069]")
_JOINERS = re.compile(r"[\u200c\u200d]")
_ODD_SPACES = re.compile(r"[\u00a0\u1680\u2000-\u200a\u202f\u205f]")


def optimize(markdown: str) -> str:
    """Return an optimized copy of `markdown`."""
    text = markdown.replace("\r\n", "\n").replace("\r", "\n")
    output: list[str] = []
    for is_code, lines in _split_code(text.split("\n")):
        output.extend([("code", line) for line in lines] if is_code
                      else [("text", line) for line in _clean_lines(lines)])
    return _drop_duplicates(output)


def _split_code(lines: list[str]) -> list[tuple[bool, list[str]]]:
    """Split lines into (is_code, lines) groups."""
    groups: list[tuple[bool, list[str]]] = []

    def add(is_code: bool, line: str, start_new: bool = False) -> None:
        if start_new or not groups or groups[-1][0] != is_code:
            groups.append((is_code, []))
        groups[-1][1].append(line)

    fence = ""
    in_list = False
    in_indented_code = False
    previous_blank = True
    for line in lines:
        if fence:
            add(True, line)
            closing = _FENCE.match(line.strip())
            if (
                closing
                and closing.group(1)[0] == fence[0]
                and len(closing.group(1)) >= len(fence)
                and not closing.group(2).strip()
            ):
                fence = ""
                previous_blank = False
            continue

        # A fence inside a list item is indented, so indentation is ignored.
        opening = _FENCE.match(line.strip())
        if opening and not (opening.group(1)[0] == "`" and "`" in opening.group(2)):
            fence = opening.group(1)
            in_indented_code = False
            add(True, line, start_new=True)
            continue

        blank = not line.strip()
        indented = line.startswith(("    ", "\t"))
        if indented and not blank and not in_list and (previous_blank or in_indented_code):
            in_indented_code = True
            add(True, line)
        else:
            if not blank:
                in_indented_code = False
                if _LIST_ITEM.match(line):
                    in_list = True
                elif not line[0].isspace() and previous_blank:
                    in_list = False
            add(False, line)
        previous_blank = blank
    return groups


def _clean_lines(lines: list[str]) -> list[str]:
    cleaned: list[str] = []
    for index, line in enumerate(lines):
        if _TABLE_RULE.match(line):
            cleaned.append(_shorten_table_rule(line))
            continue
        next_has_text = index + 1 < len(lines) and bool(lines[index + 1].strip())
        # Two trailing spaces are a Markdown line break, so they have meaning.
        line_break = line.endswith("  ") and bool(line.strip()) and next_has_text
        result = _outside_inline_code(line).rstrip()
        cleaned.append(result + "  " if line_break and result else result)
    return cleaned


def _outside_inline_code(line: str) -> str:
    parts: list[str] = []
    position = 0
    for match in _INLINE_CODE.finditer(line):
        parts.append(_clean_text(line[position : match.start()], position == 0))
        parts.append(match.group(0))
        position = match.end()
    parts.append(_clean_text(line[position:], position == 0))
    return "".join(parts)


def _clean_text(text: str, at_line_start: bool) -> str:
    text = _ALWAYS_INVISIBLE.sub("", text)
    if not _RTL.search(text):
        text = _DIRECTION_MARKS.sub("", text)
    # Joiners shape letters in Hindi, Persian and similar scripts and build
    # some emoji, so they are only removed next to plain Latin text.
    text = _JOINERS.sub(lambda match: _keep_joiner(text, match), text)
    text = _ODD_SPACES.sub(" ", text)

    indent = ""
    if at_line_start:
        stripped = text.lstrip(" \t")
        indent = text[: len(text) - len(stripped)]
        text = stripped
    return indent + re.sub(r"[ \t]{2,}|\t", " ", text)


def _keep_joiner(text: str, match: re.Match[str]) -> str:
    before = text[match.start() - 1] if match.start() else ""
    after = text[match.end()] if match.end() < len(text) else ""
    needed = bool(before and after) and ord(before) > 0x24F and ord(after) > 0x24F
    return match.group(0) if needed else ""


def _shorten_table_rule(line: str) -> str:
    cells = []
    for cell in line.strip().strip("|").split("|"):
        cell = cell.strip()
        left = ":" if cell.startswith(":") else ""
        right = ":" if cell.endswith(":") else ""
        cells.append(f"{left}---{right}")
    return "| " + " | ".join(cells) + " |"


def _drop_duplicates(lines: list[tuple[str, str]]) -> str:
    """Join lines, dropping repeated neighbours and repeated blank lines.

    Table rows and code are kept, because equal rows can be real data.
    """
    blocks: list[tuple[bool, list[str]]] = []  # (protected, lines)
    current: list[str] = []
    protected = False
    after_blank = True
    glued: list[bool] = []  # True when a block had no blank line before it.

    def flush() -> None:
        nonlocal current, after_blank
        if current:
            blocks.append((protected, current))
            glued.append(not after_blank)
            current = []
            after_blank = False

    for kind, line in lines:
        is_code = kind == "code"
        if is_code != protected:
            flush()
            protected = is_code
        if not is_code and not line.strip():
            flush()
            after_blank = True
            continue
        if (
            not is_code
            and current
            and line.strip() == current[-1].strip()
            and not _TABLE_ROW.match(line)
        ):
            continue
        current.append(line)
    flush()

    result: list[str] = []
    previous: list[str] | None = None
    for (is_code, block), is_glued in zip(blocks, glued):
        key = [line.strip() for line in block]
        is_table = any(_TABLE_ROW.match(line) for line in block)
        if not is_code and not is_table and key == previous:
            continue
        previous = None if is_code or is_table else key
        if result and not is_glued:
            result.append("")
        result.extend(block)
    return "\n".join(result).rstrip() + "\n" if result else ""
