import pytest

from anymd.converters import convert
from anymd.errors import CorruptFileError, EmptyFileError


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "utf-16"])
def test_unicode_encodings(folder, encoding):
    source = folder / "नोट्स résumé 日本.txt"
    source.write_bytes("Hello Grüße 日本\r\nनमस्ते".encode(encoding))
    assert convert(source).markdown == "Hello Grüße 日本\nनमस्ते\n"


@pytest.mark.parametrize("encoding", ["utf-16-le", "utf-16-be"])
def test_utf16_without_byte_order_mark(folder, encoding):
    source = folder / "plain.txt"
    source.write_bytes("Plain English text".encode(encoding))
    assert convert(source).markdown == "Plain English text\n"


def test_latin1(folder):
    source = folder / "latin.txt"
    source.write_bytes("Café Müller".encode("latin-1"))
    assert convert(source).markdown == "Café Müller\n"


def test_line_endings(folder):
    source = folder / "lines.txt"
    source.write_bytes(b"one\r\ntwo\rthree\nfour")
    assert convert(source).markdown == "one\ntwo\nthree\nfour\n"


@pytest.mark.parametrize("data", [b"", b"  \r\n \t"])
def test_empty(folder, data):
    source = folder / "empty.txt"
    source.write_bytes(data)
    with pytest.raises(EmptyFileError):
        convert(source)


def test_binary_data(folder):
    source = folder / "program.txt"
    source.write_bytes(bytes(range(256)) * 8)
    with pytest.raises(CorruptFileError):
        convert(source)
