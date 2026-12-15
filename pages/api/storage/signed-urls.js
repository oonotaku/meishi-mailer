import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { canSignPath, extractStoragePath } from '../../../lib/storagePaths'

const MAX_PATHS = 200

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '認証が必要です' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: '認証が必要です' })

  const input = req.body?.paths
  if (!Array.isArray(input) || input.length === 0) {
    return res.json({ signedUrls: [] })
  }
  if (input.length > MAX_PATHS) return res.status(400).json({ error: `paths は最大${MAX_PATHS}件までです` })

  const requested = [...new Set(input.map(p => extractStoragePath(p, 'cards')).filter(Boolean))]

  // 旧形式（バケット直下）のパスは、自分の contacts に載っているものだけ許可する
  let ownedPaths = new Set()
  if (requested.some(p => !p.includes('/'))) {
    const { data: contacts, error: contactsError } = await supabaseAdmin
      .from('contacts')
      .select('card_image_urls')
      .eq('owner_id', user.id)
    if (contactsError) return res.status(500).json({ error: contactsError.message })
    ownedPaths = new Set(contacts.flatMap(c => c.card_image_urls || []).map(u => extractStoragePath(u, 'cards')))
  }

  const paths = requested.filter(p => canSignPath(p, user.id, ownedPaths))
  if (paths.length === 0) return res.json({ signedUrls: [] })

  const { data, error } = await supabaseAdmin.storage
    .from('cards')
    .createSignedUrls(paths, 3600)

  if (error) return res.status(500).json({ error: error.message })

  res.json({
    signedUrls: (data || []).map(item => ({
      path: item.path,
      signedUrl: item.signedUrl,
    })),
  })
}
