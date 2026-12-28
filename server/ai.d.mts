import type { IncomingMessage, ServerResponse } from 'node:http'

export function handleAI(req: IncomingMessage, res: ServerResponse, options?: { vercel?: boolean }): Promise<void>
