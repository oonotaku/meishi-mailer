// Gmail OAuth の state を「連携を開始したブラウザ」に紐付けるための cookie。
// state をDBに保存するだけでは、攻撃者が自分用に発行した認可URLを被害者に踏ませる攻撃を防げない。
const COOKIE_NAME = 'gmail_oauth_state'

export const STATE_TTL_SECONDS = 10 * 60

function serialize(value, maxAge) {
  // Google からのトップレベル遷移（GET）で送信される必要があるため SameSite は Lax
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${COOKIE_NAME}=${value}; Path=/api/auth/gmail; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export function setStateCookie(res, state) {
  res.setHeader('Set-Cookie', serialize(state, STATE_TTL_SECONDS))
}

export function clearStateCookie(res) {
  res.setHeader('Set-Cookie', serialize('', 0))
}

export function readStateCookie(req) {
  return req.cookies?.[COOKIE_NAME] || null
}
