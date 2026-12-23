import pytest


@pytest.fixture(autouse=True)
def private_user_folders(tmp_path_factory, monkeypatch):
    """Keep tests away from the real settings and log folders."""
    base = tmp_path_factory.mktemp("user")
    monkeypatch.setenv("APPDATA", str(base / "roaming"))
    monkeypatch.setenv("LOCALAPPDATA", str(base / "local"))


@pytest.fixture
def folder(tmp_path):
    """A folder whose name has spaces and non-English letters."""
    path = tmp_path / "My Files मेरी फ़ाइलें"
    path.mkdir()
    return path
