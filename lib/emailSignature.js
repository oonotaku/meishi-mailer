// メール署名の共通ロジック。
// サーバー（pages/api/send.js）とクライアント（contacts/[id].js の全画面プレビュー）で同じ内容を出すために共用する。

export function buildProfileUrl(userId, siteUrl = process.env.NEXT_PUBLIC_SITE_URL) {
  return `${siteUrl || ''}/p/${userId}`
}

// profile: { name }, primaryAffil: profile_affiliations の order_index 先頭1件
export function getSignatureParts({ name, primaryAffil, userId, siteUrl }) {
  return {
    name: name || '',
    company: primaryAffil?.company_name || '',
    title: primaryAffil?.title || '',
    profileUrl: buildProfileUrl(userId, siteUrl),
  }
}
