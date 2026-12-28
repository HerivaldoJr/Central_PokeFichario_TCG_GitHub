@echo off
title Liberar Porta 5179 no Firewall (PokeFichario Pro)
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
netsh advfirewall firewall delete rule name="PokeFichario_5179" >nul 2>&1
netsh advfirewall firewall add rule name="PokeFichario_5179" dir=in action=allow protocol=TCP localport=5179 profile=any
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notlike '*Loopback*' -and $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -notlike '172.*' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set LAN_IP=%%I
echo.
echo ====================================================
echo   Porta TCP 5179 liberada no Firewall do Windows!
if defined LAN_IP echo   No celular (mesmo Wi-Fi), abra: http://%LAN_IP%:5179
echo ====================================================
pause
