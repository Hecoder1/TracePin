import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { handleAI } from './node.mjs'

const root = new URL('../dist/', import.meta.url)
const types = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff',
}
const port = Number(process.env.PORT || 4173)
if (!existsSync(new URL('index.html', root))) throw new Error('请先运行 npm run build。')

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  try {
    if (req.url?.startsWith('/api/')) {
      await handleAI(req, res)
      return
    }
    let path = req.url?.split('?')[0]
    if (path === '/') path = '/index.html'
    if (!/^\/(assets\/)?[\w.-]+$/.test(path) || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end()
      return
    }
    const type = types[path.split('.').at(-1)]
    if (!type) return res.writeHead(404).end()
    const data = await readFile(fileURLToPath(new URL(path.substring(1), root)))
    res.writeHead(200, {'Content-Type': type, 'Content-Length': data.length})
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === 'ENOENT' ? 404 : 500)
    res.end()
  }
})
server.listen(port, '127.0.0.1', () => console.log('TracePin  http://127.0.0.1:' + server.address().port))
