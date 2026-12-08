// タグ（contacts.tags）とイベント名（contacts.event_name）を統合した「ラベル」の共通ロジック。
// API（tag-history / export）とクライアント（contacts.js）で共用する。

// contact が持つラベル一覧（trim済み・重複なし）
export function contactLabels(c) {
  const set = new Set()
  for (const tg of (c.tags || [])) {
    const s = (tg || '').trim()
    if (s) set.add(s)
  }
  const ev = (c.event_name || '').trim()
  if (ev) set.add(ev)
  return [...set]
}

// [{ label, count, last_used }] を last_used 降順で返す
export function buildTagHistory(contacts) {
  const map = new Map()
  for (const c of (contacts || [])) {
    for (const label of contactLabels(c)) {
      const cur = map.get(label)
      if (!cur) {
        map.set(label, { label, count: 1, last_used: c.created_at || null })
      } else {
        cur.count++
        if (c.created_at && (!cur.last_used || c.created_at > cur.last_used)) cur.last_used = c.created_at
      }
    }
  }
  return [...map.values()].sort((a, b) => {
    const ta = a.last_used ? new Date(a.last_used).getTime() : 0
    const tb = b.last_used ? new Date(b.last_used).getTime() : 0
    return tb - ta || b.count - a.count
  })
}

// ISO日時 → JST の YYYY-MM-DD
export function toJstDate(iso) {
  if (!iso) return null
  const d = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000)
  return d.toISOString().slice(0, 10)
}

// 今日（JST）の YYYY-MM-DD から days 日ずらした日付
export function jstDateOffset(days = 0) {
  return toJstDate(new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString())
}

// YYYY-MM-DD の翌日
export function nextDate(ymd) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

// エクスポート絞り込み条件の判定。labels は OR、日付は登録日（created_at, JST）
export function matchesExportFilter(c, { labels, from, to, ids } = {}) {
  if (ids?.length && !ids.includes(c.id)) return false
  if (labels?.length) {
    const own = contactLabels(c)
    if (!own.some(l => labels.includes(l))) return false
  }
  if (from || to) {
    const d = toJstDate(c.created_at)
    if (!d) return false
    if (from && d < from) return false
    if (to && d > to) return false
  }
  return true
}

// 入力文字列の最後のカンマ以降（入力途中のトークン）
export function lastToken(value) {
  const parts = (value || '').split(/[,、]/)
  return parts[parts.length - 1].trim()
}

// 確定済みトークン（最後の入力途中トークンを除く）
export function committedTokens(value) {
  const parts = (value || '').split(/[,、]/)
  return parts.slice(0, -1).map(s => s.trim()).filter(Boolean)
}

// 入力途中トークンを label で置き換え、末尾に ", " を付ける
export function replaceLastToken(value, label) {
  const committed = committedTokens(value)
  if (!committed.includes(label)) committed.push(label)
  return committed.join(', ') + ', '
}
