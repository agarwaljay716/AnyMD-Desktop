# PyInstaller recipe. Run: pyinstaller --noconfirm --clean AnyMD.spec
from pathlib import Path

from PyInstaller.utils.hooks import (
    collect_data_files,
    collect_dynamic_libs,
    collect_submodules,
)
from PyInstaller.utils.win32.versioninfo import (
    FixedFileInfo,
    StringFileInfo,
    StringStruct,
    StringTable,
    VarFileInfo,
    VarStruct,
    VSVersionInfo,
)

project = Path(SPECPATH)
about = {}
exec((project / "anymd" / "__init__.py").read_text(encoding="utf-8"), about)
version = about["VERSION"]
numbers = tuple(int(part) for part in version.split(".")) + (0,)

version_info = VSVersionInfo(
    ffi=FixedFileInfo(filevers=numbers, prodvers=numbers),
    kids=[
        StringFileInfo(
            [
                StringTable(
                    "040904B0",
                    [
                        StringStruct("CompanyName", "AnyMD"),
                        StringStruct("FileDescription", "AnyMD"),
                        StringStruct("FileVersion", version),
                        StringStruct("InternalName", "AnyMD"),
                        StringStruct("OriginalFilename", "AnyMD.exe"),
                        StringStruct("ProductName", "AnyMD Desktop"),
                        StringStruct("ProductVersion", version),
                    ],
                )
            ]
        ),
        VarFileInfo([VarStruct("Translation", [0x0409, 1200])]),
    ],
)

analysis = Analysis(
    [str(project / "run_anymd.py")],
    pathex=[str(project)],
    binaries=collect_dynamic_libs("pymupdf"),
    datas=[
        (str(project / "assets"), "assets"),
        *collect_data_files("docx"),
        *collect_data_files("pptx"),
    ],
    # Converters are loaded by name, which PyInstaller cannot see.
    hiddenimports=collect_submodules("anymd"),
    # tiktoken only needs requests for downloads, and AnyMD never downloads.
    excludes=[
        "certifi",
        "charset_normalizer",
        "idna",
        "IPython",
        "matplotlib",
        "numpy",
        "pandas",
        "pytest",
        "requests",
        "urllib3",
    ],
    noarchive=False,
)
pyz = PYZ(analysis.pure)
exe = EXE(
    pyz,
    analysis.scripts,
    [],
    exclude_binaries=True,
    name="AnyMD",
    icon=str(project / "assets" / "icon.ico"),
    version=version_info,
    console=False,
    upx=False,
)
coll = COLLECT(exe, analysis.binaries, analysis.datas, name="AnyMD", upx=False)
