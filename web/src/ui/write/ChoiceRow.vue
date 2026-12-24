<script setup lang="ts" generic="T extends string | number | undefined">
/** One question whose answers are all in sight. */
defineProps<{ title: string; choices: readonly (readonly [value: T, name: string])[] }>()
const chosen = defineModel<T>()
</script>

<template>
  <fieldset>
    <legend>{{ title }}</legend>
    <div><button v-for="[value, name] in choices" :key="name" type="button" class="choice" :aria-pressed="chosen === value" @click="chosen = value">{{ name }}</button><slot /></div>
  </fieldset>
</template>

<style scoped>
fieldset { border: 0; min-inline-size: 0; }
div { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin-block-start: 0.4rem; }
</style>
