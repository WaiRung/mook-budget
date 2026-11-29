import assert from 'node:assert/strict'
import test from 'node:test'
import { parseBudgetSheet } from '../src/lib/excelParser.ts'

test('parses nested budget categories and period amounts without double counting', () => {
  const sheet = parseBudgetSheet('MIP', [
    ['Project'],
    ['รายการ', 'งบประมาณปีที่ 1 (บาท)', 'งวดที่ 1', 'งวดที่ 2', 'ทวนสอบ'],
    ['1. งบบุคลากร', 300, 100, 200, 300],
    ['1.1 นักวิจัย', 300, 100, 200, 300],
    ['2. งบดำเนินงาน', 150, null, null, 0],
    ['2.1 ค่าเดินทาง', null, null, null, 0],
    ['2.1.1 เดินทาง', null, null, null, 0],
    ['1) ตั๋ว', 100, 40, null, 0],
    ['2) ที่พัก', 50, null, null, 0],
    ['3. ค่าบริหาร', 25, null, null, 0],
    ['3.1 ค่าธรรมเนียม', 25, null, null, 0],
    ['รวมงบประมาณปีที่ 1', 475, 100, 200, 300],
    ['งบบุคลากร', 300],
  ])
  assert.ok(sheet)
  assert.deepEqual(sheet.tables.map((table) => table.items.map((item) => item.amount)), [[300], [100, 50], [25]])
  assert.deepEqual(sheet.tables[0].summary.periods, [100, 200])
  assert.deepEqual(sheet.tables[1].summary.periods, [40, 0])
  assert.equal(sheet.projectSummary.amount, 475)
})

test('handles named categories and restarted numbering inside a category', () => {
  const named = parseBudgetSheet('named', [
    ['รายการ', 'งบประมาณ (บาท)'],
    ['งบบุคลากร', 100],
    ['ค่าตอบแทน', null],
    ['- นักวิจัย', 100],
    ['งบดำเนินงาน', 150],
    ['1. ค่าจ้าง', 100],
    ['- งานวิจัย', 100],
    ['2. ค่าใช้สอย', 50],
    ['- ประชุม', 50],
    ['ค่าธรรมเนียม', 25],
    ['อื่นๆ', 0],
    ['รวม', 275],
  ])
  assert.ok(named)
  assert.deepEqual(named.tables.map((table) => table.items.map((item) => item.amount)), [[100], [100, 50, 25, 0]])
  assert.equal(named.tables[1].items[0].periods.length, 0)

  const restarted = parseBudgetSheet('restart', [
    ['รายการ', 'งบประมาณ (บาท)'],
    ['1. ค่าตอบแทน', 100],
    ['1.1 นักวิจัย', 100],
    ['2. หมวดค่าบริหาร', null],
    ['3. หมวดค่าดำเนินการ', 150],
    ['1. ค่าจ้าง', 100],
    ['- งานวิจัย', 100],
    ['2. ค่าใช้สอย', 50],
    ['- ประชุม', 50],
    ['รวม', 250],
  ])
  assert.ok(restarted)
  assert.deepEqual(restarted.tables.map((table) => table.items.map((item) => item.amount)), [[100], [], [100, 50]])
})

test('preserves the original template parser and rejects summary-only sheets', () => {
  const sheet = parseBudgetSheet('legacy', [
    ['เลข', 'รายการ', 'รายละเอียด', 'จำนวน (บาท)', 'งวดที่ 1', 'รวม', 'ร้อยละ'],
    [1, 'บุคลากร', '', 100, 100, 100, 1],
    [null, 'นักวิจัย', 'รายละเอียด', 100, 100, 100, 1],
    [null, 'รวมงบประมาณทั้งชุดโครงการ', '', 100, 100, 100, 1],
  ])
  assert.ok(sheet)
  assert.equal(sheet.tables[0].items[0].name, 'นักวิจัย')
  assert.equal(sheet.tables[0].items[0].percentage, 100)
  assert.equal(sheet.projectSummary.amount, 100)
  assert.equal(parseBudgetSheet('summary', [['งบประมาณปีที่ 1', 100], ['รวมทั้งหมด', 100]]), null)
})
