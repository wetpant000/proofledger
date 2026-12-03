// Reads bulk recipient lists from CSV, Excel (.xlsx), JSON, or text pasted from Google Sheets / Excel.
// Every reader returns plain objects keyed by the file's own column names.
import Papa from 'papaparse'
import { readSheet } from 'read-excel-file/browser'

const fromTable = (table) => {
  const [head, ...body] = table.filter((r) => r.some((c) => c !== null && String(c).trim() !== ''))
  if (!head) return []
  return body.map((r) => Object.fromEntries(head.map((h, i) => [String(h ?? '').trim(), r[i] ?? ''])))
}

export async function readRecipients(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx')) return fromTable(await readSheet(file))
  if (name.endsWith('.xls')) throw new Error('Old .xls files are not supported: save the sheet as .xlsx or CSV.')
  const text = await file.text()
  if (name.endsWith('.json')) return readJson(text)
  return readDelimited(text)
}

export function readDelimited(text) {
  // Papa detects commas, semicolons and tabs (a copy from Google Sheets or Excel pastes as tabs)
  const { data } = Papa.parse(text.trim(), { header: true, skipEmptyLines: 'greedy' })
  return data
}

function readJson(text) {
  const v = JSON.parse(text)
  const list = Array.isArray(v) ? v : Array.isArray(v?.recipients) ? v.recipients : Array.isArray(v?.rows) ? v.rows : null
  if (!list) throw new Error('JSON must be an array of recipients, or { "recipients": [...] }.')
  return list
}
