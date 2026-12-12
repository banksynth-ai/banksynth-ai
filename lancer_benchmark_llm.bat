@echo off
REM BankSynth AI - J2 : installe, teste puis lance le vrai benchmark LLM (Ollama local)
chcp 65001 >nul
cd /d "%~dp0"
set "LOG=%~dp0benchmark_llm_log.txt"
if exist "%LOG%" type "%LOG%" >> "%~dp0benchmark_llm_log_precedent.txt"
set PYTHONUNBUFFERED=1
set PYTHONIOENCODING=utf-8
echo ==== DEBUT %date% %time% > "%LOG%"

set "PY="
for %%P in ("%USERPROFILE%\anaconda3\python.exe" "%USERPROFILE%\miniforge3\python.exe" "%LOCALAPPDATA%\anaconda3\python.exe" "%ProgramData%\anaconda3\python.exe") do (if not defined PY if exist "%%~P" set "PY=%%~P")
if not defined PY (where py >nul 2>&1 && set "PY=py")
if not defined PY set "PY=python"
echo Python utilise : %PY% >> "%LOG%"
set "OLLAMA=ollama"
where ollama >nul 2>&1 || set "OLLAMA=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
"%PY%" --version >> "%LOG%" 2>&1
"%OLLAMA%" --version >> "%LOG%" 2>&1
if errorlevel 1 (echo ==== ECHEC : Ollama introuvable >> "%LOG%" & echo Ollama introuvable & pause & exit /b 1)

echo [1/6] Demarrage d'Ollama...
"%OLLAMA%" list >nul 2>&1 || (start "" /min "%OLLAMA%" serve & timeout /t 8 >nul)

echo [2/6] Installation des paquets Python...
"%PY%" -m pip install -q -r requirements-llm.txt >> "%LOG%" 2>&1
echo ==== PIP OK >> "%LOG%"

echo [3/6] Telechargement des modeles (environ 5 Go la premiere fois)...
"%OLLAMA%" pull qwen2.5:1.5b >> "%LOG%" 2>&1
"%OLLAMA%" pull mistral:7b >> "%LOG%" 2>&1
"%OLLAMA%" list >> "%LOG%" 2>&1
echo ==== MODELES OK >> "%LOG%"

echo [4/6] Tests unitaires...
"%PY%" -m pytest -q tests/test_verifier.py tests/test_cascade.py >> "%LOG%" 2>&1
echo ==== TESTS TERMINES >> "%LOG%"

echo [5/6] Benchmark : 5 strategies x 30 cas x 3 passages (30 a 90 min). Ne ferme pas cette fenetre.
"%PY%" scripts/run_llm_benchmark.py --resume >> "%LOG%" 2>&1
echo ==== BENCHMARK TERMINE >> "%LOG%"
echo [6/6] Evaluation de l'agent (10 demandes, Mistral 7B)...
"%PY%" -m pytest -q tests/test_agent.py >> "%LOG%" 2>&1
"%PY%" scripts/run_agent_eval.py >> "%LOG%" 2>&1
echo ==== AGENT TERMINE >> "%LOG%"
echo ==== FIN %date% %time% >> "%LOG%"
findstr /b "====" "%LOG%"
echo Termine. Les resultats sont dans le dossier experiments.
pause
