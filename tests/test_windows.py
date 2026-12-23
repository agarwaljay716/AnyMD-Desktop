"""Checks of the installer script, and of the clipboard on Windows."""

import re
import sys
from pathlib import Path

import pytest

from anymd.converters import SUPPORTED_EXTENSIONS

ROOT = Path(__file__).resolve().parent.parent


def test_installer_entries_match_the_supported_types():
    script = (ROOT / "installer" / "AnyMD.iss").read_text(encoding="utf-8")
    found = re.findall(r'SystemFileAssociations(\.\w+|\\\.\w+)\\shell\\AnyMD\\command"', script)
    assert sorted(item.lstrip("\\") for item in found) == sorted(SUPPORTED_EXTENSIONS)


def test_windows_11_menu_matches_the_supported_types():
    manifest = (ROOT / "win11-menu" / "AppxManifest.xml").read_text(encoding="utf-8")
    source = (ROOT / "win11-menu" / "src" / "AnyMDMenu.cpp").read_text(encoding="utf-8")
    assert sorted(re.findall(r'ItemType Type="(\.\w+)"', manifest)) == sorted(SUPPORTED_EXTENSIONS)
    names = re.search(r"kSupported\[\] = \{(.*?)\};", source, re.S).group(1)
    assert sorted(re.findall(r'L"(\.\w+)"', names)) == sorted(SUPPORTED_EXTENSIONS)


@pytest.mark.skipif(sys.platform != "win32", reason="needs the Windows clipboard")
def test_clipboard_keeps_unicode():
    import tkinter

    from anymd.clipboard import copy_text

    root = tkinter.Tk()
    root.withdraw()
    try:
        copy_text("Grüße 日本 नमस्ते 🙂\nline two", root.winfo_id())
        assert root.clipboard_get().replace("\r\n", "\n") == "Grüße 日本 नमस्ते 🙂\nline two"
    finally:
        root.destroy()
