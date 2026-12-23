"""A small log file for problem reports. It never contains document text."""

from __future__ import annotations

import logging
from logging.handlers import RotatingFileHandler

from .paths import log_dir


def setup_logging() -> None:
    root = logging.getLogger()
    if root.handlers:
        return
    try:
        folder = log_dir()
        folder.mkdir(parents=True, exist_ok=True)
        handler: logging.Handler = RotatingFileHandler(
            folder / "anymd.log",
            maxBytes=500_000,
            backupCount=1,
            encoding="utf-8",
            delay=True,
        )
    except OSError:
        handler = logging.NullHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root.addHandler(handler)
    root.setLevel(logging.INFO)
    # Two processes may write to the file. A failed log line must stay silent.
    logging.raiseExceptions = False
