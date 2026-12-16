@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
echo YOIN - Public bookstore only. Please wait...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "$ErrorActionPreference='Stop';try {Add-Type -AssemblyName System.Security; $path=Join-Path $env:LOCALAPPDATA 'YOIN\weread.dpapi'; $pair=[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)); $key=($pair -split [char]10)[1]; if($key -notmatch '^wrk-\S+$'){throw 'invalid'}; $key | node.exe .\local\check-han.mjs; exit $LASTEXITCODE} catch {Write-Host 'Saved credential unavailable. Nothing was changed.'; exit 1}"
popd
pause
