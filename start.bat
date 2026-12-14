@echo off
cd /d "%~dp0"
if not exist .env powershell -NoProfile -Command "$r={param($n) $b=New-Object byte[] $n; (New-Object Security.Cryptography.RNGCryptoServiceProvider).GetBytes($b); [Convert]::ToBase64String($b)}; @(\"DB_PASSWORD=$([guid]::NewGuid().ToString(\"N\"))\",\"JWT_SECRET=$(& $r 48)\",\"MASTER_KEY=$(& $r 32)\",\"DEMO_PASSWORD=Demo-pass-2026\") | Set-Content -Encoding ascii .env"
docker compose up -d --build --wait
if errorlevel 1 (pause & exit /b 1)
start http://localhost:8090
