import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { signOwnedUrls, pickSignedUrls } from '../../../lib/storagePaths'
import { stripPersonalInfo } from '../../../lib/contactFields'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '認証が必要です' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: '認証が必要です' })

  const { id } = req.query

  const { data: contact, error } = await supabaseAdmin
    .from('contacts')
    .select('*')
    .eq('id', id)
    .single()

  if (error || !contact) return res.status(404).json({ error: '見つかりません' })

  // Access check: owner or team member with visibility=team
  const { data: memberships } = await supabaseAdmin
    .from('user_organizations')
    .select('organization_id')
    .eq('user_id', user.id)
  const orgIds = (memberships || []).map(m => m.organization_id)

  const isOwner = contact.owner_id === user.id
  const isTeamMember = contact.visibility === 'team' && orgIds.includes(contact.organization_id)
  if (!isOwner && !isTeamMember) return res.status(403).json({ error: 'アクセス権限がありません' })

  // Generate signed URLs for card images（チームメンバーの閲覧時も、オーナーの画像として判定する）
  const signed = await signOwnedUrls(contact.card_image_urls, 'cards', contact.owner_id)

  res.json({
    data: {
      ...(isOwner ? contact : stripPersonalInfo(contact)),
      card_signed_urls: pickSignedUrls(contact.card_image_urls, 'cards', signed),
    },
  })
}
