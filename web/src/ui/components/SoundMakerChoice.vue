<script setup lang="ts">
import { KeyRound } from '@lucide/vue'
import { ref, watch } from 'vue'
import { SOUND_MAKER_IDS, SOUND_MAKERS } from '@/domain/library/soundMakers'
import { useSettings } from '../stores/settings'
import StudioKey from './StudioKey.vue'

/** Who makes sounds from descriptions, and the key that it needs. */
const settings = useSettings()
/** A key that is there stays out of the way until the user wants to change it. */
const changing = ref(false)
watch(() => [settings.soundMaker, settings.elevenLabsKey, settings.falKey], () => (changing.value = false))
</script>

<template>
  <div class="chooser">
    <label>سازندهٔ صدا<select v-model="settings.soundMaker"><option v-for="id in SOUND_MAKER_IDS" :key="id" :value="id" :disabled="id === 'computer' && !settings.engineFound">{{ SOUND_MAKERS[id] }}{{ id === 'computer' && !settings.engineFound ? ' (فقط در برنامهٔ کامپیوتر)' : '' }}</option></select></label>
    <template v-if="settings.soundMaker !== 'computer'">
      <button v-if="settings.canMakeSounds && !changing" type="button" class="change" @click="changing = true"><KeyRound :size="18" aria-hidden="true" />عوض‌کردن کلید</button>
      <StudioKey v-else :service="settings.soundMaker" />
    </template>
  </div>
</template>

<style scoped>
.chooser { display: grid; gap: 0.6rem; }
.change { justify-self: start; }
label { display: grid; gap: 0.25rem; font-weight: 600; }
select { min-inline-size: 0; max-inline-size: 28rem; font-weight: 400; }
</style>
