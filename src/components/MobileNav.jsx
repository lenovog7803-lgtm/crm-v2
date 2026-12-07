import { useState } from 'react'
import { TabBar } from 'glisse'
import { useAuth } from '../AuthContext'
import { ModalHeader, ModalOverlay } from './Modal'
import { PopNumber } from './Transitions'

// Нижняя панель на телефоне — не больше 5 вкладок (как в iOS); всё остальное — в «Ещё».
const g = (d) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
const ICONS = {
  tasks: g(<><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></>),
  money: g(<><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></>),
  clients: g(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></>),
  carriers: g(<><rect x="1" y="4" width="14" height="12" rx="1"/><path d="M15 9h4l3 3v4h-7z"/><circle cx="6" cy="18.5" r="2"/><circle cx="18" cy="18.5" r="2"/></>),
  leads: g(<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>),
  chats: g(<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.8-.8L3 21l1.9-5.2A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/>),
  mailing: g(<><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></>),
  fleet: g(<><path d="M5 17H3V6a1 1 0 0 1 1-1h10v12"/><path d="M14 9h4l3 4v4h-2"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="16.5" cy="17.5" r="2"/></>),
  dashboard: g(<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>),
  route: g(<><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a4 4 0 0 0 0-8H8a4 4 0 0 1 0-8h8"/></>),
  reports: g(<><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></>),
  target: g(<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>),
  book: g(<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></>),
  trash: g(<><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></>),
  backup: g(<><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/></>),
  shield: g(<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>),
}
const MORE_SECTIONS = [
  { title: 'Работа', items: [
    { key: 'tasks', label: 'Задачи', icon: 'tasks', badge: 'pendingTasks' },
    { key: 'finance', label: 'Финансы', icon: 'money' },
    { key: 'leads', label: 'База обзвона', icon: 'leads', badge: 'newLeads' },
    { key: 'chats', label: 'Чаты', icon: 'chats', director: true },
    { key: 'mailing', label: 'Рассылка', icon: 'mailing', badge: 'newReplies', director: true },
  ] },
  { title: 'Свой автопарк', fleet: true, items: [
    { key: 'fleet-dashboard', label: 'Дашборд автопарка', icon: 'dashboard' },
    { key: 'fleet-trips', label: 'Рейсы', icon: 'route' },
    { key: 'fleet-plan', label: 'План автопарка', icon: 'target' },
    { key: 'fleet-clients', label: 'Клиенты автопарка', icon: 'clients' },
    { key: 'fleet-vehicles', label: 'Машины и водители', icon: 'fleet' },
  ] },
  { title: 'Борта в управлении', director: true, items: [
    { key: 'managed-dashboard', label: 'Дашборд бортов', icon: 'dashboard' },
    { key: 'managed-trips', label: 'Рейсы бортов', icon: 'route' },
  ] },
  { title: 'Отчёты и учёт', director: true, items: [
    { key: 'plan', label: 'План', icon: 'target' },
    { key: 'reports', label: 'Отчёты', icon: 'reports' },
    { key: 'kudir', label: 'КУДиР', icon: 'book' },
  ] },
  { title: 'Служебное', items: [
    { key: 'trash', label: 'Корзина', icon: 'trash' },
    { key: 'backups', label: 'Резервные копии', icon: 'backup', egor: true },
    { key: 'admin', label: 'Администрирование', icon: 'shield', egor: true },
  ] },
]

const NAV = [
  {
    key: 'dashboard',
    label: 'Главная',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill={a ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={a ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5"/>
        <rect x="14" y="3" width="7" height="7" rx="1.5"/>
        <rect x="3" y="14" width="7" height="7" rx="1.5"/>
        <rect x="14" y="14" width="7" height="7" rx="1.5"/>
      </svg>
    ),
  },
  {
    key: 'orders',
    label: 'Заявки',
    badge: 'newOrders',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={a ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <line x1="8" y1="6" x2="21" y2="6"/>
        <line x1="8" y1="12" x2="21" y2="12"/>
        <line x1="8" y1="18" x2="21" y2="18"/>
        <circle cx="3" cy="6" r="1" fill="currentColor"/>
        <circle cx="3" cy="12" r="1" fill="currentColor"/>
        <circle cx="3" cy="18" r="1" fill="currentColor"/>
      </svg>
    ),
  },
  {
    key: 'clients',
    label: 'Клиенты',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={a ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
        <circle cx="9" cy="7" r="4"/>
        <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
    ),
  },
  {
    key: 'carriers',
    label: 'Перевозчики',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={a ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <rect x="1" y="3" width="15" height="13" rx="1"/>
        <path d="M16 8h4l3 3v5h-7V8z"/>
        <circle cx="5.5" cy="18.5" r="2.5"/>
        <circle cx="18.5" cy="18.5" r="2.5"/>
      </svg>
    ),
  },
  {
    key: 'more',
    label: 'Ещё',
    badge: 'moreBadge',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill={a ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={a ? 0 : 1.8}>
        <circle cx="5" cy="12" r={a ? 2.4 : 1.8}/><circle cx="12" cy="12" r={a ? 2.4 : 1.8}/><circle cx="19" cy="12" r={a ? 2.4 : 1.8}/>
      </svg>
    ),
  },
]

// Managers get their own reduced set — mirrors Sidebar.jsx's desktop logic,
// which this component doesn't share since it has its own nav list.
const MANAGER_NAV = [
  {
    key: 'my-dashboard',
    label: 'Дашборд',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill={a ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={a ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5"/>
        <rect x="14" y="3" width="7" height="7" rx="1.5"/>
        <rect x="3" y="14" width="7" height="7" rx="1.5"/>
        <rect x="14" y="14" width="7" height="7" rx="1.5"/>
      </svg>
    ),
  },
  {
    key: 'tasks',
    label: 'Задачи',
    badge: 'pendingTasks',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={a ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 11 12 14 22 4"/>
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
      </svg>
    ),
  },
  {
    key: 'leads',
    label: 'Обзвон',
    badge: 'newLeads',
    icon: (a) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={a ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 9.7 19.79 19.79 0 0 1 1.63 1.06 2 2 0 0 1 3.62 1h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.6a16 16 0 0 0 6.08 6.08l.96-.96a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>
      </svg>
    ),
  },
]

const ACTIVE_KEYS = {
  'order-detail': 'orders',
  'client-detail': 'clients',
  'carrier-detail': 'carriers',
  'fleet-trip-detail': 'fleet-trips',
  'fleet-client-detail': 'fleet-clients',
  'managed-trip-detail': 'managed-trips',
}
const MORE_KEYS = new Set(['fleet-trip-detail', 'fleet-client-detail', 'fleet-order-detail', 'fleet-analytics', 'managed-trip-detail',
  ...MORE_SECTIONS.flatMap(sec => sec.items.map(i => i.key))])

function MoreSheet({ page, counts, onNav, onClose }) {
  const { user } = useAuth()
  const profile = user?.user || {}
  const isDirector = profile.role === 'director' || profile.role === 'admin'
  const canFleet = isDirector || profile.fleet_access === true
  const isEgor = user?.username === 'egor_dir'
  const sections = MORE_SECTIONS
    .filter(sec => (!sec.director || isDirector) && (!sec.fleet || canFleet))
    .map(sec => ({ ...sec, items: sec.items.filter(i => (!i.director || isDirector) && (!i.egor || isEgor)) }))
    .filter(sec => sec.items.length)
  return (
    <ModalOverlay onClose={onClose} panelClassName="mobile-more-sheet"
      bodyStyle={{ padding: '25px 14px calc(13px + env(safe-area-inset-bottom))' }}>
      <div className="mobile-more-header">
        <ModalHeader title="Разделы" onClose={onClose} />
      </div>
      <nav className="mobile-more-sections" aria-label="Дополнительные разделы CRM">
        {sections.map(section => (
          <section key={section.title} className="mobile-more-section">
            <h2>{section.title}</h2>
            <div className="mobile-more-grid">
              {section.items.map(item => {
                const active = (ACTIVE_KEYS[page] || page) === item.key
                const count = item.badge ? counts?.[item.badge] : 0
                return (
                  <button type="button" key={item.key} className="mobile-more-link"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => { onNav(item.key); onClose() }}>
                    <span className="mobile-more-icon">{ICONS[item.icon]}</span>
                    <span className="mobile-more-label">{item.label}</span>
                    {count > 0 && <span className="mobile-more-count">{count > 99 ? '99+' : count}</span>}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </nav>
    </ModalOverlay>
  )
}

export default function MobileNav({ page, onNav, counts, isManager }) {
  const navList = isManager ? MANAGER_NAV : NAV
  const [moreOpen, setMoreOpen] = useState(false)
  const activeKey = !isManager && MORE_KEYS.has(page) ? 'more' : (ACTIVE_KEYS[page] || page)
  const allCounts = { ...counts, moreBadge: (counts?.newReplies || 0) + (counts?.newLeads || 0) }

  // Нижняя панель — TabBar из glisse: жидкое стекло как в «Телефоне» iOS 26 —
  // выбранную вкладку можно потянуть, капля становится линзой и преломляет иконки под собой.
  const items = navList.map(item => {
    const active = activeKey === item.key
    const badgeVal = item.badge ? allCounts[item.badge] : 0
    return {
      value: item.key,
      label: item.label,
      icon: (
        <span style={{ position: 'relative', display: 'flex' }}>
          {item.icon(active)}
          {badgeVal > 0 && (
            <span className="t-badge-pop" style={{
              position: 'absolute', top: -4, right: -8, minWidth: 15, height: 15, borderRadius: 99,
              background: 'var(--bg-ff3b30)', color: '#fff', fontSize: 10, fontWeight: 800,
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px', lineHeight: 1,
            }}><PopNumber value={badgeVal > 99 ? '99+' : badgeVal} /></span>
          )}
        </span>
      ),
    }
  })

  return (
    <>
    <div className="mobile-nav" style={{
      position: 'fixed', zIndex: 1000, left: 0, right: 0, bottom: 'calc(8px + env(safe-area-inset-bottom))',
      justifyContent: 'center', pointerEvents: 'none',
    }}>
      <TabBar items={items} value={activeKey} aria-label="Разделы"
        style={{ pointerEvents: 'auto', '--lg-tab-width': `min(76px, calc((100vw - 40px) / ${items.length}))` }}
        onValueChange={key => (key === 'more' ? setMoreOpen(true) : onNav(key))} />
    </div>
    {moreOpen && <MoreSheet page={page} counts={allCounts} onNav={onNav} onClose={() => setMoreOpen(false)} />}
    </>
  )
}
