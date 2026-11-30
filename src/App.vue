<template>
  <main v-if="!isSupabaseConfigured" class="auth-shell">
    <section class="auth-card">
      <div class="brand-mark" aria-hidden="true">฿</div>
      <h1>ยังไม่ได้ตั้งค่า Supabase</h1>
      <p>กำหนด `VITE_SUPABASE_URL` และ `VITE_SUPABASE_PUBLISHABLE_KEY` ใน `.env.local` แล้วเริ่มแอปใหม่</p>
    </section>
  </main>

  <main v-else-if="initializing || dataLoading" class="auth-shell" aria-live="polite">
    <section class="auth-card">
      <span class="spinner" aria-hidden="true"></span>
      <p>{{ dataLoading ? 'กำลังโหลดข้อมูลบัญชี…' : 'กำลังตรวจสอบบัญชี…' }}</p>
    </section>
  </main>

  <main v-else-if="session && migrationState" class="auth-shell">
    <section class="auth-card">
      <div class="brand-mark" aria-hidden="true">฿</div>
      <h1>พบข้อมูลงบประมาณในอุปกรณ์นี้</h1>
      <p>นำเข้าข้อมูลนี้ไปยัง {{ session.user.email }} หรือเริ่มบัญชีด้วยข้อมูลว่าง</p>
      <button class="primary-button" type="button" :disabled="busy" @click="finishFirstSync(migrationState)">
        นำเข้าข้อมูลจากอุปกรณ์นี้
      </button>
      <button class="secondary-button" type="button" :disabled="busy" @click="finishFirstSync(emptyBudgetState())">
        เริ่มด้วยข้อมูลว่าง
      </button>
      <p v-if="authMessage" class="form-message" role="alert">{{ authMessage }}</p>
      <button class="text-button" type="button" :disabled="busy" @click="signOut">ออกจากระบบ</button>
    </section>
  </main>

  <main v-else-if="session && cloudError" class="auth-shell">
    <section class="auth-card">
      <div class="brand-mark" aria-hidden="true">฿</div>
      <h1>โหลดข้อมูลจาก Supabase ไม่สำเร็จ</h1>
      <p class="form-message" role="alert">{{ cloudError }}</p>
      <button class="primary-button" type="button" :disabled="busy" @click="retryCloudLoad">ลองอีกครั้ง</button>
      <button class="text-button" type="button" :disabled="busy" @click="signOut">ออกจากระบบ</button>
    </section>
  </main>

  <div v-else-if="session && budgetReady" class="signed-in-app">
    <header class="account-bar">
      <span>{{ session.user.email }}</span>
      <span class="sync-status" :class="`sync-status--${syncStatus}`" aria-live="polite">{{ syncLabel }}</span>
      <span v-if="syncStatus === 'error'" class="sync-error" role="alert">{{ authMessage }}</span>
      <button v-if="syncStatus === 'error'" type="button" :disabled="busy" @click="syncNow()">ลองซิงก์อีกครั้ง</button>
      <button type="button" :disabled="busy" @click="signOut">ออกจากระบบ</button>
    </header>
    <router-view />
  </div>

  <main v-else class="auth-shell">
    <section class="auth-card">
      <div class="brand-mark" aria-hidden="true">฿</div>
      <span class="eyebrow">ระบบติดตามงบประมาณ</span>
      <h1>{{ authMode === 'signin' ? 'เข้าสู่ระบบ' : 'สร้างบัญชี' }}</h1>
      <p>ใช้บัญชี Supabase เพื่อซิงก์ข้อมูลงบประมาณข้ามอุปกรณ์</p>
      <form class="auth-form" @submit.prevent="submitAuth">
        <label>
          <span>อีเมล</span>
          <input v-model="email" type="email" autocomplete="email" required />
        </label>
        <label>
          <span>รหัสผ่าน</span>
          <input
            v-model="password"
            :autocomplete="authMode === 'signin' ? 'current-password' : 'new-password'"
            type="password"
            minlength="6"
            required
          />
        </label>
        <p v-if="authMessage" class="form-message" role="status">{{ authMessage }}</p>
        <button class="primary-button" type="submit" :disabled="busy">
          {{ busy ? 'กำลังดำเนินการ…' : authMode === 'signin' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก' }}
        </button>
      </form>
      <p v-if="authError" class="form-message" role="alert">{{ authError }}</p>
      <button class="text-button" type="button" :disabled="busy" @click="toggleAuthMode">
        {{ authMode === 'signin' ? 'ยังไม่มีบัญชี? สมัครสมาชิก' : 'มีบัญชีแล้ว? เข้าสู่ระบบ' }}
      </button>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { Session } from '@supabase/supabase-js'
import {
  BUDGET_STATE_CHANGED,
  clearLocalBudgetState,
  emptyBudgetState,
  getLocalBudgetUserId,
  hasLocalBudgetData,
  normalizeBudgetState,
  readLocalBudgetState,
  writeLocalBudgetState,
  type BudgetState,
} from './lib/budgetCloud'
import { isSupabaseConfigured, supabase } from './lib/supabase'

const session = ref<Session | null>(null)
const initializing = ref(true)
const dataLoading = ref(false)
const budgetReady = ref(false)
const migrationState = ref<BudgetState | null>(null)
const cloudError = ref('')
const authMode = ref<'signin' | 'signup'>('signin')
const email = ref('')
const password = ref('')
const authError = ref('')
const authMessage = ref('')
const busy = ref(false)
const syncStatus = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')

let activeUserId = ''
let loadGeneration = 0
let saveTimer: ReturnType<typeof setTimeout> | undefined
let saveQueue: Promise<void> = Promise.resolve()
let authSubscription: { unsubscribe: () => void } | undefined

const syncLabel = ref('')

function formatError(error: unknown) {
  return error instanceof Error ? error.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'
}

async function persistBudgetState(userId: string, state: BudgetState): Promise<string | null> {
  if (!supabase) return 'ไม่ได้ตั้งค่า Supabase'
  try {
    const result = await supabase
      .from('user_budget_data')
      .upsert({ user_id: userId, state, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    return result.error?.message ?? null
  } catch (error) {
    return formatError(error)
  }
}

function queueBudgetSave(userId: string, state: BudgetState): Promise<string | null> {
  const save = saveQueue.then(async () => {
    if (activeUserId !== userId) return null
    return persistBudgetState(userId, state)
  })
  saveQueue = save.then(() => undefined, () => undefined)
  return save
}

async function loadUserBudget(userId: string, generation: number) {
  if (!supabase) return
  cloudError.value = ''
  dataLoading.value = true
  budgetReady.value = false
  try {
    const { data, error } = await supabase
      .from('user_budget_data')
      .select('state')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    if (generation !== loadGeneration || activeUserId !== userId) return

    if (data) {
      writeLocalBudgetState(normalizeBudgetState(data.state), userId)
      migrationState.value = null
      budgetReady.value = true
      syncStatus.value = 'saved'
      return
    }

    const localOwnerId = getLocalBudgetUserId()
    if (localOwnerId && localOwnerId !== userId) clearLocalBudgetState()
    const localState = readLocalBudgetState()
    if (hasLocalBudgetData(localState)) {
      migrationState.value = localState
      return
    }

    const emptyState = emptyBudgetState()
    const saveError = await queueBudgetSave(userId, emptyState)
    if (generation !== loadGeneration || activeUserId !== userId) return
    if (saveError) throw new Error(saveError)
    writeLocalBudgetState(emptyState, userId)
    migrationState.value = null
    budgetReady.value = true
    syncStatus.value = 'saved'
  } catch (error) {
    if (generation === loadGeneration && activeUserId === userId) {
      if (getLocalBudgetUserId() === userId) {
        cloudError.value = ''
        budgetReady.value = true
        syncStatus.value = 'error'
        syncLabel.value = 'ออฟไลน์ · ใช้แคช'
        authMessage.value = formatError(error)
      } else {
        cloudError.value = formatError(error)
      }
    }
  } finally {
    if (generation === loadGeneration && activeUserId === userId) dataLoading.value = false
  }
}

function handleAuthStateChange(nextSession: Session | null) {
  const nextUserId = nextSession?.user.id ?? ''
  session.value = nextSession
  if (nextUserId === activeUserId) {
    initializing.value = false
    return
  }

  const hadActiveUser = Boolean(activeUserId)
  activeUserId = nextUserId
  loadGeneration += 1
  budgetReady.value = false
  migrationState.value = null
  cloudError.value = ''
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = undefined

  if (hadActiveUser) clearLocalBudgetState()
  if (!nextUserId) {
    dataLoading.value = false
    initializing.value = false
    syncStatus.value = 'idle'
    syncLabel.value = ''
    return
  }

  initializing.value = false
  dataLoading.value = true
  const generation = loadGeneration
  queueMicrotask(() => void loadUserBudget(nextUserId, generation))
}

function handleBudgetChanged() {
  const userId = activeUserId
  if (!userId || !budgetReady.value) return
  syncStatus.value = 'saving'
  syncLabel.value = 'กำลังซิงก์…'
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void syncNow(userId), 500)
}

async function syncNow(userId = activeUserId) {
  if (!userId || !budgetReady.value || activeUserId !== userId) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = undefined
  syncStatus.value = 'saving'
  syncLabel.value = 'กำลังซิงก์…'
  const error = await queueBudgetSave(userId, readLocalBudgetState())
  if (activeUserId !== userId) return
  if (error) {
    syncStatus.value = 'error'
    syncLabel.value = 'ซิงก์ไม่สำเร็จ'
    authMessage.value = error
  } else {
    syncStatus.value = 'saved'
    syncLabel.value = 'ซิงก์แล้ว'
    authMessage.value = ''
  }
}

async function finishFirstSync(state: BudgetState) {
  const userId = activeUserId
  if (!userId) return
  busy.value = true
  authMessage.value = ''
  const error = await queueBudgetSave(userId, normalizeBudgetState(state))
  if (error) {
    authMessage.value = error
  } else if (activeUserId === userId) {
    writeLocalBudgetState(state, userId)
    migrationState.value = null
    budgetReady.value = true
    syncStatus.value = 'saved'
    syncLabel.value = 'ซิงก์แล้ว'
  }
  busy.value = false
}

async function retryCloudLoad() {
  if (!activeUserId) return
  cloudError.value = ''
  await loadUserBudget(activeUserId, loadGeneration)
}

async function submitAuth() {
  if (!supabase) return
  busy.value = true
  authError.value = ''
  authMessage.value = ''
  try {
    if (authMode.value === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.value.trim(), password: password.value })
      if (error) authError.value = error.message
    } else {
      const redirectTo = new URL(window.location.href)
      redirectTo.hash = ''
      const { data, error } = await supabase.auth.signUp({
        email: email.value.trim(),
        password: password.value,
        options: { emailRedirectTo: redirectTo.toString() },
      })
      if (error) authError.value = error.message
      else if (!data.session) authMessage.value = 'สมัครแล้ว กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ'
    }
  } catch (error) {
    authError.value = formatError(error)
  } finally {
    busy.value = false
  }
}

function toggleAuthMode() {
  authMode.value = authMode.value === 'signin' ? 'signup' : 'signin'
  authError.value = ''
  authMessage.value = ''
}

async function signOut() {
  if (!supabase) return
  busy.value = true
  authMessage.value = ''
  const userId = activeUserId
  if (userId && budgetReady.value) {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = undefined
    syncStatus.value = 'saving'
    syncLabel.value = 'กำลังซิงก์…'
    const saveError = await queueBudgetSave(userId, readLocalBudgetState())
    if (saveError) {
      syncStatus.value = 'error'
      syncLabel.value = 'ซิงก์ไม่สำเร็จ'
      authMessage.value = `บันทึกไม่สำเร็จ จึงยังไม่ออกจากระบบ: ${saveError}`
      busy.value = false
      return
    }
  }
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) authMessage.value = error.message
  busy.value = false
}

onMounted(() => {
  window.addEventListener(BUDGET_STATE_CHANGED, handleBudgetChanged)
  if (!supabase) {
    initializing.value = false
    return
  }
  const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
    handleAuthStateChange(nextSession)
  })
  authSubscription = data.subscription
})

onBeforeUnmount(() => {
  window.removeEventListener(BUDGET_STATE_CHANGED, handleBudgetChanged)
  if (saveTimer) clearTimeout(saveTimer)
  authSubscription?.unsubscribe()
})
</script>

<style scoped>
.auth-shell { min-height: 100dvh; display: grid; place-items: center; padding: 1.25rem; background: #f3f6fb; }
.auth-card { width: min(100%, 430px); display: grid; gap: 1rem; padding: 2rem; border: 1px solid #e5eaf2; border-radius: 20px; background: white; box-shadow: 0 18px 55px #1f3a5f12; }
.auth-card h1 { margin: 0; color: #17243b; font-size: 1.5rem; }
.auth-card p { margin: 0; color: #66748c; }
.brand-mark { width: 48px; height: 48px; display: grid; place-items: center; border-radius: 15px; color: white; background: linear-gradient(145deg, #3978ff, #1b4ed8); font-size: 1.6rem; font-weight: 800; }
.eyebrow { color: #748099; font-size: .75rem; font-weight: 800; letter-spacing: .08em; }
.auth-form { display: grid; gap: 1rem; }
.auth-form label { display: grid; gap: .4rem; color: #34425a; font-size: .9rem; font-weight: 650; }
.auth-form input { width: 100%; padding: .8rem .9rem; border: 1px solid #d9e1ee; border-radius: 10px; outline: none; }
.auth-form input:focus { border-color: #3978ff; box-shadow: 0 0 0 3px #3978ff24; }
.primary-button,.secondary-button,.text-button,.account-bar button { min-height: 42px; border: 0; border-radius: 10px; padding: .7rem 1rem; font-weight: 700; cursor: pointer; }
.primary-button { color: white; background: #2f66f5; }
.primary-button:disabled,.secondary-button:disabled,.text-button:disabled,.account-bar button:disabled { opacity: .6; cursor: wait; }
.secondary-button { color: #34425a; background: #eef2f8; }
.text-button { color: #315fd1; background: transparent; }
.form-message { color: #b33a46 !important; font-size: .88rem; overflow-wrap: anywhere; }
.auth-card [role="status"] { color: #276449 !important; }
.spinner { width: 30px; height: 30px; justify-self: center; border: 3px solid #dce5f6; border-top-color: #2f66f5; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.signed-in-app { min-height: 100dvh; }
.account-bar { min-height: 48px; display: flex; align-items: center; justify-content: flex-end; gap: .75rem; padding: .4rem max(1rem, calc((100vw - 1440px) / 2)); background: #17243b; color: white; font-size: .82rem; }
.account-bar button { min-height: 34px; padding: .35rem .7rem; color: #17243b; background: white; }
.sync-status { color: #c9d4e5; }
.sync-status--saved { color: #a7e7c5; }
.sync-status--error { color: #ffc2c2; }
@media (max-width: 560px) { .auth-card { padding: 1.4rem; } .account-bar { flex-wrap: wrap; justify-content: space-between; gap: .5rem; font-size: .75rem; } }
</style>
