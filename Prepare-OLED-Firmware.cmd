@echo off
setlocal
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0Prepare-OLED-Firmware.ps1" %*
set "result=%errorlevel%"
if "%~1"=="" pause
exit /b %result%
