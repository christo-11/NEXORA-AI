@echo off
cd /d "%~dp0"
.venv\Scripts\python.exe backend\start.py
if errorlevel 1 pause