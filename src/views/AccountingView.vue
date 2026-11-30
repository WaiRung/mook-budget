<template>
  <main class="budget-app">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">฿</div>
        <div>
          <h1>ระบบติดตามงบประมาณ</h1>
          <p>ติดตามงบประมาณและบันทึกค่าใช้จ่าย</p>
        </div>
      </div>

      <label v-if="selectedSheet && selectedTable" class="upload-button">
        <input type="file" accept=".xlsx" @change="handleUpload" />
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 14v5h14v-5" /></svg>
        เปลี่ยนไฟล์
      </label>
    </header>

    <section v-if="loading" class="state-card">
      <span class="spinner" aria-hidden="true"></span>
      <h2>กำลังอ่านไฟล์ Excel</h2>
      <p>ตรวจสอบหัวตาราง งวด และยอดรวม</p>
    </section>

    <section v-else-if="error" class="state-card state-card--error">
      <h2>ไม่สามารถอ่านไฟล์ได้</h2>
      <p>{{ error }}</p>
      <label class="upload-button upload-button--primary">
        <input type="file" accept=".xlsx" @change="handleUpload" />
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 14v5h14v-5" /></svg>
        เลือกไฟล์อื่น
      </label>
    </section>

    <template v-else-if="selectedSheet && selectedTable">
      <section class="summary-strip" aria-label="สรุปงบประมาณ">
        <div class="file-summary">
          <span class="eyebrow">ไฟล์ปัจจุบัน</span>
          <strong>{{ fileName }}</strong>
          <span class="sheet-label"><i></i>{{ selectedSheet.name }}</span>
        </div>
        <div class="summary-stat">
          <span>{{ selectedSheet.projectSummary?.name || 'งบทั้งหมด' }}</span>
          <strong :class="{ negative: totalBudget < 0 }">{{ money(totalBudget) }}</strong>
          <small class="summary-percentage">งบเดิม {{ money(grossTotalBudget) }} · หักเงินยืม {{ money(totalLoanBudget) }}</small>
          <small v-if="selectedSheet.projectSummary?.percentage !== null && selectedSheet.projectSummary?.percentage !== undefined" class="summary-percentage">{{ percent(selectedSheet.projectSummary.percentage) }} ของโครงการ</small>
        </div>
        <div class="summary-stat summary-stat--received">
          <span>งบพร้อมใช้</span>
          <strong :class="{ negative: totalAvailable < 0 }">{{ money(totalAvailable) }}</strong>
          <small class="summary-percentage">งบรับ {{ money(totalReceived) }} · เงินยืมคงเหลือ {{ money(totalLoanBudget - totalLoanSpent) }}</small>
        </div>
        <div class="summary-stat">
          <span>ใช้ไปแล้ว</span>
          <strong>{{ money(totalSpent) }}</strong>
        </div>
        <div class="summary-stat summary-stat--balance">
          <span>งบโครงการคงเหลือ</span>
          <strong>{{ money(totalRemaining) }}</strong>
        </div>
      </section>

      <section class="loan-panel" aria-labelledby="loan-heading">
        <div class="loan-heading">
          <div>
            <span class="eyebrow">แหล่งเงินพิเศษ</span>
            <h2 id="loan-heading">เงินยืม / งบล่วงหน้า</h2>
            <p>แบ่งเงินยืมให้หลายตาราง กำหนดจำนวนและรายการอนุญาตแยกกัน</p>
          </div>
          <div class="loan-total">
            <span>เงินยืมคงเหลือ</span>
            <strong>{{ money(totalLoanBudget - totalLoanSpent) }}</strong>
          </div>
        </div>
        <form class="loan-form loan-form--multi" @submit.prevent="addLoan">
          <label class="loan-field loan-note-field">
            <span>หมายเหตุเงินยืม</span>
            <input v-model="loanNote" type="text" placeholder="เลขที่สัญญา / แหล่งเงิน" />
          </label>
          <div class="loan-allocation-total">
            <span>รวมเงินยืม</span>
            <strong>{{ money(loanDraftTotal) }}</strong>
          </div>
          <fieldset v-for="table in selectedSheet.tables" :key="table.id" class="loan-allocation">
            <legend>{{ table.number }} · {{ table.title }}</legend>
            <label>
              <span>จำนวนให้ตารางนี้ (บาท)</span>
              <input
                type="number"
                min="0"
                :max="tableBudget(table)"
                step="0.01"
                :value="loanAllocation(table.id).amount"
                placeholder="0.00"
                @input="setLoanAllocationAmount(table.id, ($event.target as HTMLInputElement).value)"
              />
            </label>
            <div class="loan-items loan-items--nested">
              <strong>รายการที่ใช้เงินยืมนี้ได้</strong>
              <label v-for="item in table.items" :key="item.id">
                <input
                  type="checkbox"
                  :checked="loanAllocation(table.id).itemIds.includes(item.id)"
                  @change="toggleLoanItem(table.id, item.id, ($event.target as HTMLInputElement).checked)"
                />
                <span>{{ item.name }}</span>
              </label>
            </div>
          </fieldset>
          <p v-if="loanMessage" class="form-message">{{ loanMessage }}</p>
          <button class="loan-submit" type="submit">เพิ่มเงินยืม</button>
        </form>
        <div v-if="sheetLoans.length" class="loan-list">
          <article v-for="loan in sheetLoans" :key="loan.id" class="loan-card">
            <div>
              <strong>{{ money(loanRemaining(loan)) }} / {{ money(loan.amount) }}</strong>
              <span v-for="allocation in loan.allocations" :key="allocation.tableId">{{ loanTableName(allocation.tableId) }} · {{ money(allocation.amount) }} · {{ allocation.itemIds.length }} รายการ</span>
              <small>{{ loan.note || 'ไม่ระบุหมายเหตุ' }}</small>
            </div>
            <button type="button" :disabled="loanSpent(loan.id) > 0" @click="deleteLoan(loan.id)">ลบ</button>
          </article>
        </div>
      </section>

      <div class="toolbar">
        <div class="toolbar-title">
          <span class="eyebrow">ภาพรวม</span>
          <h2>ตารางงบประมาณ</h2>
        </div>
        <label class="sheet-picker">
          <span>ชีต</span>
          <select v-model="selectedSheetName">
            <option v-for="sheet in sheets" :key="sheet.name" :value="sheet.name">{{ sheet.name }}</option>
          </select>
        </label>
      </div>

      <section class="table-tabs" aria-label="เลือกตาราง">
        <article
          v-for="table in selectedSheet.tables"
          :key="table.id"
          :class="['table-tab', { active: table.id === selectedTable.id }]"
        >
          <button type="button" class="table-tab-main" @click="selectTable(table.id)">
            <span class="table-number">{{ table.number }}</span>
            <span class="table-copy">
              <strong>{{ table.title }}</strong>
              <small>{{ table.items.filter(isItemVisible).length }} รายการ · สุทธิ {{ money(tableBudget(table)) }} · เงินยืม {{ money(tableLoanAmount(table)) }}<template v-if="table.summary.percentage !== null"> · {{ percent(table.summary.percentage) }}</template></small>
            </span>
            <span :class="['table-balance', { negative: tableAvailableRemaining(table) < 0 }]">
              <strong>{{ money(tableAvailableRemaining(table)) }}</strong>
              <small>พร้อมใช้</small>
            </span>
          </button>
          <span class="table-period-summary" :style="{ gridTemplateColumns: `repeat(${Math.max(1, table.summary.periods.length)}, minmax(0, 1fr))` }">
            <label
              v-for="(_amount, index) in table.summary.periods"
              :key="index"
              :class="['table-period', { received: isPeriodReceived(table, index) }]"
            >
              <span class="period-state">
                <input
                  type="checkbox"
                  :checked="isPeriodReceived(table, index)"
                  @change="setPeriodReceived(table, index, ($event.target as HTMLInputElement).checked)"
                />
                <small>{{ isPeriodReceived(table, index) ? 'ได้รับแล้ว' : 'ยังไม่ได้รับ' }}</small>
              </span>
              <small>{{ table.items[0]?.periods[index]?.name || `งวดที่ ${index + 1}` }}</small>
              <strong>{{ money(tablePeriodBudget(table, index)) }}</strong>
            </label>
          </span>
        </article>
      </section>

      <section class="content-grid">
        <div class="items-panel">
          <div class="panel-heading">
            <div>
              <span class="eyebrow">ตาราง {{ selectedTable.number }}</span>
              <h2>{{ selectedTable.title }}</h2>
            </div>
            <span class="item-count">{{ selectedTableItems.length }} รายการ</span>
          </div>

          <div class="item-list">
            <article
              v-for="item in selectedTableItems"
              :key="item.id"
              :class="['item-card', { active: item.id === selectedItemId }]"
            >
              <button type="button" class="item-main" @click="selectedItemId = item.id">
              <span class="item-index">{{ item.rowNumber }}</span>
              <span class="item-copy">
                <strong>{{ item.name }}</strong>
                <small>{{ item.detail || 'ไม่มีรายละเอียดเพิ่มเติม' }}</small>
              </span>
              <span :class="['item-money', { negative: itemRemaining(item) < 0 }]">
                <strong>{{ money(itemRemaining(item)) }}</strong>
                <small>งบรับ + เงินยืม {{ money(itemAvailableBudget(item)) }}</small>
                <small>งบเต็ม {{ money(item.amount) }}<template v-if="item.percentage !== null"> · {{ percent(item.percentage) }}</template></small>
              </span>
              <span class="progress-track" aria-hidden="true">
                <span :style="{ width: `${Math.min(100, itemProgress(item))}%` }"></span>
              </span>
              </button>
              <button type="button" class="item-remove" :aria-label="`ลบ ${item.name}`" title="ลบรายการค่าใช้จ่าย" @click="removeBudgetItem(item)">×</button>
            </article>
          </div>

          <div class="table-total">
            <div>
              <span>{{ selectedTable.summary.name }}</span>
              <small>งบเดิม {{ money(tableGrossBudget(selectedTable)) }} · หักเงินยืม {{ money(tableLoanAmount(selectedTable)) }}</small>
            </div>
            <div class="table-total-amount">
              <strong :class="{ negative: tableBudget(selectedTable) < 0 }">{{ money(tableBudget(selectedTable)) }}</strong>
              <span v-if="selectedTable.summary.percentage !== null">{{ percent(selectedTable.summary.percentage) }}</span>
            </div>
          </div>
        </div>

        <aside v-if="selectedItem" class="detail-panel">
          <div class="detail-header">
            <span class="eyebrow">รายละเอียดรายการ</span>
            <div class="detail-title-row">
              <h2>{{ selectedItem.name }}</h2>
              <span v-if="selectedItem.percentage !== null" class="percentage-badge">{{ percent(selectedItem.percentage) }}</span>
            </div>
            <p>{{ selectedItem.detail }}</p>
          </div>

          <div :class="['balance-card', { negative: itemRemaining(selectedItem) < 0 }]">
            <span>งบพร้อมใช้คงเหลือ</span>
            <strong>{{ money(itemRemaining(selectedItem)) }}</strong>
            <div class="balance-bar"><i :style="{ width: `${Math.min(100, itemProgress(selectedItem))}%` }"></i></div>
            <div class="balance-meta">
              <span>ใช้งบ {{ money(itemSpent(selectedItem)) }} จาก {{ money(selectedItem.amount) }}</span>
              <span>{{ itemProgress(selectedItem).toFixed(0) }}%</span>
            </div>
          </div>

          <div class="periods">
            <div class="periods-title">แผนการแบ่งงวด</div>
            <div v-for="(period, index) in selectedItem.periods" :key="period.column" :class="['period-row', { received: isItemPeriodReceived(selectedItem, index) }]">
              <div>
                <strong>{{ period.name || `คอลัมน์ ${period.column + 1}` }}</strong>
                <small>{{ period.detail }}</small>
              </div>
              <span>
                {{ money(period.amount) }}
                <small>{{ isItemPeriodReceived(selectedItem, index) ? 'ได้รับแล้ว' : 'ยังไม่รับ · ใช้ล่วงหน้าได้' }}</small>
              </span>
            </div>
          </div>

          <form class="transaction-form" @submit.prevent="addTransaction">
            <div class="form-title">
              <h3>บันทึกการใช้จ่าย</h3>
              <span>+ เพิ่มรายการ</span>
            </div>
            <label>
              <span>แหล่งเงิน</span>
              <select v-model="transactionFundingSource" @change="selectedLoanId = ''">
                <option value="actual">งบจริง</option>
                <option value="loan" :disabled="!selectedLoans.length">เงินยืม</option>
              </select>
            </label>
            <label v-if="transactionFundingSource === 'loan'">
              <span>เลือกเงินยืม</span>
              <select v-model="selectedLoanId" required>
                <option value="" disabled>เลือกเงินยืม</option>
                <option v-for="loan in selectedLoans" :key="loan.id" :value="loan.id">{{ loan.note || 'เงินยืม' }} · ตารางนี้เหลือ {{ money(loanAllocationRemaining(loan, loanAllocationForItem(loan, selectedItem!)!)) }}</option>
              </select>
            </label>
            <label>
              <span>จำนวนเงิน (บาท)</span>
              <div class="amount-input">
                <input v-model="transactionAmount" type="number" min="0" :max="transactionMax(selectedItem)" step="0.01" placeholder="0.00" required />
                <small>บาท</small>
              </div>
            </label>
            <label>
              <span>รายละเอียด</span>
              <textarea v-model="transactionDetails" rows="4" placeholder="แต่ละบรรทัดคือรายละเอียดหนึ่งรายการ" required></textarea>
            </label>
            <p v-if="transactionFundingSource === 'actual' && itemRemaining(selectedItem) - Number(transactionAmount || 0) < 0" class="budget-warning">ใช้เงินล่วงหน้าจากงวดยังไม่ได้รับ · ยอดพร้อมใช้จะแสดง {{ money(itemRemaining(selectedItem) - Number(transactionAmount || 0)) }}</p>
            <p v-if="itemPlannedRemaining(selectedItem) <= 0" class="budget-warning">ใช้งบเต็มรายการแล้ว</p>
            <p v-if="formMessage" class="form-message">{{ formMessage }}</p>
            <button class="save-button" type="submit" :disabled="itemPlannedRemaining(selectedItem) <= 0">บันทึกการใช้จ่าย</button>
          </form>

          <div class="transactions">
            <div class="transactions-title">
              <h3>ประวัติการใช้จ่าย</h3>
              <span>{{ selectedTransactions.length }}</span>
            </div>
            <div v-if="!selectedTransactions.length" class="empty-transactions">ยังไม่มีรายการใช้จ่าย</div>
            <article v-for="transaction in selectedTransactions" :key="transaction.id" class="transaction">
              <div class="transaction-head">
                <strong>{{ money(transaction.amount) }}</strong>
                <span class="funding-source">{{ transaction.fundingSource === 'loan' ? 'เงินยืม' : 'งบจริง' }}</span>
                <button type="button" :aria-label="`ลบรายการ ${money(transaction.amount)}`" @click="deleteTransaction(transaction.id)">×</button>
              </div>
              <ul><li v-for="(detail, index) in transaction.details" :key="index">{{ detail }}</li></ul>
              <time>{{ formatDate(transaction.createdAt) }}</time>
            </article>
          </div>
        </aside>
      </section>
    </template>

    <section v-else class="state-card state-card--upload">
      <div class="upload-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M6 3.75h8l4 4v12.5H6zM14 3.75v4h4M9 12h6M9 15h6M9 18h3" /></svg>
      </div>
      <span class="eyebrow">เริ่มต้นใช้งาน</span>
      <h2>เลือกไฟล์งบประมาณของคุณ</h2>
      <p>อัปโหลดไฟล์ Excel เพื่อดูงบประมาณ แผนแบ่งงวด และบันทึกค่าใช้จ่าย</p>
      <label class="upload-button upload-button--primary">
        <input type="file" accept=".xlsx" @change="handleUpload" />
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 14v5h14v-5" /></svg>
        เลือกไฟล์ Excel
      </label>
      <small class="upload-note">รองรับไฟล์ .xlsx · ข้อมูลซิงก์กับบัญชีและแคชในเบราว์เซอร์</small>
    </section>
  </main>
</template>

<script setup lang="ts">
import readXlsxFile, { readSheetNames } from 'read-excel-file'
import { computed, ref, watch } from 'vue'
import { parseBudgetSheet, type ExcelRow } from '../lib/excelParser'
import { budgetStorageKeys, notifyBudgetStateChanged } from '../lib/budgetCloud'
import type { BudgetItem, BudgetLoan, BudgetLoanAllocation, BudgetSheet, BudgetTable, ExpenseTransaction, FundingSource } from '../types/accounting'

const STORAGE_KEY = budgetStorageKeys.transactions
const CACHE_KEY = budgetStorageKeys.workbook
const PERIODS_KEY = budgetStorageKeys.receivedPeriods
const LOANS_KEY = budgetStorageKeys.loans
const REMOVED_ITEMS_KEY = budgetStorageKeys.removedItems

interface WorkbookCache {
  fileName: string
  sheets: BudgetSheet[]
  selectedSheetName: string
  cachedAt: string
}

const cachedWorkbook = loadWorkbookCache()
const sheets = ref<BudgetSheet[]>(cachedWorkbook?.sheets ?? [])
const selectedSheetName = ref(cachedWorkbook?.selectedSheetName ?? '')
const selectedTableId = ref('')
const selectedItemId = ref('')
const fileName = ref(cachedWorkbook?.fileName ?? '')
const loading = ref(false)
const error = ref('')
const transactions = ref<ExpenseTransaction[]>(loadTransactions())
const receivedPeriods = ref<Record<string, boolean>>(loadReceivedPeriods())
const loans = ref<BudgetLoan[]>(loadLoans())
const removedItems = ref<Record<string, true>>(loadRemovedItems())
const transactionFundingSource = ref<FundingSource>('actual')
const selectedLoanId = ref('')
const loanAllocations = ref<Record<string, { amount: number | ''; itemIds: string[] }>>({})
const loanNote = ref('')
const loanMessage = ref('')
const transactionAmount = ref<number | ''>('')
const transactionDetails = ref('')
const formMessage = ref('')

const selectedSheet = computed(() => sheets.value.find((sheet) => sheet.name === selectedSheetName.value) ?? null)
const selectedTable = computed(() => selectedSheet.value?.tables.find((table) => table.id === selectedTableId.value) ?? selectedSheet.value?.tables[0] ?? null)
const selectedTableItems = computed(() => selectedTable.value?.items.filter(isItemVisible) ?? [])
const selectedItem = computed(() => selectedTableItems.value.find((item) => item.id === selectedItemId.value) ?? selectedTableItems.value[0] ?? null)
const currentItems = computed(() => selectedSheet.value?.tables.flatMap((table) => table.items.filter(isItemVisible)) ?? [])
const grossTotalBudget = computed(() => currentItems.value.reduce((sum, item) => sum + item.amount, 0))
const totalSpent = computed(() => currentItems.value.reduce((sum, item) => sum + itemSpent(item), 0))
const sheetLoans = computed(() => loans.value.filter((loan) => loan.allocations.some((allocation) => selectedSheet.value?.tables.some((table) => table.id === allocation.tableId))))
const totalLoanBudget = computed(() => sheetLoans.value.reduce((sum, loan) => sum + loan.amount, 0))
const totalLoanSpent = computed(() => sheetLoans.value.reduce((sum, loan) => sum + loanSpent(loan.id), 0))
const totalBudget = computed(() => grossTotalBudget.value - totalLoanBudget.value)
const loanDraftTotal = computed(() => Object.values(loanAllocations.value).reduce((sum, allocation) => sum + Number(allocation.amount || 0), 0))
const totalReceived = computed(() => selectedSheet.value?.tables.reduce((sheetTotal, table) =>
  sheetTotal + table.items.filter(isItemVisible).reduce((itemTotal, item) => itemTotal + item.periods.reduce((periodTotal, period, index) =>
    periodTotal + (isPeriodReceived(table, index) ? period.amount : 0), 0), 0), 0) ?? 0)
const totalAvailable = computed(() => totalReceived.value - actualSpent.value + totalLoanBudget.value - totalLoanSpent.value)
const totalRemaining = computed(() => totalBudget.value - totalSpent.value)
const actualSpent = computed(() => currentItems.value.reduce((sum, item) => sum + itemSpentBySource(item, 'actual'), 0))
const selectedLoans = computed(() => selectedItem.value
  ? loans.value.filter((loan) => loanAllocationForItem(loan, selectedItem.value!) !== null)
  : [])
const selectedTransactions = computed(() => selectedItem.value
  ? transactions.value.filter((transaction) => transaction.itemId === transactionKey(selectedItem.value!))
  : [])

function loadWorkbookCache(): WorkbookCache | null {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as WorkbookCache | null
    return value?.sheets?.length ? value : null
  } catch {
    return null
  }
}

function loadReceivedPeriods(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(PERIODS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function loadRemovedItems(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(REMOVED_ITEMS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function saveRemovedItems() {
  localStorage.setItem(REMOVED_ITEMS_KEY, JSON.stringify(removedItems.value))
  notifyBudgetStateChanged()
}

function isItemVisible(item: BudgetItem) {
  return removedItems.value[transactionKey(item)] !== true
}

function loadLoans(): BudgetLoan[] {
  try {
    const value = JSON.parse(localStorage.getItem(LOANS_KEY) ?? '[]') as BudgetLoan[]
    return value.map((loan) => ({
      ...loan,
      allocations: loan.allocations?.length ? loan.allocations : loan.tableId ? [{ tableId: loan.tableId, itemIds: loan.itemIds ?? [], amount: loan.amount }] : [],
    }))
  } catch {
    return []
  }
}

function saveLoans() {
  localStorage.setItem(LOANS_KEY, JSON.stringify(loans.value))
  notifyBudgetStateChanged()
}

function saveWorkbookCache() {
  const cache: WorkbookCache = {
    fileName: fileName.value,
    sheets: sheets.value,
    selectedSheetName: selectedSheetName.value,
    cachedAt: new Date().toISOString(),
  }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
    notifyBudgetStateChanged()
  } catch {
    console.warn('ไม่สามารถเก็บแคช Excel ในเบราว์เซอร์ได้')
  }
}

function loadTransactions(): ExpenseTransaction[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  } catch {
    return []
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions.value))
  notifyBudgetStateChanged()
}

async function readWorkbook(blob: Blob, name: string) {
  loading.value = true
  error.value = ''
  fileName.value = name
  try {
    const names = await readSheetNames(blob)
    const parsedSheets: BudgetSheet[] = []
    for (const sheetName of names) {
      const rows = await readXlsxFile(blob, { sheet: sheetName }) as ExcelRow[]
      const parsed = parseBudgetSheet(sheetName, rows)
      if (parsed?.tables.length) parsedSheets.push(parsed)
    }
    if (!parsedSheets.length) throw new Error('ไม่พบคอลัมน์ที่กำหนดในไฟล์ Excel นี้')
    sheets.value = parsedSheets
    selectedSheetName.value = parsedSheets.find((sheet) => sheet.name === 'ทำสัญญา_')?.name ?? parsedSheets[0]!.name
    saveWorkbookCache()
  } catch (cause) {
    console.error(cause)
    error.value = cause instanceof Error ? cause.message : 'ไฟล์อาจเสียหายหรือไม่ใช่ไฟล์ Excel'
  } finally {
    loading.value = false
  }
}


async function handleUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await readWorkbook(file, file.name)
}

function periodReceiptKey(table: BudgetTable, index: number) {
  return `${fileName.value}::${selectedSheetName.value}::${table.id}::${index}`
}

function isPeriodReceived(table: BudgetTable, index: number) {
  return receivedPeriods.value[periodReceiptKey(table, index)] === true
}

function setPeriodReceived(table: BudgetTable, index: number, received: boolean) {
  receivedPeriods.value[periodReceiptKey(table, index)] = received
  try {
    localStorage.setItem(PERIODS_KEY, JSON.stringify(receivedPeriods.value))
    notifyBudgetStateChanged()
  } catch {
    console.warn('ไม่สามารถเก็บสถานะงวดในเบราว์เซอร์ได้')
  }
}

function selectTable(id: string) {
  selectedTableId.value = id
  selectedItemId.value = selectedSheet.value?.tables.find((table) => table.id === id)?.items.find(isItemVisible)?.id ?? ''
  formMessage.value = ''
}

function removeBudgetItem(item: BudgetItem) {
  if (!window.confirm(`ลบรายการ “${item.name}” หรือไม่? รายการค่าใช้จ่ายและสิทธิ์เงินยืมของรายการนี้จะถูกลบด้วย`)) return
  const key = transactionKey(item)
  removedItems.value[key] = true
  transactions.value = transactions.value.filter((transaction) => transaction.itemId !== key)
  loans.value = loans.value.map((loan) => ({
    ...loan,
    allocations: loan.allocations.map((allocation) => ({
      ...allocation,
      itemIds: allocation.itemIds.filter((itemId) => itemId !== item.id),
    })),
  }))
  saveRemovedItems()
  saveTransactions()
  saveLoans()
  selectedItemId.value = selectedTable.value?.items.find(isItemVisible)?.id ?? ''
}

function loanTableName(tableId: string) {
  return selectedSheet.value?.tables.find((table) => table.id === tableId)?.title ?? 'ตารางถูกลบ'
}

function loanAllocation(tableId: string) {
  return loanAllocations.value[tableId] ?? (loanAllocations.value[tableId] = { amount: '', itemIds: [] })
}

function setLoanAllocationAmount(tableId: string, value: string) {
  loanAllocation(tableId).amount = value === '' ? '' : Math.max(0, Number(value))
}

function toggleLoanItem(tableId: string, itemId: string, checked: boolean) {
  const allocation = loanAllocation(tableId)
  allocation.itemIds = checked ? [...new Set([...allocation.itemIds, itemId])] : allocation.itemIds.filter((id) => id !== itemId)
}

function loanAllocationForItem(loan: BudgetLoan, item: BudgetItem) {
  const tableId = tableForItem(item)?.id
  return loan.allocations.find((allocation) => allocation.tableId === tableId && allocation.itemIds.includes(item.id)) ?? null
}

function addLoan() {
  const allocations: BudgetLoanAllocation[] = []
  for (const table of selectedSheet.value?.tables ?? []) {
    const draft = loanAllocation(table.id)
    const amount = Number(draft.amount || 0)
    if (amount <= 0) continue
    if (!draft.itemIds.length) {
      loanMessage.value = `ตาราง ${table.number}: เลือกรายการที่อนุญาตอย่างน้อย 1 รายการ`
      return
    }
    if (amount > tableBudget(table)) {
      loanMessage.value = `${table.title}: เงินยืมเกินงบสุทธิ ${money(tableBudget(table))}`
      return
    }
    allocations.push({ tableId: table.id, itemIds: [...draft.itemIds], amount })
  }
  if (!allocations.length) {
    loanMessage.value = 'ระบุจำนวนเงินยืมอย่างน้อย 1 ตาราง'
    return
  }
  const amount = allocations.reduce((sum, allocation) => sum + allocation.amount, 0)
  loans.value.unshift({
    id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    allocations,
    amount,
    note: loanNote.value.trim(),
    createdAt: new Date().toISOString(),
  })
  saveLoans()
  loanAllocations.value = {}
  loanNote.value = ''
  loanMessage.value = ''
}

function deleteLoan(id: string) {
  if (loanSpent(id) > 0) return
  if (!window.confirm('ลบเงินยืมรายการนี้หรือไม่?')) return
  loans.value = loans.value.filter((loan) => loan.id !== id)
  saveLoans()
}

function transactionTableId(itemId: string) {
  return selectedSheet.value?.tables.find((table) => table.items.some((item) => transactionKey(item) === itemId))?.id ?? ''
}

function transactionKey(item: BudgetItem) {
  return `${fileName.value}::${item.id}`
}

function itemSpent(item: BudgetItem) {
  return itemSpentBySource(item)
}

function itemSpentBySource(item: BudgetItem, source?: FundingSource) {
  const key = transactionKey(item)
  return transactions.value
    .filter((transaction) => transaction.itemId === key && (!source || (transaction.fundingSource ?? 'actual') === source))
    .reduce((sum, transaction) => sum + transaction.amount, 0)
}

function loanSpent(loanId: string, tableId?: string) {
  return transactions.value
    .filter((transaction) => transaction.loanId === loanId && transaction.fundingSource === 'loan' && (!tableId || transaction.loanTableId === tableId || (!transaction.loanTableId && transactionTableId(transaction.itemId) === tableId)))
    .reduce((sum, transaction) => sum + transaction.amount, 0)
}

function loanAllocationRemaining(loan: BudgetLoan, allocation: BudgetLoanAllocation) {
  return Math.max(0, allocation.amount - loanSpent(loan.id, allocation.tableId))
}

function loanRemaining(loan: BudgetLoan) {
  return Math.max(0, loan.amount - loanSpent(loan.id))
}

function tableForItem(item: BudgetItem) {
  return selectedSheet.value?.tables.find((table) => table.items.some((candidate) => candidate.id === item.id)) ?? null
}

function isItemPeriodReceived(item: BudgetItem, index: number) {
  const table = tableForItem(item)
  return table ? isPeriodReceived(table, index) : false
}

function itemReceivedBudget(item: BudgetItem) {
  return item.periods.reduce((sum, period, index) =>
    sum + (isItemPeriodReceived(item, index) ? period.amount : 0), 0)
}

function eligibleLoanRemaining(item: BudgetItem) {
  return loans.value
    .reduce((sum, loan) => {
      const allocation = loanAllocationForItem(loan, item)
      return sum + (allocation ? loanAllocationRemaining(loan, allocation) : 0)
    }, 0)
}

function itemAvailableBudget(item: BudgetItem) {
  return itemReceivedBudget(item) + eligibleLoanRemaining(item)
}

function itemRemaining(item: BudgetItem) {
  return itemReceivedBudget(item) - itemSpentBySource(item, 'actual') + eligibleLoanRemaining(item)
}

function itemPlannedRemaining(item: BudgetItem) {
  return Math.max(0, item.amount - itemSpent(item))
}

function transactionMax(item: BudgetItem) {
  const itemLimit = itemPlannedRemaining(item)
  if (transactionFundingSource.value !== 'loan') return itemLimit
  const loan = selectedLoans.value.find((candidate) => candidate.id === selectedLoanId.value)
  const allocation = loan ? loanAllocationForItem(loan, item) : null
  return loan && allocation ? Math.min(itemLimit, loanAllocationRemaining(loan, allocation)) : 0
}

function itemProgress(item: BudgetItem) {
  return item.amount > 0 ? Math.min(100, (itemSpent(item) / item.amount) * 100) : 0
}

function tableGrossBudget(table: BudgetTable) {
  return table.items.filter(isItemVisible).reduce((sum, item) => sum + item.amount, 0)
}

function tablePeriodBudget(table: BudgetTable, index: number) {
  return table.items.filter(isItemVisible).reduce((sum, item) => sum + (item.periods[index]?.amount ?? 0), 0)
}

function tableLoanAmount(table: BudgetTable) {
  return loans.value.reduce((sum, loan) => sum + (loan.allocations.find((allocation) => allocation.tableId === table.id)?.amount ?? 0), 0)
}

function tableBudget(table: BudgetTable) {
  return tableGrossBudget(table) - tableLoanAmount(table)
}

function tableAvailableRemaining(table: BudgetTable) {
  const receivedRemaining = table.items.filter(isItemVisible).reduce((sum, item) =>
    sum + itemReceivedBudget(item) - itemSpentBySource(item, 'actual'), 0)
  const loanRemainingAmount = loans.value.reduce((sum, loan) => {
    const allocation = loan.allocations.find((candidate) => candidate.tableId === table.id)
    return sum + (allocation ? loanAllocationRemaining(loan, allocation) : 0)
  }, 0)
  return receivedRemaining + loanRemainingAmount
}


function addTransaction() {
  if (!selectedItem.value || transactionAmount.value === '') return
  const amount = Number(transactionAmount.value)
  const details = transactionDetails.value.split(/\r?\n/).map((detail) => detail.trim()).filter(Boolean)
  if (!Number.isFinite(amount) || amount <= 0) {
    formMessage.value = 'จำนวนเงินต้องมากกว่า 0 บาท'
    return
  }
  if (amount > itemPlannedRemaining(selectedItem.value)) {
    formMessage.value = `จำนวนเงินเกินงบรายการคงเหลือ ${money(itemPlannedRemaining(selectedItem.value))}`
    return
  }
  if (transactionFundingSource.value === 'loan') {
    const loan = loans.value.find((candidate) => candidate.id === selectedLoanId.value)
    const table = tableForItem(selectedItem.value)
    const allocation = loan ? loanAllocationForItem(loan, selectedItem.value) : null
    if (!loan || !table || !allocation) {
      formMessage.value = 'เงินยืมนี้ใช้กับรายการปัจจุบันไม่ได้'
      return
    }
    if (amount > loanAllocationRemaining(loan, allocation)) {
      formMessage.value = `จำนวนเงินเกินเงินยืมคงเหลือสำหรับตารางนี้ ${money(loanAllocationRemaining(loan, allocation))}`
      return
    }
  }
  if (!details.length) {
    formMessage.value = 'กรุณากรอกรายละเอียดอย่างน้อย 1 รายการ'
    return
  }
  transactions.value.unshift({
    id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    itemId: transactionKey(selectedItem.value),
    amount,
    details,
    fundingSource: transactionFundingSource.value,
    loanId: transactionFundingSource.value === 'loan' ? selectedLoanId.value : undefined,
    loanTableId: transactionFundingSource.value === 'loan' ? tableForItem(selectedItem.value)?.id : undefined,
    createdAt: new Date().toISOString(),
  })
  saveTransactions()
  transactionAmount.value = ''
  transactionDetails.value = ''
  transactionFundingSource.value = 'actual'
  selectedLoanId.value = ''
  formMessage.value = ''
}

function deleteTransaction(id: string) {
  if (!window.confirm('ลบรายการใช้จ่ายนี้หรือไม่?')) return
  transactions.value = transactions.value.filter((transaction) => transaction.id !== id)
  saveTransactions()
}

function money(value: number) {
  return new Intl.NumberFormat('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value)
}

function percent(value: number) {
  return `${new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 }).format(value)}%`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

watch(selectedSheetName, () => {
  if (sheets.value.length) saveWorkbookCache()
})

watch(selectedSheet, (sheet) => {
  loanAllocations.value = {}
  selectedTableId.value = sheet?.tables[0]?.id ?? ''
  selectedItemId.value = sheet?.tables[0]?.items.find(isItemVisible)?.id ?? ''
})

watch(selectedItem, (item) => {
  formMessage.value = ''
  if (!item) return
  transactionAmount.value = ''
  transactionDetails.value = ''
  transactionFundingSource.value = 'actual'
  selectedLoanId.value = ''
})

</script>

<style scoped>
.budget-app { --ink: #14213d; --muted: #748099; --line: #e6eaf0; --blue: #2f66f5; min-height: 100dvh; background: #f5f7fb; color: var(--ink); padding-bottom: 3rem; }
.topbar { min-height: 88px; display: flex; align-items: center; justify-content: space-between; gap: 1.5rem; padding: 1rem max(1.25rem, calc((100vw - 1440px) / 2)); background: white; border-bottom: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: .85rem; }
.brand-mark { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 14px; color: white; background: linear-gradient(145deg, #3978ff, #1b4ed8); font-size: 1.55rem; font-weight: 800; box-shadow: 0 8px 18px #2f66f536; }
h1,h2,h3,p { margin: 0; }
.brand h1 { font-size: 1.15rem; letter-spacing: -.02em; }
.brand p { margin-top: .12rem; color: var(--muted); font-size: .82rem; }
.upload-button { position: relative; display: flex; align-items: center; gap: .55rem; padding: .7rem 1rem; border: 1px solid #d9e1ee; border-radius: 11px; background: white; color: #31415f; font-size: .9rem; font-weight: 650; cursor: pointer; box-shadow: 0 2px 7px #14213d08; }
.upload-button:focus-within { outline: 3px solid #2f66f54a; outline-offset: 2px; }
.upload-button input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.upload-button--primary { width: fit-content; margin: 1.5rem auto 0; padding: .85rem 1.25rem; border-color: var(--blue); background: var(--blue); color: white; box-shadow: 0 8px 18px #2f66f52b; }
.upload-button--primary:hover { background: #2457df; }
.upload-button svg { width: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.summary-strip,.toolbar,.table-tabs,.loan-panel,.content-grid { max-width: 1440px; margin-inline: auto; }
.summary-strip { margin-top: 1.5rem; display: grid; grid-template-columns: minmax(300px, 2fr) repeat(4, minmax(135px, 1fr)); gap: 1px; overflow: hidden; background: var(--line); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 10px 30px #172b4d0a; }
.file-summary,.summary-stat { min-height: 118px; padding: 1.25rem 1.5rem; background: white; display: flex; flex-direction: column; justify-content: center; }
.file-summary strong { max-width: 530px; margin: .35rem 0 .55rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1rem; }
.eyebrow { color: #7b89a5; font-size: .7rem; letter-spacing: .1em; font-weight: 800; text-transform: uppercase; }
.sheet-label { display: flex; align-items: center; gap: .4rem; color: var(--muted); font-size: .78rem; }
.sheet-label i { width: 7px; height: 7px; border-radius: 50%; background: #22b983; }
.summary-stat span { color: var(--muted); font-size: .78rem; }
.summary-stat strong { margin-top: .5rem; font-size: clamp(1.3rem, 2.2vw, 1.8rem); letter-spacing: -.04em; }
.summary-stat strong::after { content: ' ฿'; color: #9aa5b9; font-size: .8rem; font-weight: 600; }
.summary-percentage { margin-top: .3rem; color: #6b7890; font-size: .68rem; }
.summary-stat--received strong { color: var(--blue); }
.summary-stat strong.negative { color: #c94b56; }
.summary-stat--balance strong { color: #168b68; }
.toolbar { margin-top: 2rem; display: flex; align-items: end; justify-content: space-between; gap: 1rem; }
.toolbar-title h2 { margin-top: .2rem; font-size: 1.35rem; }
.sheet-picker { display: flex; align-items: center; gap: .65rem; color: var(--muted); font-size: .78rem; }
.sheet-picker select { min-width: 190px; border: 1px solid var(--line); border-radius: 9px; padding: .55rem 2rem .55rem .75rem; background: white; color: var(--ink); font-weight: 600; }
.table-tabs { margin-top: 1rem; display: grid; grid-template-columns: repeat(4, 1fr); gap: .7rem; }
.table-tab { min-width: 0; position: relative; display: flex; flex-direction: column; align-items: stretch; gap: .8rem; min-height: 100px; padding: 1rem; text-align: left; border: 1px solid var(--line); border-radius: 14px; background: white; transition: border-color .15s, box-shadow .15s, transform .15s; }
.table-tab-main { display: flex; align-items: center; gap: .75rem; min-width: 0; width: 100%; padding: 0; border: 0; background: transparent; text-align: left; cursor: pointer; }
.table-tab-main:focus-visible { outline: 3px solid #2f66f54a; outline-offset: 5px; border-radius: 8px; }
.table-tab:hover { transform: translateY(-1px); border-color: #b9c9f2; }
.table-tab.active { border-color: #2f66f5; box-shadow: 0 0 0 2px #2f66f512, 0 7px 18px #2f66f50e; }
.table-number { flex: 0 0 auto; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; background: #eff3fa; color: #53627b; font-weight: 800; }
.table-tab.active .table-number { background: var(--blue); color: white; }
.table-copy { min-width: 0; display: flex; flex-direction: column; }
.table-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .86rem; }
.table-copy small { margin-top: .35rem; color: var(--muted); font-size: .68rem; }
.table-balance { margin-left: auto; align-self: end; display: flex; flex-direction: column; align-items: end; color: #168b68; }
.table-balance strong { font-size: .72rem; font-weight: 750; }
.table-balance.negative,.table-balance.negative strong { color: #c94b56; }
.table-balance small { margin-top: .1rem; color: #7a8d85; font-size: .56rem; font-weight: 650; }
.table-period-summary { display: grid; gap: 1px; overflow: hidden; border: 1px solid #e7ebf2; border-radius: 9px; background: #e7ebf2; }
.table-period { min-width: 0; display: flex; flex-direction: column; gap: .12rem; padding: .45rem .5rem; background: #f8f9fc; cursor: pointer; transition: background .15s, color .15s; }
.table-period.received { background: #edf9f4; }
.period-state { display: flex; align-items: center; gap: .3rem; }
.period-state input { width: 12px; height: 12px; margin: 0; accent-color: #168b68; cursor: pointer; }
.period-state small { color: #8b94a5 !important; }
.table-period.received .period-state small,.table-period.received strong { color: #168b68 !important; }
.table-period small { overflow: hidden; color: #7b879c; font-size: .58rem; text-overflow: ellipsis; white-space: nowrap; }
.table-period strong { overflow: hidden; color: #394865; font-size: .68rem; text-overflow: ellipsis; white-space: nowrap; }
.loan-panel { margin-top: 1rem; padding: 1.25rem; border: 1px solid #e0e4ed; border-radius: 18px; background: white; box-shadow: 0 10px 30px #172b4d08; }
.loan-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.loan-heading h2 { margin-top: .2rem; font-size: 1rem; }
.loan-heading p { margin-top: .25rem; color: var(--muted); font-size: .72rem; }
.loan-total { display: flex; flex-direction: column; align-items: end; }
.loan-total span { color: var(--muted); font-size: .65rem; }
.loan-total strong { margin-top: .2rem; color: #9a6b16; font-size: 1rem; }
.loan-form { display: grid; grid-template-columns: minmax(180px, 1.3fr) minmax(150px, .7fr) minmax(180px, 1fr) auto; gap: .75rem; align-items: end; margin-top: 1rem; }
.loan-form--multi { grid-template-columns: minmax(240px, 1fr) auto; align-items: center; }
.loan-note-field { max-width: 620px; }
.loan-allocation-total { display: flex; flex-direction: column; align-items: end; }
.loan-allocation-total span { color: var(--muted); font-size: .65rem; }
.loan-allocation-total strong { color: #9a6b16; font-size: 1rem; }
.loan-allocation { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(170px, .4fr) minmax(0, 1.6fr); gap: .8rem; padding: .85rem; border: 1px solid #e8e2d6; border-radius: 11px; background: #fffdf9; }
.loan-allocation legend { padding: 0 .35rem; color: #79591f; font-size: .72rem; font-weight: 750; }
.loan-allocation > label { display: flex; flex-direction: column; gap: .3rem; color: #64718a; font-size: .68rem; }
.loan-allocation > label input { min-height: 40px; border: 1px solid #dce2ec; border-radius: 9px; padding: .55rem .7rem; background: white; }
.loan-form--multi .loan-submit { grid-column: 1 / -1; justify-self: end; min-width: 160px; }
.loan-field { min-width: 0; display: flex; flex-direction: column; gap: .3rem; }
.loan-field > span { color: #64718a; font-size: .68rem; font-weight: 650; }
.loan-field input,.loan-field select,.loan-form .loan-submit { min-height: 40px; border: 1px solid #dce2ec; border-radius: 9px; padding: .55rem .7rem; background: white; font-size: .75rem; }
.loan-items { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4rem .8rem; margin: 0; padding: .75rem; border: 1px solid #e6eaf0; border-radius: 10px; }
.loan-items legend { padding: 0 .3rem; color: #64718a; font-size: .68rem; font-weight: 700; }
.loan-items label { min-width: 0; display: flex; align-items: center; gap: .4rem; color: #526078; font-size: .68rem; }
.loan-items--nested { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-column: auto; border: 0; background: transparent; padding: 0; }
.loan-items--nested > strong { grid-column: 1 / -1; color: #64718a; font-size: .68rem; }
.loan-items input { accent-color: #9a6b16; }
.loan-items span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.loan-form .form-message { grid-column: 1 / -1; margin: 0; }
.loan-form .loan-submit { border-color: #b67a14; background: #b67a14; color: white; font-weight: 750; cursor: pointer; }
.loan-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; margin-top: 1rem; }
.loan-card { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .8rem; border: 1px solid #eee1c9; border-radius: 11px; background: #fffbf3; }
.loan-card > div { min-width: 0; display: flex; flex-direction: column; }
.loan-card strong { color: #946515; font-size: .8rem; }
.loan-card span,.loan-card small { overflow: hidden; margin-top: .15rem; color: #81745f; font-size: .65rem; text-overflow: ellipsis; white-space: nowrap; }
.loan-card button { border: 1px solid #decdb0; border-radius: 8px; padding: .35rem .6rem; background: white; color: #8b6117; font-size: .65rem; cursor: pointer; }
.loan-card button:disabled { opacity: .45; cursor: not-allowed; }
.funding-source { margin-left: auto; padding: .15rem .45rem; border-radius: 999px; background: #fff5df; color: #9a6b16; font-size: .6rem; font-weight: 700; }
.content-grid { margin-top: 1rem; display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(340px, .9fr); gap: 1rem; align-items: start; }
.items-panel,.detail-panel { border: 1px solid var(--line); border-radius: 18px; background: white; box-shadow: 0 10px 30px #172b4d08; overflow: hidden; }
.panel-heading,.detail-header { padding: 1.35rem 1.5rem; border-bottom: 1px solid var(--line); }
.panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.panel-heading h2,.detail-header h2 { margin-top: .25rem; font-size: 1rem; }
.item-count { padding: .35rem .6rem; border-radius: 999px; color: #5c6a83; background: #f2f5fa; font-size: .7rem; font-weight: 700; }
.item-list { display: flex; flex-direction: column; }
.item-card { position: relative; width: 100%; border-bottom: 1px solid #edf0f5; background: white; }
.item-main { display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; gap: .75rem; width: 100%; padding: 1rem 3rem 1rem 1.5rem; text-align: left; border: 0; background: transparent; cursor: pointer; }
.item-card:hover,.item-card.active { background: #f7f9ff; }
.item-remove { position: absolute; top: .65rem; right: .65rem; width: 28px; height: 28px; border: 0; border-radius: 8px; background: #fff2f3; color: #b64d58; font-size: 1rem; cursor: pointer; }
.item-remove:hover { background: #ffe4e7; }
.item-card.active::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 3px; background: var(--blue); }
.item-index { width: 32px; height: 32px; display: grid; place-items: center; border-radius: 9px; background: #f2f5fa; color: #8791a5; font-size: .68rem; font-weight: 700; }
.item-copy,.item-money { display: flex; flex-direction: column; min-width: 0; }
.item-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .86rem; }
.item-copy small,.item-money small { margin-top: .2rem; overflow: hidden; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; font-size: .7rem; }
.item-money { align-items: end; text-align: right; }
.item-money strong { color: #273b64; font-size: .84rem; }
.item-money.negative strong { color: #c94b56; }
.progress-track { grid-column: 2 / -1; height: 3px; border-radius: 4px; background: #edf0f5; overflow: hidden; }
.progress-track span { display: block; height: 100%; background: #4f7cf3; }
.table-total { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 1.1rem 1.5rem; background: #f7f9fc; }
.table-total div { display: flex; flex-direction: column; }
.table-total span { font-size: .82rem; font-weight: 750; }
.table-total small { margin-top: .15rem; color: var(--muted); font-size: .67rem; }
.table-total-amount { align-items: end; flex: 0 0 auto; }
.table-total-amount strong { font-size: 1rem; }
.table-total-amount strong.negative { color: #c94b56; }
.table-total-amount span { margin-top: .2rem; color: var(--blue); font-size: .68rem; font-weight: 700; }
.detail-title-row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.percentage-badge { flex: 0 0 auto; padding: .25rem .5rem; border-radius: 999px; background: #eef3ff; color: var(--blue); font-size: .68rem; font-weight: 750; }
.detail-panel { position: sticky; top: 1rem; }
.detail-header p { margin-top: .55rem; color: var(--muted); font-size: .8rem; line-height: 1.55; }
.balance-card { margin: 1rem 1.25rem; padding: 1.1rem; border: 1px solid #dbe9e3; border-radius: 13px; background: linear-gradient(145deg, #f6fcf9, #fafffd); }
.balance-card > span { color: #4f7f6e; font-size: .75rem; }
.balance-card.negative { border-color: #f0ced2; background: linear-gradient(145deg, #fff7f8, #fffafb); }
.balance-card.negative > span,.balance-card.negative > strong,.balance-card.negative .balance-meta { color: #bd4651; }
.balance-card > strong { display: block; margin: .25rem 0 .75rem; color: #14795e; font-size: 1.65rem; letter-spacing: -.03em; }
.balance-bar { height: 6px; overflow: hidden; border-radius: 5px; background: #dcece5; }
.balance-bar i { display: block; height: 100%; border-radius: inherit; background: #2eb487; }
.balance-meta { display: flex; justify-content: space-between; margin-top: .45rem; color: #648276; font-size: .68rem; }
.periods { padding: 0 1.25rem 1rem; }
.periods-title { margin-bottom: .45rem; color: #77839a; font-size: .7rem; font-weight: 750; }
.period-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .55rem 0; border-bottom: 1px solid #edf0f5; }
.period-row div { min-width: 0; display: flex; flex-direction: column; }
.period-row strong { font-size: .74rem; }
.period-row small { color: var(--muted); font-size: .64rem; }
.period-row > span { display: flex; flex-direction: column; align-items: end; white-space: nowrap; font-size: .75rem; font-weight: 650; }
.period-row > span small { color: #98a1b1; font-size: .6rem; font-weight: 600; }
.period-row.received { background: linear-gradient(90deg, transparent, #f1faf6); }
.period-row.received > span small { color: #168b68; }
.transaction-form { padding: 1.15rem 1.25rem; border-block: 1px solid var(--line); background: #fafbfe; }
.form-title,.transactions-title { display: flex; justify-content: space-between; align-items: center; }
.form-title h3,.transactions-title h3 { font-size: .86rem; }
.form-title > span { color: var(--blue); font-size: .7rem; font-weight: 700; }
.transaction-form label { display: block; margin-top: .9rem; }
.transaction-form label > span { display: block; margin-bottom: .35rem; color: #64718a; font-size: .7rem; font-weight: 650; }
.amount-input { position: relative; }
.amount-input input { width: 100%; padding-right: 3rem; }
.amount-input small { position: absolute; right: .75rem; top: 50%; transform: translateY(-50%); color: var(--muted); font-size: .7rem; }
.transaction-form input,.transaction-form textarea { width: 100%; border: 1px solid #dce2ec; border-radius: 9px; padding: .72rem .8rem; outline: none; background: white; font-size: .8rem; }
.transaction-form input:focus,.transaction-form textarea:focus { border-color: #6d91ef; box-shadow: 0 0 0 3px #2f66f512; }
.transaction-form textarea { resize: vertical; line-height: 1.5; }
.form-message,.budget-warning { margin-top: .65rem; font-size: .72rem; }
.form-message { color: #c04444; }
.budget-warning { color: #9a6b16; }
.save-button { width: 100%; margin-top: .85rem; border: 0; border-radius: 10px; padding: .8rem; background: var(--blue); color: white; font-size: .82rem; font-weight: 750; cursor: pointer; box-shadow: 0 7px 16px #2f66f524; }
.save-button:disabled { background: #aab5ca; cursor: not-allowed; box-shadow: none; }
.transactions { padding: 1.1rem 1.25rem 1.3rem; }
.transactions-title > span { min-width: 24px; padding: .15rem .45rem; border-radius: 999px; background: #eef3ff; color: var(--blue); text-align: center; font-size: .65rem; font-weight: 700; }
.empty-transactions { padding: 1.2rem 0 .3rem; color: #9aa3b3; text-align: center; font-size: .75rem; }
.transaction { margin-top: .75rem; padding: .8rem; border: 1px solid var(--line); border-radius: 10px; }
.transaction-head { display: flex; justify-content: space-between; gap: .5rem; }
.transaction-head strong { font-size: .83rem; }
.transaction-head button { width: 24px; height: 24px; border: 0; border-radius: 7px; background: #f5f6f8; color: #9a6670; cursor: pointer; }
.transaction ul { margin: .45rem 0; padding-left: 1rem; color: #58657c; font-size: .72rem; line-height: 1.5; }
.transaction time { color: #9aa4b5; font-size: .63rem; }
.state-card { max-width: 620px; margin: 12vh auto 0; padding: 3rem 2rem; border: 1px solid var(--line); border-radius: 20px; background: white; text-align: center; box-shadow: 0 15px 40px #172b4d0c; }
.state-card h2 { margin-top: .8rem; font-size: 1.2rem; }
.state-card p { margin-top: .5rem; color: var(--muted); font-size: .85rem; }
.state-card--upload { max-width: 680px; padding: 3.5rem 2rem; }
.state-card--upload .eyebrow { display: block; margin-top: 1.25rem; }
.upload-mark { width: 64px; height: 64px; display: grid; place-items: center; margin: 0 auto; border: 1px solid #dce6ff; border-radius: 20px; background: #f1f5ff; color: var(--blue); }
.upload-mark svg { width: 32px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.upload-note { display: block; margin-top: 1rem; color: var(--muted); font-size: .72rem; }
.state-card--error .upload-button { margin-top: 1.25rem; }
.state-card--error { border-color: #f1d1d1; }
.spinner { width: 38px; height: 38px; display: inline-block; border: 3px solid #e8edf7; border-top-color: var(--blue); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 1500px) { .summary-strip,.toolbar,.table-tabs,.loan-panel,.content-grid { margin-inline: 1.25rem; } }
@media (max-width: 1050px) { .table-tabs { grid-template-columns: repeat(2, 1fr); } .summary-strip { grid-template-columns: 1.4fr repeat(2, 1fr); } .summary-stat:nth-last-child(-n+2) { min-height: 86px; } .content-grid { grid-template-columns: minmax(0, 1.2fr) minmax(320px, 1fr); } }
@media (max-width: 780px) { .loan-form,.loan-form--multi,.loan-allocation { grid-template-columns: 1fr; } .loan-allocation-total { align-items: start; } .loan-items--nested { grid-template-columns: 1fr; } .loan-items,.loan-list { grid-template-columns: 1fr; } .loan-form .loan-submit { grid-column: 1 / -1; } .topbar { align-items: flex-start; padding: 1rem; } .brand p { display: none; } .upload-button { padding: .65rem; font-size: .75rem; } .summary-strip,.toolbar,.table-tabs,.loan-panel,.content-grid { margin-inline: .8rem; } .summary-strip { grid-template-columns: repeat(2, 1fr); } .file-summary { grid-column: 1 / -1; min-height: 90px; } .summary-stat { min-height: 86px; padding: 1rem; } .summary-stat strong { font-size: 1.1rem; } .content-grid { grid-template-columns: 1fr; } .detail-panel { position: static; } }
@media (max-width: 540px) { .brand-mark { width: 38px; height: 38px; } .brand h1 { max-width: 170px; font-size: .95rem; } .upload-button svg { display: none; } .toolbar { align-items: center; } .toolbar-title h2 { font-size: 1.05rem; } .sheet-picker { gap: .35rem; } .sheet-picker span { display: none; } .sheet-picker select { min-width: 135px; max-width: 155px; font-size: .75rem; } .table-tabs { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: .3rem; } .table-tab { flex: 0 0 82%; scroll-snap-align: start; } .summary-stat { padding: .8rem .7rem; } .summary-stat span { font-size: .68rem; } .summary-stat strong { font-size: .95rem; } .summary-stat strong::after { display: block; margin-top: .15rem; } .item-main { grid-template-columns: 30px minmax(0, 1fr); padding: 1rem 2.8rem 1rem 1rem; } .item-index { width: 28px; height: 28px; } .item-money { grid-column: 2; align-items: start; } .item-money small { display: none; } .progress-track { grid-column: 2; } }
@media (prefers-reduced-motion: reduce) { *,*::before,*::after { scroll-behavior: auto !important; transition: none !important; animation-duration: .01ms !important; } }
</style>
