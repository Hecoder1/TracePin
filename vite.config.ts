import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { handleAI } from './server/node.mjs'

function enableAPI(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, res, next) => {
    if (req.url?.startsWith('/api/')) {
      void handleAI(req, res).catch(next)
    } else next()
  })
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'tracepin-api',
      configureServer: enableAPI,
      configurePreviewServer: enableAPI,
    },
  ],
})
