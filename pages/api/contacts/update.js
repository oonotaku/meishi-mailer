import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import {
  CARD_FIELDS, EXTRA_FIELDS, PERSONAL_MEMO_MAX, FIELD_MAX, isValidEmail, isValidDate, cardFromContact,
} from '../../../lib/contactFields'

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)

// 許可フィールドだけを取り出し、trim して空文字は null にする。文字列・null 以外や長すぎる値は例外
function pickFields(input, allowed) {
  const out = {}
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) continue
    const value = input[key]
    if (value !== null && typeof value !== 'string') throw new Error('invalid_field')
    const trimmed = (value || '').trim()
    if (trimmed.length > FIELD_MAX) throw new Error('too_long')
    out[key] = trimmed || null
  }
  return out
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const { data: { user }, error: authErr } = await supabaseAdmin.auth.getUser(token)
  if (authErr || !user) return res.status(401).json({ error: 'Unauthorized' })

  const { contact_id, card_index = 0, card_fields, personal_memo, extra } = req.body || {}
  if (!contact_id) return res.status(400).json({ error: 'contact_id required' })

  let cardPatch = {}
  let extraPatch = {}
  try {
    if (isObject(card_fields)) cardPatch = pickFields(card_fields, CARD_FIELDS)
    if (isObject(extra)) extraPatch = pickFields(extra, EXTRA_FIELDS)
  } catch (e) {
    return res.status(400).json({ error: e.message })
  }
  if (cardPatch.email && !isValidEmail(cardPatch.email)) return res.status(400).json({ error: 'invalid_email' })
  if (extraPatch.birthday && !isValidDate(extraPatch.birthday)) return res.status(400).json({ error: 'invalid_birthday' })
  if (personal_memo !== undefined && personal_memo !== null && typeof personal_memo !== 'string') {
    return res.status(400).json({ error: 'invalid_field' })
  }
  if (personal_memo && personal_memo.trim().length > PERSONAL_MEMO_MAX) return res.status(400).json({ error: 'too_long' })

  const { data: contact, error: fetchErr } = await supabaseAdmin
    .from('contacts')
    .select('*')
    .eq('id', contact_id)
    .single()

  if (fetchErr || !contact) return res.status(404).json({ error: 'Not found' })
  if (contact.owner_id !== user.id) return res.status(403).json({ error: 'Forbidden' })

  const updateFields = {}

  if (Object.keys(cardPatch).length > 0) {
    const cards = Array.isArray(contact.cards) ? [...contact.cards] : []
    // カード未登録のコンタクト（QRで追加した場合など）はトップレベルの値から1枚目を作る
    if (cards.length === 0) cards.push(cardFromContact(contact))
    if (!Number.isInteger(card_index) || card_index < 0 || card_index >= cards.length) {
      return res.status(400).json({ error: 'card_index out of range' })
    }
    const prevEmail = cards[card_index]?.email || (card_index === 0 ? contact.email : null) || null
    cards[card_index] = { ...cards[card_index], ...cardPatch }
    updateFields.cards = cards
    if (card_index === 0) Object.assign(updateFields, cardPatch)

    // メール変更時: 変更後のアドレスが Koryu ユーザーなら紐付ける（既存の紐付けは上書きしない）
    if (cardPatch.email && cardPatch.email !== prevEmail && !contact.koryu_user_id) {
      const { data: matches } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .ilike('email', cardPatch.email.replace(/[\\%_]/g, '\\$&'))
        .limit(1)
      const matchId = matches?.[0]?.id
      if (matchId && matchId !== user.id) updateFields.koryu_user_id = matchId
    }
  }

  if (personal_memo !== undefined) updateFields.personal_memo = personal_memo?.trim() || null

  if (Object.keys(extraPatch).length > 0) {
    const merged = { ...(contact.extra || {}), ...extraPatch }
    updateFields.extra = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== null))
  }

  if (Object.keys(updateFields).length === 0) return res.status(400).json({ error: 'nothing to update' })

  const { error: updateErr } = await supabaseAdmin
    .from('contacts')
    .update(updateFields)
    .eq('id', contact_id)

  if (updateErr) return res.status(500).json({ error: updateErr.message })

  res.json({ success: true, updated: updateFields })
}
