"""The message in the corner of the screen after a conversion."""

from __future__ import annotations

import tkinter as tk
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from . import common

SUCCESS_SECONDS = 12
FAILURE_SECONDS = 60


@dataclass
class Message:
    title: str
    lines: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    kind: str = "success"  # success, warning or failure
    saved_to: str = ""


class Notification(tk.Toplevel):
    """Appears without taking the keyboard focus and closes by itself."""

    def __init__(self, root: tk.Tk, message: Message, on_close: Callable[[], None]) -> None:
        super().__init__(root, bg=common.BORDER)
        self.withdraw()
        self.overrideredirect(True)
        self.attributes("-topmost", True)
        self._on_close = on_close
        self._timer: str | None = None
        self._seconds = SUCCESS_SECONDS if message.kind == "success" else FAILURE_SECONDS
        self._build(message)
        self._place()
        self.deiconify()
        self._start_timer()
        # Keep the message open while the mouse is over it.
        self.bind("<Enter>", lambda event: self._stop_timer())
        self.bind("<Leave>", self._on_leave)

    def _build(self, message: Message) -> None:
        def px(value: int) -> int:
            return common.scaled(self, value)

        color = {
            "success": common.GREEN,
            "warning": common.AMBER,
            "failure": common.RED,
        }[message.kind]
        wrap = px(330)

        card = tk.Frame(self, bg=common.SURFACE)
        card.pack(fill="both", expand=True, padx=1, pady=1)
        tk.Frame(card, bg=color, width=px(5)).pack(side="left", fill="y")
        body = tk.Frame(card, bg=common.SURFACE)
        body.pack(side="left", fill="both", expand=True, padx=px(14), pady=px(12))

        header = tk.Frame(body, bg=common.SURFACE)
        header.pack(fill="x")
        tk.Label(
            header,
            text=message.title,
            font=common.FONT_BOLD,
            fg=color,
            bg=common.SURFACE,
            wraplength=wrap - px(30),
            justify="left",
        ).pack(side="left")
        tk.Button(
            header,
            text="✕",
            command=self.close,
            font=common.FONT_SMALL,
            relief="flat",
            borderwidth=0,
            fg=common.MUTED,
            bg=common.SURFACE,
            activebackground=common.SURFACE,
            cursor="hand2",
        ).pack(side="right", anchor="n")

        for text, text_color in [
            *((line, common.TEXT) for line in message.lines),
            *((error, common.RED) for error in message.errors),
        ]:
            tk.Label(
                body,
                text=text,
                font=common.FONT_SMALL,
                fg=text_color,
                bg=common.SURFACE,
                wraplength=wrap,
                justify="left",
                anchor="w",
            ).pack(fill="x", pady=(px(4), 0))

        if message.saved_to:
            actions = tk.Frame(body, bg=common.SURFACE)
            actions.pack(fill="x", pady=(px(10), 0))
            self._action(
                actions, "Open file", lambda: common.open_file(message.saved_to)
            ).pack(side="left")
            self._action(
                actions, "Show in folder", lambda: common.show_in_folder(message.saved_to)
            ).pack(side="left", padx=(px(16), 0))

    def _action(self, parent: tk.Frame, text: str, command: Callable[[], None]) -> tk.Button:
        def run() -> None:
            command()
            self.close()

        return tk.Button(
            parent,
            text=text,
            command=run,
            font=common.FONT_SMALL,
            relief="flat",
            borderwidth=0,
            padx=0,
            fg=common.LINK,
            activeforeground=common.LINK,
            bg=common.SURFACE,
            activebackground=common.SURFACE,
            cursor="hand2",
        )

    def _place(self) -> None:
        self.update_idletasks()
        margin = common.scaled(self, 14)
        width = max(self.winfo_reqwidth(), common.scaled(self, 380))
        height = self.winfo_reqheight()
        _, top, right, bottom = common.work_area(self)
        y = max(top, bottom - height - margin)
        self.geometry(f"{width}x{height}+{right - width - margin}+{y}")

    def _on_leave(self, event: tk.Event) -> None:
        # Moving between inner widgets also sends <Leave>, so check the place.
        inside_x = self.winfo_rootx() <= event.x_root < self.winfo_rootx() + self.winfo_width()
        inside_y = self.winfo_rooty() <= event.y_root < self.winfo_rooty() + self.winfo_height()
        if not (inside_x and inside_y):
            self._start_timer()

    def _start_timer(self) -> None:
        self._stop_timer()
        self._timer = self.after(self._seconds * 1000, self.close)

    def _stop_timer(self) -> None:
        if self._timer is not None:
            self.after_cancel(self._timer)
            self._timer = None

    def close(self) -> None:
        self._stop_timer()
        self.destroy()
        self._on_close()


def folder_line(paths: list[str]) -> str:
    """Describe where the files were saved."""
    folders = {str(Path(path).parent) for path in paths}
    if len(folders) == 1:
        return f"Saved in {common.shorten(folders.pop(), 70)}"
    return f"Saved in {len(folders)} folders"
