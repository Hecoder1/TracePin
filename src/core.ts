import type { Analysis, LogLine } from './analysis'
import { redactLines } from '../server/redact.mjs'

export type Report = Omit<Analysis, 'lines' | 'relatedLines'>
export type Entry = {
  raw: string
  name?: string
  sample?: string
  ai?: Report
  time: number
}
export type RecordEntry = Entry & { title: string; category: string }
export type Options = { dark: boolean; filter: boolean; wrap: boolean; remember: boolean }
export type Row = { number: number; count: number; folded: boolean }

export const PREFS = 'tracepin.settings.v1'
export const STORAGE = 'tracepin.history.v1'
export function readStore<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}

export function updateHistory(history: RecordEntry[], entry: Entry, analysis: Analysis) {
  const { title, category } = entry.ai ?? analysis
  const next = [{ ...entry, title, category }, ...history.filter(h => h.raw !== entry.raw)]
  let size = 0
  return next.slice(0, 20).filter(item => (size += item.raw.length) <= 8_000_000)
}

// Keep enough context to recognize the service and its final state even after filtering.
export function groupLines(lines: LogLine[], root: number | null, filter: boolean, open: Set<number>) {
  const rows: Row[] = []
  let hidden = 0
  const canFold = (i: number) => {
    const line = lines[i]
    if (!line?.noise || line.number === root) return false
    if (line.level === 'INFO' && (i < 3 || i === lines.length - 1 || lines[i + 1]?.level === 'WARN')) return false
    return line.level !== 'INFO' || root === null || Math.abs(line.number - root) > 2
  }
  for (let i = 0; i < lines.length;) {
    const number = i + 1
    let j = i
    if (filter) while (j < lines.length && canFold(j)) j++
    // Preserve isolated context lines, especially short messages before exceptions.
    if (j - i >= 2 || (j - i === 1 && ['DEBUG', 'TRACE'].includes(lines[i].level))) {
      const folded = !open.has(number)
      rows.push({ number, count: j - i, folded })
      if (folded) hidden += j - i
      else for (let n = number; n <= j; n++) rows.push({ number: n, count: 0, folded: false })
      i = j
    } else {
      rows.push({ number, count: 0, folded: false })
      i++
    }
  }
  return { rows, hidden }
}

// Preserve multi-line key boundaries even if a selection omits the opening marker.
function maskedSelection(lines: LogLine[], selected: Set<number>) {
  let inKey = false
  const fragments: {number: number; text: string}[] = []
  for (const {number, text} of lines) {
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) inKey = true
    if (selected.has(number)) fragments.push({number, text: inKey ? '***' : text})
    if (/-----END [A-Z ]*PRIVATE KEY-----/.test(text)) inKey = false
  }
  return redactLines(fragments)
}

// Keep the evidence first in the budget, then return the selection in log order.
export function getExcerpt(analysis: Analysis) {
  const { lines, relatedLines, rootLine } = analysis
  const priority = new Set<number>()
  const pivot = rootLine ?? lines.length
  priority.add(pivot)
  relatedLines.forEach(n => priority.add(n))
  for (let i = 1; i <= 8; i++) {
    priority.add(pivot - i)
    priority.add(pivot + i)
  }
  for (const line of lines) {
    if (priority.size > 105) break
    if (!line.noise) priority.add(line.number)
  }
  for (let i = 0; i < 120; i++) {
    priority.add(i + 1)
    priority.add(lines.length - i)
  }
  const selected = new Set<number>()
  const masked = maskedSelection(lines, priority)
  const lookup = new Map(masked.map(line => [line.number, line]))
  let remaining = 12_000
  for (const n of priority) {
    const line = lookup.get(n)
    if (!line || !line.text.trim()) continue
    const limit = Math.min(remaining, 1200)
    if (line.text.length > limit) line.text = line.text.slice(0, limit - 1) + '…'
    selected.add(n)
    remaining -= line.text.length
    if (selected.size === 120 || remaining < 50) break
  }
  return masked.filter(row => selected.has(row.number))
}

export function reportText(r: Report, lines: LogLine[]) {
  const evidence = r.rootLine ? maskedSelection(lines, new Set([r.rootLine]))[0] : null
  return [
    '# ' + r.title, '', r.explanation, '',
    ...(evidence ? ['第 ' + evidence.number + ' 行', evidence.text, ''] : []),
    '## 排查建议', ...r.steps.map((step, i) => (i + 1) + '. ' + step),
  ].join('\n')
}

export function validate(raw: string) {
  if (!raw.trim()) return '请先粘贴日志或导入文件'
  if (raw.includes('\0')) return '无法读取二进制文件，请选择 UTF-8 文本日志'
  if (raw.length > 5_242_880 || new Blob([raw]).size > 5_242_880) return '日志超过 5 MB，请截取出错时段再试'
  if ((raw.match(/\r\n?|\n/g)?.length ?? 0) >= 100_000) return '请将日志截取到 10 万行以内'
  return ''
}
