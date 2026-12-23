"""The settings window."""

from __future__ import annotations

import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

from .. import VERSION
from ..settings import MODE_SMART, MODE_STANDARD, Settings, load_settings, save_settings
from . import common


def show_settings() -> None:
    root = common.create_root()
    SettingsWindow(root)
    root.mainloop()


class SettingsWindow(tk.Toplevel):
    def __init__(self, root: tk.Tk) -> None:
        super().__init__(root)
        self.withdraw()
        self._root = root
        self.title("AnyMD Settings")
        self.resizable(False, False)
        self.protocol("WM_DELETE_WINDOW", root.destroy)
        self.bind("<Escape>", lambda event: root.destroy())
        self.bind("<Return>", lambda event: self._save())

        settings = load_settings()
        self._mode = tk.StringVar(self, settings.mode)
        self._place = tk.StringVar(self, "folder" if settings.output_folder else "beside")
        self._folder = tk.StringVar(self, settings.output_folder)
        self._auto_copy = tk.BooleanVar(self, settings.auto_copy)
        self._gap = common.scaled(self, 8)
        self._build()
        self._update_folder_state()
        common.center(self)
        self.deiconify()
        self.lift()
        self.focus_force()

    def _build(self) -> None:
        gap = self._gap
        frame = ttk.Frame(self, padding=gap * 2)
        frame.pack(fill="both", expand=True)

        mode = ttk.LabelFrame(frame, text="Conversion mode", padding=gap)
        mode.pack(fill="x")
        self._choice(
            mode, "Standard", "Keeps the content as it is.", self._mode, MODE_STANDARD
        )
        self._choice(
            mode,
            "Smart Optimization",
            "Removes invisible characters, repeated neighbours and extra spacing. "
            "Your wording and code stay the same.",
            self._mode,
            MODE_SMART,
        )

        output = ttk.LabelFrame(frame, text="Where to save", padding=gap)
        output.pack(fill="x", pady=gap * 2)
        ttk.Radiobutton(
            output,
            text="Beside the original file",
            variable=self._place,
            value="beside",
            command=self._update_folder_state,
        ).pack(anchor="w")
        ttk.Radiobutton(
            output,
            text="Always in this folder:",
            variable=self._place,
            value="folder",
            command=self._update_folder_state,
        ).pack(anchor="w", pady=(gap // 2, 0))
        row = ttk.Frame(output)
        row.pack(fill="x", padx=(gap * 3, 0), pady=(gap // 2, 0))
        self._entry = ttk.Entry(row, textvariable=self._folder, width=46)
        self._entry.pack(side="left", fill="x", expand=True)
        self._browse = ttk.Button(row, text="Browse…", command=self._choose_folder)
        self._browse.pack(side="left", padx=(gap, 0))
        self._note(
            output, "If a folder is read-only, files are saved in Documents\\AnyMD."
        )

        ttk.Checkbutton(
            frame,
            text="Copy the Markdown to the clipboard automatically",
            variable=self._auto_copy,
        ).pack(anchor="w")

        footer = ttk.Frame(frame)
        footer.pack(fill="x", pady=(gap * 2, 0))
        ttk.Label(footer, text=f"Version {VERSION}", foreground=common.MUTED).pack(side="left")
        ttk.Button(footer, text="Cancel", command=self._root.destroy).pack(side="right")
        ttk.Button(footer, text="Save", command=self._save, default="active").pack(
            side="right", padx=(0, gap)
        )

    def _choice(
        self, parent: ttk.LabelFrame, title: str, note: str, variable: tk.StringVar, value: str
    ) -> None:
        ttk.Radiobutton(parent, text=title, variable=variable, value=value).pack(anchor="w")
        self._note(parent, note)

    def _note(self, parent: ttk.LabelFrame, text: str) -> None:
        ttk.Label(
            parent,
            text=text,
            font=common.FONT_SMALL,
            foreground=common.MUTED,
            wraplength=common.scaled(self, 430),
            justify="left",
        ).pack(anchor="w", padx=(self._gap * 3, 0), pady=(self._gap // 4, self._gap // 2))

    def _update_folder_state(self) -> None:
        state = ["!disabled"] if self._place.get() == "folder" else ["disabled"]
        self._entry.state(state)
        self._browse.state(state)

    def _choose_folder(self) -> None:
        folder = filedialog.askdirectory(
            parent=self, title="Choose the output folder", initialdir=self._folder.get() or None
        )
        if folder:
            self._folder.set(str(Path(folder)))

    def _save(self) -> None:
        folder = ""
        if self._place.get() == "folder":
            folder = self._folder.get().strip().strip('"')
            if not folder or not Path(folder).is_absolute():
                messagebox.showwarning(
                    "AnyMD Settings",
                    "Choose a folder, or select “Beside the original file”.",
                    parent=self,
                )
                return
            try:
                Path(folder).mkdir(parents=True, exist_ok=True)
            except OSError:
                messagebox.showwarning(
                    "AnyMD Settings",
                    "This folder cannot be used. Choose another one.",
                    parent=self,
                )
                return
        try:
            save_settings(Settings(self._mode.get(), folder, self._auto_copy.get()))
        except OSError as error:
            messagebox.showerror(
                "AnyMD Settings", f"The settings could not be saved.\n\n{error}", parent=self
            )
            return
        self._root.destroy()
