import '@fontsource/lalezar/arabic-400.css'
import '@fontsource/lalezar/latin-400.css'
import 'vazirmatn/Vazirmatn-Variable-font-face.css'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './ui/App.vue'
import './ui/style.css'

createApp(App).use(createPinia()).mount('#app')
