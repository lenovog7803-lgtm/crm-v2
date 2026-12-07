import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import './index.css'

import { AuthProvider, useAuth } from './AuthContext'
import { ToastProvider, useToast } from './components/Toast'
import { CelebrationProvider } from './components/Celebration'
import Login from './pages/Login'
import { getDashboard, getTasks, getNotifications, markNotificationRead, getMailingState } from './api'
import { getOrdersFromCache, invalidateOrdersCache, refreshOrdersInBackground, patchOrderInCache, subscribeOrders } from './store/ordersStore'

import Sidebar from './components/Sidebar'
import Topbar from './components/Topbar'
import Dashboard from './components/Dashboard'
import Orders from './components/Orders'
import OrderDetail from './components/OrderDetail'
import Finance from './components/Finance'
import Tasks from './components/Tasks'
import Clients from './components/Clients'
import ClientDetail from './components/ClientDetail'
import Carriers from './components/Carriers'
import CarrierDetail from './components/CarrierDetail'
import Leads from './pages/Leads'
const Trash = lazy(() => import('./components/Trash'))
const Backups = lazy(() => import('./pages/Backups'))
const Admin = lazy(() => import('./pages/Admin'))
const Kudir = lazy(() => import('./pages/Kudir'))
const Plan = lazy(() => import('./pages/Plan'))
const Reports = lazy(() => import('./pages/Reports'))
const Mailing = lazy(() => import('./pages/Mailing'))
const Chats = lazy(() => import('./pages/Chats'))
import ManagerDashboard from './pages/ManagerDashboard'
import ErrorBoundary from './components/ErrorBoundary'
const FleetTrips = lazy(() => import('./pages/fleet/FleetTrips'))
const FleetTripDetail = lazy(() => import('./pages/fleet/FleetTripDetail'))
const FleetClients = lazy(() => import('./pages/fleet/FleetClients'))
const FleetClientDetail = lazy(() => import('./pages/fleet/FleetClientDetail'))
const FleetOrderDetail = lazy(() => import('./pages/fleet/FleetOrderDetail'))
const FleetDashboard = lazy(() => import('./pages/fleet/FleetDashboard'))
const FleetAnalytics = lazy(() => import('./pages/fleet/FleetAnalytics'))
const FleetPlan = lazy(() => import('./pages/fleet/FleetPlan'))
const FleetVehicles = lazy(() => import('./pages/fleet/FleetVehicles'))
const ManagedDashboard = lazy(() => import('./pages/managed/ManagedDashboard'))
const ManagedTrips = lazy(() => import('./pages/managed/ManagedTrips'))
const ManagedTripDetail = lazy(() => import('./pages/managed/ManagedTripDetail'))

import CreateOrderModal from './components/CreateOrderModal'
import CreateTaskModal from './components/CreateTaskModal'
import AddClientModal from './components/AddClientModal'
import AddCarrierModal from './components/AddCarrierModal'
import PaymentModal from './components/PaymentModal'
import MobileNav from './components/MobileNav'
import CommandPalette from './components/CommandPalette'
import { useRealtime } from './hooks/useRealtime'
import { Loader } from './components/Loader'
import AuroraBackground from './components/AuroraBackground'
import { iosConfirm } from './components/IOSAlert'

const SEARCH_STORAGE_KEYS = {
  orders: 'search_orders',
  'order-detail': 'search_orders',
  clients: 'search_clients',
  carriers: 'search_carriers',
  leads: 'search_leads',
}

function loadPageSearch(page) {
  const key = SEARCH_STORAGE_KEYS[page]
  if (!key) return ''
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function savePageSearch(page, value) {
  const key = SEARCH_STORAGE_KEYS[page]
  if (!key) return
  try {
    if (value) {
      localStorage.setItem(key, value)
    } else {
      localStorage.removeItem(key)
    }
  } catch {}
}

// Карточки (заявка, клиент, перевозчик, рейс…) — «глубже» списков: вход в них сдвигается вперёд.
const isDetailPage = (p) => typeof p === 'string' && p.endsWith('-detail')
const pageMotion = (page, prev) => {
  if (!prev) return ''
  if (isDetailPage(page)) return ' page-forward'
  if (isDetailPage(prev)) return ' page-back'
  return ''
}

function MainApp({ animateEntry }) {
  const { signOut, user } = useAuth()
  const { show, clearAll } = useToast()
  const role = user?.user?.role
  const isDirector = role === 'director' || role === 'admin'
  const isEgorDir = user?.username === 'egor_dir'
  const isManager = role === 'manager'
  // Managers get their own dashboard (my-dashboard), not the company-wide
  // one — director-only pages redirect here instead.
  const MANAGER_PAGES = ['my-dashboard', 'tasks', 'leads', 'order-detail', 'client-detail', 'carrier-detail']

  const fleetMode = (() => { try { return localStorage.getItem('crm_mode') === 'fleet' } catch { return false } })()
  const managedMode = (() => { try { return localStorage.getItem('crm_mode') === 'managed' } catch { return false } })()
  // ссылка из Telegram-бота: /?p=orders открывает сразу нужный раздел, /?order=123 открывает конкретную заявку
  const urlParams = new URLSearchParams(window.location.search)
  const linked = urlParams.get('p')
  const linkedOrder = urlParams.get('order')
  const batchParam = linked === 'leads' ? urlParams.get('batch') || '' : ''
  const linkedLeadBatch = /^(latest|\d{4}-\d{2}-\d{2})$/.test(batchParam) ? batchParam : ''
  const [managedReload] = useState(() => {
    const target = window.history.state?.managedReload
    if (!isDirector || !target) return null
    if (target.page === 'managed-dashboard' || target.page === 'managed-trips') return target
    return target.page === 'managed-trip-detail' && target.tripId ? target : null
  })
  const [page, setPage] = useState(() =>
    managedReload ? managedReload.page
      : linkedOrder ? 'order-detail'
      : linked === 'mailing' && isDirector ? 'mailing'
      : ['carriers', 'clients', 'plan', 'chats', 'dashboard'].includes(linked) && isDirector ? linked
      : ['managed-dashboard', 'managed-trips'].includes(linked) && isDirector ? linked
      : ['orders', 'finance', 'tasks', 'leads'].includes(linked) && (!isManager || MANAGER_PAGES.includes(linked)) ? linked
      : isManager ? 'my-dashboard' : (fleetMode && isDirector ? 'fleet-trips' : managedMode && isDirector ? 'managed-dashboard' : 'dashboard')
  )
  // направление перехода: в карточку — сдвиг вперёд, из карточки обратно — назад
  const motionRef = useRef({ page: null, cls: '' })
  if (motionRef.current.page !== page) motionRef.current = { page, cls: pageMotion(page, motionRef.current.page) }
  const [selectedOrderId, setSelectedOrderId] = useState(linkedOrder || null)
  const [fullOrder, setFullOrder] = useState(true)
  const [orderEditVersion, setOrderEditVersion] = useState(0)
  const orderDraftRef = useRef(false)
  const orderDetailPaneRef = useRef(null)
  const orderDetailOpen = page === 'order-detail'
  const ordersWorkspace = page === 'orders' || orderDetailOpen
  const canShowOrderList = !isManager
  useEffect(() => {
    const pane = orderDetailPaneRef.current
    if (!pane) return
    pane.scrollTop = 0
    pane.closest('.scroll-area').scrollTop = 0
  }, [orderDetailOpen, selectedOrderId])
  const [selectedClientId, setSelectedClientId] = useState(null)
  const [selectedCarrierId, setSelectedCarrierId] = useState(null)
  // заголовок шапки от открытой карточки; привязан к странице, чтобы не «прилипал» к другим разделам
  const [detailMeta, setDetailMeta] = useState(null)
  const metaFor = p => m => setDetailMeta(m && { ...m, page: p })
  const [selectedFleetTripId, setSelectedFleetTripId] = useState(null)
  const [selectedFleetClientId, setSelectedFleetClientId] = useState(null)
  const [selectedFleetOrderId, setSelectedFleetOrderId] = useState(null)
  const [selectedManagedTripId, setSelectedManagedTripId] = useState(managedReload?.tripId ?? null)
  const [fleetOrderReturn, setFleetOrderReturn] = useState('fleet-trips')
  const [sidebarExpanded, setSidebarExpanded] = useState(true)

  // Modal visibility
  const [showOrderModal, setShowOrderModal] = useState(false)
  const [duplicateData, setDuplicateData] = useState(null)
  const [editOrderData, setEditOrderData] = useState(null)
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [showClientModal, setShowClientModal] = useState(false)
  const [showCarrierModal, setShowCarrierModal] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [paymentModalKind, setPaymentModalKind] = useState('income')
  const [paletteOpen, setPaletteOpen] = useState(false)

  const [search, setSearch] = useState(() => page === 'leads' && linkedLeadBatch ? '' : loadPageSearch(page))
  const [overdueItems, setOverdueItems] = useState([])

  // Refresh triggers — increment to tell the component to re-fetch
  const [dashboardPeriod, setDashboardPeriod] = useState('month')
  const [financePeriod, setFinancePeriod] = useState('all')  // «Финансы» всегда открываются за всё время
  const [availableMonths, setAvailableMonths] = useState([])

  const [ordersKey, setOrdersKey] = useState(0)
  const [tasksKey, setTasksKey] = useState(0)
  const [clientsKey, setClientsKey] = useState(0)
  const [carriersKey, setCarriersKey] = useState(0)
  const [financeKey, setFinanceKey] = useState(0)

  const [allOrders, setAllOrders] = useState([])
  const [counts, setCounts] = useState({ newOrders: 0, pendingTasks: 0, newLeads: 0 })

  // MainApp remounts fresh on every login (AppContent swaps Login <-> MainApp
  // on user change) — but ToastProvider sits above AuthProvider and survives
  // that swap, so without this a previous account's notifications on the
  // same tab would still be sitting in the bell for whoever logs in next.
  useEffect(() => { clearAll() }, [])

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10)
    Promise.all([
      getOrdersFromCache().catch(() => []),
      getTasks().catch(() => []),
    ]).then(([ordersRaw, tasks]) => {
      const orders = Array.isArray(ordersRaw) ? ordersRaw : (ordersRaw?.orders || [])
      setAllOrders(orders)

      const overdueOrders = orders
        .filter(o => o.unload_date && o.unload_date < today && o.status !== 'done' && o.status !== 'cancelled')
        .map(o => ({ type: 'order', id: o.id, label: `Заявка ${o.order_number || o.id}: ${o.route_from || ''} → ${o.route_to || ''}`, date: o.unload_date }))
      const overdueTasks = (Array.isArray(tasks) ? tasks : [])
        .filter(t => t.due_date && t.due_date < today && t.status !== 'done')
        .map(t => ({ type: 'task', id: t.id, label: t.title || t.description || 'Задача', date: t.due_date }))
      setOverdueItems([...overdueOrders, ...overdueTasks].sort((a, b) => a.date.localeCompare(b.date)))

      const newOrders = orders.filter(o => o.status === 'new').length
      const pendingTasks = (Array.isArray(tasks) ? tasks : []).filter(t => t.status === 'pending').length
      setCounts(c => ({ ...c, newOrders, pendingTasks }))
    })
    getDashboard('all').then(d => {
      setCounts(c => ({ ...c, newLeads: d.new_leads || 0 }))
    }).catch(() => {})
  }, [ordersKey, tasksKey])

  // Счётчик новых ответов на рассылку в меню — раз в 2 минуты и при уходе со страницы рассылки
  useEffect(() => {
    if (!isDirector) return
    const load = () => getMailingState()
      .then(s => setCounts(c => ({ ...c, newReplies: s.replies_new || 0 })))
      .catch(() => {})
    load()
    const t = setInterval(load, 120000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirector, page === 'mailing'])

  // Keeps allOrders (what Dashboard reads via preloadedOrders) in sync with
  // the shared ordersStore cache. Without this, a payment_marked websocket
  // event only refreshes the cache Orders.jsx reads from — Dashboard's copy
  // stayed frozen at mount time, so a just-paid order kept showing as still
  // awaiting client payment until a full page reload.
  useEffect(() => subscribeOrders(data => { if (data) setAllOrders(data) }), [])

  // Navigation — the app has no router (page is plain state, the URL never
  // changes), so the browser's back/forward swipe gesture had nowhere to
  // go: with only one real history entry, swiping back just reloaded the
  // document instead of moving between in-app pages. Pushing a history
  // entry on every navigation gives that gesture somewhere to land.
  const pushNavState = next => window.history.pushState({
    selectedFleetTripId, selectedFleetClientId, selectedFleetOrderId, fleetOrderReturn, ...next,
  }, '')

  const openOrder = id => {
    if (orderDetailOpen && id === selectedOrderId) return
    if (!orderDetailOpen) {
      setFullOrder(true)
      setSearch(loadPageSearch('orders'))
    }
    setDetailMeta(null)
    setSelectedOrderId(id)
    setPage('order-detail')
    pushNavState({ page: 'order-detail', selectedOrderId: id, selectedClientId: null, selectedCarrierId: null })
  }
  const openOrderFromList = async id => {
    if (orderDetailOpen && id === selectedOrderId) return
    if (orderDraftRef.current && !(await iosConfirm('Открыть другую заявку? Несохранённые изменения будут потеряны.'))) return
    openOrder(id)
  }

  const openClient = id => {
    setSelectedClientId(id); setPage('client-detail'); setSearch('')
    pushNavState({ page: 'client-detail', selectedOrderId: null, selectedClientId: id, selectedCarrierId: null })
  }
  const openCarrier = id => {
    setSelectedCarrierId(id); setPage('carrier-detail'); setSearch('')
    pushNavState({ page: 'carrier-detail', selectedOrderId: null, selectedClientId: null, selectedCarrierId: id })
  }
  const openFleetTrip = id => {
    setSelectedFleetTripId(id); setPage('fleet-trip-detail'); setSearch('')
    pushNavState({ page: 'fleet-trip-detail', selectedFleetTripId: id, selectedOrderId: null, selectedClientId: null, selectedCarrierId: null })
  }
  const openFleetClient = id => {
    setSelectedFleetClientId(id); setPage('fleet-client-detail'); setSearch('')
    pushNavState({ page: 'fleet-client-detail', selectedFleetClientId: id, selectedOrderId: null, selectedClientId: null, selectedCarrierId: null })
  }
  const openFleetOrder = (id, from = 'fleet-trip-detail') => {
    setSelectedFleetOrderId(id); setFleetOrderReturn(from); setPage('fleet-order-detail'); setSearch('')
    pushNavState({ page: 'fleet-order-detail', selectedFleetOrderId: id, fleetOrderReturn: from, selectedOrderId: null, selectedClientId: null, selectedCarrierId: null })
  }
  const openManagedTrip = id => {
    setSelectedManagedTripId(id); setPage('managed-trip-detail'); setSearch('')
    pushNavState({ page: 'managed-trip-detail', selectedOrderId: null, selectedClientId: null, selectedCarrierId: null, selectedManagedTripId: id })
  }

  const reloadManagedSection = () => {
    const managedReload = { page, tripId: selectedManagedTripId }
    window.history.replaceState({ ...window.history.state, managedReload }, '')
    window.location.reload()
  }

  const handleNav = key => {
    if (key === 'admin' && !isEgorDir) key = 'tasks'
    if (key === 'kudir' && !isDirector) key = 'tasks'
    if (key === 'reports' && !isDirector) key = 'tasks'
    if (key === 'plan' && !isDirector) key = 'tasks'
    if (key.startsWith('managed-') && !isDirector) key = 'tasks'
    if (key === 'mailing' && !isDirector) key = 'tasks'
    if (key === 'chats' && !isDirector) key = 'tasks'
    if (isManager && !MANAGER_PAGES.includes(key)) key = 'my-dashboard'
    setPage(key)
    setSearch(loadPageSearch(key))
    // Keeps the previously-selected order/client/carrier id alive in the
    // pushed history entry (instead of nulling it) so a physical back/swipe
    // gesture lands the list scrolled back to the same row as the in-app
    // "Назад" button does, not just at the top.
    pushNavState({ page: key, selectedOrderId, selectedClientId, selectedCarrierId })
  }

  // Baseline history entry so the very first popstate (from the first
  // back-swipe) has state to restore instead of landing on `null`, then
  // listen for the browser's back/forward (incl. trackpad/edge swipe) and
  // replay it as an in-app navigation instead of a real page transition.
  useEffect(() => {
    window.history.replaceState({ page, selectedOrderId, selectedClientId, selectedCarrierId, selectedManagedTripId }, '')
    const onPopState = (e) => {
      if (!e.state) return
      setPage(e.state.page)
      setSearch(loadPageSearch(e.state.page))
      setSelectedFleetTripId(e.state.selectedFleetTripId ?? null)
      setSelectedFleetClientId(e.state.selectedFleetClientId ?? null)
      setSelectedFleetOrderId(e.state.selectedFleetOrderId ?? null)
      setFleetOrderReturn(e.state.fleetOrderReturn ?? 'fleet-trip-detail')
      setSelectedOrderId(e.state.selectedOrderId ?? null)
      setSelectedClientId(e.state.selectedClientId ?? null)
      setSelectedCarrierId(e.state.selectedCarrierId ?? null)
      setSelectedManagedTripId(e.state.selectedManagedTripId ?? null)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (role !== 'director' && role !== 'admin') return
    const check = async () => {
      const r = await getNotifications().catch(() => null)
      const fresh = r?.notifications || []
      // Marked read on the backend right away (so they don't repeat next
      // poll or in another tab); the bell dropdown is what keeps them
      // visible locally until dismissed — same unified store as every
      // other show() call in the app now uses.
      fresh.forEach(n => {
        show(n.message, { type: 'info' })
        markNotificationRead(n.id).catch(() => {})
      })
    }
    check()
    const t = setInterval(check, 60000)
    return () => clearInterval(t)
  }, [role])

  const handleSearchChange = value => {
    setSearch(value)
    savePageSearch(page, value)
  }

  const openPaymentModal = kind => {
    setPaymentModalKind(kind)
    setShowPaymentModal(true)
  }

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // One shared connection covers Dashboard + Orders. order_updated carries
  // the changed fields (patch) and is applied in place to the shared cache
  // — the subscribeOrders() effect above mirrors that into allOrders, so no
  // network round-trip forces everyone else's list to reload on every edit.
  // payment_marked touches more (payment arrays, computed status, KUDiR) —
  // still a full refetch.
  useRealtime((event) => {
    if (event.type === 'order_updated') {
      patchOrderInCache(event.order_id, event.patch)
    } else if (event.type === 'payment_marked') {
      // Refetches in place instead of nulling the cache + remounting the
      // list — a mounted Orders view keeps showing the current rows and
      // swaps to the updated ones once they land, rather than blocking on
      // a fresh fetch every time anyone (including you) marks a payment.
      refreshOrdersInBackground()
    }
  })

  // Subtle scroll parallax on the aurora orbs — offset via margin, not
  // transform, since transform is already driven by the floatA/floatB
  // CSS animations and a running animation's transform value always wins
  // over one set from JS, so the scroll effect would otherwise be invisible.
  const orbARef = useRef(null)
  const orbBRef = useRef(null)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => { setScrolled(false) }, [page])  // новая страница начинается сверху — заголовок снова большой
  const handleScrollParallax = e => {
    const y = e.currentTarget.scrollTop
    const sc = y > 24
    setScrolled(prev => (prev === sc ? prev : sc))
    if (orbARef.current) orbARef.current.style.marginTop = `${Math.min(y * 0.06, 40)}px`
    if (orbBRef.current) orbBRef.current.style.marginBottom = `${Math.min(y * 0.04, 30)}px`
  }

  return (
    <div id="crm-app" className="app-root">
      <AuroraBackground orbARef={orbARef} orbBRef={orbBRef} />

      <div className={animateEntry ? 'app-frame app-frame-enter' : 'app-frame'}>
        <Sidebar
          page={page}
          expanded={sidebarExpanded}
          onNav={handleNav}
          onToggle={() => setSidebarExpanded(e => !e)}
          counts={counts}
          onSignOut={signOut}
        />

        <main className="app-main">
          <Topbar compact={scrolled} page={page} meta={detailMeta?.page === page ? detailMeta : null} onSignOut={signOut} period={page === 'finance' ? financePeriod : dashboardPeriod} onPeriodChange={page === 'finance' ? setFinancePeriod : setDashboardPeriod} availableMonths={availableMonths} search={search} onSearchChange={handleSearchChange} overdueItems={overdueItems} onOpenOrder={id => openOrder(id)} onNav={handleNav} onOpenPalette={() => setPaletteOpen(true)} />
          <div className={`scroll-area${motionRef.current.cls}`} key={ordersWorkspace ? 'orders-workspace' : page} onScroll={handleScrollParallax}>
            {/* редкие разделы грузятся отдельными кусками при первом открытии */}
            <Suspense fallback={<Loader padding={40} />}>
            {page === 'dashboard' && <Dashboard onNav={handleNav} onOpenOrder={id => openOrder(id)} period={dashboardPeriod} onMonthsLoaded={setAvailableMonths} preloadedOrders={allOrders} />}
            {page === 'my-dashboard' && <ErrorBoundary><ManagerDashboard /></ErrorBoundary>}

            {ordersWorkspace && (
              <div className={`orders-workspace${orderDetailOpen ? ' has-order' : ''}${orderDetailOpen && canShowOrderList && !fullOrder ? ' is-split' : ''}`}>
                {canShowOrderList && (
                  <section className="orders-workspace-list" aria-label="Список заявок">
                    {orderDetailOpen && (
                      <div className="orders-workspace-search">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <circle cx="11" cy="11" r="6.5" />
                          <path d="m16 16 4 4" />
                        </svg>
                        <input type="search" aria-label="Поиск по заявкам" placeholder="Поиск по заявкам" value={search} onChange={event => handleSearchChange(event.target.value)} />
                      </div>
                    )}
                    <Orders
                      onOpenOrder={openOrderFromList}
                      onAddOrder={() => setShowOrderModal(true)}
                      refreshKey={ordersKey}
                      search={search}
                      onClearSearch={() => handleSearchChange('')}
                      activeOrderId={orderDetailOpen ? selectedOrderId : null}
                      scrollToOrderId={orderDetailOpen ? null : selectedOrderId}
                    />
                  </section>
                )}
                {orderDetailOpen && (
                  <section className="orders-workspace-detail" ref={orderDetailPaneRef} aria-label="Карточка заявки">
                    <OrderDetail
                      key={`${selectedOrderId}:${orderEditVersion}`}
                      orderId={selectedOrderId}
                      onMeta={metaFor('order-detail')}
                      onBack={() => handleNav('orders')}
                      orderDraftRef={orderDraftRef}
                      onToggleFullOrder={canShowOrderList ? () => setFullOrder(value => !value) : undefined}
                      fullOrder={fullOrder}
                      onDelete={() => { invalidateOrdersCache(); setOrdersKey(k => k + 1) }}
                      onOpenClient={id => openClient(id)}
                      onOpenCarrier={id => openCarrier(id)}
                      onOpenOrder={id => openOrder(id)}
                      onDuplicate={orderData => { setDuplicateData(orderData); setEditOrderData(null); setShowOrderModal(true) }}
                      onEdit={orderData => { setEditOrderData(orderData); setDuplicateData(null); setShowOrderModal(true) }}
                    />
                  </section>
                )}
              </div>
            )}

            {page === 'finance' && (
              <Finance
                onAddPayment={openPaymentModal}
                refreshKey={financeKey}
                period={financePeriod}
              />
            )}

            {page === 'tasks' && (
              <Tasks
                onAdd={() => setShowTaskModal(true)}
                refreshKey={tasksKey}
                search={search}
              />
            )}

            {page === 'clients' && (
              <Clients
                onOpenClient={openClient}
                onAdd={() => setShowClientModal(true)}
                refreshKey={clientsKey}
                search={search}
              />
            )}
            {page === 'client-detail' && (
              <ClientDetail
                clientId={selectedClientId}
                onMeta={metaFor('client-detail')}
                onBack={() => handleNav('clients')}
                onDelete={() => { setClientsKey(k => k + 1) }}
                onOpenOrder={id => openOrder(id)}
              />
            )}

            {page === 'carriers' && (
              <Carriers
                onOpenCarrier={openCarrier}
                onAdd={() => setShowCarrierModal(true)}
                refreshKey={carriersKey}
                search={search}
              />
            )}
            {page === 'carrier-detail' && (
              <CarrierDetail
                carrierId={selectedCarrierId}
                onMeta={metaFor('carrier-detail')}
                onBack={() => handleNav('carriers')}
                onDelete={() => { setCarriersKey(k => k + 1) }}
                onOpenOrder={id => openOrder(id)}
              />
            )}

            {/* ── Свой автопарк ── */}
            {page === 'fleet-trips' && <ErrorBoundary><FleetTrips onOpenTrip={openFleetTrip} /></ErrorBoundary>}
            {page === 'fleet-trip-detail' && (
              <ErrorBoundary>
                <FleetTripDetail
                  tripId={selectedFleetTripId}
                  onBack={() => handleNav('fleet-trips')}
                  onOpenOrder={id => openFleetOrder(id, 'fleet-trip-detail')}
                />
              </ErrorBoundary>
            )}
            {page === 'fleet-clients' && <ErrorBoundary><FleetClients onOpenClient={openFleetClient} /></ErrorBoundary>}
            {page === 'fleet-client-detail' && (
              <ErrorBoundary>
                <FleetClientDetail
                  clientId={selectedFleetClientId}
                  onBack={() => handleNav('fleet-clients')}
                  onOpenOrder={id => openFleetOrder(id, 'fleet-client-detail')}
                />
              </ErrorBoundary>
            )}
            {page === 'fleet-order-detail' && (
              <ErrorBoundary>
                <FleetOrderDetail
                  orderId={selectedFleetOrderId}
                  onBack={() => setPage(fleetOrderReturn)}
                />
              </ErrorBoundary>
            )}
            {page === 'fleet-vehicles' && <ErrorBoundary><FleetVehicles /></ErrorBoundary>}
            {page === 'fleet-dashboard' && <ErrorBoundary><FleetDashboard onOpenTrip={openFleetTrip} onOpenClient={openFleetClient} onNav={handleNav} /></ErrorBoundary>}
            {page === 'fleet-analytics' && <ErrorBoundary><FleetAnalytics onBack={() => handleNav('fleet-dashboard')} /></ErrorBoundary>}
            {page === 'fleet-plan' && <ErrorBoundary><FleetPlan /></ErrorBoundary>}

            {/* ── Борта в управлении ── */}
            {isDirector && page === 'managed-dashboard' && <ErrorBoundary onRefresh={reloadManagedSection}><ManagedDashboard onOpenTrip={openManagedTrip} onNav={handleNav} /></ErrorBoundary>}
            {isDirector && page === 'managed-trips' && <ErrorBoundary onRefresh={reloadManagedSection}><ManagedTrips onOpenTrip={openManagedTrip} /></ErrorBoundary>}
            {isDirector && page === 'managed-trip-detail' && (
              <ErrorBoundary onRefresh={reloadManagedSection}>
                <ManagedTripDetail
                  tripId={selectedManagedTripId}
                  onBack={() => handleNav('managed-trips')}
                />
              </ErrorBoundary>
            )}

            {page === 'leads' && <Leads initialBatch={linkedLeadBatch} search={search} onClearSearch={() => handleSearchChange('')} />}
            {page === 'trash' && <Trash />}
            {page === 'backups' && <Backups />}
            {page === 'admin' && isEgorDir && <Admin />}
            {page === 'kudir' && isDirector && <Kudir />}
            {page === 'plan' && isDirector && <ErrorBoundary><Plan /></ErrorBoundary>}
            {page === 'reports' && isDirector && <Reports />}
            {page === 'mailing' && isDirector && <ErrorBoundary><Mailing /></ErrorBoundary>}
            {page === 'chats' && isDirector && <ErrorBoundary><Chats /></ErrorBoundary>}
            </Suspense>
          </div>
        </main>
      </div>

      <MobileNav page={page} onNav={handleNav} counts={counts} isManager={isManager} />

      {/* Modals */}
      {showOrderModal && (
        <CreateOrderModal
          onClose={() => { setShowOrderModal(false); setDuplicateData(null); setEditOrderData(null) }}
          onSuccess={() => {
            if (editOrderData?.id === selectedOrderId) setOrderEditVersion(version => version + 1)
            setShowOrderModal(false)
            setDuplicateData(null)
            setEditOrderData(null)
            invalidateOrdersCache()
            setOrdersKey(version => version + 1)
          }}
          initialData={editOrderData || duplicateData}
          editOrderId={editOrderData?.id}
        />
      )}
      {showTaskModal && (
        <CreateTaskModal
          onClose={() => setShowTaskModal(false)}
          onSuccess={() => { setShowTaskModal(false); setTasksKey(k => k + 1) }}
        />
      )}
      {showClientModal && (
        <AddClientModal
          onClose={() => setShowClientModal(false)}
          onSuccess={() => { setShowClientModal(false); setClientsKey(k => k + 1) }}
        />
      )}
      {showCarrierModal && (
        <AddCarrierModal
          onClose={() => setShowCarrierModal(false)}
          onSuccess={() => { setShowCarrierModal(false); setCarriersKey(k => k + 1) }}
        />
      )}
      {showPaymentModal && (
        <PaymentModal
          defaultKind={paymentModalKind}
          onClose={() => setShowPaymentModal(false)}
          onSuccess={() => { setShowPaymentModal(false); setFinanceKey(k => k + 1) }}
        />
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenOrder={id => openOrder(id)}
        onOpenClient={id => openClient(id)}
        onOpenCarrier={id => openCarrier(id)}
        onNav={handleNav}
      />
    </div>
  )
}

function AppContent() {
  const { user, loading, signedInInteractively } = useAuth()
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
        <Loader padding={0} state="breathing" />
      </div>
    )
  }
  if (!user) return <Login />
  return <MainApp animateEntry={signedInInteractively} />
}

export default function App() {
  return (
    <ToastProvider>
      <CelebrationProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </CelebrationProvider>
    </ToastProvider>
  )
}
