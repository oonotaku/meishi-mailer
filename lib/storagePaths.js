// 非公開バケット（cards / encounters）のパス判定。署名URLの発行と、クライアントから受け取った画像URLの保存で使う。
// パスは `{ownerId}/{ファイル名}`。2026-12 より前の画像はバケット直下（旧形式）にある。
import { supabaseAdmin } from './supabaseAdmin'

const SIGNED_URL_TTL = 3600

// 公開URL・署名URL・パスのいずれからもバケット内のパスを取り出す。不正な形なら null
export function extractStoragePath(value, bucket) {
  if (typeof value !== 'string' || !value) return null
  let path = value
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('/')) {
    const match = value.match(new RegExp(`/object/(?:public|sign)/${bucket}/([^?#]+)`))
    if (!match) return null
    try {
      path = decodeURIComponent(match[1])
    } catch {
      return null
    }
  }
  // `{自分のID}/../{他人のID}/x.jpg` のような迂回を防ぐ
  if (/[\\?#%\u0000-\u001f]/.test(path)) return null
  if (path.split('/').some(seg => seg === '' || seg === '.' || seg === '..')) return null
  return path
}

export function isOwnPath(path, ownerId) {
  return !!path && !!ownerId && path.startsWith(`${ownerId}/`)
}

// ownerId のデータとして署名してよいパスか。
// 旧形式のパスには所有者の情報がないので、所有者のレコードに載っているもの（ownedPaths）だけを許可する
export function canSignPath(path, ownerId, ownedPaths) {
  if (!path) return false
  if (isOwnPath(path, ownerId)) return true
  return !path.includes('/') && ownedPaths.has(path)
}

// 受け取った画像URL（またはパス）が自分のフォルダのものなら、保存用の正規化したURLを返す。違えば null
export function toOwnStorageUrl(value, bucket, ownerId) {
  const path = extractStoragePath(value, bucket)
  if (!isOwnPath(path, ownerId)) return null
  return supabaseAdmin.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

// 配列版。1つでも自分のものでなければ null
export function toOwnStorageUrls(values, bucket, ownerId) {
  if (!Array.isArray(values)) return null
  const urls = values.map(v => toOwnStorageUrl(v, bucket, ownerId))
  return urls.includes(null) ? null : urls
}

// 所有者のレコードに保存されている画像URLの一覧から、{ パス → 署名URL } を作る
export async function signOwnedUrls(storedUrls, bucket, ownerId) {
  const ownedPaths = new Set((storedUrls || []).map(u => extractStoragePath(u, bucket)).filter(Boolean))
  const paths = [...ownedPaths].filter(p => canSignPath(p, ownerId, ownedPaths))
  const signed = new Map()
  if (paths.length === 0) return signed
  const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUrls(paths, SIGNED_URL_TTL)
  if (error) console.error(`[storage] sign ${bucket}:`, error.message)
  for (const item of data || []) {
    if (item.signedUrl) signed.set(item.path, item.signedUrl)
  }
  return signed
}

// signOwnedUrls の結果を使い、保存済みURLの配列を署名URLの配列にする（署名できないものは除く）
export function pickSignedUrls(storedUrls, bucket, signed) {
  return (storedUrls || []).map(u => signed.get(extractStoragePath(u, bucket))).filter(Boolean)
}
