@echo off
setlocal
cd /d "%~dp0"
set "PATH=%PATH%;%USERPROFILE%\.cargo\bin"
where pnpm >nul 2>nul
if errorlevel 1 (
  echo pnpm was not found. Install Node.js and pnpm first.
  pause
  exit /b 1
)
call pnpm desktop
if errorlevel 1 (
  echo.
  echo Branchdesk could not start. Check the error above.
  pause
)
