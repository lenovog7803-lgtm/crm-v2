import CrmButton from './CrmButton'
import ModalScrim from './ModalScrim'
import GlassDialog from './GlassDialog'
import { useState, useEffect } from 'react'
import { getTrash, restoreTrash, purgeTrash } from '../api'
import { mouseOnly } from '../motion'
import { Loader } from './Loader'
import { iosError } from './IOSAlert'
import { EmptyState } from './EmptyState'

const TYPE_LABELS = {
  orders: 'Заявка',
  clients: 'Клиент',
  carriers: 'Перевозчик',
  leads: 'Лид',
  tasks: 'Задача',
}

const TYPE_ICONS = {
  orders: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
    </svg>
  ),
  clients: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
    </svg>
  ),
  carriers: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
    </svg>
  ),
  leads: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
    </svg>
  ),
  tasks: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
    </svg>
  ),
}

export default function Trash() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [restoring, setRestoring] = useState(null)
  const [filter, setFilter] = useState('all')
  const [purgeOpen, setPurgeOpen] = useState(false)
  const [purgeWord, setPurgeWord] = useState('')
  const [purging, setPurging] = useState(false)

  useEffect(() => {
    setLoading(true)
    getTrash().then(r => setItems(Array.isArray(r) ? r : [])).catch(() => setItems([])).finally(() => setLoading(false))
  }, [])

  const handleRestore = async (item) => {
    setRestoring(item.id)
    try {
      await restoreTrash(item.collection, item.id)
      setItems(prev => prev.filter(i => i.id !== item.id))
    } catch (e) { console.error(e); iosError('Не восстановилось. Проверьте интернет и попробуйте ещё раз.') }
    setRestoring(null)
  }

  const handlePurge = async () => {
    if (purgeWord.trim().toUpperCase() !== 'УДАЛИТЬ') return
    setPurging(true)
    try {
      await purgeTrash()
      setItems([])
      setPurgeOpen(false)
      setPurgeWord('')
    } catch (e) { console.error(e); iosError('Корзина не очищена. Проверьте интернет и попробуйте ещё раз.') }
    setPurging(false)
  }

  const filtered = filter === 'all' ? items : items.filter(i => i.collection === filter)
  const counts = items.reduce((acc, i) => { acc[i.collection] = (acc[i.collection] || 0) + 1; return acc }, {})

  const chipStyle = (k) => ({
    padding: '6px 14px', borderRadius: 99, border: 'none', cursor: 'pointer',
    fontFamily: 'var(--font-sys)', fontSize: 13, fontWeight: 600,
    background: filter === k ? 'var(--chip-strong)' : 'rgba(var(--ink-rgb), 0.06)',
    color: filter === k ? '#fff' : 'var(--text-secondary)',
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card" style={{ padding: '20px 22px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: 14, background: 'rgba(var(--rgb-200-25-35), 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-c81923)', flexShrink: 0 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
          </svg>
        </div>
        <div>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>Корзина</div>
          <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 2 }}>Удалённые элементы хранятся 30 дней, затем удаляются навсегда</div>
        </div>
        <div style={{ marginLeft: 'auto', fontFamily: 'var(--font-sys)', fontWeight: 800, fontSize: 22, color: items.length > 0 ? 'var(--fg-c81923)' : 'var(--text-tertiary)' }}>
          {items.length}
        </div>
        {items.length > 0 && (
          <CrmButton
            onClick={() => setPurgeOpen(true)} className="btn-ghost" style={{ color: 'var(--fg-c81923)' }}
          >
            Очистить корзину
          </CrmButton>
        )}
      </div>

      {purgeOpen && (
        <ModalScrim
          onClick={() => !purging && setPurgeOpen(false)}
          className="dash-modal-scrim"
        >
          <GlassDialog label="Очистка корзины" onDismiss={() => !purging && setPurgeOpen(false)} onClick={e => e.stopPropagation()} className="dash-modal dash-form" style={{ maxWidth: 420, padding: 26 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--fg-c81923)', marginBottom: 6 }}>
              Необратимое действие
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 18 }}>
              Будут навсегда удалены все {items.length} элементов в корзине. Это нельзя отменить. Введите <b>УДАЛИТЬ</b>, чтобы подтвердить.
            </div>
            <input
              value={purgeWord}
              onChange={e => setPurgeWord(e.target.value)}
              placeholder="УДАЛИТЬ"
              autoFocus
              style={{ width: '100%', padding: '11px 14px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--fill)', fontSize: 14, color: 'var(--ink)', boxSizing: 'border-box', marginBottom: 22 }}
            />
            <div style={{ display: 'flex', gap: 10 }}>
              <CrmButton onClick={() => { setPurgeOpen(false); setPurgeWord('') }} className="btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>
                Отмена
              </CrmButton>
              <CrmButton
                onClick={handlePurge}
                disabled={purging || purgeWord.trim().toUpperCase() !== 'УДАЛИТЬ'} className="btn-primary" style={{ flex: 2, background: purgeWord.trim().toUpperCase() === 'УДАЛИТЬ' ? 'var(--fg-c81923)' : 'var(--text-quaternary)', boxShadow: 'none', justifyContent: 'center' }}
              >
                {purging ? 'Удаляю…' : 'Удалить навсегда'}
              </CrmButton>
            </div>
          </GlassDialog>
        </ModalScrim>
      )}

      <div className="card" style={{ padding: '14px 16px', display: 'flex', gap: 8, flexWrap: 'wrap', position: 'relative', zIndex: 1 }}>
        <button style={chipStyle('all')} onClick={() => setFilter('all')}>Все ({items.length})</button>
        {Object.entries(counts).map(([col, cnt]) => (
          <button key={col} style={chipStyle(col)} onClick={() => setFilter(col)}>
            {TYPE_LABELS[col] || col} ({cnt})
          </button>
        ))}
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        {loading && <Loader padding={40} />}
        {!loading && filtered.length === 0 && (
          <EmptyState title="Корзина пуста" subtitle="Удалённые заявки, клиенты и перевозчики появятся здесь — их можно будет вернуть" />
        )}
        {!loading && filtered.map((item, i) => {
          const days = item.days_left ?? 30
          const urgent = days <= 3
          return (
            <div key={item.id} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px',
              borderBottom: i < filtered.length - 1 ? '1px solid rgba(var(--ink-rgb), 0.05)' : 'none',
            }}>
              <div style={{
                width: 36, height: 36, borderRadius: 12, flexShrink: 0,
                background: 'rgba(var(--rgb-200-25-35), 0.08)', color: 'var(--fg-c81923)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {TYPE_ICONS[item.collection] || TYPE_ICONS.tasks}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.label || item.id}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 2 }}>
                  {TYPE_LABELS[item.collection] || item.collection}
                  {item.deleted_at && ` · Удалено ${new Date(item.deleted_at).toLocaleDateString('ru-RU')}`}
                </div>
              </div>
              <div style={{
                fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8,
                background: urgent ? 'rgba(var(--rgb-200-25-35), 0.1)' : 'rgba(var(--ink-rgb), 0.05)',
                color: urgent ? 'var(--fg-c81923)' : 'var(--text-3)', flexShrink: 0,
              }}>
                {days === 0 ? 'Сегодня удалится' : `${days} дн.`}
              </div>
              <CrmButton
                onClick={() => handleRestore(item)}
                disabled={restoring === item.id} className="btn-ghost" style={{ color: 'var(--fg-1366f0)', flexShrink: 0 }}
                onPointerEnter={mouseOnly(e => e.currentTarget.style.background = 'rgba(var(--rgb-19-102-240), 0.12)')}
                onPointerLeave={mouseOnly(e => e.currentTarget.style.background = 'rgba(var(--rgb-19-102-240), 0.06)')}
              >
                {restoring === item.id ? '...' : 'Восстановить'}
              </CrmButton>
            </div>
          )
        })}
      </div>
    </div>
  )
}
