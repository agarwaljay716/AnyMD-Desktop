@echo off
setlocal EnableExtensions
title AnyMD Desktop - build
cd /d "%~dp0"

set "INNO_URL=https://github.com/jrsoftware/issrc/releases/download/is-6_7_3/innosetup-6.7.3.exe"
set "INNO_SHA256=9c73c3bae7ed48d44112a0f48e66742c00090bdb5bef71d9d3c056c66e97b732"

echo.
echo [1/6] Looking for 64-bit Python 3.12
call :find_python
if defined PYTHON goto python_ready
echo       Python 3.12 was not found. Trying to install it for you with winget.
winget install --exact --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements
call :find_python
if defined PYTHON goto python_ready
set "MESSAGE=Install 64-bit Python 3.12 from https://www.python.org/downloads/release/python-31210/ and run build.bat again."
goto failed

:python_ready
echo       Using %PYTHON%

echo.
echo [2/6] Installing the pinned Python packages
if not exist ".venv\Scripts\python.exe" %PYTHON% -m venv .venv
set "MESSAGE=The Python environment could not be created. Delete the .venv folder and try again."
if not exist ".venv\Scripts\python.exe" goto failed
set "PY=.venv\Scripts\python.exe"
set "MESSAGE=The Python packages could not be installed. Check your internet connection."
"%PY%" -m pip install --disable-pip-version-check --quiet -r requirements-dev.txt
if errorlevel 1 goto failed

echo.
echo [3/6] Running the tests
set "MESSAGE=A test failed. The details are shown above."
"%PY%" -m pytest
if errorlevel 1 goto failed

echo.
echo [4/6] Building AnyMD.exe
set "MESSAGE=PyInstaller could not build the program. The details are shown above."
"%PY%" -m PyInstaller --noconfirm --clean --log-level WARN AnyMD.spec
if errorlevel 1 goto failed

echo.
echo [5/6] Testing the finished AnyMD.exe
start "" /wait "dist\AnyMD\AnyMD.exe" --self-test "%CD%\build\self-test.txt"
set "RESULT=%ERRORLEVEL%"
if exist "build\self-test.txt" type "build\self-test.txt"
set "MESSAGE=The finished program did not pass its self-test."
if not "%RESULT%"=="0" goto failed

echo.
echo [6/6] Creating the installer
call :find_inno
if not defined ISCC call :download_inno
set "MESSAGE=Inno Setup 6 was not found. Install it from https://jrsoftware.org/isdl.php and run build.bat again."
if not defined ISCC goto failed
for /f "delims=" %%V in ('%PY% -c "import anymd; print(anymd.VERSION)"') do set "VERSION=%%V"
set "MESSAGE=Inno Setup could not create the installer. The details are shown above."
"%ISCC%" /Qp "/DAppVersion=%VERSION%" "installer\AnyMD.iss"
if errorlevel 1 goto failed

echo.
echo Finished. Your installer is:
echo   %CD%\release\AnyMD-Setup-%VERSION%.exe
if not defined CI (
  start "" explorer.exe "%CD%\release"
  pause
)
exit /b 0

:failed
echo.
echo BUILD FAILED
echo %MESSAGE%
if not defined CI pause
exit /b 1

:find_python
set "PYTHON="
call :try_python py -3.12
if not defined PYTHON call :try_python "%LocalAppData%\Programs\Python\Python312\python.exe"
if not defined PYTHON call :try_python python
exit /b 0

:try_python
%* -c "import sys, tkinter; sys.exit(not (sys.version_info[:2] == (3, 12) and sys.maxsize > 2**32))" >nul 2>&1
if not errorlevel 1 set "PYTHON=%*"
exit /b 0

:find_inno
set "ISCC="
for %%P in (
  ".tools\InnoSetup\ISCC.exe"
  "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
  "%ProgramFiles%\Inno Setup 6\ISCC.exe"
  "%LocalAppData%\Programs\Inno Setup 6\ISCC.exe"
) do if not defined ISCC if exist "%%~P" set "ISCC=%%~P"
exit /b 0

:download_inno
echo       Downloading a private copy of Inno Setup 6.7.3 into .tools
if not exist ".tools" mkdir ".tools"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'; Invoke-WebRequest -UseBasicParsing -Uri $env:INNO_URL -OutFile '.tools\innosetup.exe'; if ((Get-FileHash '.tools\innosetup.exe' -Algorithm SHA256).Hash -ne $env:INNO_SHA256) { Remove-Item '.tools\innosetup.exe'; throw 'The downloaded file has the wrong checksum.' }"
if errorlevel 1 exit /b 0
start "" /wait ".tools\innosetup.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CURRENTUSER /PORTABLE=1 "/DIR=%CD%\.tools\InnoSetup"
call :find_inno
exit /b 0
