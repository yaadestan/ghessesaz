<script setup lang="ts">
import { Bot, FolderOutput } from '@lucide/vue'
import { computed, ref, useTemplateRef, watch } from 'vue'
import CopyButton from '../components/CopyButton.vue'
import { useSettings } from '../stores/settings'
import { useAgent } from './useAgent'

// On the desk the header of a phone is full.
defineProps<{ compact?: boolean }>()

/** The user's switch for AI assistants, what it does now, and how to connect one. Only the program on the computer has it. */
const agent = useAgent()
const settings = useSettings()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const folder = ref('')
watch(() => agent.connection?.folder, (now) => (folder.value = now ?? ''))

function open() {
  dialog.value?.showModal()
  void agent.describe()
}

const STATES = {
  off: 'خاموش است. هیچ دستیاری به قصه‌هایت دسترسی ندارد.',
  connecting: 'در حال وصل شدن…',
  here: 'روشن است و همین برگه به دستیار جواب می‌دهد.',
  elsewhere: 'روشن است، ولی برگهٔ دیگری از قصه‌ساز جواب می‌دهد.',
  lost: 'به برنامه نمی‌رسم. پنجرهٔ قصه‌ساز باز است؟',
} as const

const CLIENTS = ['Claude Code', 'Claude Desktop', 'Cursor', 'Codex'] as const
const client = ref<(typeof CLIENTS)[number]>('Claude Code')
const json = (value: unknown) => JSON.stringify(value, null, 2)
const command = computed(() => {
  const found = agent.connection
  if (!found) return { where: '', text: '' }
  const { url, token, stdio } = found
  const headers = { Authorization: `Bearer ${token}` }
  return {
    'Claude Code': { where: 'این را در ترمینال اجرا کن:', text: `claude mcp add --transport http --scope user ghessesaz ${url} --header "Authorization: Bearer ${token}"` },
    'Claude Desktop': { where: 'در Settings ← Developer ← Edit Config این را به فایل claude_desktop_config.json اضافه کن و Claude را از نو باز کن:', text: json({ mcpServers: { ghessesaz: { command: stdio.command, args: stdio.args, ...(Object.keys(stdio.env).length && { env: stdio.env }) } } }) },
    Cursor: { where: 'این را در فایل ‎.cursor/mcp.json در پوشهٔ کاربرت بگذار:', text: json({ mcpServers: { ghessesaz: { url, headers } } }) },
    Codex: { where: 'این را به فایل ‎.codex/config.toml در پوشهٔ کاربرت اضافه کن:', text: `[mcp_servers.ghessesaz]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${token}" }\ntool_timeout_sec = 120` },
  }[client.value]
})
</script>

<template>
  <template v-if="settings.engineFound">
    <button type="button" class="icon agent" :class="{ compact }" :data-on="agent.enabled" aria-haspopup="dialog" :aria-label="agent.enabled ? 'دستیار هوشمند: روشن' : 'دستیار هوشمند: خاموش'" title="دستیار هوشمند" @click="open"><Bot :size="20" aria-hidden="true" /></button>
    <p v-if="agent.enabled && agent.atWork && agent.state === 'here'" class="working" role="status"><Bot :size="18" aria-hidden="true" />یک دستیار وصل است: {{ agent.atWork.client }} {{ agent.atWork.what }}<button type="button" class="bare" @click="agent.turn(false)">قطع کن</button></p>
    <dialog ref="dialog" aria-labelledby="agent-title">
      <h2 id="agent-title">دستیار هوشمند</h2>
      <p>دستیارهایی مثل Claude Code، Claude Desktop، Cursor و Codex می‌توانند همین‌جا برایت قصه بسازند. هر کاری بکنند جلوی چشمت انجام می‌شود و می‌توانی برگردانی. هر چه پول خرج کند یا چیزی را پاک کند، اول از خودت می‌پرسد.</p>
      <label class="switch"><input type="checkbox" role="switch" :checked="agent.enabled" @change="agent.turn(($event.target as HTMLInputElement).checked)" />دستیار اجازه دارد وصل شود</label>
      <p :class="agent.state === 'lost' ? 'warn' : 'quiet'" role="status">{{ STATES[agent.state] }}</p>
      <button v-if="agent.state === 'elsewhere'" type="button" @click="agent.takeOver()">همین برگه جواب بدهد</button>
      <p v-if="agent.error" class="warn" role="alert">{{ agent.error }}</p>

      <template v-if="agent.connection">
        <h3>وصل کردن دستیار</h3>
        <div class="actions" role="radiogroup" aria-label="کدام دستیار؟">
          <button v-for="name in CLIENTS" :key="name" type="button" role="radio" class="choice" :aria-checked="client === name" @click="client = name">{{ name }}</button>
        </div>
        <p>{{ command.where }}</p>
        <pre dir="ltr" tabindex="0">{{ command.text }}</pre>
        <CopyButton :text="command.text" label="کپی کن" />
        <p class="quiet">این متن رمز برنامه را دارد؛ به کسی نده.</p>

        <h3>پوشهٔ خروجی دستیار</h3>
        <p class="quiet">فایل‌هایی که دستیار می‌سازد فقط در این پوشه نوشته می‌شوند.</p>
        <form class="actions" @submit.prevent="agent.chooseFolder(folder)">
          <input v-model="folder" dir="ltr" aria-label="نشانی پوشهٔ خروجی" />
          <button type="submit" :disabled="folder === agent.connection.folder"><FolderOutput :size="18" aria-hidden="true" />همین پوشه</button>
        </form>
      </template>

      <template v-if="agent.recent.length">
        <h3>کارهای آخر دستیار</h3>
        <ul>
          <li v-for="item in agent.recent" :key="item.at"><span dir="ltr">{{ item.what }}</span> <span :class="item.ok ? 'quiet' : 'warn'">{{ item.ok ? 'انجام شد' : 'انجام نشد' }}</span></li>
        </ul>
      </template>
      <button type="button" class="close" @click="dialog?.close()">ببند</button>
    </dialog>
  </template>
</template>

<style scoped>
.agent { inline-size: 2.75rem; min-block-size: 2.75rem; flex: none; }
.agent[data-on='true'] { color: var(--accent); background: var(--note); }
/* Low in the corner, above the player, so that it covers none of the buttons of the header. */
.working { position: fixed; z-index: 20; margin: 0; inset-block-end: 9rem; inset-inline-start: 0.5rem; inline-size: fit-content; max-inline-size: calc(100vw - 1rem); display: flex; align-items: center; gap: 0.5rem; padding: 0.15rem 0.9rem; border: 1px solid var(--line); border-radius: 2rem; background: var(--note); color: var(--text); font-size: 0.8125rem; box-shadow: 0 0.25rem 0 var(--shade); }
.working button { min-block-size: 2.75rem; font-weight: 800; }
.working svg { flex: none; }
/* A narrow desk has no room for a switch that is off; the home page has it. */
@media (max-width: 30rem) { .agent.compact[data-on='false'] { display: none; } }
dialog { inline-size: min(36rem, calc(100vw - 1rem)); max-block-size: calc(100dvh - 2rem); padding: 1.25rem; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog::backdrop { background: var(--veil); }
dialog[open] { display: grid; gap: 0.75rem; justify-items: start; overflow-y: auto; grid-template-columns: minmax(0, 1fr); }
h2 { font-size: 1.35rem; }
h3 { margin-block-start: 0.5rem; }
button { min-block-size: 2.75rem; }
.switch { display: flex; align-items: center; gap: 0.6rem; min-block-size: 2.75rem; font-weight: 800; cursor: pointer; }
.switch input { inline-size: 1.4rem; block-size: 1.4rem; min-block-size: 0; }
pre { inline-size: 100%; margin: 0; padding: 0.75rem; overflow: auto; border: 1px solid var(--line); border-radius: 0.6rem; background: var(--field); font: 0.8125rem/1.7 ui-monospace, monospace; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
form { inline-size: 100%; }
form input { flex: 1; min-inline-size: 12rem; min-block-size: 2.75rem; }
</style>
