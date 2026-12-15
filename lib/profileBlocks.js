import { safeUrl, isUnsafeUrl } from './safeUrl'

const BLOCK_TYPES = ['photo', 'text', 'link', 'sns', 'profile_card', 'affiliation', 'connect_bar']
const BLOCK_SIZES = ['XS', 'S', 'M', 'L', 'XL']
const URL_FIELDS = ['url', 'image_url', 'bg_image_url', 'logo_url', 'website']
const MAX_BLOCKS = 50
const MAX_CONTENT_BYTES = 10 * 1024

// /api/profile/blocks POST の入力検証。{ error } か { blocks }（保存してよい形に整えたもの）を返す
export function validateBlocks(input) {
  if (!Array.isArray(input)) return { error: 'blocks が必要です' }
  if (input.length > MAX_BLOCKS) return { error: `ブロックは最大${MAX_BLOCKS}件までです` }

  const blocks = []
  for (const [i, b] of input.entries()) {
    const label = `${i + 1}番目のブロック`
    if (!BLOCK_TYPES.includes(b?.type)) return { error: `${label}の種類が不正です` }
    const size = b.size || 'M'
    if (!BLOCK_SIZES.includes(size)) return { error: `${label}のサイズが不正です` }
    if (b.content && (typeof b.content !== 'object' || Array.isArray(b.content))) return { error: `${label}の内容が不正です` }

    const content = { ...(b.content || {}) }
    if (Buffer.byteLength(JSON.stringify(content)) > MAX_CONTENT_BYTES) return { error: `${label}の内容が大きすぎます` }

    for (const field of URL_FIELDS) {
      if (content[field] === undefined || content[field] === null || content[field] === '') continue
      const url = safeUrl(content[field])
      // 所属ブロックは所属設定から自動生成され、ブロック編集画面では直せない。
      // 過去に保存された「URLではない文字列」で保存全体が止まらないよう、危険でなければ空にする
      if (!url && !(b.type === 'affiliation' && !isUnsafeUrl(content[field]))) {
        return { error: `${label}のURLが正しくありません（http:// または https:// で始まるURLを入力してください）` }
      }
      content[field] = url
    }
    blocks.push({ type: b.type, size, content })
  }
  return { blocks }
}
