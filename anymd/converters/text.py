"""TXT files: UTF-8, UTF-16 and Latin-1."""

from __future__ import annotations

import codecs
from pathlib import Path

from ..errors import CorruptFileError, EmptyFileError
from .base import Converted, Progress


def convert(path: Path, progress: Progress) -> Converted:
    progress(0, 1, "Reading text")
    text = decode(path.read_bytes())
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if not text.strip():
        raise EmptyFileError("The file contains no text.")
    return Converted(markdown=text, raw_text=text)


def decode(data: bytes) -> str:
    try:
        # UTF-32 is checked first because its mark starts with the UTF-16 one.
        if data.startswith((codecs.BOM_UTF32_LE, codecs.BOM_UTF32_BE)):
            return data.decode("utf-32")
        if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
            return data.decode("utf-16")
        if data.startswith(codecs.BOM_UTF8):
            return data.decode("utf-8-sig")
        guess = _utf16_without_mark(data)
        if guess:
            return data.decode(guess)
    except UnicodeDecodeError as error:
        raise CorruptFileError("The text file is damaged or incomplete.") from error

    if _looks_binary(data):
        raise CorruptFileError("This file does not contain readable text.")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        pass
    try:
        # Windows-1252 is Latin-1 plus curly quotes, dashes and the euro sign.
        return data.decode("cp1252")
    except UnicodeDecodeError:
        return data.decode("latin-1")


def _utf16_without_mark(data: bytes) -> str:
    """Detect UTF-16 by the zero byte in every second position."""
    sample = data[:4096]
    if len(sample) < 4 or len(data) % 2:
        return ""
    half = len(sample) // 2
    even_zeros = sample[0::2].count(0) / half
    odd_zeros = sample[1::2].count(0) / half
    if odd_zeros > 0.4 and even_zeros < 0.05:
        return "utf-16-le"
    if even_zeros > 0.4 and odd_zeros < 0.05:
        return "utf-16-be"
    return ""


def _looks_binary(data: bytes) -> bool:
    sample = data[:65536]
    allowed = {7, 8, 9, 10, 12, 13, 26, 27}
    control = sum(1 for byte in sample if byte < 32 and byte not in allowed)
    return b"\0" in sample or control / len(sample) > 0.05
