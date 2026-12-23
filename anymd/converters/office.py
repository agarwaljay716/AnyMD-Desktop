"""Checks shared by the DOCX and PPTX converters."""

from __future__ import annotations

import zipfile
from pathlib import Path

from ..errors import CorruptFileError, PasswordProtectedError

_OLE_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def check_package(path: Path, main_part_folder: str, kind: str) -> None:
    """Raise a clear error unless `path` is a readable Office file."""
    with open(path, "rb") as handle:
        start = handle.read(8)
    if start == _OLE_SIGNATURE:
        # Office stores encrypted files in the container of its old formats.
        if "EncryptedPackage".encode("utf-16-le") in path.read_bytes():
            raise PasswordProtectedError(
                f"The {kind} file is password-protected. Save a copy without a "
                "password, then convert that copy."
            )
        raise CorruptFileError(
            f"This is an old-format {kind} file with a new file extension. Open it "
            f"in {kind} and save it again in the current format."
        )
    try:
        with zipfile.ZipFile(path) as package:
            names = package.namelist()
    except (zipfile.BadZipFile, OSError, ValueError) as error:
        raise CorruptFileError(
            f"The {kind} file could not be opened. It may be damaged or incomplete."
        ) from error
    if not any(name.startswith(main_part_folder) for name in names):
        raise CorruptFileError(f"This is not a valid {kind} file.")
