// 過去に使ったタグ/イベントの候補チップ列
export default function TagSuggestions({ history = [], query = '', exclude = [], onPick, max = 8, lang }) {
  const parts = (query || '').split(/[,、]/)
  const q = parts[parts.length - 1].trim().toLowerCase()
  const items = history
    .filter(h => !exclude.includes(h.label))
    .filter(h => !q || h.label.toLowerCase().includes(q))
    .slice(0, max)

  if (items.length === 0) return null

  return (
    <div className="tag-sugg" aria-label={lang === 'en' ? 'Recent tags' : '過去のタグ'}>
      {items.map(h => (
        <button
          key={h.label}
          type="button"
          className="tag-sugg-chip"
          onMouseDown={e => e.preventDefault()}
          onClick={() => onPick?.(h.label)}
        >
          {h.label}
          <span className="tag-sugg-count"> · {h.count}</span>
        </button>
      ))}
      <style jsx>{`
        .tag-sugg {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          padding: 2px 0 4px;
          -webkit-overflow-scrolling: touch;
          scrollbar-width: none;
        }
        .tag-sugg::-webkit-scrollbar { display: none; }
        .tag-sugg-chip {
          flex-shrink: 0;
          white-space: nowrap;
          padding: 5px 10px;
          background: rgba(123,158,135,0.12);
          border: 1px solid rgba(123,158,135,0.35);
          border-radius: 999px;
          color: #cfe3d6;
          font-size: 12px;
          font-family: inherit;
          cursor: pointer;
        }
        .tag-sugg-chip:active { background: rgba(123,158,135,0.3); }
        .tag-sugg-count { color: #7b9e87; }
      `}</style>
    </div>
  )
}
