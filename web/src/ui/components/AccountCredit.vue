<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
import { onMounted, watch } from 'vue'
import { fa } from '../digits'
import { useAccount } from '../stores/account'
import { useSettings } from '../stores/settings'

/** What is left in the ElevenLabs account, wherever money is about to be spent. */
const account = useAccount()
const settings = useSettings()
const when = (time: number) => new Date(time).toLocaleDateString('fa-IR', { day: 'numeric', month: 'long' })
onMounted(() => void (account.usage || account.refresh()))
watch(() => settings.elevenLabsKey, () => void account.refresh())
</script>

<template>
  <p v-if="settings.elevenLabsKey.trim()" class="credit" role="status">
    <span v-if="account.usage">اعتبار ElevenLabs: <b>{{ fa(account.left!) }}</b> از {{ fa(account.usage.limit) }} مانده<template v-if="account.usage.plan">، پلن <bdi>{{ account.usage.plan }}</bdi></template><template v-if="account.usage.resetsAt">، تازه می‌شود {{ when(account.usage.resetsAt) }}</template></span>
    <span v-else-if="account.problem" class="warn">{{ account.problem }}</span>
    <span v-else class="quiet">اعتبار حساب…</span>
    <button type="button" class="icon" aria-label="دوباره بپرس" title="اعتبار را دوباره بپرس (رایگان)" @click="account.refresh()"><RefreshCw :size="16" aria-hidden="true" /></button>
  </p>
</template>

<style scoped>
.credit { display: flex; align-items: center; gap: 0.35rem; font-size: 0.875rem; }
.icon { flex: none; inline-size: 2.75rem; min-block-size: 2.75rem; }
</style>
