import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { SNS_CONFIG } from '../../../lib/snsConfig'
import { isUnsafeUrl } from '../../../lib/safeUrl'

const SNS_KEYS = [
  'sns_line', 'sns_whatsapp', 'sns_x', 'sns_instagram', 'sns_facebook',
  'sns_linkedin', 'sns_tiktok', 'sns_youtube', 'sns_threads', 'sns_telegram',
  'sns_wechat', 'sns_discord', 'sns_github', 'sns_bluesky', 'sns_pinterest',
  'sns_sansan', 'sns_eight', 'sns_mybridge', 'sns_vercel', 'sns_wantedly', 'sns_note',
]

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '認証が必要です' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: '認証が必要です' })

  const updates = {}
  for (const key of SNS_KEYS) {
    const val = req.body[key]
    if (isUnsafeUrl(val)) {
      const label = SNS_CONFIG.find(s => s.key === key)?.label || key
      return res.status(400).json({ error: `${label}のURLが正しくありません` })
    }
    updates[key] = (val && val.trim()) ? val.trim() : null
  }

  const { error } = await supabaseAdmin
    .from('profiles')
    .update(updates)
    .eq('id', user.id)

  if (error) return res.status(500).json({ error: error.message })

  res.json({ ok: true })
}
