import { supabaseAdmin } from '../../../lib/supabaseAdmin'
import { matchesExportFilter, nextDate, jstDateOffset } from '../../../lib/tagHistory'
import ExcelJS from 'exceljs'

const YMD = /^\d{4}-\d{2}-\d{2}$/

function buildFileName({ labels, from, to }) {
  let part = 'contacts'
  if (labels?.length) part = labels.join('_')
  else if (from || to) part = from && to && from === to ? from : `${from || ''}-${to || ''}`
  const name = `koryu_${part}_${jstDateOffset(0)}`.replace(/[\\/:*?"<>|\s,、]+/g, '_').slice(0, 120)
  return `${name}.xlsx`
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end()

  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: '認証が必要です' })

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !user) return res.status(401).json({ error: '認証が必要です' })

  const body = req.method === 'POST' ? (req.body || {}) : {}
  const labels = Array.isArray(body.labels) ? body.labels.map(l => String(l).trim()).filter(Boolean) : []
  const ids = Array.isArray(body.ids) ? body.ids.filter(Boolean) : []
  const from = YMD.test(body.from || '') ? body.from : null
  const to = YMD.test(body.to || '') ? body.to : null

  // 登録日（created_at）は JST 基準で判定
  let q = supabaseAdmin
    .from('contacts')
    .select('id, name, company, department, title, email, phone, website, event_name, met_at, location, temperature, memo, personal_memo, extra, tags, created_at')
    .eq('owner_id', user.id)
  if (from) q = q.gte('created_at', `${from}T00:00:00+09:00`)
  if (to) q = q.lt('created_at', `${nextDate(to)}T00:00:00+09:00`)
  if (ids.length) q = q.in('id', ids)

  const { data, error } = await q.order('created_at', { ascending: false })

  if (error) return res.status(500).json({ error: error.message })

  // ラベル（tags / event_name）は日本語・カンマのエスケープを避けるためJS側で絞り込む
  const contacts = labels.length ? (data || []).filter(c => matchesExportFilter(c, { labels })) : (data || [])

  if (req.method === 'POST' && contacts.length === 0) return res.status(400).json({ error: 'no_rows' })

  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('つながり一覧')
  sheet.columns = [
    { header: '氏名', key: 'name', width: 16 },
    { header: '会社', key: 'company', width: 22 },
    { header: '部署', key: 'department', width: 16 },
    { header: '役職', key: 'title', width: 16 },
    { header: 'メール', key: 'email', width: 28 },
    { header: '電話', key: 'phone', width: 16 },
    { header: 'ウェブサイト', key: 'website', width: 24 },
    { header: 'イベント名', key: 'event_name', width: 18 },
    { header: '出会った日', key: 'met_at', width: 14 },
    { header: '場所/日付メモ', key: 'location', width: 16 },
    { header: '温度感', key: 'temperature', width: 10 },
    { header: 'メモ', key: 'memo', width: 34 },
    { header: '人物メモ', key: 'personal_memo', width: 34 },
    { header: '携帯電話', key: 'mobile', width: 16 },
    { header: '住所', key: 'address', width: 30 },
    { header: '紹介者', key: 'referrer', width: 16 },
    { header: '誕生日', key: 'birthday', width: 12 },
    { header: 'タグ', key: 'tags_str', width: 22 },
    { header: '登録日時', key: 'created_at', width: 18 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.getRow(1).alignment = { vertical: 'middle' }

  for (const { id, extra, ...c } of contacts) {
    sheet.addRow({
      ...c,
      mobile: extra?.mobile,
      address: extra?.address,
      referrer: extra?.referrer,
      birthday: extra?.birthday,
      tags_str: (c.tags || []).join(', '),
    })
  }

  const fileName = buildFileName({ labels, from, to })
  const asciiName = /^[\x20-\x7e]+$/.test(fileName) ? fileName : `koryu_contacts_${jstDateOffset(0)}.xlsx`

  const buffer = await workbook.xlsx.writeBuffer()
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`)
  res.send(Buffer.from(buffer))
}
