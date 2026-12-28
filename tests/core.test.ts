import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeLog } from '../src/analysis'
import { getExcerpt, groupLines, readStore, reportText, updateHistory, validate, type RecordEntry } from '../src/core'
import { examples } from '../src/examples'

test('sample causes keep the same original line in the viewer, AI preview and copied report', () => {
  const expected = new Map([['redis', 21], ['postgres', 12], ['python', 12], ['k8s', 9]])
  for (const [id, number] of expected) {
    const raw = examples.find(sample => sample.id === id)!.raw
    const analysis = analyzeLog(raw)
    assert.equal(analysis.rootLine, number, id)
    const text = raw.split('\n')[number - 1]!
    const { rows } = groupLines(analysis.lines, analysis.rootLine, true, new Set())
    assert.ok(rows.some(row => row.number === number && !row.count))
    assert.deepEqual(getExcerpt(analysis).find(line => line.number === number), { number, text })
    const copied = reportText(analysis, analysis.lines)
    assert.ok(copied.includes('第 ' + number + ' 行\n' + text))
    assert.ok(copied.includes('3. ' + analysis.steps[2]))
  }
})

test('copied evidence masks common secrets without changing the original log', () => {
  const analysis = analyzeLog('ERROR ECONNREFUSED password=private-demo token=secret-demo')
  const copied = reportText(analysis, analysis.lines)
  assert.match(copied, /ECONNREFUSED password=\*\*\* token=\*\*\*/)
  assert.doesNotMatch(copied, /private-demo|secret-demo/)
  assert.match(analysis.lines[0].text, /private-demo/)
})

test('folding and expanding independently account for every original row, even at both ends', () => {
  const { lines } = analyzeLog('DEBUG a\r\nTRACE b\r\nWARN retry\r\nDEBUG c\r\nERROR failed\r\nTRACE d\r\nDEBUG e')
  const closed = groupLines(lines, 5, true, new Set())
  assert.equal(closed.hidden, 5)
  assert.deepEqual(closed.rows.map(row => [row.number, row.count]), [[1, 2], [3, 0], [4, 1], [5, 0], [6, 2]])

  const partial = groupLines(lines, 5, true, new Set([1, 6]))
  assert.equal(partial.hidden, 1)
  assert.deepEqual(partial.rows.filter(r => r.folded).map(r => r.number), [4])
  assert.deepEqual(partial.rows.filter(r => !r.count).map(r => r.number), [1, 2, 3, 5, 6, 7])
  const open = groupLines(lines, 5, true, new Set([1, 4, 6]))
  const unfiltered = groupLines(lines, 5, false, new Set())
  assert.equal(open.hidden, 0)
  assert.deepEqual(open.rows.filter(r => !r.count), unfiltered.rows)
  assert.deepEqual(unfiltered.rows.map(r => r.number), lines.map(l => l.number))
  assert.deepEqual(groupLines([], null, true, new Set()), { rows: [], hidden: 0 })
})

test('a root selected inside noise stays visible with adjacent service context', () => {
  const { lines } = analyzeLog([
    'INFO start', 'INFO env', 'INFO host', 'DEBUG a', 'TRACE b', 'INFO query',
    'INFO target', 'DEBUG actual cause', 'INFO closed', 'DEBUG c', 'INFO retry',
    'WARN check', 'DEBUG d', 'INFO end',
  ].join('\n'))
  assert.ok(lines[7]!.noise)
  const { rows } = groupLines(lines, 8, true, new Set())
  assert.deepEqual(rows.filter(r => !r.count).map(r => r.number), [1, 2, 3, 6, 7, 8, 9, 11, 12, 14])
})

test('excerpt prioritizes evidence and nearby lines, masks even omitted key boundaries, and keeps original order', () => {
  const input = Array.from({ length: 800 }, (_, i) => 'DEBUG request ' + (i + 1))
  input[159] = 'DEBUG -----BEGIN RSA PRIVATE KEY-----'
  input[179] = 'DEBUG private-key-fragment'
  input[239] = 'DEBUG -----END RSA PRIVATE KEY-----'
  input[299] = 'INFO postgresql://admin:hidden@db:5432/app'
  input[398] = 'Authorization: Bearer hidden'
  input[399] = 'ERROR Connection refused password=hidden'
  input[400] = 'email=hidden@example.org'
  const analysis = analyzeLog(input.join('\n'))
  assert.equal(analysis.rootLine, 400)
  const excerpt = getExcerpt({ ...analysis, relatedLines: [180, 300] })
  assert.equal(excerpt.length, 120)
  const numbers = excerpt.map(line => line.number)
  assert.deepEqual(numbers, [...new Set(numbers)].sort((a, b) => a - b))
  for (let n = 392; n <= 408; n++) assert.ok(numbers.includes(n))
  assert.ok(!numbers.includes(160) && !numbers.includes(240))
  assert.equal(excerpt.find(line => line.number === 180)?.text, '***')
  assert.match(excerpt.find(line => line.number === 300)!.text, /db:5432/)
  assert.match(excerpt.find(line => line.number === 400)!.text, /Connection refused/)
  assert.doesNotMatch(JSON.stringify(excerpt), /hidden|private-key-fragment/)
  assert.deepEqual(analysis.lines.map(line => line.text), input)
})

test('excerpt enforces line and total size budgets, skips blanks, and retains final context without a root', () => {
  const analysis = analyzeLog(('INFO ' + 'x'.repeat(1500) + '\n').repeat(30) + 'INFO final state')
  assert.equal(analysis.rootLine, null)
  const selected = getExcerpt(analysis)
  assert.equal(selected.at(-1)!.number, 31)
  assert.ok(selected.every(line => line.text.length <= 1200))
  assert.equal(selected.reduce((sum, line) => sum + line.text.length, 0), 12000)
  assert.ok(selected.some(line => line.text.endsWith('…')))
  assert.doesNotMatch(reportText(analysis, analysis.lines), /第 .* 行/)
  assert.deepEqual(getExcerpt(analyzeLog(' \n\n')), [])
  assert.deepEqual(getExcerpt(analyzeLog('')), [])
})

test('history promotes a duplicate, keeps the newest diagnosis, and preserves prior state', () => {
  const analysis = analyzeLog('ERROR failed')
  const saved = updateHistory([], { raw: 'ERROR failed', time: 1 }, analysis)
  assert.equal(saved[0]!.title, analysis.title)
  const history = updateHistory(saved, { raw: 'INFO ready', time: 2 }, analyzeLog('INFO ready'))
  const ai = { ...analysis, title: '连接超时', category: '网络' }
  const next = updateHistory(history, { raw: 'ERROR failed', name: 'app.log', time: 3, ai }, analysis)
  assert.deepEqual(next.map(item => item.time), [3, 2])
  assert.equal(next[0]!.title, ai.title)
  assert.equal(next[0]!.category, ai.category)
  assert.equal(next[0]!.name, 'app.log')
  assert.deepEqual(history.map(item => item.time), [2, 1])
})

test('history respects the record and cumulative text limits at the boundary', () => {
  const analysis = analyzeLog('ERROR failed')
  let history: RecordEntry[] = []
  for (let time = 1; time <= 22; time++) history = updateHistory(history, { raw: 'ERROR ' + time, time }, analysis)
  assert.equal(history.length, 20)
  assert.equal(history[0]!.time, 22)
  assert.equal(history.at(-1)!.time, 3)
  const first = updateHistory([], { raw: 'x'.repeat(4_000_000), time: 1 }, analysis)
  const full = updateHistory(first, { raw: 'y'.repeat(4_000_000), time: 2 }, analysis)
  assert.equal(full.length, 2)
  assert.deepEqual(updateHistory(full, { raw: 'z', time: 3 }, analysis).map(item => item.time), [3, 2])
})

test('stored preferences tolerate absent, malformed and inaccessible storage', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const store = new Map([['ok', 'false'], ['malformed', '{'], ['null', 'null']])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => store.get(key) } })
  assert.equal(readStore('ok', true), false)
  for (const key of ['absent', 'malformed', 'null']) assert.equal(readStore(key, true), true)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked') } })
  assert.equal(readStore('ok', true), true)
})

test('validation measures UTF-8 bytes and physical lines, rejects blanks and binary data', () => {
  assert.match(validate(' \t\r\n'), /粘贴/)
  assert.match(validate('INFO\0test'), /二进制/)
  const max = 5 * 1024 * 1024
  assert.equal(validate('a'.repeat(max)), '')
  assert.match(validate('a'.repeat(max + 1)), /5 MB/)
  assert.match(validate('测'.repeat(Math.ceil(max / 3))), /5 MB/)
  const last = 'x\r\n'.repeat(99_999) + 'end'
  assert.equal(validate(last), '')
  assert.match(validate(last + '\ry'), /10 万行/)
  assert.match(validate(last + '\nz'), /10 万行/)
})
