import socket

from anymd.services.summary import describe_change
from anymd.services.tokenizer import _encoding, count_tokens


def test_known_values_without_network(monkeypatch):
    def blocked(*args, **kwargs):
        raise AssertionError("The tokenizer tried to use the network")

    monkeypatch.setattr(socket.socket, "connect", blocked)
    _encoding.cache_clear()
    assert _encoding().encode_ordinary("hello world") == [15339, 1917]
    assert count_tokens("") == 0


def test_long_text_and_special_tokens():
    assert count_tokens("word " * 30_000) > 25_000
    assert count_tokens("a" * 100_000) > 0
    assert count_tokens("<|endoftext|>") > 1


def test_change_text():
    assert describe_change(1000, 900) == "1,000 → 900 (−10.0%)"
    assert describe_change(100, 125) == "100 → 125 (+25.0%)"
    assert describe_change(5, 5) == "5 → 5 (no change)"
