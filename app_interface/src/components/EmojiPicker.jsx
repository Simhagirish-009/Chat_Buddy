import { useEffect, useMemo, useRef, useState } from 'react'
import { EMOJI_CATEGORIES, loadRecentEmojis, recordRecentEmoji } from '../services/emojis'

export default function EmojiPicker({ onSelect, onClose, compact = false, align = 'left' }) {
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState(loadRecentEmojis)
  const [activeCat, setActiveCat] = useState(() =>
    loadRecentEmojis().length > 0 ? 'recent' : 'smileys'
  )
  const rootRef = useRef(null)
  const searchRef = useRef(null)

  useEffect(() => {
    searchRef.current?.focus()
  }, [])

  useEffect(() => {
    const handlePointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        onClose?.()
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  const allItems = useMemo(
    () => EMOJI_CATEGORIES.flatMap((cat) => cat.items),
    []
  )

  const displayedEmojis = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) {
      return allItems
        .filter((item) => item.k.includes(q) || item.e === q)
        .map((item) => item.e)
    }
    if (activeCat === 'recent') {
      return recent.length > 0 ? recent : EMOJI_CATEGORIES[0].items.map((i) => i.e)
    }
    const found = EMOJI_CATEGORIES.find((c) => c.id === activeCat)
    return found ? found.items.map((i) => i.e) : []
  }, [query, activeCat, recent, allItems])

  const handlePick = (emoji) => {
    setRecent(recordRecentEmoji(emoji))
    onSelect?.(emoji)
  }

  return (
    <div
      ref={rootRef}
      className={`cb-emoji-picker ${compact ? 'compact' : ''} ${align === 'right' ? 'align-right' : ''}`}
      role="dialog"
      aria-label="Emoji picker"
    >
      <div className="cb-emoji-search-wrap">
        <input
          ref={searchRef}
          type="search"
          className="form-control form-control-sm cb-emoji-search"
          placeholder="Search emoji..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {!query.trim() && (
        <div className="cb-emoji-tabs" role="tablist">
          {recent.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={activeCat === 'recent'}
              className={`cb-emoji-tab ${activeCat === 'recent' ? 'active' : ''}`}
              onClick={() => setActiveCat('recent')}
              title="Recently used"
            >
              🕒
            </button>
          )}
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeCat === cat.id}
              className={`cb-emoji-tab ${activeCat === cat.id ? 'active' : ''}`}
              onClick={() => setActiveCat(cat.id)}
              title={cat.label}
            >
              {cat.icon}
            </button>
          ))}
        </div>
      )}

      <div className="cb-emoji-grid">
        {displayedEmojis.map((emoji, idx) => (
          <button
            key={`${emoji}-${idx}`}
            type="button"
            className="cb-emoji-cell"
            onClick={() => handlePick(emoji)}
            aria-label={`Insert ${emoji}`}
          >
            {emoji}
          </button>
        ))}
        {displayedEmojis.length === 0 && (
          <div className="cb-emoji-empty text-body-secondary small">
            No matching emojis
          </div>
        )}
      </div>
    </div>
  )
}
