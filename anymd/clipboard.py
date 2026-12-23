"""Copying Unicode text to the Windows clipboard."""

from __future__ import annotations

import sys
import time


class ClipboardError(Exception):
    pass


def copy_text(text: str, window_handle: int | None = None) -> None:
    """Put `text` on the clipboard as CF_UNICODETEXT.

    Pass the handle of a window owned by this process. Windows needs an owner
    window to accept clipboard data reliably.
    """
    if sys.platform != "win32":
        raise ClipboardError("The clipboard is only supported on Windows.")

    import ctypes
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.EmptyClipboard.restype = wintypes.BOOL
    user32.CloseClipboard.restype = wintypes.BOOL
    user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
    user32.SetClipboardData.restype = wintypes.HANDLE
    kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
    kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
    kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalFree.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalFree.restype = wintypes.HGLOBAL

    cf_unicodetext = 13
    gmem_moveable = 0x0002

    # Windows programs expect CRLF line endings. A NUL would end the text early.
    clean = text.replace("\0", "").replace("\r\n", "\n").replace("\n", "\r\n")
    data = clean.encode("utf-16-le", errors="replace") + b"\0\0"

    # Another program may hold the clipboard for a moment, so retry.
    for _ in range(20):
        if user32.OpenClipboard(window_handle):
            break
        time.sleep(0.05)
    else:
        raise ClipboardError("Another program is using the clipboard.")

    try:
        user32.EmptyClipboard()
        memory = kernel32.GlobalAlloc(gmem_moveable, len(data))
        if not memory:
            raise ClipboardError("There is not enough memory to copy the text.")
        pointer = kernel32.GlobalLock(memory)
        if not pointer:
            kernel32.GlobalFree(memory)
            raise ClipboardError("Windows could not prepare the clipboard text.")
        ctypes.memmove(pointer, data, len(data))
        kernel32.GlobalUnlock(memory)
        if not user32.SetClipboardData(cf_unicodetext, memory):
            kernel32.GlobalFree(memory)
            raise ClipboardError("Windows did not accept the clipboard text.")
    finally:
        user32.CloseClipboard()
