@echo off
REM Cree un compte de la console (par exemple votre administrateur). Le mot de passe est tape ici, jamais affiche.
chcp 65001 >nul
cd /d "%~dp0"
set "PY=.venv-win\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" scripts\creer_compte.py %*
pause
