import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { signOwnedUrls, pickSignedUrls } from '../../../lib/storagePaths'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '認証が必要です' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: '認証が必要です' })

  const { data: rawContacts, error } = await supabaseAdmin
    .from('contacts')
    .select('*, encounters(count)')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false })

  if (error) return res.status(500).json({ error: error.message })

  const contacts = rawContacts || []

  // Generate signed URLs for all card images in one batch call
  const signed = await signOwnedUrls(contacts.flatMap(c => c.card_image_urls || []), 'cards', user.id)

  const result = contacts.map(c => ({
    ...c,
    encounter_count: c.encounters?.[0]?.count ?? 0,
    card_signed_urls: pickSignedUrls(c.card_image_urls, 'cards', signed),
  }))

  res.json({ data: result })
}
