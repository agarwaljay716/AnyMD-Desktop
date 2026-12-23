from anymd import output
from anymd.output import save_markdown
from anymd.settings import MODE_SMART, Settings, load_settings, save_settings


def test_never_overwrites(folder):
    source = folder / "report v1.2 ü.pdf"
    existing = folder / "report v1.2 ü.md"
    existing.write_text("mine", encoding="utf-8")
    second = save_markdown(source, "new")
    third = save_markdown(source, "newer")
    assert existing.read_text(encoding="utf-8") == "mine"
    assert second.name == "report v1.2 ü (2).md"
    assert third.name == "report v1.2 ü (3).md"


def test_read_only_folder_uses_fallback(folder, tmp_path, monkeypatch):
    original = output._write_new_file

    def write(target, stem, markdown):
        if target == folder:
            raise PermissionError(13, "read-only")
        return original(target, stem, markdown)

    monkeypatch.setattr(output, "_write_new_file", write)
    fallback = tmp_path / "Documents" / "AnyMD"
    saved = save_markdown(folder / "a.txt", "text", fallback=fallback)
    assert saved == fallback / "a.md"
    assert saved.read_bytes() == b"text"


def test_custom_folder_is_created(folder, tmp_path):
    target = tmp_path / "Ausgabe Ordner"
    assert save_markdown(folder / "a.txt", "x", str(target)) == target / "a.md"


def test_settings_round_trip(tmp_path):
    path = tmp_path / "sub" / "settings.json"
    settings = Settings(MODE_SMART, "C:\\Übung", False)
    save_settings(settings, path)
    assert load_settings(path) == settings


def test_damaged_settings_use_defaults(tmp_path):
    path = tmp_path / "settings.json"
    path.write_text("{broken", encoding="utf-8")
    assert load_settings(path) == Settings()
    path.write_text('{"mode": "other", "auto_copy": "yes"}', encoding="utf-8")
    assert load_settings(path) == Settings()
