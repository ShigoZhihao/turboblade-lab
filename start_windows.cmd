@echo off
setlocal
cd /d "%~dp0"
rem Only the supported versions make .venv: a .venv made with another Python would stay and be refused on every run.
if not exist ".venv\Scripts\python.exe" py -3.12 -m venv .venv
if not exist ".venv\Scripts\python.exe" py -3.13 -m venv .venv
if not exist ".venv\Scripts\python.exe" py -3.11 -m venv .venv
if not exist ".venv\Scripts\python.exe" (
  echo Python 3.11-3.13 is required. Install Python and run this file again.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -c "import sys; assert (3,11) <= sys.version_info[:2] <= (3,13), 'Use Python 3.11 to 3.13'"
if errorlevel 1 goto error
if not exist ".venv\turboblade-0.1.0-ready" (
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto error
  echo ready>".venv\turboblade-0.1.0-ready"
)
".venv\Scripts\python.exe" app.py
if errorlevel 1 goto error
exit /b 0
:error
echo.
echo Setup or startup failed. Review the message above.
echo For a corporate proxy or package policy, use an approved Python environment.
echo The offline HTML file TurboBlade_Lab.html does not require this setup.
pause
exit /b 1
