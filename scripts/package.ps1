param([switch]$DebugBuild)
$ErrorActionPreference="Stop"
Set-Location "$PSScriptRoot\.."
$env:Path="$env:USERPROFILE\.cargo\bin;$env:Path"
$env:CARGO_BUILD_JOBS="2"
npm.cmd --prefix frontend run build
if ($LASTEXITCODE) {throw "Web build failed"}
.\.venv\Scripts\python scripts\stage.py
if ($LASTEXITCODE) {throw "Runtime staging failed"}
.\.native-runtime\python\python.exe -c "import cv2,fastapi,winrt.windows.media.ocr,tesserocr,faster_whisper"
if ($LASTEXITCODE) {throw "Runtime validation failed"}
$flags=@("build","--bundles","nsis","--config","src-tauri/installer.json")
if ($DebugBuild){$flags+="--debug"}
.\frontend\node_modules\.bin\tauri.cmd @flags
if ($LASTEXITCODE) {throw "Tauri packaging failed"}
