"""Saving Markdown files without ever overwriting an existing file."""

from __future__ import annotations

import errno
from pathlib import Path

from .errors import FileAccessError
from .paths import fallback_output_dir

MAX_NAME_ATTEMPTS = 10_000


def save_markdown(
    source: Path,
    markdown: str,
    output_folder: str = "",
    fallback: Path | None = None,
) -> Path:
    """Save beside `source` (or in `output_folder`) and return the new path.

    If that folder cannot be written to, Documents\\AnyMD is used.
    """
    preferred = Path(output_folder) if output_folder else source.parent
    try:
        return _write_new_file(preferred, source.stem, markdown)
    except OSError as error:
        if error.errno == errno.ENOSPC:
            raise FileAccessError(
                "The Markdown file could not be saved because the disk is full."
            ) from error

    second = fallback or fallback_output_dir()
    try:
        return _write_new_file(second, source.stem, markdown)
    except OSError as error:
        raise FileAccessError(
            f"The Markdown file could not be saved in {preferred} or {second}."
        ) from error


def _write_new_file(folder: Path, stem: str, markdown: str) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    data = markdown.encode("utf-8", errors="replace")
    for number in range(1, MAX_NAME_ATTEMPTS):
        name = f"{stem}.md" if number == 1 else f"{stem} ({number}).md"
        target = folder / name
        try:
            # Mode "x" fails if the file exists, so nothing can be overwritten.
            handle = open(target, "xb")
        except FileExistsError:
            continue
        try:
            with handle:
                handle.write(data)
        except OSError:
            target.unlink(missing_ok=True)
            raise
        return target
    raise OSError(errno.EEXIST, "No free file name was found", str(folder))
