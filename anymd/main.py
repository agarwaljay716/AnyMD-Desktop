"""Command line handling. Heavy modules are imported only when needed."""

from __future__ import annotations

import argparse
import logging
import os
import sys
import tempfile
from pathlib import Path

from . import APP_NAME, VERSION
from .logs import setup_logging

log = logging.getLogger(__name__)
LIST_PREFIX = "anymd-files-"


def main(arguments: list[str] | None = None) -> int:
    setup_logging()
    try:
        return _run(sys.argv[1:] if arguments is None else arguments)
    except Exception as error:
        log.exception("AnyMD stopped because of an unexpected error")
        _show_fatal_error(f"{APP_NAME} could not continue.\n\n{type(error).__name__}: {error}")
        return 1


def _run(arguments: list[str]) -> int:
    parser = argparse.ArgumentParser(prog=APP_NAME, add_help=False)
    parser.add_argument("files", nargs="*")
    parser.add_argument("--settings", action="store_true")
    parser.add_argument("--files-from", metavar="LIST")
    parser.add_argument("--self-test", metavar="REPORT")
    parser.add_argument("--version", action="version", version=VERSION)
    options, unknown = parser.parse_known_args(arguments)

    if options.self_test:
        from .selftest import run_self_test

        return run_self_test(Path(options.self_test))

    paths = options.files + unknown
    if options.files_from:
        paths += _read_list(Path(options.files_from))
    if options.settings or not paths:
        from .ui.settings_window import show_settings

        show_settings()
        return 0

    # Explorer starts one copy per selected file, so join a running copy first.
    from .instance import join_or_serve

    server = join_or_serve([os.path.abspath(path) for path in paths])
    if server is None:
        return 0
    from .ui.app import ConversionApp

    ConversionApp(server).run()
    return 0


def _read_list(path: Path) -> list[str]:
    """Read paths written by the Windows 11 menu extension, one per line."""
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    in_temp = os.path.normcase(path.resolve().parent) == os.path.normcase(
        Path(tempfile.gettempdir()).resolve()
    )
    if in_temp and path.name.startswith(LIST_PREFIX):
        path.unlink(missing_ok=True)
    return [line for line in lines if line.strip()]


def _show_fatal_error(message: str) -> None:
    if sys.platform == "win32":
        import ctypes

        icon_error = 0x10
        ctypes.windll.user32.MessageBoxW(None, message, APP_NAME, icon_error)
    else:
        print(message, file=sys.stderr)
