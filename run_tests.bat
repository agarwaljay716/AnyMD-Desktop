@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run build.bat once first. It prepares everything the tests need.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -m pytest -v
set "RESULT=%ERRORLEVEL%"
if not defined CI pause
exit /b %RESULT%
