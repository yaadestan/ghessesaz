// For start.bat and start.sh: installs what the page needs when that changed, and builds it as the code is now.
import { execSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const run = (command) => execSync(command, { stdio: 'inherit', cwd: fileURLToPath(new URL('.', import.meta.url)) })
const at = (name) => new URL(name, import.meta.url)
const installed = at('node_modules/.package-lock.json')

try {
  if (!existsSync(installed) || statSync(at('package-lock.json')).mtimeMs > statSync(installed).mtimeMs) run('npm ci')
  run('npx vite build')
} catch {
  process.exit(1) // the command has said what went wrong
}
