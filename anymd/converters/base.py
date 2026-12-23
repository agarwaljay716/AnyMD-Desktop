"""Types shared by all converters."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

# Called with (steps done, total steps, description).
Progress = Callable[[int, int, str], None]


def no_progress(done: int, total: int, stage: str) -> None:
    pass


@dataclass
class Converted:
    markdown: str
    raw_text: str  # Plain text of the source, used for the "before" token count.
    notes: list[str] = field(default_factory=list)
