"""Offline token counting with the cl100k_base vocabulary."""

from __future__ import annotations

import base64
from functools import lru_cache

import tiktoken

from ..paths import assets_dir

_PATTERN = (
    r"""'(?i:[sdmt]|ll|ve|re)|[^\r\n\p{L}\p{N}]?+\p{L}+|\p{N}{1,3}|"""
    r""" ?[^\s\p{L}\p{N}]++[\r\n]*|\s*[\r\n]|\s+(?!\S)|\s+"""
)
_SPECIAL_TOKENS = {
    "<|endoftext|>": 100257,
    "<|fim_prefix|>": 100258,
    "<|fim_middle|>": 100259,
    "<|fim_suffix|>": 100260,
    "<|endofprompt|>": 100276,
}
# Very long unbroken text can make the tokenizer extremely slow.
_MAX_PIECE = 20_000


@lru_cache(maxsize=1)
def _encoding() -> tiktoken.Encoding:
    # tiktoken.get_encoding() may download the vocabulary, so the bundled file
    # is read directly instead.
    ranks: dict[bytes, int] = {}
    vocabulary = assets_dir() / "tokenizer" / "cl100k_base.tiktoken"
    for line in vocabulary.read_bytes().splitlines():
        if line:
            token, rank = line.split()
            ranks[base64.b64decode(token)] = int(rank)
    return tiktoken.Encoding(
        name="cl100k_base",
        pat_str=_PATTERN,
        mergeable_ranks=ranks,
        special_tokens=_SPECIAL_TOKENS,
    )


def count_tokens(text: str) -> int:
    """Return the estimated number of cl100k_base tokens in `text`."""
    encoding = _encoding()
    text = text.encode("utf-8", errors="replace").decode("utf-8")
    if len(text) <= _MAX_PIECE:
        return len(encoding.encode_ordinary(text))

    total = 0
    piece: list[str] = []
    size = 0
    for line in text.splitlines(keepends=True):
        for start in range(0, len(line), _MAX_PIECE):
            part = line[start : start + _MAX_PIECE]
            if size + len(part) > _MAX_PIECE and piece:
                total += len(encoding.encode_ordinary("".join(piece)))
                piece, size = [], 0
            piece.append(part)
            size += len(part)
    if piece:
        total += len(encoding.encode_ordinary("".join(piece)))
    return total
