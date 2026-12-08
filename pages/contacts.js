import { useEffect, useMemo, useRef, useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useTranslation } from 'next-i18next/pages'
import { serverSideTranslations } from 'next-i18next/pages/serverSideTranslations'
import { supabase } from '../lib/supabase'
import { useRequireAuth } from '../lib/useRequireAuth'
import { buildTagHistory, matchesExportFilter, committedTokens, replaceLastToken, jstDateOffset } from '../lib/tagHistory'
import TagSuggestions from '../components/TagSuggestions'

function ConnectionBadge({ contact }) {
  const { t } = useTranslation('common')
  const snsConnected = Object.keys(contact.connected_sns || {}).length > 0
  const encounterCount = contact.encounter_count || 0

  if (!snsConnected && encounterCount === 0) return null

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 4,
      fontSize: 12, color: 'rgba(255,255,255,0.55)', flexShrink: 0,
    }}>
      {snsConnected && <span style={{ fontSize: 13 }}>🔗</span>}
      {encounterCount > 1 && <span>{t('contacts.encounter_count', { count: encounterCount })}</span>}
    </div>
  )
}

export default function Contacts() {
  const { t, i18n } = useTranslation('common')
  const { user, profile, loading: authLoading } = useRequireAuth()
  const [contacts, setContacts] = useState([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null) // null = 検索未実行
  const [searching, setSearching] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [bulkTagValue, setBulkTagValue] = useState('')
  const [showBulkTagInput, setShowBulkTagInput] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [showExportSheet, setShowExportSheet] = useState(false)
  const [exportScope, setExportScope] = useState('all') // 'all' | 'selected' | 'filter'
  const [exportLabels, setExportLabels] = useState([])
  const [exportFrom, setExportFrom] = useState('')
  const [exportTo, setExportTo] = useState('')
  const debounceRef = useRef(null)
  const router = useRouter()

  useEffect(() => {
    if (!user) return
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return
      fetch('/api/contacts/list', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
        .then(r => r.json())
        .then(({ data }) => {
          setContacts(data || [])
          setLoading(false)
        })
    })
  }, [user])

  useEffect(() => {
    clearTimeout(debounceRef.current)
    const q = query.trim()
    if (!q) {
      setSearchResults(null)
      setSearching(false)
      return
    }
    setSearching(true)
    debounceRef.current = setTimeout(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      try {
        const r = await fetch(`/api/contacts/search?q=${encodeURIComponent(q)}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        const json = await r.json()
        setSearchResults(json.data || [])
      } catch {
        setSearchResults([])
      } finally {
        setSearching(false)
      }
    }, 300)
    return () => clearTimeout(debounceRef.current)
  }, [query])

  function switchLocale() {
    const next = i18n.language === 'ja' ? 'en' : 'ja'
    router.push(router.pathname, router.asPath, { locale: next })
  }

  const initials = (name) => {
    if (!name) return '?'
    return name.split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase() || '?'
  }

  const isSearchActive = query.trim() !== ''
  const displayContacts = searchResults !== null ? searchResults : contacts
  const tagHistory = useMemo(() => buildTagHistory(contacts), [contacts])

  const canExportSelected = selectMode && selectedIds.length > 0
  const exportFilter = exportScope === 'selected'
    ? { ids: selectedIds }
    : exportScope === 'filter'
      ? { labels: exportLabels, from: exportFrom || undefined, to: exportTo || undefined }
      : {}
  const exportCount = contacts.filter(c => matchesExportFilter(c, exportFilter)).length

  function toggleSelect(id) {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  function toggleSelectAll() {
    if (selectedIds.length > 0 && selectedIds.length === displayContacts.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(displayContacts.map(c => c.id))
    }
  }

  function exitSelectMode() {
    setSelectMode(false)
    setSelectedIds([])
    setShowBulkTagInput(false)
    setBulkTagValue('')
  }

  async function handleBulkAddTags() {
    const tags = bulkTagValue.split(/[,、]/).map(s => s.trim()).filter(Boolean)
    if (tags.length === 0 || selectedIds.length === 0) return
    const { data: { session } } = await supabase.auth.getSession()
    const r = await fetch('/api/contacts/bulk-add-tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ contact_ids: selectedIds, tags }),
    })
    if (r.ok) {
      setContacts(prev => prev.map(c =>
        selectedIds.includes(c.id)
          ? { ...c, tags: Array.from(new Set([...(c.tags || []), ...tags])) }
          : c
      ))
      exitSelectMode()
    } else {
      alert(i18n.language === 'en' ? 'Failed to add tags' : 'タグの追加に失敗しました')
    }
  }

  function openExportSheet() {
    setExportScope(canExportSelected ? 'selected' : 'all')
    setShowExportSheet(true)
  }

  function toggleExportLabel(label) {
    setExportLabels(prev => prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label])
  }

  function setQuickRange(kind) {
    const today = jstDateOffset(0)
    if (kind === 'today') { setExportFrom(today); setExportTo(today) }
    if (kind === '7d') { setExportFrom(jstDateOffset(-6)); setExportTo(today) }
    if (kind === 'month') { setExportFrom(today.slice(0, 8) + '01'); setExportTo(today) }
  }

  async function handleExport() {
    setExporting(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const r = await fetch('/api/contacts/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(exportFilter),
      })
      if (r.status === 400) {
        const json = await r.json().catch(() => ({}))
        if (json.error === 'no_rows') {
          alert(i18n.language === 'en' ? 'No matching contacts' : '該当するつながりがありません')
          return
        }
      }
      if (!r.ok) throw new Error('export failed')
      const disposition = r.headers.get('Content-Disposition') || ''
      const m = disposition.match(/filename\*=UTF-8''([^;]+)/i)
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = m ? decodeURIComponent(m[1]) : `koryu_contacts_${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setShowExportSheet(false)
    } catch (e) {
      alert(i18n.language === 'en' ? 'Failed to export' : 'エクスポートに失敗しました')
    } finally {
      setExporting(false)
    }
  }

  if (authLoading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#0a0a0f' }}>
      <div style={{ width: 32, height: 32, border: '2px solid #1e1e2a', borderTopColor: '#7b9e87', borderRadius: '50%', animation: 'spin .7s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <>
      <Head>
        <title>{t('contacts.page_title')}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
        <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet" />
      </Head>

      <div className="shell">
        <div className="top-bar">
          <span className="top-logo">Koryu</span>
          <div className="top-right">
            {user && <span className="user-email">{user.email}</span>}
            {user && (
              <button className="logout-btn" onClick={async () => {
                await supabase.auth.signOut()
                window.location.href = '/login'
              }}>{t('nav.logout')}</button>
            )}
            <button className="lang-btn" onClick={switchLocale}>{t('lang.switch')}</button>
          </div>
        </div>
        <div className="page-title">{t('contacts.header')}</div>

        <div className="search-wrap">
          <svg className="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="search"
            placeholder={t('contacts.search_placeholder')}
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="search-input"
          />
          {searching && <div className="search-spinner" />}
        </div>

        <div className="list-actions">
          <button type="button" className="list-action-btn" onClick={() => selectMode ? exitSelectMode() : setSelectMode(true)}>
            {selectMode
              ? (i18n.language === 'en' ? 'Cancel' : 'キャンセル')
              : (i18n.language === 'en' ? 'Select' : '選択')}
          </button>
          {selectMode && (
            <button type="button" className="list-action-btn" onClick={toggleSelectAll}>
              {selectedIds.length > 0 && selectedIds.length === displayContacts.length
                ? (i18n.language === 'en' ? 'Deselect all' : 'すべて解除')
                : (i18n.language === 'en' ? 'Select all' : 'すべて選択')}
            </button>
          )}
          <button type="button" className="list-action-btn" onClick={openExportSheet} disabled={exporting}>
            {exporting
              ? (i18n.language === 'en' ? 'Exporting…' : '出力中…')
              : (i18n.language === 'en' ? 'Export Excel' : 'Excelエクスポート')}
          </button>
        </div>

        {(loading || (query.trim() && searching)) && (
          <div className="center">
            <div className="spinner" />
          </div>
        )}

        {!loading && !searching && (() => {
          if (displayContacts.length === 0 && !isSearchActive) return (
            <div className="empty">
              <p>{t('contacts.empty')}</p>
              <button className="upload-btn" onClick={() => router.push('/?scan=1')}>{t('contacts.capture')}</button>
            </div>
          )
          if (displayContacts.length === 0 && isSearchActive) return (
            <div className="empty">
              <p>{t('contacts.no_results')}</p>
            </div>
          )
          return (
            <div className="list">
              {displayContacts.map(c => {
                const isSnsConnected = Object.keys(c.connected_sns || {}).length > 0
                const isSelected = selectedIds.includes(c.id)
                return (
                  <button
                    key={c.id}
                    className="card"
                    onClick={() => selectMode ? toggleSelect(c.id) : router.push(`/contacts/${c.id}`)}
                    style={{
                      background: isSelected ? 'rgba(123,158,135,0.18)' : (isSnsConnected ? 'rgba(22,163,74,0.1)' : 'rgba(255,255,255,0.04)'),
                      border: isSelected ? '1px solid #7b9e87' : `1px solid ${isSnsConnected ? 'rgba(22,163,74,0.3)' : 'rgba(255,255,255,0.08)'}`,
                      ...(isSnsConnected && !isSelected && { boxShadow: 'inset 3px 0 0 #16a34a' }),
                    }}
                  >
                    {selectMode && (
                      <div className={`select-checkbox ${isSelected ? 'checked' : ''}`}>
                        {isSelected && '✓'}
                      </div>
                    )}
                    <div className="avatar">{initials(c.name)}</div>
                    <div className="info">
                      <div className="name">{c.name || t('contacts.no_name')}</div>
                      <div className="meta">{c.company || '—'}</div>
                      {c.tags?.length > 0 && (
                        <div className="tag-row">
                          {c.tags.map((tg, i) => <span key={i} className="tag-chip">{tg}</span>)}
                        </div>
                      )}
                    </div>
                    {!selectMode && <ConnectionBadge contact={c} />}
                  </button>
                )
              })}
            </div>
          )
        })()}
        {selectMode && selectedIds.length > 0 && (
          <div className={`bulk-bar ${showBulkTagInput ? 'with-sugg' : ''}`}>
            {showBulkTagInput && (
              <div className="bulk-sugg">
                <TagSuggestions
                  history={tagHistory}
                  query={bulkTagValue}
                  exclude={committedTokens(bulkTagValue)}
                  onPick={label => setBulkTagValue(v => replaceLastToken(v, label))}
                  lang={i18n.language}
                />
              </div>
            )}
            {showBulkTagInput ? (
              <>
                <input
                  type="text"
                  autoFocus
                  className="text-input"
                  placeholder={i18n.language === 'en' ? 'Tag name(s), comma separated' : 'タグ名（カンマ区切りで複数可）'}
                  value={bulkTagValue}
                  onChange={e => setBulkTagValue(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleBulkAddTags() }}
                />
                <button type="button" className="send-btn" onClick={handleBulkAddTags}>
                  {i18n.language === 'en' ? 'Apply' : '追加する'}
                </button>
              </>
            ) : (
              <>
                <span className="bulk-count">
                  {i18n.language === 'en' ? `${selectedIds.length} selected` : `${selectedIds.length}件選択中`}
                </span>
                <button type="button" className="send-btn" onClick={() => setShowBulkTagInput(true)}>
                  {i18n.language === 'en' ? 'Add tag' : 'タグを追加'}
                </button>
              </>
            )}
          </div>
        )}

        {showExportSheet && (
          <div className="sheet-overlay" onClick={() => !exporting && setShowExportSheet(false)}>
            <div className="sheet" onClick={e => e.stopPropagation()}>
              <div className="sheet-title">{i18n.language === 'en' ? 'Export Excel' : 'Excelエクスポート'}</div>

              <div className="sheet-label">{i18n.language === 'en' ? 'Target' : '対象'}</div>
              <label className="radio-row">
                <input type="radio" checked={exportScope === 'all'} onChange={() => setExportScope('all')} />
                {i18n.language === 'en' ? `All (${contacts.length})` : `すべて（${contacts.length}件）`}
              </label>
              {canExportSelected && (
                <label className="radio-row">
                  <input type="radio" checked={exportScope === 'selected'} onChange={() => setExportScope('selected')} />
                  {i18n.language === 'en' ? `${selectedIds.length} selected` : `選択中の ${selectedIds.length}件`}
                </label>
              )}
              <label className="radio-row">
                <input type="radio" checked={exportScope === 'filter'} onChange={() => setExportScope('filter')} />
                {i18n.language === 'en' ? 'Filter by conditions' : '条件で絞り込む'}
              </label>

              {exportScope === 'filter' && (
                <div className="filter-box">
                  <div className="sheet-label">{i18n.language === 'en' ? 'Tag / Event (multiple)' : 'タグ / イベント（複数選択可）'}</div>
                  {tagHistory.length === 0 ? (
                    <div className="filter-empty">{i18n.language === 'en' ? 'No tags yet' : 'タグはまだありません'}</div>
                  ) : (
                    <div className="label-chips">
                      {tagHistory.map(h => (
                        <button
                          key={h.label}
                          type="button"
                          className={`label-chip ${exportLabels.includes(h.label) ? 'on' : ''}`}
                          onClick={() => toggleExportLabel(h.label)}
                        >
                          {h.label} <span className="label-chip-count">· {h.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="sheet-label">{i18n.language === 'en' ? 'Registered date' : '登録日'}</div>
                  <div className="date-row">
                    <input type="date" className="text-input" value={exportFrom} onChange={e => setExportFrom(e.target.value)} />
                    <span className="date-sep">〜</span>
                    <input type="date" className="text-input" value={exportTo} onChange={e => setExportTo(e.target.value)} />
                  </div>
                  <div className="quick-row">
                    <button type="button" className="list-action-btn" onClick={() => setQuickRange('today')}>{i18n.language === 'en' ? 'Today' : '今日'}</button>
                    <button type="button" className="list-action-btn" onClick={() => setQuickRange('7d')}>{i18n.language === 'en' ? 'Last 7 days' : '直近7日'}</button>
                    <button type="button" className="list-action-btn" onClick={() => setQuickRange('month')}>{i18n.language === 'en' ? 'This month' : '今月'}</button>
                    {(exportFrom || exportTo) && (
                      <button type="button" className="list-action-btn" onClick={() => { setExportFrom(''); setExportTo('') }}>{i18n.language === 'en' ? 'Clear' : 'クリア'}</button>
                    )}
                  </div>
                </div>
              )}

              <div className="match-count">
                {i18n.language === 'en' ? `Matches: ${exportCount}` : `該当: ${exportCount}件`}
              </div>

              <div className="sheet-actions">
                <button type="button" className="send-btn" onClick={handleExport} disabled={exporting || exportCount === 0}>
                  {exporting
                    ? (i18n.language === 'en' ? 'Exporting…' : '出力中…')
                    : (i18n.language === 'en' ? 'Download' : 'ダウンロード')}
                </button>
                <button type="button" className="ghost-btn" onClick={() => setShowExportSheet(false)} disabled={exporting}>
                  {i18n.language === 'en' ? 'Cancel' : 'キャンセル'}
                </button>
              </div>
            </div>
          </div>
        )}

        <nav className="bottom-nav">
          <button className="bn-item" onClick={() => router.push('/')}>
            <div className="bn-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                <circle cx="12" cy="13" r="4"/>
              </svg>
            </div>
            <span className="bn-label">{i18n.language === 'en' ? 'Capture' : '撮影'}</span>
          </button>
          <button className="bn-item" onClick={() => router.push('/?qr=1')}>
            <div className="bn-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
                <rect x="3" y="14" width="7" height="7"/>
                <path d="M14 14h3v3m0 4h4v-4m-4 0h-3"/>
              </svg>
            </div>
            <span className="bn-label">{i18n.language === 'en' ? 'Scan' : 'スキャン'}</span>
          </button>
          <div className="bn-item bn-active">
            <div className="bn-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            </div>
            <span className="bn-label">{t('nav.contacts')}</span>
          </div>
          <button className="bn-item" onClick={() => router.push('/settings/profile')}>
            <div className="bn-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                <circle cx="12" cy="7" r="4"/>
              </svg>
            </div>
            <span className="bn-label">{t('nav.profile')}</span>
          </button>
        </nav>
      </div>

      <style jsx global>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { height: 100%; background: #0a0a0f; color: #f0ede8; font-family: 'Noto Sans JP', sans-serif; }
      `}</style>

      <style jsx>{`
        .shell {
          min-height: 100svh;
          max-width: 430px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          padding-bottom: 72px;
        }
        .top-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 1rem 1.5rem 0.5rem;
        }
        .top-logo {
          font-family: 'DM Mono', monospace;
          font-size: 18px;
          font-weight: 500;
          color: #7b9e87;
          letter-spacing: .06em;
        }
        .top-right {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .user-email {
          font-size: 11px;
          color: #5a5a6a;
          font-family: 'DM Mono', monospace;
          max-width: 130px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .logout-btn {
          background: none;
          border: none;
          color: #5a5a6a;
          font-size: 11px;
          font-family: 'Noto Sans JP', sans-serif;
          cursor: pointer;
          padding: 0;
          flex-shrink: 0;
        }
        .logout-btn:active { color: #7b9e87; }
        .lang-btn {
          background: none;
          border: 1px solid #3a3a4a;
          border-radius: 4px;
          color: #7a7670;
          font-size: 12px;
          font-family: 'DM Mono', monospace;
          cursor: pointer;
          padding: 5px 10px;
          letter-spacing: .06em;
          flex-shrink: 0;
        }
        .lang-btn:hover { color: #7b9e87; border-color: #7b9e87; }
        .page-title {
          font-size: 22px;
          font-weight: 700;
          color: #f0ede8;
          padding: 0.25rem 1.5rem 1rem;
        }
        .bottom-nav {
          position: fixed;
          bottom: 0;
          left: 50%;
          transform: translateX(-50%);
          width: 100%;
          max-width: 430px;
          display: flex;
          align-items: stretch;
          background: rgba(10,10,15,0.94);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border-top: 1px solid rgba(255,255,255,0.07);
          padding: 8px 0;
          padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px));
          z-index: 50;
        }
        .bn-item {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 3px;
          padding: 4px 0;
          background: none;
          border: none;
          cursor: pointer;
          color: #5a5a6a;
          font-family: 'Noto Sans JP', sans-serif;
          transition: color .15s;
        }
        .bn-item:active { opacity: .7; }
        .bn-icon {
          display: flex; align-items: center; justify-content: center;
        }
        .bn-label {
          font-size: 10px;
          letter-spacing: .02em;
        }
        .bn-active { color: #7b9e87; cursor: default; }
        .center {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .spinner {
          width: 32px; height: 32px;
          border: 2px solid #1e1e2a;
          border-top-color: #7b9e87;
          border-radius: 50%;
          animation: spin .7s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .empty {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 20px;
          padding: 2rem;
          color: #5a5650;
          font-size: 14px;
        }
        .upload-btn {
          padding: 14px 28px;
          background: #7b9e87;
          color: #0a0a0f;
          border: none;
          border-radius: 12px;
          font-size: 15px;
          font-weight: 700;
          font-family: 'Noto Sans JP', sans-serif;
          cursor: pointer;
        }
        .list {
          padding: 1rem 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .card {
          display: flex;
          align-items: center;
          gap: 12px;
          background: #12121a;
          border: 1px solid #1e1e2a;
          border-radius: 14px;
          padding: 1rem;
          cursor: pointer;
          text-align: left;
          width: 100%;
          transition: border-color .15s;
        }
        .card:active { border-color: #7b9e87; }
        .avatar {
          width: 42px; height: 42px;
          border-radius: 50%;
          background: #1a2e22;
          color: #7b9e87;
          display: flex; align-items: center; justify-content: center;
          font-size: 14px; font-weight: 700;
          flex-shrink: 0;
          font-family: 'DM Mono', monospace;
        }
        .info { flex: 1; min-width: 0; }
        .name { font-size: 15px; font-weight: 700; color: #f0ede8; margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .meta { font-size: 12px; color: #5a5650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .badge {
          font-size: 11px;
          font-family: 'DM Mono', monospace;
          padding: 3px 8px;
          border-radius: 999px;
          flex-shrink: 0;
        }
        .badge.sent { background: #0d1f15; color: #7b9e87; border: 1px solid #1a3525; }
        .badge.unsent { background: #1a1408; color: #8a6a30; border: 1px solid #2a2010; }
        .badges {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 4px;
          flex-shrink: 0;
        }
        .search-wrap {
          position: relative;
          display: flex;
          align-items: center;
          padding: 0.75rem 1.5rem;
          border-bottom: 1px solid #1e1e2a;
          gap: 10px;
        }
        .search-icon {
          color: #3a3a4a;
          flex-shrink: 0;
        }
        .search-input {
          flex: 1;
          padding: 8px 10px;
          background: #12121a;
          border: 1px solid #1e1e2a;
          border-radius: 8px;
          color: #f0ede8;
          font-size: 14px;
          font-family: 'Noto Sans JP', sans-serif;
          outline: none;
          -webkit-appearance: none;
        }
        .search-input:focus { border-color: #7b9e87; }
        .search-input::placeholder { color: #3a3a4a; }
        .search-spinner {
          width: 16px;
          height: 16px;
          border: 2px solid #1e1e2a;
          border-top-color: #7b9e87;
          border-radius: 50%;
          animation: spin .7s linear infinite;
          flex-shrink: 0;
        }
        .list-actions {
          display: flex;
          gap: 8px;
          margin: 4px 20px 10px;
        }
        .list-action-btn {
          flex: 1;
          padding: 8px 0;
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 8px;
          color: #f0ede8;
          font-size: 12px;
          font-family: inherit;
          cursor: pointer;
        }
        .list-action-btn:disabled { opacity: .6; }
        .select-checkbox {
          flex-shrink: 0;
          width: 20px;
          height: 20px;
          border-radius: 5px;
          border: 1px solid rgba(255,255,255,0.25);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          color: #0a0a0f;
        }
        .select-checkbox.checked { background: #7b9e87; border-color: #7b9e87; }
        .tag-row { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
        .tag-chip {
          font-size: 10px;
          padding: 2px 7px;
          border-radius: 999px;
          background: rgba(123,158,135,0.18);
          color: #a8c4af;
        }
        .bulk-bar {
          position: fixed;
          bottom: 72px;
          left: 50%;
          transform: translateX(-50%);
          width: 100%;
          max-width: 430px;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 16px;
          background: rgba(20,20,28,0.96);
          backdrop-filter: blur(16px);
          border-top: 1px solid rgba(255,255,255,0.08);
          z-index: 49;
        }
        .bulk-bar.with-sugg { flex-wrap: wrap; }
        .bulk-sugg { flex-basis: 100%; min-width: 0; }
        .bulk-count { flex-shrink: 0; font-size: 13px; color: #f0ede8; }
        .sheet-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.6);
          display: flex;
          align-items: flex-end;
          justify-content: center;
          z-index: 60;
        }
        .sheet {
          width: 100%;
          max-width: 430px;
          max-height: 85vh;
          overflow-y: auto;
          background: #14141c;
          border-top: 1px solid rgba(255,255,255,0.1);
          border-radius: 16px 16px 0 0;
          padding: 18px 16px calc(18px + env(safe-area-inset-bottom));
          color: #f0ede8;
        }
        .sheet-title { font-size: 16px; font-weight: 700; margin-bottom: 12px; }
        .sheet-label { font-size: 12px; color: #8a8690; margin: 12px 0 6px; }
        .radio-row {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 0;
          font-size: 14px;
          cursor: pointer;
        }
        .radio-row input { accent-color: #7b9e87; }
        .filter-box {
          margin-top: 6px;
          padding: 4px 12px 12px;
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 10px;
        }
        .filter-empty { font-size: 12px; color: #5a5650; }
        .label-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          max-height: 160px;
          overflow-y: auto;
        }
        .label-chip {
          padding: 5px 10px;
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 999px;
          color: #f0ede8;
          font-size: 12px;
          font-family: inherit;
          cursor: pointer;
        }
        .label-chip.on { background: rgba(123,158,135,0.3); border-color: #7b9e87; color: #cfe3d6; }
        .label-chip-count { color: #7b9e87; }
        .date-row { display: flex; align-items: center; gap: 6px; }
        .date-row .text-input { min-width: 0; color-scheme: dark; }
        .date-sep { color: #8a8690; font-size: 13px; }
        .quick-row { display: flex; gap: 6px; margin-top: 8px; }
        .match-count { margin: 14px 0 10px; font-size: 14px; font-weight: 700; color: #7b9e87; }
        .sheet-actions { display: flex; gap: 8px; }
        .sheet-actions .send-btn { flex: 1; padding: 10px 14px; }
        .send-btn:disabled { opacity: .5; cursor: default; }
        .ghost-btn {
          flex-shrink: 0;
          padding: 10px 14px;
          background: transparent;
          border: 1px solid rgba(255,255,255,0.15);
          border-radius: 8px;
          color: #f0ede8;
          font-size: 13px;
          font-family: inherit;
          cursor: pointer;
        }
        .text-input {
          flex: 1;
          padding: 8px 10px;
          background: #12121a;
          border: 1px solid #1e1e2a;
          border-radius: 8px;
          color: #f0ede8;
          font-size: 14px;
          font-family: 'Noto Sans JP', sans-serif;
          outline: none;
          -webkit-appearance: none;
        }
        .text-input:focus { border-color: #7b9e87; }
        .send-btn {
          flex-shrink: 0;
          padding: 8px 14px;
          background: #7b9e87;
          color: #0a0a0f;
          border: none;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 700;
          font-family: 'Noto Sans JP', sans-serif;
          cursor: pointer;
        }
      `}</style>
    </>
  )
}

export const getStaticProps = async ({ locale }) => ({
  props: {
    ...(await serverSideTranslations(locale, ['common'])),
  },
})
