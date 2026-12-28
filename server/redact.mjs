// Used for both the preview and the server. Arbitrary private data still needs a human review.
const secretName = /\b(?:[\w.-]{0,48}[-_.])?(?:password|passwd|pwd|secret|token|api[-_]?key|access[-_]?key(?:[-_]?id)?|client[-_]?secret|secret[-_]?key|(?:auth|access|id|refresh)[-_]?token|session(?:[-_]?id)?)\b|密码|密钥|令牌/
const separator = /["']?\s*[:=：]\s*/
const value = /"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|[^\s,;&]+/
const secretField = new RegExp('((?:' + secretName.source + ')' + separator.source + ')(' + value.source + ')', 'gi')

function mask(text) {
  return text
    .replace(/(\b[a-z][\w+.-]{0,24}:\/\/)[^\s/@]+@/gi, '$1***@')
    .replace(/(\b(?:authorization|cookie|set-cookie)\b["']?\s*[:=]\s*).*/gi, '$1***')
    .replace(/(\b(?:Bearer|Basic)\s+)[\w+./=-]+/gi, '$1***')
    .replace(secretField, (_, prefix, original) => {
      const quote = /^["']/.test(original) ? original[0] : ''
      return prefix + quote + '***' + quote
    })
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{16,}|AKIA[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g, '***')
    .replace(/\b[\w.+-]{1,64}@[\w.-]{1,253}\.[a-z]{2,}\b/gi, '***@***')
}

export function redactLines(lines) {
  let privateKey = false
  return lines.map(({ number, text }) => {
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) privateKey = true
    const hidden = privateKey || /^\s*[a-zA-Z0-9+/]{64,}={0,2}\s*$/.test(text)
    if (/-----END [A-Z ]*PRIVATE KEY-----/.test(text)) privateKey = false
    return { number, text: hidden ? '***' : mask(text) }
  })
}
