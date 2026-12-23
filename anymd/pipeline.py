"""Converts files without any user interface."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

from .converters import convert
from .converters.base import Progress, no_progress
from .settings import MODE_SMART


@dataclass
class FileResult:
    source: str
    markdown: str = ""
    tokens_before: int = 0
    tokens_after: int = 0
    notes: list[str] = field(default_factory=list)
    error: str = ""
    saved_to: str = ""

    @property
    def ok(self) -> bool:
        return not self.error

    @property
    def name(self) -> str:
        return Path(self.source).name


def convert_file(source: str, mode: str, progress: Progress = no_progress) -> FileResult:
    """Convert one file. Raises ConversionError if that is not possible."""
    from .services.optimizer import optimize
    from .services.tokenizer import count_tokens

    converted = convert(Path(source), progress)
    markdown = converted.markdown
    if mode == MODE_SMART:
        markdown = optimize(markdown)
    return FileResult(
        source=source,
        markdown=markdown,
        tokens_before=count_tokens(converted.raw_text),
        tokens_after=count_tokens(markdown),
        notes=converted.notes,
    )


def clipboard_text(results: list[FileResult]) -> str:
    """Return the text to copy: one file as it is, several with a heading each."""
    done = [result for result in results if result.ok]
    if len(results) == 1 and done:
        return done[0].markdown
    return "\n".join(f"# {result.name}\n\n{result.markdown}" for result in done)


def natural_key(path: str) -> list:
    """Sort key that puts 'part 2' before 'part 10'."""
    source = Path(path)
    parts = re.split(r"(\d+)", source.name.casefold())
    return [
        str(source.parent).casefold(),
        [(int(part), "") if part.isdecimal() else (-1, part) for part in parts],
    ]


def unique_paths(paths: list[str], known: set[str]) -> list[str]:
    """Return absolute paths that are not in `known`, and add them to it."""
    import os

    result = []
    for path in paths:
        absolute = os.path.abspath(path)
        key = os.path.normcase(absolute)
        if key not in known:
            known.add(key)
            result.append(absolute)
    return result
