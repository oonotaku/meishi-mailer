import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { signOwnedUrls, pickSignedUrls } from '../../../lib/storagePaths'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: 'Unauthorized' })

  const { contact_id } = req.query
  if (!contact_id) return res.status(400).json({ error: 'contact_id required' })

  const { data: contact } = await supabaseAdmin
    .from('contacts')
    .select('owner_id')
    .eq('id', contact_id)
    .single()

  if (!contact) return res.status(404).json({ error: 'Not found' })
  if (contact.owner_id !== user.id) return res.status(403).json({ error: 'Forbidden' })

  const { data, error } = await supabaseAdmin
    .from('encounters')
    .select('*')
    .eq('contact_id', contact_id)
    .order('met_at', { ascending: false, nullsFirst: false })

  if (error) return res.status(500).json({ error: error.message })

  // encounters は非公開バケットなので、写真は署名URLで返す
  const encounters = data || []
  const signed = await signOwnedUrls(encounters.flatMap(e => e.photo_urls || []), 'encounters', user.id)
  res.json({
    data: encounters.map(e => ({ ...e, photo_signed_urls: pickSignedUrls(e.photo_urls, 'encounters', signed) })),
  })
}
