"""User settings, stored as JSON in %APPDATA%\\AnyMD\\settings.json."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path

from .paths import config_dir

MODE_STANDARD = "standard"
MODE_SMART = "smart"


@dataclass
class Settings:
    mode: str = MODE_STANDARD
    output_folder: str = ""  # An empty value means "beside the original file".
    auto_copy: bool = True


def settings_file() -> Path:
    return config_dir() / "settings.json"


def load_settings(path: Path | None = None) -> Settings:
    """Load settings. Missing or damaged values fall back to the defaults."""
    settings = Settings()
    try:
        data = json.loads((path or settings_file()).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return settings
    if not isinstance(data, dict):
        return settings
    if data.get("mode") in (MODE_STANDARD, MODE_SMART):
        settings.mode = data["mode"]
    if isinstance(data.get("output_folder"), str):
        settings.output_folder = data["output_folder"].strip()
    if isinstance(data.get("auto_copy"), bool):
        settings.auto_copy = data["auto_copy"]
    return settings


def save_settings(settings: Settings, path: Path | None = None) -> None:
    target = path or settings_file()
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(asdict(settings), indent=2, ensure_ascii=False), encoding="utf-8"
    )
    os.replace(temporary, target)
