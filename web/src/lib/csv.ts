import { isDefective, type Inspection } from './db'

/** Quotes when needed; a leading =, +, - or @ is neutralised so spreadsheets do not run it as a formula. */
function cell(value: string | number): string {
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function inspectionsCsv(items: Inspection[]): string {
  const rows = items.map((i) => [
    new Date(i.createdAt).toISOString(), i.objectName, i.fileName, isDefective(i) ? 'defect' : 'ok',
    i.score, i.threshold, i.engine, Math.round(i.elapsedMs),
  ])
  return [['date', 'object', 'file', 'verdict', 'score', 'threshold', 'engine', 'elapsed_ms'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
