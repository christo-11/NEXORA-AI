@echo off
cd /d "%~dp0"
if exist "src-tauri\target\debug\nexora.exe" (
  "src-tauri\target\debug\nexora.exe"
) else (
  call Nexora.cmd
)
