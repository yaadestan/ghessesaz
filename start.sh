#!/usr/bin/env sh
# Builds the page the first time, then starts the engine and opens the program. Needs uv and Node.js.
set -e
cd "$(dirname "$0")/web"
[ -d node_modules ] || npm ci
[ -d dist ] || npm run build
cd ../engine
exec uv run --no-dev ghessesaz "$@"
