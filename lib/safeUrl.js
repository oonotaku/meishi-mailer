// ユーザー入力由来の URL を href / window.open に渡す前に必ず通す（React 18 は javascript: URL を止めない）

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:'])
// URL パーサーはタブ・改行を読み飛ばすため（"java\nscript:" 等）、制御文字を含む値は受け付けない
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const HOST_PORT = /^[a-z0-9-]+(\.[a-z0-9-]+)+:\d{1,5}(?=[/?#]|$)/i

const hasScheme = s => SCHEME.test(s) && !HOST_PORT.test(s)

// 安全なら URL 文字列（スキーマなしの "example.com" には https:// を補う）、それ以外は null
export function safeUrl(value) {
  if (typeof value !== 'string') return null
  const s = value.trim()
  if (!s || CONTROL_CHARS.test(s)) return null
  try {
    if (hasScheme(s)) {
      return ALLOWED_PROTOCOLS.has(new URL(s).protocol) ? s : null
    }
    const url = s.startsWith('//') ? `https:${s}` : `https://${s}`
    const { hostname, username } = new URL(url)
    return hostname.includes('.') && !username ? url : null
  } catch {
    return null
  }
}

// 保存時チェック用。URL ではない単なる ID（LINE ID など）は許可し、危険なスキーマ・制御文字だけを弾く
export function isUnsafeUrl(value) {
  if (value === null || value === undefined || value === '') return false
  if (typeof value !== 'string') return true
  const s = value.trim()
  return CONTROL_CHARS.test(s) || (hasScheme(s) && safeUrl(s) === null)
}
