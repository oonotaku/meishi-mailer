import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { toOwnStorageUrl, signOwnedUrls, pickSignedUrls } from '../../../lib/storagePaths'
import { CARD_FIELDS, cardFromContact } from '../../../lib/contactFields'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const { data: { user }, error: authErr } = await supabaseAdmin.auth.getUser(token)
  if (authErr || !user) return res.status(401).json({ error: 'Unauthorized' })

  const { contact_id, card, image_url } = req.body
  if (!contact_id || !card) return res.status(400).json({ error: 'contact_id and card required' })
  const ownImageUrl = image_url ? toOwnStorageUrl(image_url, 'cards', user.id) : null
  if (image_url && !ownImageUrl) return res.status(400).json({ error: '画像のURLが不正です' })

  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('contacts')
    .select(`owner_id, cards, card_image_urls, ${CARD_FIELDS.join(', ')}`)
    .eq('id', contact_id)
    .single()

  if (fetchErr || !existing) return res.status(404).json({ error: 'Not found' })
  if (existing.owner_id !== user.id) return res.status(403).json({ error: 'Forbidden' })

  // cards が空のまま追記すると、新しい名刺が主カード（cards[0]）になり元の情報が隠れるため、先に1枚目を作る
  const currentCards = existing.cards?.length ? existing.cards : [cardFromContact(existing)]
  const updatedCards = [...currentCards, card]
  const updatedImageUrls = ownImageUrl
    ? [...(existing.card_image_urls || []), ownImageUrl]
    : (existing.card_image_urls || [])

  const { error } = await supabaseAdmin
    .from('contacts')
    .update({ cards: updatedCards, card_image_urls: updatedImageUrls })
    .eq('id', contact_id)

  if (error) return res.status(500).json({ error: error.message })
  const signed = await signOwnedUrls(updatedImageUrls, 'cards', user.id)
  res.json({
    ok: true,
    cards: updatedCards,
    card_image_urls: updatedImageUrls,
    card_signed_urls: pickSignedUrls(updatedImageUrls, 'cards', signed),
  })
}
