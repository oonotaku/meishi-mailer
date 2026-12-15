import { supabase } from './supabase'

// 画像（base64 の JPEG）を自分のフォルダ `{user.id}/` にアップロードし、保存用のURLを返す。失敗時は null。
// cards / encounters は非公開バケットなので、表示には API が返す署名URLを使うこと
export async function uploadImage(bucket, base64) {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('no session')
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    const path = `${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, new Blob([bytes], { type: 'image/jpeg' }), { contentType: 'image/jpeg', upsert: false })
    if (error) throw error
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
  } catch (e) {
    console.error(`[upload ${bucket}]`, e)
    return null
  }
}
