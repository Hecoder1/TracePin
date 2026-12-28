import { analyzeRequest } from './ai.mjs'

// Keep the local Vite and Node servers on the same Fetch API handler as Pages.
export async function handleAI(req, res) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  res.once('close', cancel)
  try {
    const protocol = req.socket.encrypted ? 'https:' : 'http:'
    const url = protocol + '//' + req.headers.host + req.url
    const headers = new Headers()
    for (const name of ['origin', 'sec-fetch-site', 'authorization', 'content-type', 'content-length']) {
      if (req.headers[name] !== undefined) headers.set(name, req.headers[name])
    }
    const request = new Request(url, {
      method: req.method,
      headers,
      signal: controller.signal,
      body: req.method === 'POST' ? req.iterator({ destroyOnReturn: false }) : undefined,
      duplex: 'half',
    })
    const response = await analyzeRequest(request)
    if (res.destroyed) return
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(await response.text())
  } finally {
    res.off('close', cancel)
  }
}
