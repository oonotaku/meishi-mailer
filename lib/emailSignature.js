// メール署名・プロフィールURLの共通ロジック。
// サーバー（pages/api/send.js 等）とクライアント（contacts/[id].js の全画面プレビュー等）で同じ内容を出すために共用する。

const DEFAULT_SITE_URL = 'https://koryu.app'

// 環境変数に混入した前後の空白・改行と末尾スラッシュを除去する。空なら本番ドメインにフォールバック
export function normalizeSiteUrl(siteUrl) {
  return (siteUrl || '').trim().replace(/[\s/]+$/, '') || DEFAULT_SITE_URL
}

// カスタムusernameはProのみ有効。解約後に username が残っていてもUUIDのURLに戻す
// （/p/[userId] は username・UUID の両方を解決するため、共有済みの username URL も引き続き開ける）
export function buildProfileUrl({ userId, username, plan, siteUrl = process.env.NEXT_PUBLIC_SITE_URL }) {
  const handle = plan === 'pro' && username ? username : userId
  return `${normalizeSiteUrl(siteUrl)}/p/${handle}`
}

// 画面表示用（https:// を省く）
export function stripProtocol(url) {
  return url.replace(/^https?:\/\//, '')
}

// profile: { name, username, plan }, primaryAffil: profile_affiliations の order_index 先頭1件
export function getSignatureParts({ name, primaryAffil, userId, username, plan, siteUrl }) {
  return {
    name: name || '',
    company: primaryAffil?.company_name || '',
    title: primaryAffil?.title || '',
    profileUrl: buildProfileUrl({ userId, username, plan, siteUrl }),
  }
}
