@echo off
title PokeFichario Pro - Fichario, Colecoes e Scanner (:5179)
cd /d "%~dp0"
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notlike '*Loopback*' -and $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -notlike '172.*' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set LAN_IP=%%I
echo ====================================================
echo   PokeFichario Pro - Fichario, Colecoes e Scanner
echo   No computador : http://127.0.0.1:5179
if defined LAN_IP echo   No celular    : http://%LAN_IP%:5179
echo ====================================================
echo (No celular via HTTP, use "Enviar foto" no Scanner para abrir a camera!)

REM Libera instancia anterior presa na porta 5179 antes de iniciar
for /f "tokens=5" %%P in ('netstat -ano ^| findstr ":5179 " ^| findstr "LISTENING"') do taskkill /F /PID %%P >nul 2>&1

if not exist node_modules (
  echo Instalando dependencias pela primeira vez...
  call npm install
)
start "" "http://127.0.0.1:5179"
call npm run dev
pause
