import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// Use an ephemeral loopback port, an isolated profile and a dummy key.
const server = spawn(process.execPath, ['server/start.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0', DEEPSEEK_API_KEY: 'ignored' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const [message] = await once(server.stdout, 'data')
  const url = message.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(url)
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true, args:['--no-proxy-server'] })
  const page = await browser.newPage({viewport: {width: 1440, height: 900}})
  page.setDefaultTimeout(5500)
  const errors = []
  const requests = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/analyze', async route => {
    requests.push({body: route.request().postDataJSON(), auth: await route.request().headerValue('authorization')})
    await route.fulfill({ json: {
      rootLine: 2, title: '测试诊断', category: '网络', explanation: '连接失败',
      steps: ['检查连接：确认服务可达。'], confidence: 'high',
    } })
  })
  // Exercise copy behavior without writing to the user's system clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async text => { window.lastCopy = text },
    } })
  })
  await page.goto(url, {waitUntil:'networkidle'})
  const button = name => page.getByRole('button', {name, exact:true})
  const paste = async text => page.evaluate(input => {
    const dt = new DataTransfer()
    dt.setData('text/plain', input)
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, text)
  const located = async n => {
    const line = page.locator('.root-line[data-line="' + n + '"]')
    await line.waitFor()
    assert.ok(await line.evaluate(el => {
      const box = el.getBoundingClientRect()
      const area = el.closest('.log-area').getBoundingClientRect()
      return box.bottom > area.top && box.top < area.bottom
    }), 'highlight in view at line ' + n)
  }
  await located(21)
  assert.equal(await page.locator('.fold-row').count(), 2)
  await page.locator('.fold-row').first().click()
  assert.equal(await page.locator('[data-line="5"]').count(), 1)
  await page.locator('.fold-row').first().click()
  await page.getByRole('switch', {name:'智能降噪'}).click()
  assert.equal(await page.locator('.log-line').count(), 34)
  await button('第 21 行').click()
  await located(21)
  await page.getByRole('switch', {name:'智能降噪'}).click()
  await button('全屏查看').click()
  await page.locator('.fullscreen').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.fullscreen').waitFor({state:'detached'})
  await button('复制报告').click()
  assert.match(await page.evaluate(() => window.lastCopy), /ECONNREFUSED/)
  console.log('PASS sample, filtering, jump, full screen, copy')

  for (const [title, number] of [['依赖模块缺失',12], ['容器内存超限',9], ['数据库连接异常',12]]) {
    await button('示例日志').click()
    await page.locator('.popup button').filter({hasText:title}).click()
    await located(number)
  }
  await button('新建分析').click()
  const input = page.getByRole('textbox')
  await input.fill('INFO ready\nTypeError: cannot read properties of undefined')
  await input.press('Control+Enter')
  await located(2)
  await button('编辑原始日志').click()
  await input.fill('INFO ready\nDEBUG healthy')
  await page.getByRole('button', {name:/开始分析/}).click()
  await page.getByText('未发现明确的错误').waitFor()
  assert.equal(await page.locator('.root-line').count(), 0)
  const long = Array.from({length: 20000}, (_, n) => 'INFO request ' + n).join('\n')
  await paste(long + '\nERROR failed to start\nCaused by: java.net.ConnectException: Connection refused')
  await located(20002)
  await page.getByRole('switch', {name:'智能降噪'}).click()
  await located(20002)
  await page.getByText('↑ 查看前面的日志').click()
  assert.equal(await page.locator('.root-line').count(), 0)
  await button('第 20002 行').click()
  await located(20002)
  console.log('PASS example menu, manual editing, normal input, long log, paging')

  await page.locator('input[type=file]').setInputFiles({
    name:'example.log', mimeType:'text/plain', buffer:Buffer.from('INFO password=private-demo\nError: connect ECONNREFUSED 127.0.0.1:6379')
  })
  await located(2)
  await button('AI 深度分析').click()
  const submit = button('确认并发送')
  await button('前往设置填写 DeepSeek API Key').waitFor()
  assert.ok(await submit.isDisabled())
  assert.doesNotMatch(await page.locator('.preview').innerText(), /private-demo/)
  await button('前往设置填写 DeepSeek API Key').click()
  const key = page.getByLabel('DeepSeek API Key', {exact:true})
  await key.fill('test-demo')
  await button('保存').click()
  assert.equal(await key.inputValue(), '')
  await button('关闭').click()
  await button('AI 深度分析').click()
  assert.equal(requests.length, 0)
  await submit.click()
  await page.getByText('测试诊断').waitFor()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].auth, 'Bearer test-demo')
  assert.doesNotMatch(JSON.stringify(requests[0].body), /test-demo/)
  assert.doesNotMatch(JSON.stringify(requests), /private-demo/)
  await button('查看本地结果').click()
  await page.getByText('Redis 连接被拒绝').waitFor()
  console.log('PASS file upload, AI disabled state, opt-in, masking, mock response and local restore')

  await button('历史记录').click()
  assert.equal(await page.locator('.history-item').count(), 4)
  await page.getByRole('searchbox').fill('example.log')
  assert.equal(await page.locator('.history-item').count(), 1)
  await page.locator('.history-item button').first().click()
  await located(2)
  await button('切换到深色模式').click()
  await page.locator('html[data-theme=dark]').waitFor()
  await button('偏好设置').click()
  await page.getByRole('switch', {name:/在本机保存/}).click()
  await button('关闭').click()
  await page.reload()
  await button('偏好设置').click()
  assert.ok(!await page.evaluate(() => JSON.stringify(localStorage).includes('test-demo')))
  await key.fill('replacement')
  await button('保存').click()
  await button('清除密钥').click()
  assert.ok(!await page.evaluate(() => JSON.stringify(sessionStorage).includes('replacement')))
  await button('关闭').click()
  await button('AI 深度分析').click()
  assert.ok(await submit.isDisabled())
  await button('取消').click()
  await button('历史记录').click()
  assert.equal(await page.locator('.history-item').count(), 4)
  await button('清空记录').click()
  await button('确认清空').click()
  await page.getByText('暂无分析记录').waitFor()
  await button('工作台').click()
  await button('使用指南').click()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS history, persistence, settings, guide, theme')

  const phone = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true})
  await phone.goto(url, {waitUntil:'networkidle'})
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth === innerWidth &&
    document.querySelector('.log-area').clientWidth === document.querySelector('.log-area').scrollWidth))
  await phone.getByRole('button', {name:'新建分析'}).tap()
  await phone.getByRole('textbox').fill('ModuleNotFoundError: No module named "requests"')
  await phone.getByRole('button', {name:/开始分析/}).tap()
  await phone.getByText(/Python 缺少 requests/).waitFor()
  console.log('PASS mobile layout, input and tap')
} finally {
  await browser?.close()
  server.kill()
}
