/** Writes mcp.json into the built page: what the engine tells AI agents (src/ui/agent/catalog.ts). */
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { catalog } from './src/ui/agent/catalog'

const knowledge = (name: string) => readFileSync(new URL(`../docs/knowledge/${name}.md`, import.meta.url), 'utf8')

export const agentCatalog = (): Plugin => ({
  name: 'agent-catalog',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'mcp.json', source: JSON.stringify(catalog('1', knowledge)) })
  },
})
