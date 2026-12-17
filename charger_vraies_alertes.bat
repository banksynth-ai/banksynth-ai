@echo off
REM Envoie de vraies demandes BAF (mois 6) au detecteur de l API : chaque demande suspecte devient
REM une alerte dans PostgreSQL, visible dans la console. Lancer apres lancer_app.bat.
chcp 65001 >nul
cd /d "%~dp0"
if not exist data\raw\Base.csv (echo Base.csv absent : telechargez-le sur Kaggle et mettez-le dans data\raw\ & pause & goto :eof)
set "PY=.venv-win\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
set "N=%1"
if "%N%"=="" set "N=2000"
echo Envoi de %N% demandes du mois 6 a l API...
"%PY%" scripts\m3_rejouer_flux.py --donnees data\raw\Base.csv --mois 6 --n %N% > charger_vraies_alertes_log.txt 2>&1
type charger_vraies_alertes_log.txt
echo.
echo Termine : ouvrez la page Alertes sur http://localhost:8080
