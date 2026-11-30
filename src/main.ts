import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import router from './router'
import { registerSW } from 'virtual:pwa-register'
import { clearLegacyBudgetStorage } from './lib/budgetCloud'

clearLegacyBudgetStorage(import.meta.env.VITE_SUPABASE_URL?.trim())

// Register service worker with auto-update
const updateSW = registerSW({
  onNeedRefresh() {
    // Automatically update to new version for seamless experience
    updateSW(true)
  },
})

const app = createApp(App)
app.use(router)
app.mount('#app')
