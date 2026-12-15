import crypto from 'crypto'
import { supabaseAdmin } from '../../../../lib/supabaseAdmin'
import { STATE_TTL_SECONDS, setStateCookie } from '../../../../lib/gmailOauthState'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: 'Unauthorized' })

  // 期限切れの state を掃除（失敗しても連携は続行する）
  const { error: cleanupError } = await supabaseAdmin
    .from('oauth_states')
    .delete()
    .eq('user_id', user.id)
    .lt('expires_at', new Date().toISOString())
  if (cleanupError) console.error('[gmail/connect] state cleanup:', cleanupError.message)

  const state = crypto.randomBytes(32).toString('hex')
  const { error: insertError } = await supabaseAdmin.from('oauth_states').insert({
    state,
    user_id: user.id,
    expires_at: new Date(Date.now() + STATE_TTL_SECONDS * 1000).toISOString(),
  })
  if (insertError) {
    console.error('[gmail/connect] state insert:', insertError.message)
    return res.status(500).json({ error: 'Failed to start Gmail connection' })
  }

  const redirectUri = `${process.env.NEXT_PUBLIC_BASE_URL}/api/auth/gmail/callback`

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: [
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/userinfo.email',
    ].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
  })

  setStateCookie(res, state)
  res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` })
}
