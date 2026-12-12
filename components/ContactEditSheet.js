import { useState, useRef, useEffect } from 'react'
import { useTranslation } from 'next-i18next/pages'
import { supabase } from '../lib/supabase'
import { CARD_FIELDS, EXTRA_FIELDS, PERSONAL_MEMO_MAX, FIELD_MAX, isValidEmail } from '../lib/contactFields'

const INPUT_PROPS = {
  email:   { type: 'email', inputMode: 'email', autoCapitalize: 'none', autoCorrect: 'off' },
  phone:   { type: 'tel' },
  mobile:  { type: 'tel' },
  website: { type: 'text', inputMode: 'url', autoCapitalize: 'none', autoCorrect: 'off' },
  birthday: { type: 'date' },
}

// 変更されたキーだけを返す（未変更の値を送って他のデータを上書きしないため）
function changedFields(keys, before, after) {
  return Object.fromEntries(keys.filter(k => after[k] !== before[k]).map(k => [k, after[k]]))
}

// コンタクト編集シート。開いている間だけマウントする（初期値はマウント時点のもの）
// cardValues: 表示中カードの値 / readOnlyCard: Koryuユーザーのため名刺項目を編集不可にする
export default function ContactEditSheet({ contact, cardIndex, cardValues, multiCard, readOnlyCard, onClose, onSaved }) {
  const { t } = useTranslation('common')
  const [initial] = useState(() => ({
    card: Object.fromEntries(CARD_FIELDS.map(k => [k, cardValues[k] || ''])),
    memo: contact.personal_memo || '',
    extra: Object.fromEntries(EXTRA_FIELDS.map(k => [k, contact.extra?.[k] || ''])),
  }))
  const [card, setCard] = useState(initial.card)
  const [memo, setMemo] = useState(initial.memo)
  const [extra, setExtra] = useState(initial.extra)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const memoRef = useRef(null)

  useEffect(() => {
    const el = memoRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [memo])

  const cardPatch = readOnlyCard ? {} : changedFields(CARD_FIELDS, initial.card, card)
  const extraPatch = changedFields(EXTRA_FIELDS, initial.extra, extra)
  const memoChanged = memo !== initial.memo
  const dirty = memoChanged || Object.keys(cardPatch).length > 0 || Object.keys(extraPatch).length > 0

  async function handleSave() {
    if (cardPatch.email?.trim() && !isValidEmail(cardPatch.email.trim())) {
      setError(t('contact.edit_invalid_email'))
      return
    }
    setSaving(true)
    setError('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const r = await fetch('/api/contacts/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({
          contact_id: contact.id,
          card_index: cardIndex,
          ...(Object.keys(cardPatch).length > 0 && { card_fields: cardPatch }),
          ...(memoChanged && { personal_memo: memo }),
          ...(Object.keys(extraPatch).length > 0 && { extra: extraPatch }),
        }),
      })
      const json = await r.json()
      if (!r.ok) {
        const known = { invalid_email: 'contact.edit_invalid_email', invalid_birthday: 'contact.edit_invalid_birthday', too_long: 'contact.edit_too_long' }
        setError(t(known[json.error] || 'contact.edit_failed'))
        setSaving(false)
        return
      }
      onSaved(json.updated)
    } catch (e) {
      console.error('[contact edit]', e)
      setError(t('contact.edit_failed'))
      setSaving(false)
    }
  }

  const renderField = (key, value, onChange, readOnly) => (
    <div key={key}>
      <label className="field-label" htmlFor={`edit-${key}`}>{t(`contact.field_${key}`)}</label>
      <input
        id={`edit-${key}`}
        type="text"
        className="text-input"
        autoComplete="off"
        maxLength={key === 'birthday' ? undefined : FIELD_MAX}
        {...INPUT_PROPS[key]}
        value={value}
        readOnly={readOnly}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  )

  return (
    // 入力途中の内容を誤タップで失わないよう、変更があるときは背景タップで閉じない
    <div className="edit-overlay" onClick={() => !saving && !dirty && onClose()}>
      <div className="edit-sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="sheet-title">{t('contact.edit_title')}</div>
        {multiCard && (
          <div className="target">
            {t('contact.edit_target', { company: cardValues.company || `Card ${cardIndex + 1}`, interpolation: { escapeValue: false } })}
          </div>
        )}

        <div className="group">{t('contact.edit_card_section')}</div>
        {readOnlyCard && <div className="note">{t('contact.edit_koryu_note')}</div>}
        {CARD_FIELDS.map(k => renderField(
          k, readOnlyCard ? (cardValues[k] || '') : card[k], v => setCard(c => ({ ...c, [k]: v })), readOnlyCard
        ))}

        <div className="group">{t('contact.personal_section')}</div>
        <div>
          <label className="field-label" htmlFor="edit-memo">{t('contact.field_personal_memo')}</label>
          <textarea
            id="edit-memo"
            ref={memoRef}
            className="textarea"
            rows={3}
            maxLength={PERSONAL_MEMO_MAX}
            placeholder={t('contact.personal_memo_placeholder')}
            value={memo}
            onChange={e => setMemo(e.target.value)}
          />
          <div className="count">{memo.length} / {PERSONAL_MEMO_MAX}</div>
        </div>
        {EXTRA_FIELDS.map(k => renderField(k, extra[k], v => setExtra(x => ({ ...x, [k]: v })), false))}

        <div className="actions">
          {error && <div className="error-box" role="alert">{error}</div>}
          <button type="button" className="save-btn" disabled={saving || !dirty} onClick={handleSave}>
            {saving ? t('contact.saving') : t('contact.save')}
          </button>
          <button type="button" className="cancel-btn" disabled={saving} onClick={onClose}>
            {t('contact.cancel')}
          </button>
        </div>
      </div>
      {/* renderField が返す要素にも効かせるため global にし、.edit-sheet 配下に限定する */}
      <style jsx global>{`
        .edit-overlay {
          position: fixed; inset: 0; z-index: 300;
          background: rgba(0,0,0,.7);
          display: flex; align-items: flex-end; justify-content: center;
        }
        .edit-sheet {
          position: relative; width: 100%; max-width: 430px;
          max-height: 82vh; max-height: 88dvh;
          overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
          background: #12121a; border-top: 1px solid #2a2a3a; border-radius: 16px 16px 0 0;
          padding: 20px 20px 0;
          display: flex; flex-direction: column; gap: 8px;
          font-family: 'Noto Sans JP', sans-serif;
        }
        .edit-sheet > * { flex-shrink: 0; }
        .edit-sheet .sheet-title {
          font-size: 13px; font-family: 'DM Mono', monospace;
          color: #5a5650; letter-spacing: .06em; margin-bottom: 4px;
        }
        .edit-sheet .target { font-size: 14px; font-weight: 700; color: #f0ede8; }
        .edit-sheet .group {
          font-size: 13px; font-weight: 700; color: #7b9e87;
          border-top: 1px solid #1e1e2a; margin-top: 8px; padding-top: 12px;
        }
        .edit-sheet .note {
          background: #0d1f15; border: 1px solid #1a3525; border-radius: 8px;
          padding: 10px 12px; font-size: 12px; line-height: 1.6; color: #a8c4b2;
        }
        .edit-sheet .field-label {
          display: block; font-size: 11px; color: #8a8680; letter-spacing: .06em;
          margin-bottom: 5px; font-family: 'DM Mono', monospace;
        }
        /* iOS Safari のフォーカス時ズームを防ぐため 16px */
        .edit-sheet .text-input, .edit-sheet .textarea {
          display: block; width: 100%; min-width: 0; box-sizing: border-box;
          padding: 10px 12px; background: #0d0d14; border: 1px solid #2a2a3a; border-radius: 8px;
          color: #f0ede8; font-size: 16px; font-family: 'Noto Sans JP', sans-serif; outline: none;
        }
        .edit-sheet .text-input:focus, .edit-sheet .textarea:focus { border-color: #7b9e87; }
        .edit-sheet .text-input:read-only { color: #8a8680; border-color: #1e1e2a; background: transparent; }
        .edit-sheet .text-input[type="date"] { -webkit-appearance: none; appearance: none; min-height: 46px; color-scheme: dark; }
        .edit-sheet .textarea { line-height: 1.7; resize: none; overflow: hidden; }
        .edit-sheet .count { font-size: 11px; color: #5a5650; text-align: right; margin-top: 2px; }
        .edit-sheet .actions {
          position: sticky; bottom: 0; z-index: 5;
          margin: 8px -20px 0; padding: 12px 20px calc(16px + env(safe-area-inset-bottom));
          background: #12121a; border-top: 1px solid #2a2a3a;
          display: flex; flex-direction: column; gap: 8px;
        }
        .edit-sheet .save-btn, .edit-sheet .cancel-btn {
          width: 100%; border-radius: 12px; font-family: 'Noto Sans JP', sans-serif; cursor: pointer;
        }
        .edit-sheet .save-btn { padding: 14px; background: #7b9e87; color: #0a0a0f; border: none; font-size: 15px; font-weight: 700; }
        .edit-sheet .save-btn:disabled { opacity: .6; cursor: not-allowed; }
        .edit-sheet .cancel-btn { padding: 12px; background: transparent; color: #8a8680; border: 1px solid #2a2a3a; font-size: 14px; }
        .edit-sheet .error-box {
          background: #1a0a0a; border: 1px solid #2a1010; border-radius: 8px;
          padding: 10px 12px; font-size: 13px; color: #c08080;
        }
      `}</style>
    </div>
  )
}
