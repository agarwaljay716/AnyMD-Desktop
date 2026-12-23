"""Runs conversion jobs and shows their progress and result."""

from __future__ import annotations

import logging
import time
from pathlib import Path

from ..clipboard import ClipboardError, copy_text
from ..errors import ConversionError
from ..instance import PathServer
from ..output import save_markdown
from ..pipeline import FileResult, clipboard_text, natural_key, unique_paths
from ..services.summary import describe_change
from ..settings import Settings, load_settings
from ..worker import ProgressMessage, Worker
from . import common
from .notification import Message, Notification, folder_line
from .progress_window import ProgressWindow

log = logging.getLogger(__name__)

TICK_MS = 40
# Explorer starts one copy per selected file. The job is only finished when no
# further path has arrived for this long.
SETTLE_SECONDS = 1.5
SHOW_PROGRESS_AFTER_SECONDS = 1.2
MAX_ERRORS_SHOWN = 4


class Job:
    """All files of one selection."""

    def __init__(self) -> None:
        self.settings: Settings = load_settings()
        self.started = time.monotonic()
        self.last_arrival = self.started
        self.waiting: list[str] = []
        self.known: set[str] = set()
        self.current = ""
        self.stage = "Starting"
        self.fraction = 0.0
        self.results: list[FileResult] = []

    @property
    def total(self) -> int:
        return len(self.results) + len(self.waiting) + bool(self.current)

    @property
    def overall(self) -> float:
        return (len(self.results) + self.fraction) / max(1, self.total)


class ConversionApp:
    def __init__(self, server: PathServer) -> None:
        self._server = server
        self._root = common.create_root()
        self._root.report_callback_exception = self._on_callback_error
        self._worker = Worker()
        self._job: Job | None = None
        self._progress: ProgressWindow | None = None
        self._notification: Notification | None = None

    def run(self) -> None:
        self._root.after(0, self._tick)
        self._root.mainloop()

    def _tick(self) -> None:
        self._accept_paths()
        if self._job is not None:
            self._advance(self._job)
        elif self._notification is None and self._server.close_if_idle():
            self._worker.stop()
            self._root.destroy()
            return
        self._root.after(TICK_MS, self._tick)

    def _accept_paths(self) -> None:
        paths = self._server.take()
        if not paths:
            return
        if self._job is None:
            self._job = Job()
            if self._notification is not None:
                self._notification.close()
        job = self._job
        job.last_arrival = time.monotonic()
        job.waiting.extend(unique_paths(paths, job.known))
        job.waiting.sort(key=natural_key)

    def _advance(self, job: Job) -> None:
        try:
            messages = self._worker.poll()
        except EOFError:
            log.error("The worker process ended unexpectedly")
            messages = []
            if job.current:
                reason = "The converter stopped while reading this file. It may be damaged."
                messages.append(FileResult(job.current, error=reason))
        for message in messages:
            if isinstance(message, ProgressMessage):
                job.stage = message.stage
                job.fraction = message.done / max(1, message.total)
            else:
                self._finish_file(job, message)

        if not job.current and job.waiting:
            job.current = job.waiting.pop(0)
            job.stage, job.fraction = "Opening file", 0.0
            self._worker.start_file(job.current, job.settings.mode)

        if job.current:
            self._show_progress(job)
        elif time.monotonic() - job.last_arrival >= SETTLE_SECONDS:
            self._finish_job(job)

    def _finish_file(self, job: Job, result: FileResult) -> None:
        if result.ok:
            try:
                saved = save_markdown(
                    Path(result.source), result.markdown, job.settings.output_folder
                )
                result.saved_to = str(saved)
            except ConversionError as error:
                # The text itself is fine, so it can still be copied.
                result.notes.append(str(error))
        job.results.append(result)
        job.current, job.fraction = "", 0.0

    def _show_progress(self, job: Job) -> None:
        if self._progress is None:
            if time.monotonic() - job.started < SHOW_PROGRESS_AFTER_SECONDS:
                return
            self._progress = ProgressWindow(self._root, self._cancel)
        name = FileResult(job.current).name
        if job.total > 1:
            name = f"{len(job.results) + 1} of {job.total}: {name}"
        self._progress.update_progress(name, job.stage, job.overall)

    def _close_progress(self) -> None:
        if self._progress is not None:
            self._progress.destroy()
            self._progress = None

    def _cancel(self) -> None:
        job = self._job
        if job is None:
            return
        self._worker.stop()
        self._server.take()  # Drop paths that arrived in the last moment.
        self._job = None
        self._close_progress()
        kept = [result.saved_to for result in job.results if result.saved_to]
        lines = ["The clipboard was not changed."]
        if kept:
            files = "1 finished file was" if len(kept) == 1 else f"{len(kept)} finished files were"
            lines.append(f"{files} kept. {folder_line(kept)}")
        self._notify(Message("Conversion cancelled", lines, kind="warning"))

    def _finish_job(self, job: Job) -> None:
        self._job = None
        self._close_progress()
        job.results.sort(key=lambda result: natural_key(result.source))
        copied, copy_error = False, ""
        if job.settings.auto_copy and any(result.ok for result in job.results):
            try:
                copy_text(clipboard_text(job.results), self._root.winfo_id())
                copied = True
            except ClipboardError as error:
                log.warning("Copying failed: %s", error)
                copy_error = f"The text could not be copied. {error}"
        self._notify(build_message(job.results, copied, copy_error))

    def _notify(self, message: Message) -> None:
        if self._notification is not None:
            self._notification.close()
        self._notification = Notification(self._root, message, self._on_notification_closed)

    def _on_notification_closed(self) -> None:
        self._notification = None

    def _on_callback_error(self, kind, error, trace) -> None:
        """End with a clear message instead of staying open without a window."""
        log.error("Unexpected error in the window", exc_info=(kind, error, trace))
        self._worker.stop()
        from tkinter import messagebox

        messagebox.showerror("AnyMD", f"AnyMD had to stop.\n\n{kind.__name__}: {error}")
        self._root.destroy()


def build_message(results: list[FileResult], copied: bool, copy_error: str = "") -> Message:
    """Describe the result of a job in a few short lines."""
    done = [result for result in results if result.ok]
    failed = [result for result in results if not result.ok]
    saved = [result.saved_to for result in done if result.saved_to]
    unsaved = [result for result in done if not result.saved_to]

    if not done:
        title = "Conversion failed" if len(failed) == 1 else f"{len(failed)} files failed"
        kind = "failure"
    elif failed:
        title = f"{len(done)} converted, {len(failed)} failed"
        kind = "warning"
    elif len(done) == 1:
        title = "Converted to Markdown"
        kind = "success"
    else:
        title = f"{len(done)} files converted to Markdown"
        kind = "success"
    if copy_error or unsaved:
        kind = "warning" if done else kind

    lines: list[str] = []
    if len(done) == 1:
        shown = saved[0] if saved else done[0].source
        lines.append(common.shorten(FileResult(shown).name, 60))
    if saved:
        lines.append(folder_line(saved) + (" and copied to the clipboard" if copied else ""))
    elif copied:
        lines.append("Copied to the clipboard")
    if done:
        before = sum(result.tokens_before for result in done)
        after = sum(result.tokens_after for result in done)
        lines.append(f"Estimated tokens: {describe_change(before, after)}")
    for result in done:
        if len(done) == 1 or not result.saved_to:
            prefix = "" if len(done) == 1 else f"{common.shorten(result.name, 40)}: "
            lines.extend(prefix + note for note in result.notes[:3])

    errors = [f"{common.shorten(r.name, 40)}: {r.error}" for r in failed[:MAX_ERRORS_SHOWN]]
    if len(failed) > MAX_ERRORS_SHOWN:
        errors.append(f"… and {len(failed) - MAX_ERRORS_SHOWN} more")
    if copy_error:
        errors.append(copy_error)
    return Message(title, lines, errors, kind, saved[0] if saved else "")
