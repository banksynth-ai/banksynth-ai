@echo off
REM BankSynth AI - evalue l'agent (10 demandes d'analyste) avec Mistral 7B via Ollama
chcp 65001 >nul
cd /d "%~dp0"
set "LOG=%~dp0agent_eval_log.txt"
set PYTHONUNBUFFERED=1
set PYTHONIOENCODING=utf-8
set "PY="
for %%P in ("%USERPROFILE%\anaconda3\python.exe" "%USERPROFILE%\miniforge3\python.exe") do (if not defined PY if exist "%%~P" set "PY=%%~P")
if not defined PY set "PY=python"
echo ==== DEBUT %date% %time% > "%LOG%"
"%PY%" -m pytest -q tests/test_agent.py >> "%LOG%" 2>&1
"%PY%" scripts/run_agent_eval.py >> "%LOG%" 2>&1
echo ==== FIN %date% %time% >> "%LOG%"
timeout /t 10
