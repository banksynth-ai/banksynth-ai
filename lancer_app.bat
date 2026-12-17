@echo off
REM BankSynth AI - application complete : API FastAPI + base de donnees + console React + emails.
REM   1. lit le fichier .env (reglages SMTP, base de donnees, Ollama) ;
REM   2. lance l'API sur http://localhost:8000 (fenetre "BankSynth API") ;
REM   3. sert la console sur http://localhost:8080 et l'ouvre dans le navigateur.
REM Base : PostgreSQL si BANKSYNTH_DATABASE_URL est defini dans .env (ou si Docker tourne), sinon SQLite (banksynth.db).
chcp 65001 >nul
cd /d "%~dp0"
if not exist .env (
  copy /y .env.example .env >nul
  echo Fichier .env cree a partir de .env.example : remplissez BANKSYNTH_SMTP_* pour envoyer de vrais emails.
)
for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env") do (
  if not "%%B"=="" set "%%A=%%B"
)
setlocal EnableDelayedExpansion
if not defined POSTGRES_PASSWORD set "POSTGRES_PASSWORD=banksynth_dev"
if not defined PORT_POSTGRES set "PORT_POSTGRES=5432"

REM ---- Python : celui d'Anaconda / Miniforge s'il existe, sinon python du PATH
set "PY="
for %%P in ("%USERPROFILE%\anaconda3\python.exe" "%USERPROFILE%\miniforge3\python.exe") do (if not defined PY if exist "%%~P" set "PY=%%~P")
if not defined PY set "PY=python"
if exist ".venv-win\Scripts\python.exe" set "PY=.venv-win\Scripts\python.exe"
"%PY%" -c "import fastapi, sqlalchemy, lightgbm, psycopg, sklearn, scipy" 2>nul
if errorlevel 1 (
  echo Installation des dependances de l'API dans .venv-win ^(une seule fois, quelques minutes^)...
  "%PY%" -m venv .venv-win || goto :pyfail
  set "PY=.venv-win\Scripts\python.exe"
  "!PY!" -m pip install --upgrade pip -q
  "!PY!" -m pip install -r requirements-api.txt -q || goto :pyfail
)

REM ---- Base de donnees
if not defined BANKSYNTH_DATABASE_URL (
  docker info >nul 2>&1
  if not errorlevel 1 (
    echo Docker detecte : demarrage de la boite mail de test Mailpit puis de PostgreSQL...
    docker compose up -d mailpit
    if not errorlevel 1 set "MAILPIT=1"
    docker compose up -d postgres
    if not errorlevel 1 (
      set "BANKSYNTH_DATABASE_URL=postgresql+psycopg://banksynth:%POSTGRES_PASSWORD%@127.0.0.1:%PORT_POSTGRES%/banksynth"
    ) else (
      echo PostgreSQL n'a pas demarre ^(port %PORT_POSTGRES% occupe ou interdit ?^) : mettez PORT_POSTGRES=5433 dans .env. Base SQLite en attendant.
    )
  ) else (
    echo Docker n'est pas demarre : base SQLite. Ouvrez Docker Desktop puis relancez pour PostgreSQL.
  )
)
REM Sans Gmail dans .env mais avec Docker : les emails arrivent dans Mailpit (http://localhost:8025)
if not defined BANKSYNTH_SMTP_HOST if defined MAILPIT (
  set "BANKSYNTH_SMTP_HOST=127.0.0.1"
  set "BANKSYNTH_SMTP_PORT=1025"
)
if not defined BANKSYNTH_DATABASE_URL set "BANKSYNTH_DATABASE_URL=sqlite:///banksynth.db"
if not defined BANKSYNTH_OLLAMA_URL set "BANKSYNTH_OLLAMA_URL=http://localhost:11434"
if "%BANKSYNTH_OLLAMA_URL%"=="http://host.docker.internal:11434" set "BANKSYNTH_OLLAMA_URL=http://localhost:11434"
if not defined BANKSYNTH_APP_URL set "BANKSYNTH_APP_URL=http://localhost:8080"
set "PYTHONPATH=%~dp0src;%~dp0"

echo.
echo Base de donnees : %BANKSYNTH_DATABASE_URL:banksynth_dev=*****%
if defined MAILPIT if "%BANKSYNTH_SMTP_HOST%"=="127.0.0.1" (echo Emails         : boite de test Mailpit, a lire sur http://localhost:8025)
if defined BANKSYNTH_SMTP_HOST if not "%BANKSYNTH_SMTP_HOST%"=="127.0.0.1" (echo Emails         : envoyes par %BANKSYNTH_SMTP_HOST%)
if not defined BANKSYNTH_SMTP_HOST (echo Emails         : SMTP non regle, emails traces mais non envoyes ^(voir README^))
echo.

REM ---- Console compilee en mode API
if not exist frontend\dist-api\index.html (
  echo Construction de la console ^(npm^)...
  pushd frontend
  call npm install --no-audit --no-fund || (popd & goto :npmfail)
  set "VITE_DEMO=false"
  call npx vite build --outDir dist-api || (popd & goto :npmfail)
  popd
)

REM ---- Relance propre : arrete une ancienne API (8000) ou console (8080) encore ouverte
for %%P in (8000 8080) do (
  REM colonne 2 = adresse locale, colonne 3 = 0.0.0.0:0 pour un port en ecoute (quelle que soit la langue)
  for /f "tokens=2,3,5" %%A in ('netstat -ano -p tcp') do (
    if "%%A"=="127.0.0.1:%%P" if "%%B"=="0.0.0.0:0" taskkill /PID %%C /F >nul 2>&1
  )
)

start "BankSynth API" cmd /k ""%PY%" -m uvicorn api.main:app --host 127.0.0.1 --port 8000"
echo Attente de l'API...
for /l %%i in (1,1,40) do (
  "%PY%" -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/auth/politique', timeout=2)" >nul 2>&1 && goto :ok
  timeout /t 1 >nul
)
echo L'API ne repond pas encore : regardez la fenetre "BankSynth API".
:ok
start "" cmd /c "timeout /t 1 >nul & start http://localhost:8080"
echo Console : http://localhost:8080   (fermez cette fenetre pour l'arreter)
"%PY%" scripts\serveur_console.py --port 8080 --api http://127.0.0.1:8000 --dist frontend\dist-api
goto :eof

:pyfail
echo Python ou pip a echoue. Installez Python 3.11+ puis relancez.
pause
goto :eof
:npmfail
echo npm a echoue : installez Node.js 20 puis relancez.
pause
