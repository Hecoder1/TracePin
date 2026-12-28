import { handleAI } from '../server/ai.mjs'

export default function analyze(req, res) {
  return handleAI(req, res, { vercel: true })
}
