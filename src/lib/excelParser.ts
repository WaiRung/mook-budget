import type { BudgetItem, BudgetSheet, BudgetSummary, BudgetTable } from '../types/accounting'

export type ExcelRow = Array<string | number | Date | null | undefined>

const normalize = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ')

const numberFrom = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const cleaned = String(value ?? '').replace(/,/g, '').replace(/[^0-9.()-]/g, '')
  const parsed = Number.parseFloat(cleaned)
  return Number.isFinite(parsed) ? parsed : 0
}

const textFrom = (value: unknown): string => {
  if (value instanceof Date) return value.toLocaleDateString('th-TH')
  return normalize(value)
}

const findColumn = (row: ExcelRow, expected: string) =>
  row.findIndex((cell) => normalize(cell) === expected)

const hasAmount = (value: unknown) =>
  typeof value === 'number' ? Number.isFinite(value) : /^-?[\d,]+(?:\.\d+)?$/.test(normalize(value))

const headingLevel = (name: string): number | null => {
  const numbered = name.match(/^(\d+(?:\.\d+)*)(?:\.\s*|\s+)/)
  if (numbered) return numbered[1]!.split('.').length
  if (/^\d+\)/.test(name) || /^[-–]/.test(name)) return 100
  return null
}

function parseSimpleBudgetSheet(name: string, rows: ExcelRow[], headerIndex: number, nameColumn: number, amountColumn: number): BudgetSheet | null {
  const header = rows[headerIndex] ?? []
  const periodColumns = header.flatMap((cell, column) =>
    /^งวดที่\s*\d+/.test(textFrom(cell)) ? [column] : [],
  )
  const summaryIndex = rows.findIndex((row, index) =>
    index > headerIndex && /^รวม(?:\s|งบประมาณ|ทั้งหมด|$)/.test(textFrom(row[nameColumn])),
  )
  const end = summaryIndex < 0 ? rows.length : summaryIndex
  const data = rows.slice(headerIndex + 1, end).flatMap((row, offset) => {
    const title = textFrom(row[nameColumn])
    return title ? [{ row, index: headerIndex + 1 + offset, title, level: headingLevel(title) }] : []
  })
  if (!data.length) return null

  const usesNamedCategories = data.some(({ title }) => /^งบ(?:บุคลากร|ดำเนินงาน)(?:\s|$)/.test(title))
    && data[0]!.level === null
  const categoryStarts: number[] = []
  let lastCategoryNumber = 0
  let numberingRestarted = false
  data.forEach((entry, index) => {
    if (usesNamedCategories) {
      if (/^งบ(?:บุคลากร|ดำเนินงาน)(?:\s|$)/.test(entry.title)) categoryStarts.push(index)
    } else if (entry.level === 1 && !numberingRestarted) {
      const number = Number.parseInt(entry.title, 10)
      if (number <= lastCategoryNumber) {
        numberingRestarted = true
      } else {
        categoryStarts.push(index)
        lastCategoryNumber = number
      }
    }
  })
  if (!categoryStarts.length || categoryStarts[0] !== 0) return null

  const tables: BudgetTable[] = categoryStarts.map((start, tableIndex) => {
    const category = data[start]!
    const entries = data.slice(start + 1, categoryStarts[tableIndex + 1] ?? data.length)
    const items: BudgetItem[] = entries.flatMap((entry, index) => {
      if (!hasAmount(entry.row[amountColumn])) return []
      const next = entries[index + 1]
      const isParent = next && (
        (entry.level !== null && entry.level < 100 && (next.level === null || next.level > entry.level))
        || (entry.level === null && next.level === 100)
      )
      if (isParent) return []
      const amount = numberFrom(entry.row[amountColumn])
      return [{
        id: `${name}:${entry.index + 1}`,
        rowNumber: entry.index + 1,
        name: entry.title,
        detail: '',
        amount,
        total: amount,
        percentage: null,
        periods: periodColumns.map((column) => ({
          column,
          name: textFrom(header[column]),
          detail: '',
          amount: numberFrom(entry.row[column]),
        })),
      }]
    })
    if (!items.length && hasAmount(category.row[amountColumn])) {
      const amount = numberFrom(category.row[amountColumn])
      items.push({
        id: `${name}:${category.index + 1}`,
        rowNumber: category.index + 1,
        name: category.title,
        detail: '',
        amount,
        total: amount,
        percentage: null,
        periods: periodColumns.map((column) => ({
          column,
          name: textFrom(header[column]),
          detail: '',
          amount: numberFrom(category.row[column]),
        })),
      })
    }
    const amount = hasAmount(category.row[amountColumn])
      ? numberFrom(category.row[amountColumn])
      : items.reduce((sum, item) => sum + item.amount, 0)
    const periods = periodColumns.map((column, index) =>
      hasAmount(category.row[column])
        ? numberFrom(category.row[column])
        : items.reduce((sum, item) => sum + (item.periods[index]?.amount ?? 0), 0),
    )
    return {
      id: `${name}:table:${category.index + 1}`,
      number: tableIndex + 1,
      title: category.title,
      firstRow: category.index + 1,
      items,
      summary: { name: category.title, amount, total: amount, percentage: null, periods },
    }
  })

  const summaryRow = summaryIndex >= 0 ? rows[summaryIndex] : undefined
  const projectSummary: BudgetSummary | null = summaryRow && hasAmount(summaryRow[amountColumn]) ? {
    name: textFrom(summaryRow[nameColumn]),
    amount: numberFrom(summaryRow[amountColumn]),
    total: numberFrom(summaryRow[amountColumn]),
    percentage: null,
    periods: periodColumns.map((column) => numberFrom(summaryRow[column])),
  } : null
  return { name, tables, projectSummary }
}

export function parseBudgetSheet(name: string, rows: ExcelRow[]): BudgetSheet | null {
  let headerIndex = -1
  let nameColumn = -1
  let detailColumn = -1
  let amountColumn = -1
  let totalColumn = -1
  let percentageColumn = -1

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? []
    const foundName = findColumn(row, 'รายการ')
    const foundDetail = findColumn(row, 'รายละเอียด')
    const foundAmount = findColumn(row, 'จำนวน (บาท)')
    const foundTotal = findColumn(row, 'รวม')
    const foundPercentage = findColumn(row, 'ร้อยละ')

    if (foundName >= 0 && foundDetail >= 0 && foundAmount >= 0 && foundTotal > foundAmount) {
      headerIndex = rowIndex
      nameColumn = foundName
      detailColumn = foundDetail
      amountColumn = foundAmount
      totalColumn = foundTotal
      percentageColumn = foundPercentage
      break
    }
  }

  if (headerIndex < 0) {
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex] ?? []
      const foundName = findColumn(row, 'รายการ')
      const foundAmount = row.findIndex((cell) => /^งบประมาณ.*\(บาท\)$/.test(textFrom(cell)))
      if (foundName >= 0 && foundAmount > foundName) {
        return parseSimpleBudgetSheet(name, rows, rowIndex, foundName, foundAmount)
      }
    }
    return null
  }

  const numberColumn = Math.max(0, nameColumn - 1)
  const header = rows[headerIndex] ?? []
  const subheader = rows[headerIndex + 1] ?? []
  const periodColumns = Array.from(
    { length: totalColumn - amountColumn - 1 },
    (_, offset) => amountColumn + offset + 1,
  )
  const tableStarts: number[] = []

  for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const rawNumber = rows[rowIndex]?.[numberColumn]
    const numeric = numberFrom(rawNumber)
    if (rawNumber !== null && rawNumber !== undefined && numeric > 0 && Number.isInteger(numeric)) {
      tableStarts.push(rowIndex)
    }
  }

  const tables: BudgetTable[] = tableStarts.flatMap((startRow, tableIndex) => {
    const nextStart = tableStarts[tableIndex + 1] ?? rows.length
    const start = rows[startRow] ?? []
    const tableNumber = numberFrom(start[numberColumn])
    let summaryRow = nextStart - 1

    if (tableIndex === tableStarts.length - 1) {
      const detectedSummary = rows.findIndex((row, rowIndex) =>
        rowIndex > startRow && textFrom(row[nameColumn]).startsWith('รวม'),
      )
      if (detectedSummary >= startRow) summaryRow = detectedSummary
    }

    const summaryName = textFrom(rows[summaryRow]?.[nameColumn])
    const itemCandidates: number[] = []

    for (let rowIndex = startRow + 1; rowIndex < summaryRow; rowIndex += 1) {
      const row = rows[rowIndex] ?? []
      const rowNumber = row[numberColumn]
      const hasName = textFrom(row[nameColumn]).length > 0
      const numericRowNumber = numberFrom(rowNumber)
      const isUnnumbered = rowNumber === null || rowNumber === undefined || normalize(rowNumber) === ''
      const isLeafNumber = !isUnnumbered && !Number.isInteger(numericRowNumber) && textFrom(row[detailColumn]).length > 0
      if ((isUnnumbered || isLeafNumber) && hasName && numberFrom(row[amountColumn]) > 0) itemCandidates.push(rowIndex)
    }

    const startHasAmount = numberFrom(start[amountColumn]) > 0
    if (itemCandidates.length === 0 && startHasAmount) itemCandidates.push(startRow)

    const items: BudgetItem[] = itemCandidates.map((rowIndex) => {
      const row = rows[rowIndex] ?? []
      const amount = numberFrom(row[amountColumn])
      return {
        id: `${name}:${rowIndex + 1}`,
        rowNumber: rowIndex + 1,
        name: textFrom(row[nameColumn]),
        detail: textFrom(row[detailColumn]),
        amount,
        total: numberFrom(row[totalColumn]),
        percentage: percentageColumn >= 0 && row[percentageColumn] !== null && row[percentageColumn] !== undefined
          ? numberFrom(row[percentageColumn]) * 100
          : null,
        periods: periodColumns.map((column) => ({
          column,
          name: textFrom(header[column]),
          detail: textFrom(subheader[column]),
          amount: numberFrom(row[column]),
        })),
      }
    })

    const summary: BudgetSummary = {
      name: summaryName || textFrom(start[nameColumn]) || `ตารางที่ ${tableNumber}`,
      amount: numberFrom(rows[summaryRow]?.[amountColumn]),
      total: numberFrom(rows[summaryRow]?.[totalColumn]),
      percentage: percentageColumn >= 0 && rows[summaryRow]?.[percentageColumn] !== null && rows[summaryRow]?.[percentageColumn] !== undefined
        ? numberFrom(rows[summaryRow]?.[percentageColumn]) * 100
        : null,
      periods: periodColumns.map((column) => numberFrom(rows[summaryRow]?.[column])),
    }

    return [{
      id: `${name}:table:${tableNumber}`,
      number: tableNumber,
      title: textFrom(start[nameColumn]) || `ตารางที่ ${tableNumber}`,
      firstRow: startRow + 1,
      items,
      summary,
    }]
  })

  const projectSummaryRow = rows.findIndex((row) => textFrom(row[nameColumn]) === 'รวมงบประมาณทั้งชุดโครงการ')
  const projectSummary: BudgetSummary | null = projectSummaryRow >= 0 ? {
    name: textFrom(rows[projectSummaryRow]?.[nameColumn]),
    amount: numberFrom(rows[projectSummaryRow]?.[amountColumn]),
    total: numberFrom(rows[projectSummaryRow]?.[totalColumn]),
    percentage: percentageColumn >= 0 && rows[projectSummaryRow]?.[percentageColumn] !== null && rows[projectSummaryRow]?.[percentageColumn] !== undefined
      ? numberFrom(rows[projectSummaryRow]?.[percentageColumn]) * 100
      : null,
    periods: periodColumns.map((column) => numberFrom(rows[projectSummaryRow]?.[column])),
  } : null

  return { name, tables, projectSummary }
}
