import { supabaseAdmin } from '../../../../lib/supabaseAdmin'
import { normalizeSiteUrl } from '../../../../lib/emailSignature'
import { clearStateCookie, readStateCookie } from '../../../../lib/gmailOauthState'

export default async function handler(req, res) {
  const { code, state, error, fwd } = req.query
  const siteUrl = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL)

  if (error || !code || !state) {
    return res.redirect(`${siteUrl}/auth/gmail-done?status=error`)
  }

  // 連携を開始したブラウザかどうかを cookie で確認する
  const cookieState = readStateCookie(req)
  if (!cookieState && !fwd) {
    // Google に登録した callback のドメイン（NEXT_PUBLIC_BASE_URL）がアプリのドメインと異なると cookie が届かないため、
    // 1回だけアプリ側ドメインの callback に転送する
    const params = new URLSearchParams({ code, state, fwd: '1' })
    return res.redirect(`${siteUrl}/api/auth/gmail/callback?${params}`)
  }
  clearStateCookie(res)
  if (cookieState !== state) {
    return res.redirect(`${siteUrl}/auth/gmail-done?status=error`)
  }

  // state は1回限り。取り出しと同時に削除する
  const { data: oauthState, error: stateError } = await supabaseAdmin
    .from('oauth_states')
    .delete()
    .eq('state', state)
    .select('user_id, expires_at')
    .maybeSingle()
  if (stateError || !oauthState || new Date(oauthState.expires_at) <= new Date()) {
    return res.redirect(`${siteUrl}/auth/gmail-done?status=error`)
  }

  const redirectUri = `${process.env.NEXT_PUBLIC_BASE_URL}/api/auth/gmail/callback`

  // authorization code → access_token / refresh_token
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })

  const tokenData = await tokenRes.json()

  if (!tokenData.refresh_token || !tokenData.access_token) {
    return res.redirect(`${siteUrl}/auth/gmail-done?status=error`)
  }

  // Gmailアドレスを取得
  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  })
  const userInfo = await userInfoRes.json()

  if (!userInfo.email) {
    return res.redirect(`${siteUrl}/auth/gmail-done?status=error`)
  }

  const { error: updateError } = await supabaseAdmin
    .from('profiles')
    .update({
      smtp_provider: 'gmail',
      gmail_refresh_token: tokenData.refresh_token,
      gmail_email: userInfo.email,
      sender_email: userInfo.email,
    })
    .eq('id', oauthState.user_id)

  if (updateError) {
    return res.redirect(`${siteUrl}/auth/gmail-done?status=error`)
  }

  res.redirect(`${siteUrl}/auth/gmail-done?status=connected&email=${encodeURIComponent(userInfo.email)}`)
}
