import { analyzeRequest } from '../../server/ai.mjs'

export function onRequest({ request }) {
  return analyzeRequest(request)
}
