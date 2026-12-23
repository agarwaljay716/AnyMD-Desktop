import sys
import threading
import time
import uuid

import pytest

from anymd.instance import PathServer, join_or_serve, send_paths
from anymd.pipeline import (
    FileResult,
    clipboard_text,
    convert_file,
    natural_key,
    unique_paths,
)
from anymd.settings import MODE_STANDARD
from anymd.ui.app import build_message
from anymd.worker import Worker


@pytest.fixture
def address(tmp_path):
    name = f"anymd-test-{uuid.uuid4().hex[:8]}"
    return rf"\\.\pipe\{name}" if sys.platform == "win32" else f"/tmp/{name}.sock"


def test_all_copies_send_their_file_to_one_server(address):
    server = join_or_serve(["C:\\one file.txt"], address)
    assert server is not None
    others = []

    def start(path):
        others.append(join_or_serve([path], address))

    threads = [
        threading.Thread(target=start, args=(f"C:\\फ़ाइल {number}.pdf",)) for number in range(12)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(30)
    assert others == [None] * 12
    received = server.take()
    assert len(received) == 13
    assert "C:\\फ़ाइल 11.pdf" in received
    assert server.close_if_idle()


def test_server_does_not_close_with_waiting_files(address):
    server = PathServer.try_create(address)
    assert server is not None
    assert send_paths(address, ["a"])
    assert not server.close_if_idle()
    assert server.take() == ["a"]
    assert server.close_if_idle()


def test_combined_document(folder):
    first, second = folder / "part 2.txt", folder / "part 10.txt"
    first.write_text("two", encoding="utf-8")
    second.write_text("ten", encoding="utf-8")
    paths = sorted([str(second), str(first)], key=natural_key)
    results = [convert_file(path, MODE_STANDARD) for path in paths]
    assert clipboard_text(results) == "# part 2.txt\n\ntwo\n\n# part 10.txt\n\nten\n"
    assert clipboard_text(results[:1]) == "two\n"


def test_same_file_is_converted_once():
    known = set()
    assert len(unique_paths(["a.txt", "a.txt", "b.txt"], known)) == 2
    assert unique_paths(["a.txt"], known) == []


def test_one_worker_handles_good_and_bad_files(folder):
    good, bad = folder / "good.txt", folder / "bad.pdf"
    good.write_text("fine", encoding="utf-8")
    bad.write_bytes(b"broken")
    worker = Worker()
    try:
        results = []
        for source in (bad, good):
            worker.start_file(str(source), MODE_STANDARD)
            deadline = time.monotonic() + 60
            result = None
            while result is None and time.monotonic() < deadline:
                result = next((m for m in worker.poll() if isinstance(m, FileResult)), None)
                time.sleep(0.02)
            results.append(result)
    finally:
        worker.stop()
    assert "damaged" in results[0].error
    assert results[1].markdown == "fine\n"


def test_message_for_partial_failure():
    results = [
        FileResult("C:/x/a.txt", "a", 100, 120, saved_to="C:/x/a.md"),
        FileResult("C:/x/b.pdf", error="The file is empty."),
    ]
    message = build_message(results, copied=True)
    assert message.title == "1 converted, 1 failed"
    assert message.kind == "warning"
    assert "Estimated tokens: 100 → 120 (+20.0%)" in message.lines
    assert message.errors == ["b.pdf: The file is empty."]
