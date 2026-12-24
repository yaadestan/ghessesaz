<script setup lang="ts">
import LibraryView from './LibraryView.vue'
</script>

<template>
  <div class="page">
    <div class="heading">
      <h1>کتابخانهٔ صدا</h1>
      <p>صدای آدم‌ها، افکت، زمینه و موسیقی، برای همهٔ قصه‌هایت. فایل‌ها را این‌جا رها کن؛ تگ می‌خورند و با فارسی یا انگلیسی پیدا می‌شوند.</p>
    </div>
    <LibraryView class="panel" />
  </div>
</template>

<style scoped>
.page { max-inline-size: 90rem; }
.panel { padding: 1rem; block-size: max(34rem, calc(100dvh - 15rem)); }
@media (max-width: 64rem) { .panel { block-size: auto; overflow: visible; } }
</style>
