import pytest

from anymd.converters import convert
from anymd.errors import (
    CorruptFileError,
    EmptyFileError,
    FileAccessError,
    PasswordProtectedError,
    UnsupportedFileError,
)


def test_unsupported(folder):
    source = folder / "data.xlsx"
    source.write_bytes(b"x")
    with pytest.raises(UnsupportedFileError, match="PDF, DOCX, PPTX"):
        convert(source)


def test_missing(folder):
    with pytest.raises(FileAccessError):
        convert(folder / "gone.txt")


@pytest.mark.parametrize("extension", ["pdf", "docx", "pptx", "txt", "png", "jpg"])
def test_empty(folder, extension):
    source = folder / f"empty.{extension}"
    source.touch()
    with pytest.raises(EmptyFileError):
        convert(source)


@pytest.mark.parametrize("extension", ["docx", "pptx"])
def test_corrupt_office_file(folder, extension):
    source = folder / f"broken file.{extension}"
    source.write_bytes(b"PK\x03\x04 cut off")
    with pytest.raises(CorruptFileError):
        convert(source)


@pytest.mark.parametrize("extension", ["docx", "pptx"])
def test_encrypted_office_file(folder, extension):
    source = folder / f"locked.{extension}"
    signature = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
    source.write_bytes(signature + bytes(500) + "EncryptedPackage".encode("utf-16-le"))
    with pytest.raises(PasswordProtectedError):
        convert(source)
