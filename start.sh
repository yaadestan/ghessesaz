#!/usr/bin/env sh
# Builds the page, then starts the engine and opens the program. Needs uv and Node.js.
set -e
cd "$(dirname "$0")/web"
node prepare.mjs
cd ../engine
exec uv run --no-dev ghessesaz "$@"
