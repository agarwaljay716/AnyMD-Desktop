"""Text for the token estimate. Kept apart so the window loads quickly."""


def describe_change(before: int, after: int) -> str:
    """Describe a token change, for example '1,200 → 950 (−20.8%)'."""
    if before == after:
        return f"{before:,} → {after:,} (no change)"
    sign = "+" if after > before else "−"
    if before == 0:
        return f"{before:,} → {after:,} ({sign}{abs(after - before):,})"
    percent = abs(after - before) / before * 100
    return f"{before:,} → {after:,} ({sign}{percent:.1f}%)"
