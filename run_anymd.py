"""Entry point used by PyInstaller and by `python run_anymd.py`."""

import multiprocessing
import os
import sys

# A windowed PyInstaller program has no console, so these streams are None.
# Some libraries write to them, which would raise an exception.
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")

if __name__ == "__main__":
    multiprocessing.freeze_support()
    from anymd.main import main

    sys.exit(main())
