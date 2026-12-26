@echo off
rem Builds the page, then starts the engine and opens the program. Needs uv and Node.js.
cd /d "%~dp0web"
node prepare.mjs || exit /b 1
cd ..\engine
uv run --no-dev ghessesaz %*
