"""Locations of bundled data and per-user folders."""

from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path


def assets_dir() -> Path:
    bundle = getattr(sys, "_MEIPASS", None)
    root = Path(bundle) if bundle else Path(__file__).resolve().parent.parent
    return root / "assets"


def config_dir() -> Path:
    base = os.environ.get("APPDATA")
    return (Path(base) if base else Path.home() / ".config") / "AnyMD"


def log_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA")
    return (Path(base) if base else Path.home() / ".cache") / "AnyMD" / "Logs"


def documents_dir() -> Path:
    """Return the real Documents folder, including when OneDrive has moved it."""
    if sys.platform == "win32":
        try:
            return _known_folder("{FDD39AD0-238F-46AF-ADB4-6C85480369C7}")
        except OSError:
            pass
    return Path.home() / "Documents"


def fallback_output_dir() -> Path:
    return documents_dir() / "AnyMD"


def _known_folder(folder_id: str) -> Path:
    import ctypes
    from ctypes import wintypes

    guid = (ctypes.c_byte * 16).from_buffer_copy(uuid.UUID(folder_id).bytes_le)
    get_path = ctypes.windll.shell32.SHGetKnownFolderPath
    get_path.argtypes = [
        ctypes.c_void_p,
        wintypes.DWORD,
        wintypes.HANDLE,
        ctypes.POINTER(ctypes.c_void_p),
    ]
    get_path.restype = ctypes.c_long
    free = ctypes.windll.ole32.CoTaskMemFree
    free.argtypes = [ctypes.c_void_p]
    free.restype = None

    result = ctypes.c_void_p()
    status = get_path(ctypes.byref(guid), 0, None, ctypes.byref(result))
    try:
        if status != 0 or not result.value:
            raise OSError(f"SHGetKnownFolderPath failed: {status}")
        return Path(ctypes.wstring_at(result.value))
    finally:
        free(result)
