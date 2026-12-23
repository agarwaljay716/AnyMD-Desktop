"""Chooses the converter for a file and turns failures into clear messages."""

from __future__ import annotations

import importlib
import logging
from pathlib import Path

from ..errors import (
    ConversionError,
    CorruptFileError,
    EmptyFileError,
    FileAccessError,
    NoTextError,
    UnsupportedFileError,
)
from .base import Converted, Progress, no_progress

log = logging.getLogger(__name__)

# The installer creates one menu entry for each of these types. A test checks
# that both lists stay the same.
_MODULES = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".pptx": "pptx",
    ".txt": "text",
    ".png": "image",
    ".jpg": "image",
    ".jpeg": "image",
}
SUPPORTED_EXTENSIONS = tuple(_MODULES)


def convert(path: Path, progress: Progress = no_progress) -> Converted:
    """Convert one file to Markdown or raise a ConversionError."""
    extension = path.suffix.lower()
    if extension not in _MODULES:
        supported = ", ".join(e[1:].upper() for e in SUPPORTED_EXTENSIONS)
        raise UnsupportedFileError(
            f"This file type is not supported. AnyMD can convert {supported}."
        )
    _check_readable(path)

    module = importlib.import_module(f".{_MODULES[extension]}", __name__)
    try:
        result = module.convert(path, progress)
    except ConversionError:
        raise
    except PermissionError as error:
        raise FileAccessError(_LOCKED) from error
    except MemoryError as error:
        raise ConversionError("The file is too large for the available memory.") from error
    except Exception as error:
        log.exception("Conversion of a %s file failed", extension)
        raise CorruptFileError(
            "The file could not be read. It may be damaged or incomplete."
        ) from error

    if not result.markdown.strip():
        raise NoTextError("No readable text was found in this file.")
    result.markdown = result.markdown.strip("\n") + "\n"
    return result


_LOCKED = (
    "The file could not be opened. Close it in other programs and check that "
    "you have permission to read it."
)


def _check_readable(path: Path) -> None:
    try:
        if not path.exists():
            raise FileAccessError("The file no longer exists.")
        if not path.is_file():
            raise UnsupportedFileError("This is not a file. Select files, not folders.")
        if path.stat().st_size == 0:
            raise EmptyFileError("The file is empty.")
        with open(path, "rb") as handle:
            handle.read(1)
    except OSError as error:
        raise FileAccessError(_LOCKED) from error
