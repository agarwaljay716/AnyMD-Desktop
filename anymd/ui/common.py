"""Window helpers shared by all AnyMD windows."""

from __future__ import annotations

import logging
import os
import subprocess
import sys
import tkinter as tk
from pathlib import Path

from .. import APP_NAME
from ..paths import assets_dir

log = logging.getLogger(__name__)

FONT = ("Segoe UI", 10)
FONT_SMALL = ("Segoe UI", 9)
FONT_BOLD = ("Segoe UI Semibold", 11)

SURFACE = "#ffffff"
TEXT = "#1f2328"
MUTED = "#57606a"
BORDER = "#d0d7de"
GREEN = "#1a7f37"
RED = "#cf222e"
AMBER = "#9a6700"
LINK = "#0a5fc2"


def create_root() -> tk.Tk:
    """Create the hidden main window, sharp on high-resolution screens."""
    if sys.platform == "win32":
        import ctypes

        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except (AttributeError, OSError):
            pass
    root = tk.Tk()
    root.withdraw()
    root.title(APP_NAME)
    root.option_add("*Font", FONT)
    icon = assets_dir() / "icon.ico"
    if sys.platform == "win32" and icon.is_file():
        try:
            root.iconbitmap(default=str(icon))
        except tk.TclError:
            log.warning("The window icon could not be loaded")
    return root


def scaled(widget: tk.Misc, pixels: int) -> int:
    """Convert a size designed for 96 dpi to the current screen."""
    return round(pixels * widget.winfo_fpixels("1i") / 96)


def work_area(widget: tk.Misc) -> tuple[int, int, int, int]:
    """Return the screen area without the taskbar: left, top, right, bottom."""
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        area = wintypes.RECT()
        get_work_area = 0x0030
        if ctypes.windll.user32.SystemParametersInfoW(
            get_work_area, 0, ctypes.byref(area), 0
        ):
            return area.left, area.top, area.right, area.bottom
    return 0, 0, widget.winfo_screenwidth(), widget.winfo_screenheight()


def center(window: tk.Toplevel) -> None:
    window.update_idletasks()
    left, top, right, bottom = work_area(window)
    x = left + (right - left - window.winfo_reqwidth()) // 2
    y = top + (bottom - top - window.winfo_reqheight()) // 3
    window.geometry(f"+{max(left, x)}+{max(top, y)}")


def shorten(text: str, limit: int) -> str:
    """Shorten a file name in the middle, so that its ending stays visible."""
    if len(text) <= limit:
        return text
    tail = limit // 3
    return f"{text[: limit - tail - 1]}…{text[-tail:]}"


def open_file(path: str) -> None:
    try:
        if sys.platform == "win32":
            os.startfile(path)
        else:
            subprocess.Popen(["xdg-open", path])
    except OSError:
        # No program is linked to .md files, so show the file instead.
        show_in_folder(path)


def show_in_folder(path: str) -> None:
    try:
        if sys.platform == "win32":
            # Explorer needs exactly this quoting, so a string is used.
            subprocess.Popen(f'explorer.exe /select,"{Path(path)}"')
        else:
            subprocess.Popen(["xdg-open", str(Path(path).parent)])
    except OSError:
        log.exception("The folder could not be opened")
