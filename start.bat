@echo off
rem Builds the page the first time, then starts the engine and opens the program. Needs uv and Node.js.
cd /d "%~dp0web"
if not exist node_modules call npm ci || exit /b 1
if not exist dist call npm run build || exit /b 1
cd ..\engine
uv run --no-dev ghessesaz %*
