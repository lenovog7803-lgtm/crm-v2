import CrmButton from './CrmButton'
import { GlassLayer } from '../pages/managed/liquid-glass/glass-layer'
import '../pages/managed/managedGlass.css'
import React, { useState, useEffect, useRef } from 'react'
import { useIsMobile } from '../hooks/useIsMobile'
import { useToast, useNotifications } from './Toast'
import { fmtDate } from '../utils'
import { mouseOnly } from '../motion'
import { PopNumber } from './Transitions'
import Select from './Select'
import { TopbarExpand } from './TopbarIsland'
import { ActivityIndicator } from './Loader'
import { useAuth } from '../AuthContext'
import { useTheme } from '../theme'

const controlOptics = { cursorLight: false, light: 0.3, rim: 0.2, fresnel: 0, reflection: 0.16, caustic: 0, shadow: 0.24 }

const PAGE_META = {
  dashboard: { title: 'Дашборд', subtitle: 'Обзор бизнеса' },
  'my-dashboard': { title: 'Дашборд', subtitle: 'Ваша статистика и заявки' },
  orders: { title: 'Заявки', subtitle: 'Управление грузоперевозками' },
  'order-detail': { title: 'Заявка', subtitle: 'Детали перевозки' },
  finance: { title: 'Финансы', subtitle: 'Платежи и расчёты' },
  plan: { title: 'План', subtitle: 'Цели по месяцам и кварталам и их выполнение' },
  tasks: { title: 'Задачи', subtitle: 'Текущие дела и напоминания' },
  clients: { title: 'Клиенты', subtitle: 'База клиентов' },
  'client-detail': { title: 'Клиент', subtitle: 'Карточка клиента' },
  carriers: { title: 'Перевозчики', subtitle: 'База перевозчиков' },
  'carrier-detail': { title: 'Перевозчик', subtitle: 'Карточка перевозчика' },
  leads: { title: 'База обзвона', subtitle: 'Лиды и потенциальные клиенты' },
  mailing: { title: 'Рассылка', subtitle: 'Холодные письма по базе' },
  chats: { title: 'Чаты', subtitle: 'Переписка из почты' },
  backups: { title: 'Резервные копии', subtitle: 'Автоматические снимки базы' },
  kudir: { title: 'КУДиР', subtitle: 'Книга учёта доходов и расходов' },
  'fleet-dashboard': { title: 'Дашборд', subtitle: 'Свой автопарк' },
  'fleet-analytics': { title: 'Аналитика', subtitle: 'Свой автопарк' },
  'fleet-plan': { title: 'План', subtitle: 'Свой автопарк · цели и выполнение' },
  'fleet-trips': { title: 'Рейсы', subtitle: 'Свой автопарк' },
  'fleet-trip-detail': { title: 'Рейс', subtitle: 'Свой автопарк' },
  'fleet-clients': { title: 'Клиенты', subtitle: 'Свой автопарк' },
  'fleet-client-detail': { title: 'Клиент', subtitle: 'Свой автопарк' },
  'fleet-order-detail': { title: 'Загрузка', subtitle: 'Свой автопарк' },
  'fleet-vehicles': { title: 'Машины и водители', subtitle: 'Свой автопарк' },
  'managed-dashboard': { title: 'Дашборд', subtitle: 'Борта в управлении' },
  'managed-trips': { title: 'Рейсы', subtitle: 'Борта в управлении' },
  'managed-trip-detail': { title: 'Рейс', subtitle: 'Борта в управлении' },
}

const PERIOD_OPTIONS = [
  { label: 'Текущий месяц', id: 'month' },
  { label: 'Прошлый месяц', id: 'last_month' },
  { label: 'Квартал', id: 'quarter' },
  { label: 'Год', id: 'year' },
  { label: 'Всё время', id: 'all' },
]

const MONTH_RU = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const fmtMonth = m => {
  if (!m) return m
  const [y, mo] = m.split('-')
  return `${MONTH_RU[parseInt(mo) - 1]} ${y}`
}
const fmtQuarter = q => {
  if (!q) return q
  const [y, qn] = q.split('-Q')
  return `${qn} квартал ${y}`
}

function SearchIcon() {
  return (
    <svg className="search-pill-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"/>
          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
  )
}

export default function Topbar({ compact = false, page, dashboardOrders, onSignOut, period = 'month', onPeriodChange, availableMonths = [], search = '', onSearchChange, overdueItems = [], onOpenOrder, onNav, onOpenPalette, meta: metaOverride }) {
  const { dismiss } = useToast()
  const notifications = useNotifications()
  // карточки (заявка, клиент, перевозчик) подставляют свой заголовок: номер, имя и т.п.
  const meta = metaOverride || PAGE_META[page] || { title: page, subtitle: '' }
  const [bellOpen, setBellOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef(null)
  useEffect(() => {
    if (!moreOpen) return
    const close = e => { if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false) }
    const esc = e => { if (e.key === 'Escape') setMoreOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [moreOpen])
  // анимированный поиск: открыт, пока на нём мышь, в нём курсор или есть текст
  const [searchHover, setSearchHover] = useState(false)
  const [searchFocus, setSearchFocus] = useState(false)
  const searchInputRef = useRef(null)
  const searchTimer = useRef(null)
  useEffect(() => () => clearTimeout(searchTimer.current), [])
  const scheduleSearchHover = hovered => {
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => setSearchHover(hovered), hovered ? 450 : 220)
  }
  const searchOpen = searchHover || searchFocus || !!search
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const mobileOrigin = useRef(0)
  const placeMobileSearch = React.useCallback(el => {
    if (!el) return
    const left = el.parentElement.getBoundingClientRect().left
    el.style.setProperty('--from-x', (mobileOrigin.current - left - 19) + 'px')
  }, [])
  const [bellPulse, setBellPulse] = useState(false)
  const bellRef = useRef(null)
  const seenIds = useRef(new Set())
  const isMobile = useIsMobile()
  const { user } = useAuth()
  const [theme, toggleTheme] = useTheme()
  const isDirector = ['director', 'admin'].includes(user?.user?.role)
  // шапка-остров: нажатие на пустое место шапки или протяжка вниз раскрывает её (план месяца) — директору, на компьютере
  const barRef = useRef(null)
  const canExpand = !isMobile && isDirector

  useEffect(() => {
    if (!bellOpen) return
    const handler = e => { if (bellRef.current && !bellRef.current.contains(e.target)) setBellOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [bellOpen])

  // новое уведомление — колокольчик вздрагивает; сама всплывашка — Sonner (см. Toast.jsx)
  useEffect(() => {
    const fresh = notifications.filter(n => !seenIds.current.has(n.id))
    fresh.forEach(n => seenIds.current.add(n.id))
    if (fresh.length) {
      setBellPulse(true)
      setTimeout(() => setBellPulse(false), 600)
    }
  }, [notifications])


  const badgeCount = overdueItems.length + notifications.length

  const fixedIds = new Set(['month', 'last_month', 'quarter', 'year', 'all'])
  const extraMonths = availableMonths.filter(m => !fixedIds.has(m))
  // Конкретные кварталы ("2026-Q3") — выводятся отдельным блоком между
  // относительными пунктами (Текущий месяц…Всё время) и списком месяцев,
  // от новых к старым, выведены из тех же доступных месяцев.
  const extraQuarters = Array.from(new Set(extraMonths.map(m => {
    const [y, mo] = m.split('-')
    return `${y}-Q${Math.floor((parseInt(mo, 10) - 1) / 3) + 1}`
  }))).sort().reverse()

  return (
    <>
    <div ref={barRef} className={`topbar-mobile ${canExpand ? 'topbar-expandable' : 'liquid-glass'}${compact ? ' topbar-compact' : ''}`}
      style={{
      display: 'flex', alignItems: 'center', gap: 16,
      padding: '14px 20px',
      ...(canExpand ? undefined : {
        background: 'rgba(var(--paper-rgb), 0.55)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        border: '1px solid rgba(255,255,255,calc(0.7 * var(--rim-k)))',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,calc(0.9 * var(--rim-k))), 0 4px 16px -8px rgba(20,30,55,0.12)',
      }),
      borderRadius: 20,
      marginBottom: 0,
      flexShrink: 0,
      position: 'relative',
      zIndex: 100,
    }}>
      {/* Mobile search expanded */}
      {isMobile && mobileSearchOpen ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="search-pill mobile-search-field is-open" ref={placeMobileSearch}>
            <SearchIcon />
            <input autoFocus aria-label="Поиск по CRM" className="search-pill-input"
              value={search} onChange={e => onSearchChange?.(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') { setMobileSearchOpen(false); onSearchChange?.('') } }}
              placeholder="Поиск по CRM…" />
          </div>
          <CrmButton onClick={() => { setMobileSearchOpen(false); onSearchChange && onSearchChange('') }} className="btn-bare" style={{ color: 'var(--text-3)', padding: 4, fontSize: 13, fontWeight: 600 }}>
            Отмена
          </CrmButton>
        </div>
      ) : (
        <>
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* большой заголовок iOS: крупный вверху страницы, сжимается при прокрутке */}
        <h1 className="ios-title" style={{ fontSize: compact ? (isMobile ? 17 : 18) : (isMobile ? 24 : 26) }}>{meta.title}</h1>
        {!isMobile && (
          <div className="ios-subtitle" style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 2 }}>{meta.subtitle}</div>
        )}
      </div>
      {/* шапка-остров: «ручка» раскрытия снизу */}
      {canExpand && <span className="topbar-grabber" aria-hidden="true" />}

      {/* Mobile search icon */}
      {isMobile && (
        <CrmButton aria-label="Поиск" onClick={e => {
          const rect = e.currentTarget.getBoundingClientRect()
          mobileOrigin.current = rect.left + rect.width / 2
          setMobileSearchOpen(true)
        }} className="btn-bare" style={{ color: 'var(--text-secondary)', padding: 6, display: 'flex' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </CrmButton>
      )}

      {/* Период — на дашборде и в финансах (у каждой страницы свой выбор) */}
      {(page === 'dashboard' || page === 'finance') && (
        <Select className="topbar-period" value={period} onChange={e => onPeriodChange && onPeriodChange(e.target.value)}
>
          {PERIOD_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          {extraQuarters.length > 0 && <option disabled>──────────</option>}
          {extraQuarters.map(q => <option key={q} value={q}>{fmtQuarter(q)}</option>)}
          {extraMonths.length > 0 && <option disabled>──────────</option>}
          {extraMonths.map(m => <option key={m} value={m}>{fmtMonth(m)}</option>)}
        </Select>
      )}

      {/* Search — desktop: в покое только лупа; наведение, Tab или клик — строка плавно выезжает влево */}
      <div
        className={`topbar-search search-pill crm-glass-search${searchOpen ? ' is-open' : ''}`}
        onPointerEnter={mouseOnly(() => scheduleSearchHover(true))}
        onPointerLeave={mouseOnly(() => scheduleSearchHover(false))}
        onClick={() => searchInputRef.current?.focus()}
      >
        <SearchIcon />
        <input
          ref={searchInputRef}
          value={search}
          onChange={e => onSearchChange && onSearchChange(e.target.value)}
          onFocus={() => setSearchFocus(true)}
          onBlur={() => setSearchFocus(false)}
          onKeyDown={e => { if (e.key === 'Escape') {
              clearTimeout(searchTimer.current)
              setSearchHover(false)
              onSearchChange?.('')
              e.currentTarget.blur()
            } }}
          placeholder="Поиск по CRM…"
          aria-label="Поиск"
          className="search-pill-input"
        />
        {onOpenPalette && (
          <button
            className="search-pill-kbd"
            onClick={e => { e.stopPropagation(); onOpenPalette() }}
            tabIndex={searchOpen ? 0 : -1}
            title="Быстрый поиск по всей базе (⌘K)"
          >⌘K</button>
        )}
      </div>

      {/* Bell */}
      <div ref={bellRef} style={{ position: 'relative' }}>
        <button
          onClick={() => setBellOpen(v => !v)}
          data-glass-host="" className="topbar-btn crm-action-glass" title="Уведомления" aria-label="Уведомления"
          style={{ color: badgeCount > 0 ? 'var(--fg-c81923)' : undefined, animation: bellPulse ? 'bellPulse 0.6s ease' : 'none' }}
        >
          <GlassLayer material="tinted" optics={controlOptics} pull={false} />
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
          </svg>
          {badgeCount > 0 && (
            <span className="t-badge-pop" style={{
              position: 'absolute', top: 3, right: 3,
              minWidth: 16, height: 16, borderRadius: 8, background: 'var(--bg-c81923)',
              border: '2px solid #fff', color: '#fff',
              fontSize: 10, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '0 3px',
            }}><PopNumber value={badgeCount > 9 ? '9+' : badgeCount} /></span>
          )}
        </button>

        {bellOpen && (
          <div className="glass-pop t-dropdown-in" style={{
            position: 'absolute', top: 'calc(100% + 10px)', right: 0, zIndex: 9999,
            minWidth: 320, maxWidth: 380, overflow: 'hidden', padding: 0,
          }}>
            {notifications.length > 0 && (
              <>
                <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid rgba(var(--ink-rgb), 0.07)' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-tertiary)' }}>
                    УВЕДОМЛЕНИЯ · {notifications.length}
                  </span>
                </div>
                <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                  {notifications.map(n => {
                    const accent = n.type === 'error' ? 'var(--fg-e0473b)' : n.type === 'success' ? 'var(--fg-1e9e5a)' : 'var(--fg-1366f0)'
                    const tint = n.type === 'error' ? 'rgba(var(--rgb-224-71-59), 0.1)' : n.type === 'success' ? 'rgba(var(--rgb-30-158-90), 0.1)' : 'rgba(var(--rgb-19-102-240), 0.1)'
                    return (
                      <div
                        key={n.id}
                        onClick={() => dismiss(n.id)}
                        style={{
                          display: 'flex', alignItems: 'flex-start', gap: 12,
                          padding: '11px 16px 11px 13px', cursor: 'pointer',
                          borderBottom: '1px solid rgba(var(--ink-rgb), 0.05)',
                          borderLeft: `3px solid ${accent}`,
                          transition: 'background 0.12s',
                        }}
                        onPointerEnter={mouseOnly(e => e.currentTarget.style.background = `${tint}`)}
                        onPointerLeave={mouseOnly(e => e.currentTarget.style.background = 'transparent')}
                      >
                        <div style={{
                          width: 32, height: 32, borderRadius: 10, flexShrink: 0,
                          background: tint, color: accent,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          {n.type === 'success' && (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                          )}
                          {n.type === 'error' && (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                          )}
                          {n.type === 'loading' && <ActivityIndicator compact />}
                          {n.type === 'info' && (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="16" x2="12" y2="11"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                          )}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.4 }}>{n.message}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                            {n.created_at && (
                              <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                                {new Date(n.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                            {n.actionLabel && (
                              <button
                                onClick={e => { e.stopPropagation(); n.onAction?.(); dismiss(n.id) }}
                                style={{ fontSize: 12, fontWeight: 700, color: accent, background: `color-mix(in srgb, ${accent} 10%, transparent)`, border: 'none', borderRadius: 8, padding: '3px 9px', cursor: 'pointer' }}
                              >
                                {n.actionLabel}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}

            <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid rgba(var(--ink-rgb), 0.07)' }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-tertiary)' }}>
                {overdueItems.length > 0 ? `ПРОСРОЧЕНО · ${overdueItems.length}` : 'ПРОСРОЧЕННЫЕ'}
              </span>
            </div>
            {overdueItems.length === 0 ? (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>Просроченных нет</div>
            ) : (
              <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                {overdueItems.map(item => (
                  <div
                    key={`${item.type}-${item.id}`}
                    onClick={() => { if (item.type === 'order' && onOpenOrder) { onOpenOrder(item.id); setBellOpen(false) } }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      padding: '11px 16px', cursor: item.type === 'order' ? 'pointer' : 'default',
                      borderBottom: '1px solid rgba(var(--ink-rgb), 0.05)', transition: 'background 0.12s',
                    }}
                    onPointerEnter={mouseOnly(e => { if (item.type === 'order') e.currentTarget.style.background = 'rgba(var(--rgb-200-25-35), 0.05)' })}
                    onPointerLeave={mouseOnly(e => e.currentTarget.style.background = 'transparent')}
                  >
                    <div style={{
                      width: 32, height: 32, borderRadius: 10, flexShrink: 0,
                      background: item.type === 'order' ? 'rgba(var(--rgb-200-25-35), 0.1)' : 'rgba(var(--rgb-217-119-6), 0.1)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: item.type === 'order' ? 'var(--fg-c81923)' : 'var(--fg-d97706)',
                    }}>
                      {item.type === 'order' ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                        </svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                        </svg>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</div>
                      <div style={{ fontSize: 11, color: 'var(--fg-c81923)', marginTop: 2 }}>Просрочено · {fmtDate(item.date)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <style>{`
        @keyframes bellPulse {
          0% { transform: scale(1); }
          30% { transform: scale(1.25) rotate(-8deg); }
          55% { transform: scale(1.1) rotate(6deg); }
          100% { transform: scale(1) rotate(0); }
        }
        @keyframes toastEmerge {
          0% { transform: scale(0.15) translateY(-12px); opacity: 0; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes toastAbsorb {
          0% { transform: scale(1) translateY(0); opacity: 1; }
          100% { transform: scale(0.15) translateY(-12px); opacity: 0; }
        }
      `}</style>

      {/* «⋯» — редкие действия: корзина, тема, выход */}
      <div ref={moreRef} style={{ position: 'relative' }}>
        <button data-glass-host="" className="topbar-btn crm-action-glass" onClick={() => setMoreOpen(v => !v)} title="Ещё" aria-label="Ещё" aria-expanded={moreOpen}>
          <GlassLayer material="tinted" optics={controlOptics} pull={false} />
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
        </button>
        {moreOpen && (
          <div className="topbar-menu topbar-actions-menu t-dropdown-in" role="menu">
            <button role="menuitem" onClick={() => { setMoreOpen(false); onNav && onNav('trash') }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
              Корзина
            </button>
            <button role="menuitem" onClick={() => { setMoreOpen(false); toggleTheme() }}>
              {theme === 'dark'
                ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
                : <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>}
              {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            </button>
            {onSignOut && <>
              <div className="topbar-menu-sep" />
              <button role="menuitem" className="is-danger" onClick={() => { setMoreOpen(false); onSignOut() }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                Выйти
              </button>
            </>}
          </div>
        )}
      </div>
      </>
      )}
    </div>
    {canExpand && <TopbarExpand barRef={barRef} page={page} meta={meta} dashboardOrders={dashboardOrders} />}
    </>
  )
}
