@echo off
REM BankSynth AI - ouvre l'interface React (version compilee, servie localement)
chcp 65001 >nul
cd /d "%~dp0frontend"
set "PY="
for %%P in ("%USERPROFILE%\anaconda3\python.exe" "%USERPROFILE%\miniforge3\python.exe") do (if not defined PY if exist "%%~P" set "PY=%%~P")
if not defined PY set "PY=python"

if not exist dist\index.html (
  echo Pas de version compilee : construction avec npm...
  call npm install --no-audit --no-fund || goto :npmfail
  call npm run build || goto :npmfail
)
echo Interface disponible sur http://localhost:8080  (ferme cette fenetre pour l'arreter)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8080"
cd dist
"%PY%" -m http.server 8080 --bind 127.0.0.1
goto :eof

:npmfail
echo npm a echoue : voir le README (section Web app) pour le mode developpement.
pause
