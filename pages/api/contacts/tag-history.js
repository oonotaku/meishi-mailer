import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { buildTagHistory } from '../../../lib/tagHistory'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '認証が必要です' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: '認証が必要です' })

  const { data: contacts, error } = await supabaseAdmin
    .from('contacts')
    .select('tags, event_name, created_at')
    .eq('owner_id', user.id)

  if (error) return res.status(500).json({ error: error.message })

  return res.status(200).json({ data: buildTagHistory(contacts) })
}
