"""Helpers that write valid Markdown."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable, Sequence


@dataclass
class Segment:
    """A piece of text with one style."""

    text: str
    bold: bool = False
    italic: bool = False
    code: bool = False
    strike: bool = False
    superscript: bool = False
    link: str = ""

    def style(self) -> tuple:
        return (
            self.bold,
            self.italic,
            self.code,
            self.strike,
            self.superscript,
            self.link,
        )


def escape_text(text: str) -> str:
    """Escape only the characters that would otherwise become formatting."""
    text = re.sub(r"\\(?=[!-/:-@\[-`{-~])", r"\\\\", text)
    text = re.sub(r"([`*])", r"\\\1", text)
    text = re.sub(r"(?<![^\W_])_|_(?![^\W_])", r"\\_", text)
    text = re.sub(r"<(?=[A-Za-z/!?])", r"\\<", text)
    return text.replace("](", "]\\(").replace("~~", "\\~\\~")


def escape_block_start(text: str) -> str:
    """Stop a normal paragraph from being read as a heading, list or quote."""
    text = re.sub(r"^(\s*)(#{1,6}(?=\s|$)|>|[-+](?=\s)|[-=]{3,}\s*$)", r"\1\\\2", text)
    return re.sub(r"^(\s*\d{1,9})([.)])(?=\s)", r"\1\\\2", text)


def render(segments: Iterable[Segment], ignore_bold: bool = False) -> str:
    """Render styled text, merging neighbours that have the same style."""
    merged: list[Segment] = []
    for segment in segments:
        if not segment.text:
            continue
        copy = Segment(segment.text, *segment.style())
        if ignore_bold:
            copy.bold = False
        if merged and (merged[-1].style() == copy.style() or not copy.text.strip()):
            merged[-1].text += copy.text
        else:
            merged.append(copy)
    return "".join(_render_one(segment) for segment in merged)


def _render_one(segment: Segment) -> str:
    body = segment.text.strip()
    if not body:
        return segment.text
    start = segment.text[: len(segment.text) - len(segment.text.lstrip())]
    end = segment.text[len(segment.text.rstrip()) :]

    if segment.code:
        body = inline_code(body)
    else:
        # A style marker may not cross a line break, so each line gets its own.
        body = "\n".join(_style_line(line, segment) for line in body.split("\n"))
    if segment.link:
        target = segment.link.strip()
        if re.search(r"[\s()<>]", target):
            target = "<" + target.replace("<", "%3C").replace(">", "%3E") + ">"
        body = f"[{body}]({target})"
    return start + body + end


def _style_line(line: str, segment: Segment) -> str:
    stripped = line.strip()
    if not stripped:
        return line
    text = escape_text(stripped)
    if segment.superscript:
        text = f"<sup>{text}</sup>"
    if segment.strike:
        text = f"~~{text}~~"
    if segment.italic:
        text = f"*{text}*"
    if segment.bold:
        text = f"**{text}**"
    trailing = line[len(line.rstrip()) :]
    return text + trailing


def inline_code(text: str) -> str:
    text = text.replace("\n", " ")
    longest = max((len(run) for run in re.findall(r"`+", text)), default=0)
    ticks = "`" * (longest + 1)
    pad = " " if text.startswith("`") or text.endswith("`") else ""
    return f"{ticks}{pad}{text}{pad}{ticks}"


def code_block(text: str) -> str:
    longest = max((len(run) for run in re.findall(r"`{3,}", text)), default=2)
    fence = "`" * (longest + 1)
    return f"{fence}\n{text.rstrip()}\n{fence}"


def table(rows: Sequence[Sequence[str]]) -> str:
    """Render rows of ready-made cell Markdown. The first row is the header."""
    cleaned = [[_cell(cell) for cell in row] for row in rows]
    cleaned = [row for row in cleaned if any(row)]
    if not cleaned:
        return ""
    width = max(len(row) for row in cleaned)
    cleaned = [row + [""] * (width - len(row)) for row in cleaned]
    used = [i for i in range(width) if any(row[i] for row in cleaned)]
    cleaned = [[row[i] for i in used] for row in cleaned]

    def line(cells: Sequence[str]) -> str:
        return "| " + " | ".join(cells) + " |"

    return "\n".join(
        [line(cleaned[0]), line(["---"] * len(used)), *map(line, cleaned[1:])]
    )


def _cell(text: str) -> str:
    text = re.sub(r"(?<!\\)\|", r"\\|", text.strip())
    text = re.sub(r"\s*\n\s*", "<br>", text)
    return re.sub(r"[ \t]+", " ", text)
