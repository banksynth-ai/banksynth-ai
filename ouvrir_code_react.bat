@echo off
REM BankSynth AI - ouvre le projet dans VS Code (le code React est dans frontend\src)
cd /d "%~dp0"
where code >nul 2>&1 && (code . "frontend\src\App.tsx" & exit /b 0)
if exist "%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe" (start "" "%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe" . "frontend\src\App.tsx" & exit /b 0)
echo VS Code n'est pas installe : https://code.visualstudio.com
explorer "%~dp0frontend\src"
pause
