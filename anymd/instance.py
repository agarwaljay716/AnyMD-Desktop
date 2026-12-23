"""Collects a multi-file selection into one running copy of AnyMD.

For a plain registry menu entry, Explorer starts the program once per selected
file. The first copy becomes the server. Every other copy hands its paths to
the server over a private named pipe and exits at once.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import tempfile
import threading
import time
from multiprocessing.connection import Client, Listener
from typing import Callable

ACCEPTED = b"accepted"
CLOSING = b"closing"


def default_address() -> str:
    identity = "|".join(
        os.environ.get(name, "") for name in ("USERDOMAIN", "USERNAME", "SESSIONNAME")
    )
    digest = hashlib.sha256(identity.encode("utf-8")).hexdigest()[:16]
    if sys.platform == "win32":
        return rf"\\.\pipe\AnyMD-{digest}"
    return os.path.join(tempfile.gettempdir(), f"anymd-{digest}.sock")


def _family() -> str:
    return "AF_PIPE" if sys.platform == "win32" else "AF_UNIX"


class PathServer:
    """Receives paths from other copies on a background thread."""

    def __init__(self, listener: Listener) -> None:
        self._listener = listener
        self._lock = threading.Lock()
        self._pending: list[str] = []
        self._closed = False
        threading.Thread(target=self._serve, daemon=True).start()

    @classmethod
    def try_create(cls, address: str) -> "PathServer | None":
        """Return a server, or None if another copy already owns the address."""
        try:
            return cls(Listener(address, family=_family()))
        except OSError:
            return None

    def add(self, paths: list[str]) -> None:
        with self._lock:
            self._pending.extend(paths)

    def take(self) -> list[str]:
        with self._lock:
            paths, self._pending = self._pending, []
            return paths

    def close_if_idle(self) -> bool:
        """Stop accepting paths, unless some arrived that are not yet handled."""
        with self._lock:
            if self._pending:
                return False
            self._closed = True
        try:
            self._listener.close()
        except OSError:
            pass
        return True

    def _serve(self) -> None:
        while True:
            try:
                connection = self._listener.accept()
            except (OSError, EOFError):
                if self._closed:
                    return
                time.sleep(0.02)
                continue
            try:
                with connection:
                    # JSON, not pickle: received data can never run code.
                    paths = json.loads(connection.recv_bytes().decode("utf-8"))
                    with self._lock:
                        accepted = not self._closed and isinstance(paths, list)
                        if accepted:
                            self._pending.extend(str(path) for path in paths)
                    connection.send_bytes(ACCEPTED if accepted else CLOSING)
            except (OSError, EOFError, ValueError):
                continue


def send_paths(address: str, paths: list[str]) -> bool:
    """Hand paths to the running copy. Return True only if it took them."""
    try:
        with Client(address, family=_family()) as connection:
            connection.send_bytes(json.dumps(paths).encode("utf-8"))
            return connection.poll(10) and connection.recv_bytes() == ACCEPTED
    except (OSError, EOFError):
        return False


def join_or_serve(
    paths: list[str],
    address: str | None = None,
    timeout: float = 15.0,
    sleep: Callable[[float], None] = time.sleep,
) -> PathServer | None:
    """Return a server holding `paths`, or None if another copy took them."""
    address = address or default_address()
    deadline = time.monotonic() + timeout
    while True:
        server = PathServer.try_create(address)
        if server is not None:
            server.add(paths)
            return server
        if send_paths(address, paths):
            return None
        if time.monotonic() > deadline:
            # The other copy is stuck. Work alone under a private address.
            server = PathServer.try_create(f"{address}-{os.getpid()}")
            if server is None:
                raise OSError("AnyMD could not start because another copy is stuck.")
            server.add(paths)
            return server
        sleep(0.1)
