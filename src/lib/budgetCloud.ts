export const BUDGET_STATE_CHANGED = 'mook-budget:state-changed'

export interface BudgetState {
  workbook: unknown | null
  transactions: unknown[]
  receivedPeriods: Record<string, boolean>
  loans: unknown[]
  removedItems: Record<string, true>
}

export function emptyBudgetState(): BudgetState {
  return {
    workbook: null,
    transactions: [],
    receivedPeriods: {},
    loans: [],
    removedItems: {},
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeBudgetState(value: unknown): BudgetState {
  const state = isRecord(value) ? value : {}
  return {
    workbook: isRecord(state.workbook) ? state.workbook : null,
    transactions: Array.isArray(state.transactions) ? state.transactions : [],
    receivedPeriods: isRecord(state.receivedPeriods) ? state.receivedPeriods as Record<string, boolean> : {},
    loans: Array.isArray(state.loans) ? state.loans : [],
    removedItems: isRecord(state.removedItems) ? state.removedItems as Record<string, true> : {},
  }
}

let budgetState = emptyBudgetState()

export function readBudgetState(): BudgetState {
  return budgetState
}

export function setBudgetState(value: unknown) {
  budgetState = normalizeBudgetState(value)
}

export function setBudgetStatePart<K extends keyof BudgetState>(key: K, value: BudgetState[K]) {
  budgetState = { ...budgetState, [key]: value }
  notifyBudgetStateChanged()
}

export function clearBudgetState() {
  budgetState = emptyBudgetState()
}

export function clearLegacyBudgetStorage(supabaseUrl?: string) {
  try {
    for (const key of [
      'mook-budget:transactions:v1',
      'mook-budget:workbook-cache:v1',
      'mook-budget:period-receipts:v1',
      'mook-budget:loans:v1',
      'mook-budget:removed-items:v1',
      'mook-budget:cloud-user:v1',
    ]) {
      localStorage.removeItem(key)
    }
    if (supabaseUrl) {
      const projectRef = new URL(supabaseUrl).hostname.split('.')[0]
      if (projectRef) localStorage.removeItem(`sb-${projectRef}-auth-token`)
    }
  } catch {
    // Browser storage may be unavailable; app data remains in Supabase.
  }
}

export function notifyBudgetStateChanged() {
  window.dispatchEvent(new Event(BUDGET_STATE_CHANGED))
}
