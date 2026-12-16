@echo off
setlocal
title YOIN - Reading Room
pushd "%~dp0" || exit /b 1
node.exe ".\local\weread.mjs" --forget
if errorlevel 1 pause
popd
