// コンタクト編集（ContactEditSheet / /api/contacts/update）で共用するフィールド定義と検証

// contacts.cards[] の編集対象フィールド（contacts のトップレベルカラムと同名）
export const CARD_FIELDS = ['name', 'company', 'department', 'title', 'email', 'phone', 'website']
// contacts.extra (jsonb) のキー
export const EXTRA_FIELDS = ['mobile', 'address', 'referrer', 'birthday']

// cards が空のコンタクト（QRで追加した場合など）用に、トップレベルの値から1枚目のカードを作る
export function cardFromContact(contact) {
  return Object.fromEntries(CARD_FIELDS.map(k => [k, contact[k] ?? null]))
}

export const PERSONAL_MEMO_MAX = 2000
export const FIELD_MAX = 300

export function isValidEmail(s) {
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s)
}

// ilike に渡す値のワイルドカードを無効化する（完全一致・大文字小文字無視の検索用）
export function escapeLike(s) {
  return String(s).replace(/[\\%_]/g, '\\$&')
}

// YYYY-MM-DD かつ実在する日付
export function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !isNaN(d) && d.toISOString().slice(0, 10) === s
}

// 自分用情報（人物メモ・追加情報）は本人にだけ返す。チーム共有相手向けに取り除く
export function stripPersonalInfo({ personal_memo, extra, ...rest }) {
  return rest
}
