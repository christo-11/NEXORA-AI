$env:Path="$env:USERPROFILE\.cargo\bin;$env:Path"
Push-Location src-tauri
cargo fmt
cargo build --locked -j 2
if ($LASTEXITCODE) {throw "Cargo build failed"}
$env:NEXORA_NATIVE_PROBE="1"
$env:NEXORA_HOME=Join-Path $env:TEMP ("nexora-probe-"+[guid]::NewGuid())
.\target\debug\nexora.exe
if ($LASTEXITCODE) {throw "WebView probe failed"}
Pop-Location