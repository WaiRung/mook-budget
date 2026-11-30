export const budgetStorageKeys = {
  transactions: 'mook-budget:transactions:v1',
  workbook: 'mook-budget:workbook-cache:v1',
  receivedPeriods: 'mook-budget:period-receipts:v1',
  loans: 'mook-budget:loans:v1',
  removedItems: 'mook-budget:removed-items:v1',
} as const

export const BUDGET_STATE_CHANGED = 'mook-budget:state-changed'

const LOCAL_USER_KEY = 'mook-budget:cloud-user:v1'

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

function parseStoredValue(key: string): unknown {
  try {
    const value = localStorage.getItem(key)
    return value === null ? null : JSON.parse(value) as unknown
  } catch {
    return null
  }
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

export function readLocalBudgetState(): BudgetState {
  return normalizeBudgetState({
    workbook: parseStoredValue(budgetStorageKeys.workbook),
    transactions: parseStoredValue(budgetStorageKeys.transactions),
    receivedPeriods: parseStoredValue(budgetStorageKeys.receivedPeriods),
    loans: parseStoredValue(budgetStorageKeys.loans),
    removedItems: parseStoredValue(budgetStorageKeys.removedItems),
  })
}

export function hasLocalBudgetData(state = readLocalBudgetState()): boolean {
  return Boolean(state.workbook)
    || state.transactions.length > 0
    || Object.keys(state.receivedPeriods).length > 0
    || state.loans.length > 0
    || Object.keys(state.removedItems).length > 0
}

export function getLocalBudgetUserId() {
  return localStorage.getItem(LOCAL_USER_KEY)
}

export function writeLocalBudgetState(value: unknown, userId?: string) {
  const state = normalizeBudgetState(value)
  const values: Record<keyof typeof budgetStorageKeys, unknown> = {
    transactions: state.transactions,
    workbook: state.workbook,
    receivedPeriods: state.receivedPeriods,
    loans: state.loans,
    removedItems: state.removedItems,
  }

  for (const [name, key] of Object.entries(budgetStorageKeys) as [keyof typeof budgetStorageKeys, string][]) {
    localStorage.setItem(key, JSON.stringify(values[name]))
  }
  if (userId) localStorage.setItem(LOCAL_USER_KEY, userId)
}

export function clearLocalBudgetState() {
  Object.values(budgetStorageKeys).forEach((key) => localStorage.removeItem(key))
  localStorage.removeItem(LOCAL_USER_KEY)
}

export function notifyBudgetStateChanged() {
  window.dispatchEvent(new Event(BUDGET_STATE_CHANGED))
}
