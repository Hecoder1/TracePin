import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeLog } from '../src/analysis'
import { examples } from '../src/examples'

test('built-in examples highlight causes, preserve useful context and supply three steps', () => {
  const expected: Record<string, [RegExp, RegExp]> = {
    redis: [/Error: connect ECONNREFUSED/, /Redis/],
    postgres: [/Caused by: java.net.ConnectException/, /PostgreSQL/],
    python: [/ModuleNotFoundError/, /requests/],
    k8s: [/Reason:\s+OOMKilled/, /内存/],
  }
  for (const { id, raw } of examples) {
    const result = analyzeLog(raw)
    const { lines, rootLine, relatedLines } = result
    assert.ok(rootLine)
    const [pattern, title] = expected[id]!
    assert.match(lines[rootLine - 1]!.text, pattern)
    assert.match(result.title, title)
    assert.equal(result.confidence, 'high')
    assert.equal(lines[rootLine - 1]!.noise, false)
    assert.ok(lines.some(line => line.noise))
    assert.ok(relatedLines.length && relatedLines.every(n => n !== rootLine && !lines[n - 1]!.noise))
    assert.equal(result.steps.length, 3)
    for (const step of result.steps) assert.match(step, /^.{2,16}：.+/)
    if (id === 'redis') assert.match(result.steps.join(''), /redis-cli/)
  }
})

test('clean logs, health probes, harmless counts and isolated warnings have no invented root', () => {
  const result = analyzeLog([
    '2026-01-31T08:00:00Z INFO service ready, no errors',
    'api | GET /healthz HTTP/1.1" 200',
    'DEBUG Error count: 0',
    'INFO Connection timeout set to 30s',
    '{"level":"INFO","message":"OK","error":null}',
    'WARNING using default configuration',
    '',
  ].join('\r\n'))
  assert.equal(result.rootLine, null)
  assert.equal(result.confidence, 'low')
  assert.equal(result.lines.length, 7)
  assert.equal(result.lines[5]!.level, 'WARN')
  assert.equal(result.lines[5]!.noise, false)
  assert.equal(result.lines[6]!.noise, true)
  assert.deepEqual(analyzeLog('').lines, [])
  assert.equal(analyzeLog('服务启动成功').rootLine, null)
})

test('ANSI, Docker and CRI prefixes preserve physical line numbers, application frames and causal depth', () => {
  const result = analyzeLog([
    'api-1 | \x1b[32mINFO\x1b[0m Application starting',
    'api-1 | ERROR org.springframework.beans.factory.BeanCreationException: service',
    'api-1 |     at org.springframework.beans.Factory.init(Factory.java:31)',
    'api-1 |     at com.acme.OrderService.start(OrderService.java:15)',
    'api-1 | Caused by: java.io.IOException: setup failed',
    '2026-01-01T10:00:50Z stderr F Caused by: java.net.UnknownHostException: billing-service',
    'api-1 |     ... 12 more',
    'api-1 | ERROR Failed to start application',
  ].join('\r\n'))
  assert.equal(result.rootLine, 6)
  assert.match(result.title, /解析/)
  assert.equal(result.lines[0]!.text, 'api-1 | INFO Application starting')
  assert.ok(result.relatedLines.includes(4))
  assert.ok(result.relatedLines.includes(5))
  assert.ok(result.lines[2]!.noise)
  assert.ok(result.lines[6]!.noise)
})

test('structured logs detect JSON levels, errors, embedded stacks and container state', () => {
  const raw = [
    JSON.stringify({ level: 20, msg: 'start' }),
    JSON.stringify({ level: 40, msg: 'retrying' }),
    'api | ' + JSON.stringify({ level: 50, msg: 'request failed', err: { stack: 'Error: listen EADDRINUSE\n    at Server.listen (node:net)' } }),
    JSON.stringify({ severity: 'ERROR', message: 'startup failed' }),
  ]
  const result = analyzeLog(raw.join('\n'))
  assert.deepEqual(result.lines.map(line => line.level), ['DEBUG', 'WARN', 'ERROR', 'ERROR'])
  assert.equal(result.rootLine, 3)
  assert.equal(result.lines[2]!.text, raw[2])
  assert.match(result.title, /端口/)
  assert.match(analyzeLog('{"state":{"terminated":{"reason":"OOMKilled","exitCode":137}}}').title, /内存/)
  assert.match(analyzeLog('{"error":{"code":"ENOSPC","message":"IO failed"}}').title, /磁盘/)
  assert.equal(analyzeLog('{"status":502}').rootLine, 1)
})

test('common concrete errors outrank restart, retry and HTTP symptoms', () => {
  const cases = [
    ['TypeError: Cannot read properties of undefined (reading "id")', '空值'],
    ['panic: runtime error: invalid memory address or nil pointer dereference', '空值'],
    ['FATAL: password authentication failed for user "app"', '身份验证'],
    ['Error: ETIMEDOUT at connect', '超时'],
    ['PermissionError: [Errno 13] Permission denied', '权限'],
    ['Error: Cannot find module "express"', '依赖'],
    ['Caused by: java.lang.OutOfMemoryError: Java heap space', '内存'],
    ['ERROR: too many clients already', '连接资源'],
    ['dial tcp: lookup db: no such host', '解析'],
    ['kubelet Failed to pull image "app": manifest missing', '镜像'],
    ['Error: ENOENT: no such file or directory', '文件'],
    ['SSLError: certificate verify failed', '证书'],
    ['RuntimeError: 连接被拒绝', '拒绝'],
  ]
  for (const [input, title] of cases) {
    const result = analyzeLog(['Warning BackOff CrashLoopBackOff', 'ERROR HTTP/1.1 503 Service Unavailable', input, 'exited with code 1'].join('\n'))
    assert.equal(result.rootLine, 3, input)
    assert.ok(result.title.includes(title!), input)
  }
})

test('repeated timestamped errors retain the first occurrence and exit code alone does not imply OOM', () => {
  const repeats = analyzeLog('10:00:01 ERROR Access lost\n10:00:02 ERROR Access lost')
  assert.equal(repeats.rootLine, 1)
  assert.equal(repeats.lines[1]!.noise, true)
  const exit = analyzeLog('container exited with code 137')
  assert.equal(exit.rootLine, 1)
  assert.equal(exit.confidence, 'low')
  assert.doesNotMatch(exit.title, /内存/)
})

test('Chinese logs preserve severity and distinguish normal counters from failures', () => {
  const result = analyzeLog('【调试】正在读取配置\n[信息] 错误数：0\n警告：等待重试\n[错误] 数据库连接失败')
  assert.deepEqual(result.lines.map(line => line.level), ['DEBUG', 'INFO', 'WARN', 'ERROR'])
  assert.equal(result.rootLine, 4)
  assert.equal(analyzeLog('【信息】请求成功，失败：0').rootLine, null)
})

test('large logs keep line positions, ordering and full text', () => {
  const tail = 'x'.repeat(50000) + ' failed with ENOSPC ' + 'y'.repeat(50000)
  const result = analyzeLog('DEBUG healthcheck OK\n'.repeat(25000) + tail)
  assert.equal(result.rootLine, 25001)
  assert.equal(result.lines.at(-1)!.text, tail)
  assert.equal(result.lines.filter(line => !line.noise).length, 1)
})
