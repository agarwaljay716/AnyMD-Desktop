"""Progress with a Cancel button for jobs that take a while."""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk
from typing import Callable

from . import common


class ProgressWindow(tk.Toplevel):
    def __init__(self, root: tk.Tk, on_cancel: Callable[[], None]) -> None:
        super().__init__(root)
        self.withdraw()
        self.title("AnyMD – Converting")
        self.resizable(False, False)
        self.protocol("WM_DELETE_WINDOW", on_cancel)
        self.bind("<Escape>", lambda event: on_cancel())

        padding = common.scaled(self, 18)
        frame = ttk.Frame(self, padding=padding)
        frame.pack(fill="both", expand=True)
        self._file = ttk.Label(frame, font=common.FONT_BOLD, width=46)
        self._file.pack(anchor="w")
        self._stage = ttk.Label(frame, width=54)
        self._stage.pack(anchor="w", pady=(padding // 4, padding // 2))
        self._bar = ttk.Progressbar(
            frame, maximum=1.0, length=common.scaled(self, 420), mode="determinate"
        )
        self._bar.pack(fill="x")
        ttk.Button(frame, text="Cancel", command=on_cancel).pack(
            anchor="e", pady=(padding, 0)
        )
        common.center(self)
        self.deiconify()

    def update_progress(self, name: str, stage: str, fraction: float) -> None:
        self._file.configure(text=common.shorten(name, 46))
        self._stage.configure(text=stage)
        self._bar.configure(value=max(0.0, min(1.0, fraction)))
