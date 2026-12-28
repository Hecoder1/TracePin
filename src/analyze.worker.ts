import { analyzeLog } from './analysis'

self.onmessage = (event: MessageEvent<string>) => {
  self.postMessage(analyzeLog(event.data))
}
