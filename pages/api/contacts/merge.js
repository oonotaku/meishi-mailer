import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { cardFromContact } from '../../../lib/contactFields'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const { data: { user }, error: authErr } = await supabaseAdmin.auth.getUser(token)
  if (authErr || !user) return res.status(401).json({ error: 'Invalid token' })

  const { keep_id, merge_id } = req.body
  if (!keep_id || !merge_id) return res.status(400).json({ error: 'keep_id and merge_id required' })
  if (keep_id === merge_id) return res.status(400).json({ error: 'keep_id and merge_id must be different' })

  const [{ data: keepContact, error: keepErr }, { data: mergeContact, error: mergeErr }] = await Promise.all([
    supabaseAdmin.from('contacts').select('*').eq('id', keep_id).single(),
    supabaseAdmin.from('contacts').select('*').eq('id', merge_id).single(),
  ])

  if (keepErr || !keepContact) return res.status(404).json({ error: 'keep contact not found' })
  if (mergeErr || !mergeContact) return res.status(404).json({ error: 'merge contact not found' })
  if (keepContact.owner_id !== user.id || mergeContact.owner_id !== user.id) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const mergedCards = [
    // 残す側に名刺がない場合も、cards[0] がトップレベルの値と一致するよう先頭に補う
    ...(keepContact.cards?.length ? keepContact.cards : [cardFromContact(keepContact)]),
    ...(Array.isArray(mergeContact.cards) ? mergeContact.cards : []),
  ]
  const mergedImageUrls = [
    ...(Array.isArray(keepContact.card_image_urls) ? keepContact.card_image_urls : []),
    ...(Array.isArray(mergeContact.card_image_urls) ? mergeContact.card_image_urls : []),
  ]
  const mergedExtractedSns = Object.assign({}, mergeContact.extracted_sns || {}, keepContact.extracted_sns || {})
  const mergedConnectedSns = Object.assign({}, mergeContact.connected_sns || {}, keepContact.connected_sns || {})

  // Reassign encounters before deleting merge contact (CASCADE DELETE guard)
  const { error: encErr } = await supabaseAdmin
    .from('encounters')
    .update({ contact_id: keep_id })
    .eq('contact_id', merge_id)
  if (encErr) return res.status(500).json({ error: encErr.message })

  const fill = (keepVal, mergeVal) =>
    (keepVal === null || keepVal === undefined || keepVal === '') ? (mergeVal ?? keepVal) : keepVal

  // 人物メモは手書きの情報なので、両方にある場合は捨てずに連結する
  const mergedPersonalMemo = [...new Set([keepContact.personal_memo, mergeContact.personal_memo].filter(Boolean))].join('\n\n') || null

  const keep = keepContact
  const merge = mergeContact

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('contacts')
    .update({
      cards: mergedCards,
      card_image_urls: mergedImageUrls,
      extracted_sns: mergedExtractedSns,
      connected_sns: mergedConnectedSns,
      name:           fill(keep.name,           merge.name),
      company:        fill(keep.company,        merge.company),
      department:     fill(keep.department,     merge.department),
      title:          fill(keep.title,          merge.title),
      email:          fill(keep.email,          merge.email),
      phone:          fill(keep.phone,          merge.phone),
      website:        fill(keep.website,        merge.website),
      memo:           fill(keep.memo,           merge.memo),
      personal_memo:  mergedPersonalMemo,
      extra:          { ...(merge.extra || {}), ...(keep.extra || {}) },
      temperature:    fill(keep.temperature,    merge.temperature),
      koryu_user_id:  fill(keep.koryu_user_id,  merge.koryu_user_id),
    })
    .eq('id', keep_id)
    .select()
    .single()
  if (updateErr) return res.status(500).json({ error: updateErr.message })

  const { error: deleteErr } = await supabaseAdmin
    .from('contacts')
    .delete()
    .eq('id', merge_id)
  if (deleteErr) return res.status(500).json({ error: deleteErr.message })

  res.json({ success: true, contact: updated })
}
