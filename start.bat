@echo off
rem Builds the page, then starts the engine and opens the program. Needs uv and Node.js.
cd /d "%~dp0web"
rem A window that was opened with a double click stays, so that the reason can be read.
node prepare.mjs || (pause & exit /b 1)
cd ..\engine
uv run --no-dev ghessesaz %* || pause
