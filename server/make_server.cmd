@echo off
chcp 65001 >nul
title AvgustovStory Server
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0lib\make_server.ps1" %*
echo.
pause
