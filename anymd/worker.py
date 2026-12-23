"""The background process that does the conversion work.

Conversion runs outside the window process for two reasons: the window stays
responsive during OCR, and Cancel can stop the work at once. One worker
converts all selected files, one after the other.
"""

from __future__ import annotations

import logging
import multiprocessing
from dataclasses import dataclass
from multiprocessing.connection import Connection

from .errors import ConversionError
from .logs import setup_logging
from .pipeline import FileResult, convert_file

log = logging.getLogger(__name__)


@dataclass
class ProgressMessage:
    done: int
    total: int
    stage: str


def worker_main(connection: Connection) -> None:
    setup_logging()
    while True:
        try:
            source, mode = connection.recv()
        except (EOFError, OSError):
            return  # The window process has ended.

        def report(done: int, total: int, stage: str) -> None:
            connection.send(ProgressMessage(done, total, stage))

        try:
            result = convert_file(source, mode, report)
        except ConversionError as error:
            result = FileResult(source, error=str(error))
        except Exception:
            log.exception("Unexpected error during conversion")
            result = FileResult(
                source, error="An unexpected error occurred. The log file has details."
            )
        try:
            connection.send(result)
        except OSError:
            return


class Worker:
    """Controls the worker process from the window process."""

    def __init__(self) -> None:
        self._process: multiprocessing.process.BaseProcess | None = None
        self._connection: Connection | None = None

    def start_file(self, source: str, mode: str) -> None:
        if self._process is None or not self._process.is_alive():
            self._start()
        assert self._connection is not None
        self._connection.send((source, mode))

    def poll(self) -> list[ProgressMessage | FileResult]:
        """Return waiting messages. Raises EOFError if the worker crashed."""
        messages: list[ProgressMessage | FileResult] = []
        if self._connection is None:
            return messages
        try:
            while self._connection.poll():
                messages.append(self._connection.recv())
        except (EOFError, OSError) as error:
            if messages and isinstance(messages[-1], FileResult):
                return messages
            self.stop()
            raise EOFError("The worker process ended") from error
        return messages

    def stop(self) -> None:
        """Stop at once. This is safe because the worker never writes files."""
        if self._process is not None:
            if self._process.is_alive():
                self._process.terminate()
            self._process.join(2)
        if self._connection is not None:
            self._connection.close()
        self._process = None
        self._connection = None

    def _start(self) -> None:
        self.stop()
        context = multiprocessing.get_context("spawn")
        self._connection, remote = context.Pipe()
        self._process = context.Process(target=worker_main, args=(remote,), daemon=True)
        self._process.start()
        remote.close()
