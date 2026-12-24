<script setup lang="ts">
import { useSettings } from '../stores/settings'
import AccountCredit from './AccountCredit.vue'

/** The user's own key of a paid service. */
const { service = 'elevenlabs' } = defineProps<{ service?: 'elevenlabs' | 'fal' }>()
const settings = useSettings()
</script>

<template>
  <div class="key">
    <template v-if="service === 'elevenlabs'">
      <label>کلید API از ElevenLabs<input v-model.lazy="settings.elevenLabsKey" type="password" dir="ltr" autocomplete="off" placeholder="sk_…" /></label>
      <AccountCredit />
      <p>کلید فقط در همین مرورگر می‌ماند و مستقیم به ElevenLabs فرستاده می‌شود. روی کامپیوتر مشترک آن را وارد نکن. خروجی پلن رایگان فقط برای کار غیرتجاری و با ذکر نام ElevenLabs است.</p>
    </template>
    <template v-else>
      <label>کلید API از <a href="https://fal.ai/dashboard/keys" target="_blank" rel="noopener">fal.ai</a><input v-model.lazy="settings.falKey" type="password" dir="ltr" autocomplete="off" /></label>
      <p>کلید فقط در همین مرورگر می‌ماند و مستقیم به fal.ai فرستاده می‌شود. روی کامپیوتر مشترک آن را وارد نکن.</p>
    </template>
  </div>
</template>

<style scoped>
.key { display: grid; gap: 0.5rem; max-inline-size: 70ch; }
label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; font-weight: 600; }
input { flex: 1 1 14rem; max-inline-size: 28rem; }
</style>
