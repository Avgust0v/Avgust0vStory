@powershell -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "%~dp0update.ps1" %* & if errorlevel 10 (exit /b 1) else exit /b 0
