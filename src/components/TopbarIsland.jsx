import { moneyGroup } from '../pages/managed/managedMoney'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getGoals, getOrders, getFleetAnalytics, getFleetGoals, getManagedDashboard, getTasks, getLeads, getLeadsAnalytics, getKudirEntries, getMissingPP } from '../api'
import { motion } from 'motion/react'
import { prefersReducedMotion } from '../motion'
import { dashboardFinancialOrders, unloadDay, summarizeDashboardMargin } from '../dashboardMargin'

// Шапка как Dynamic Island: нажатие на пустое место шапки раскрывает её каплей вниз — сводка своей страницы.

// панель заходит под шапку на столько пикселей: шапка (выше по слою) прикрывает её верх — получается один остров
const TUCK = 22
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const int = v => Math.round(Number(v) || 0).toLocaleString('ru-RU')
const pct = (f, p) => (p ? Math.min(100, Math.round(f / p * 100)) : 0)

// ---- Что показывает шапка на каждой странице: заголовок и 3–4 цифры, без кнопок ----
const nd = s => { s = String(s || ''); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const m = s.match(/^(\d{2})\.(\d{2})\.?(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : '' }
const mg = o => (+o.client_rate || 0) - (+o.carrier_rate || 0)
const dayOf = o => nd(o.unload_date) || nd(o.load_date)
const owedByClient = o => !o.client_paid && !o.client_cash
const owedToCarrier = o => !o.carrier_paid && !o.carrier_cash
const isEmpty = o => +o.client_rate > 0 && (mg(o) < 150 || mg(o) / o.client_rate < 0.15)  // порог «пустой» заявки, как в «Плане»
const sum = (arr, f) => arr.reduce((t, o) => t + f(o), 0)
const fmtDay = d => d ? new Date(d + 'T00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '') : '—'

function buildIsland(page, meta, goals, orders, now, extra = {}) {
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const year = String(now.getFullYear())
  const live = (orders || []).filter(o => o.status !== 'cancelled')
  const inMonth = live.filter(o => dayOf(o).startsWith(month))
  const inYear = live.filter(o => dayOf(o).startsWith(year))
  const ago45 = new Date(now - 45 * 864e5).toISOString().slice(0, 10)
  const MON = MONTHS[now.getMonth()]
  const g = goals || {}
  const plan = () => {
    const day = now.getDate(), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const dashboardOrders = extra.dashboardOrders?.length ? extra.dashboardOrders : orders
    const dashboardMargin = page === 'dashboard' && dashboardOrders
      ? summarizeDashboardMargin(dashboardFinancialOrders(dashboardOrders).filter(order => unloadDay(order).startsWith(month)))
      : null
    const averageMargin = dashboardMargin?.averageMargin ?? (page === 'dashboard' ? null : g.margin_fact)
    return {
      title: `${MON} — план месяца`, sub: goals ? `${pct(g.profit_fact, g.profit_goal)}% выполнено` : 'Загружаю…',
      stats: [
        { label: 'Прибыль', value: `${int(g.profit_fact)} Br`, sub: `из ${int(g.profit_goal)}`, bar: pct(g.profit_fact, g.profit_goal), color: 'var(--fg-1366f0)' },
        { label: 'Рейсы', value: int(g.trips_fact), sub: `из ${int(g.trips_goal)}`, bar: pct(g.trips_fact, g.trips_goal), color: 'var(--fg-7c3aed)' },
        { label: 'Маржа на рейс', value: averageMargin == null ? '—' : `${int(averageMargin)} Br`, sub: `цель ${int(g.margin_goal)}`, bar: pct(averageMargin, g.margin_goal), color: 'var(--fg-d97706)' },
        { label: 'Прогноз на месяц', value: `${int(g.profit_fact ? g.profit_fact / day * days : 0)} Br`, sub: 'по текущему темпу' },
      ],
    }
  }
  if (page === 'mailing') {
    const m = extra.mailing
    if (!m) return { title: 'Рассылка', sub: 'загружаю данные почты…', stats: [] }
    const h = m.health || {}
    return { title: 'Рассылка', sub: m.running ? 'идёт' : (m.state || 'остановлена').toLowerCase(), stats: [
      { label: 'Отправлено сегодня', value: `${m.sent_today || 0} из ${m.limit || 0}`, sub: 'лимит на день', bar: pct(m.sent_today, m.limit), color: 'var(--fg-5856d6)' },
      { label: 'Новые ответы', value: m.replies_new || 0, sub: 'ждут ответа', color: m.replies_new ? 'var(--fg-1e9e5a)' : undefined },
      { label: 'Возвраты за 7 дней', value: `${h.bounce_rate ?? 0}%`, sub: `${h.bounced_7d ?? 0} из ${h.sent_7d ?? 0} писем`, color: (h.bounce_rate || 0) > 5 ? 'var(--fg-d63b30)' : undefined },
      { label: 'В очереди', value: m.queue_new ?? 0, sub: `${m.counts?.sent ?? 0} уже отправлено` },
    ] }
  }
  if (String(page).startsWith('fleet')) {
    const f = extra.fleet
    if (!f) return { title: `Свой автопарк — ${MON.toLowerCase()}`, sub: 'загружаю…', stats: [] }
    const mm = (f.a.by_month || []).find(x => x.month === month) || {}, fg = f.goal || {}
    return { title: `Свой автопарк — ${MON.toLowerCase()}`, sub: f.a.trips_total ? `${f.a.trips_total} рейсов в месяце` : 'рейсов в этом месяце пока нет', stats: [
      { label: 'Прибыль', value: `${int(mm.profit)} Br`, sub: fg.profit_goal ? `из ${int(fg.profit_goal)}` : 'цель не задана', bar: fg.profit_goal ? pct(Math.max(0, mm.profit || 0), fg.profit_goal) : null, color: (mm.profit || 0) < 0 ? 'var(--fg-d63b30)' : 'var(--fg-30b0c7)' },
      { label: 'Рейсы', value: int(f.a.trips_total), sub: fg.trips_goal ? `из ${int(fg.trips_goal)}` : 'цель не задана', bar: fg.trips_goal ? pct(f.a.trips_total, fg.trips_goal) : null, color: 'var(--fg-7c3aed)' },
      { label: 'Выручка', value: `${int(mm.revenue)} Br`, sub: fg.revenue_goal ? `цель ${int(fg.revenue_goal)}` : '' },
      { label: 'Порожний пробег', value: f.a.trips_total ? `${f.a.empty_km_pct}%` : '—', sub: 'чем меньше, тем лучше', color: (f.a.empty_km_pct || 0) > 30 ? 'var(--fg-d97706)' : undefined },
    ] }
  }
  if (String(page).startsWith('managed')) {
    const m = extra.managed
    if (!m) return { title: `Борта в управлении — ${MON.toLowerCase()}`, sub: 'загружаю…', stats: [] }
    const scope = m.scopeLabel || MON.toLowerCase()
    const sub = m.trips_count
      ? (m.scopeLabel ? `всего рейсов: ${m.trips_count}` : `${m.trips_count} рейсов в месяце`)
      : 'рейсов пока нет'
    return { title: `Борта в управлении — ${scope}`, sub, stats: [
      { label: 'Моя комиссия', value: moneyGroup(m, 'commission_amount'), sub: `остаток ${moneyGroup(m, 'commission_remaining')}`, color: 'var(--fg-1366f0)' },
      { label: 'Общий фрахт', value: moneyGroup(m, 'total_freight'), sub: `моих: ${moneyGroup(m, 'my_freight')}`, color: 'var(--fg-7c3aed)' },
      { label: 'Отбито с НДС', value: `${int(m.vat_freight)} ₽`, sub: m.trips_count ? `отбито в ${m.vat_completed_count} из ${m.trips_count}` : 'нет рейсов', color: 'var(--fg-148f48)' },
      { label: 'Рейсы', value: int(m.trips_count), sub: `в работе ${m.active_count || 0} · закрыто ${m.closed_count || 0}` },
    ] }
  }
  if (page === 'tasks') {
    const t = extra.tasks
    if (!t) return { title: 'Задачи', sub: 'загружаю…', stats: [] }
    const today = now.toISOString().slice(0, 10), weekAgo = new Date(now - 7 * 864e5).toISOString()
    const pending = t.filter(x => x.status !== 'done')
    const due = pending.filter(x => (x.due_date || '').slice(0, 10) === today)
    const late = pending.filter(x => x.due_date && x.due_date.slice(0, 10) < today)
    const done = t.filter(x => x.status === 'done' && (x.completed_at || '') >= weekAgo)
    return { title: 'Задачи', sub: `${pending.length} открытых`, stats: [
      { label: 'На сегодня', value: due.length, sub: due.length ? 'нужно сделать' : 'ничего не горит' },
      { label: 'Просрочено', value: late.length, sub: late.length ? 'срок прошёл' : 'всё в срок', color: late.length ? 'var(--fg-d63b30)' : 'var(--fg-1e9e5a)' },
      { label: 'Сделано за неделю', value: done.length, sub: 'закрытых задач' },
      { label: 'Без срока', value: pending.filter(x => !x.due_date).length, sub: 'открытые без даты' },
    ] }
  }
  if (page === 'leads') {
    const l = extra.leads
    if (!l) return { title: 'База обзвона', sub: 'загружаю…', stats: [] }
    const today = now.toISOString().slice(0, 10), nowIso = now.toISOString()
    const active = (l.leads || []).filter(x => !['won', 'lost', 'no_contact'].includes(x.stage))
    const cbToday = active.filter(x => (x.next_call || '').slice(0, 10) === today)
    const cbLate = active.filter(x => x.next_call && x.next_call < nowIso && x.next_call.slice(0, 10) < today)
    const goal = l.goal || 45
    return { title: 'База обзвона', sub: `${(l.leads || []).length} лидов в базе`, stats: [
      { label: 'Звонки сегодня', value: l.calls ?? 0, sub: `из ${goal}`, bar: pct(l.calls, goal), color: 'var(--fg-1366f0)' },
      { label: 'Перезвоны на сегодня', value: cbToday.length, sub: 'назначены на сегодня' },
      { label: 'Просроченные перезвоны', value: cbLate.length, sub: cbLate.length ? 'пора перезвонить' : 'всё вовремя', color: cbLate.length ? 'var(--fg-d63b30)' : undefined },
      { label: 'Ещё не звонили', value: (l.leads || []).filter(x => x.stage === 'new').length, sub: 'новые лиды' },
    ] }
  }
  if (page === 'kudir') {
    const k = extra.kudir
    const q = Math.floor(now.getMonth() / 3) + 1
    if (!k) return { title: `КУДиР — ${q} квартал`, sub: 'загружаю…', stats: [] }
    return { title: `КУДиР — ${q} квартал ${now.getFullYear()}`, sub: 'по датам оплат в книге', stats: [
      { label: 'Доход за квартал', value: `${int(k.income)} Br`, sub: `${k.rows} строк в книге` },
      { label: 'Налог к уплате', value: `${int(k.income * 0.2)} Br`, sub: '20% от дохода', color: 'var(--fg-d97706)' },
      { label: 'Доход за месяц', value: `${int(k.monthIncome)} Br`, sub: MON.toLowerCase() },
      { label: 'Нет ПП', value: k.missing ?? 0, sub: k.missing ? 'оплат без номера ПП' : 'все ПП на месте', color: k.missing ? 'var(--fg-d63b30)' : 'var(--fg-1e9e5a)' },
    ] }
  }
  if (!orders) return plan()

  if (page === 'orders') {
    const m = sum(inMonth, mg), rev = sum(inMonth, o => +o.client_rate || 0)
    const empty = inMonth.filter(isEmpty), owed = live.filter(owedByClient)
    return { title: `Заявки — ${MON.toLowerCase()}`, sub: `${inMonth.length} за месяц`, stats: [
      { label: 'Заявок', value: inMonth.length, sub: 'в этом месяце' },
      { label: 'Маржа', value: `${int(m)} Br`, sub: rev ? `${Math.round(m / rev * 100)}% от выручки` : '' },
      { label: 'Пустых и в минус', value: `${empty.length} из ${inMonth.length}`, sub: 'ниже 150 Br или 15%', color: empty.length / (inMonth.length || 1) > 0.3 ? 'var(--fg-d97706)' : undefined },
      { label: 'Ждём оплату', value: `${int(sum(owed, o => +o.client_rate || 0))} Br`, sub: `${owed.length} заявок` },
    ] }
  }
  if (page === 'finance') {
    const owed = live.filter(owedByClient), late = owed.filter(o => dayOf(o) && dayOf(o) < ago45), toCar = live.filter(owedToCarrier)
    return { title: 'Деньги', sub: 'на сегодня', stats: [
      { label: 'Клиенты должны', value: `${int(sum(owed, o => +o.client_rate || 0))} Br`, sub: `${owed.length} заявок` },
      { label: 'Дольше 45 дней', value: `${int(sum(late, o => +o.client_rate || 0))} Br`, sub: `${late.length} заявок`, color: late.length ? 'var(--fg-d63b30)' : undefined },
      { label: 'Мы должны перевозчикам', value: `${int(sum(toCar, o => +o.carrier_rate || 0))} Br`, sub: `${toCar.length} заявок` },
      { label: `Маржа за ${MON.toLowerCase()}`, value: `${int(sum(inMonth, mg))} Br`, sub: `${inMonth.length} заявок` },
    ] }
  }
  if (page === 'clients') {
    const by = {}
    inYear.forEach(o => { by[o.client_id] = (by[o.client_id] || 0) + mg(o) })
    const totalY = Object.values(by).reduce((a, b) => a + b, 0)
    const top5 = Object.values(by).sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0)
    const last = {}, first = {}
    live.forEach(o => { const d = dayOf(o); if (!d) return; if (!last[o.client_id] || d > last[o.client_id]) last[o.client_id] = d; if (!first[o.client_id] || d < first[o.client_id]) first[o.client_id] = d })
    const ago90 = new Date(now - 90 * 864e5).toISOString().slice(0, 10)
    const ids = Object.keys(last)
    const owed = live.filter(owedByClient)
    return { title: 'Клиенты', sub: `${ids.length} с заявками`, stats: [
      { label: 'Активные', value: `${ids.filter(id => last[id] >= ago90).length} из ${ids.length}`, sub: 'грузились за 90 дней' },
      { label: 'Новые', value: ids.filter(id => first[id].startsWith(month)).length, sub: 'первая заявка в этом месяце' },
      { label: 'Топ-5 клиентов', value: `${totalY ? Math.round(top5 / totalY * 100) : 0}%`, sub: 'маржи за год', color: totalY && top5 / totalY > 0.65 ? 'var(--fg-d97706)' : undefined },
      { label: 'Должны', value: `${int(sum(owed, o => +o.client_rate || 0))} Br`, sub: `${owed.length} заявок` },
    ] }
  }
  if (page === 'carriers') {
    const ids = new Set(live.map(o => o.carrier_id)), month_ = new Set(inMonth.map(o => o.carrier_id))
    const toCar = live.filter(owedToCarrier)
    const top = {}
    inMonth.forEach(o => { top[o.carrier_name] = (top[o.carrier_name] || 0) + 1 })
    const [topName, topN] = Object.entries(top).sort((a, b) => b[1] - a[1])[0] || ['—', 0]
    return { title: 'Перевозчики', sub: `${ids.size} в работе за всё время`, stats: [
      { label: 'Возили в этом месяце', value: month_.size, sub: `${inMonth.length} рейсов` },
      { label: 'Чаще всех', value: topName, sub: topN ? `${topN} рейсов за месяц` : '' },
      { label: 'Мы должны', value: `${int(sum(toCar, o => +o.carrier_rate || 0))} Br`, sub: `${toCar.length} заявок` },
    ] }
  }
  if (page === 'order-detail' && meta?.title) {
    const o = live.find(x => x.order_number === meta.title)
    if (o) {
      const m = mg(o), r = +o.client_rate || 0
      return { title: 'Сводка заявки', sub: '', stats: [
        { label: 'Маржа', value: `${int(m)} Br`, sub: r ? `${Math.round(m / r * 100)}% · ${m < 0 ? 'в минус' : isEmpty(o) ? 'пустая' : 'нормальная'}` : '', color: m < 0 ? 'var(--fg-d63b30)' : isEmpty(o) ? 'var(--fg-d97706)' : 'var(--fg-1e9e5a)' },
        { label: 'Клиент платит', value: `${int(r)} Br`, sub: o.client_paid || o.client_cash ? 'оплачено' : 'ждём оплату', color: o.client_paid || o.client_cash ? 'var(--fg-1e9e5a)' : undefined },
        { label: 'Перевозчику', value: `${int(o.carrier_rate)} Br`, sub: o.carrier_paid || o.carrier_cash ? 'оплачено' : 'не оплачено', color: o.carrier_paid || o.carrier_cash ? 'var(--fg-1e9e5a)' : undefined },
        { label: 'Выгрузка', value: fmtDay(nd(o.unload_date)), sub: o.load_date ? `загрузка ${fmtDay(nd(o.load_date))}` : '' },
      ] }
    }
  }
  if (page === 'client-detail' && meta?.title) {
    const mine = live.filter(o => o.client_name === meta.title)
    if (mine.length) {
      const yearMine = mine.filter(o => dayOf(o).startsWith(year)), allYear = sum(inYear, mg)
      const owed = mine.filter(owedByClient), last = mine.map(dayOf).filter(Boolean).sort().pop()
      return { title: 'Сводка клиента', sub: `${mine.length} заявок за всё время`, stats: [
        { label: `Маржа за ${year}`, value: `${int(sum(yearMine, mg))} Br`, sub: allYear ? `${Math.round(sum(yearMine, mg) / allYear * 100)}% всей маржи` : '' },
        { label: 'Заявок за год', value: yearMine.length, sub: yearMine.length ? `в среднем ${int(sum(yearMine, mg) / yearMine.length)} Br` : '' },
        { label: 'Должен', value: `${int(sum(owed, o => +o.client_rate || 0))} Br`, sub: `${owed.length} заявок`, color: owed.some(o => dayOf(o) < ago45) ? 'var(--fg-d63b30)' : undefined },
        { label: 'Последняя заявка', value: fmtDay(last), sub: '' },
      ] }
    }
  }
  if (page === 'carrier-detail' && meta?.title) {
    const mine = live.filter(o => o.carrier_name === meta.title)
    if (mine.length) {
      const owed = mine.filter(owedToCarrier), last = mine.map(dayOf).filter(Boolean).sort().pop()
      return { title: 'Сводка перевозчика', sub: `${mine.length} рейсов за всё время`, stats: [
        { label: 'Рейсов за год', value: mine.filter(o => dayOf(o).startsWith(year)).length, sub: `${mine.filter(o => dayOf(o).startsWith(month)).length} в этом месяце` },
        { label: 'Мы должны', value: `${int(sum(owed, o => +o.carrier_rate || 0))} Br`, sub: `${owed.length} заявок` },
        { label: 'Маржа на его рейсах', value: `${int(sum(mine, mg))} Br`, sub: `в среднем ${int(sum(mine, mg) / mine.length)} Br` },
        { label: 'Последний рейс', value: fmtDay(last), sub: '' },
      ] }
    }
  }
  return plan()
}

// Стекло сводки раскрывается вниз от края шапки.
const SPRING = { type: 'spring', stiffness: 195, damping: 24.6, restDelta: 0.001 }
// содержимое «материализуется», как стеклянные панели iOS: снимается размытие, текст поднимается на место;
// карточки сводки — по очереди
const BODY = {
  open: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { opacity: { duration: 0.3, delay: 0.12, ease: 'easeOut' }, filter: { duration: 0.35, delay: 0.1, ease: 'easeOut' }, y: SPRING, staggerChildren: 0.04, delayChildren: 0.14 } },
  closed: { opacity: 0, y: -8, filter: 'blur(4px)', transition: { duration: 0.12, ease: 'easeIn' } },
}
const STAT = {
  open: { opacity: 1, y: 0, transition: { opacity: { duration: 0.28 }, y: { type: 'spring', stiffness: 260, damping: 24 } } },
  closed: { opacity: 0, y: -6, transition: { duration: 0.08 } },
}
const INTERACTIVE = 'button, a, input, select, textarea, [role="button"], [role="listbox"], .apple-select'

export function TopbarExpand({ barRef, page, meta, dashboardOrders }) {
  const [mailing, setMailing] = useState(null)
  const [fleet, setFleet] = useState(null)
  const [managed, setManaged] = useState(null)
  const [tasks, setTasks] = useState(null)
  const [leads, setLeads] = useState(null)
  const [kudir, setKudir] = useState(null)
  const [goals, setGoals] = useState(null)
  const [orders, setOrders] = useState(null)
  const [rect, setRect] = useState(null)
  const [open, setOpen] = useState(false)
  const [bodyH, setBodyH] = useState(140)
  const frameRef = useRef(null)
  const bodyRef = useRef(null)
  const now = new Date()
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  // цифры грузим заранее и раз в 5 минут — не в момент раскрытия
  useEffect(() => {
    const load = () => {
      getGoals(month).then(setGoals).catch(() => {})
      getOrders({ limit: 5000, light: true }).then(r => setOrders(Array.isArray(r) ? r : (r?.orders || r?.data || []))).catch(() => {})
    }
    load()
    const t = setInterval(load, 5 * 60 * 1000)
    return () => clearInterval(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Стекло и сводка привязаны к одному прямоугольнику шапки.
  useLayoutEffect(() => {
    const bar = barRef.current
    if (!bar) return
    const main = bar.closest('.app-main')
    const place = () => {
      const { left, top, width, height } = bar.getBoundingClientRect()
      setRect({ left, top, width, height })
      main?.style.setProperty('--topbar-height', `${height}px`)
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(bar)
    window.addEventListener('resize', place)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', place)
      main?.style.removeProperty('--topbar-height')
    }
  }, [barRef])
  // рассылка: берём то, что уже загрузила страница рассылки (почта отвечает долго — второй запрос не нужен)
  useEffect(() => {
    const on = e => setMailing(e.detail)
    window.addEventListener('crm:mailing-state', on)
    return () => window.removeEventListener('crm:mailing-state', on)
  }, [])
  // задачи, обзвон, КУДиР — грузим, только когда открыта их страница, и обновляем раз в 5 минут
  useEffect(() => {
    if (!['tasks', 'leads', 'kudir'].includes(page)) return
    const load = () => {
      if (page === 'tasks') getTasks('all').then(r => setTasks(Array.isArray(r) ? r : [])).catch(() => {})
      // периода «сегодня» в аналитике нет — берём неделю по дням и сегодняшний день
      if (page === 'leads') Promise.all([getLeads(), getLeadsAnalytics('week')])
        .then(([ls, a]) => {
          const today = new Date().toLocaleDateString('sv-SE')
          setLeads({ leads: Array.isArray(ls) ? ls : [], calls: (a?.calls_by_day || []).find(d => d.date === today)?.calls || 0, goal: a?.daily_goal })
        }).catch(() => {})
      if (page === 'kudir') {
        const y = now.getFullYear(), q0 = Math.floor(now.getMonth() / 3) * 3
        const from = `${y}-${String(q0 + 1).padStart(2, '0')}-01`, to = new Date(y, q0 + 3, 0).toISOString().slice(0, 10)
        Promise.all([getKudirEntries(from, to), getMissingPP().catch(() => null)]).then(([r, miss]) => {
          const entries = r?.entries || []
          setKudir({
            income: r?.total_income ?? entries.reduce((t, e) => t + (+e.income_amount || 0), 0),
            rows: entries.filter(e => +e.income_amount > 0).length,
            monthIncome: entries.filter(e => (e.entry_date || '').startsWith(month)).reduce((t, e) => t + (+e.income_amount || 0), 0),
            missing: miss?.total ?? miss?.orders?.length ?? 0,
          })
        }).catch(() => {})
      }
    }
    load()
    const t = setInterval(load, 5 * 60 * 1000)
    return () => clearInterval(t)
  }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  // автопарк — грузим, только когда открыта его страница, и обновляем раз в 5 минут
  useEffect(() => {
    if (!String(page).startsWith('fleet')) return
    const load = () => {
      Promise.all([
        getFleetAnalytics({ date_from: `${month}-01`, date_to: `${month}-31` }),
        getFleetGoals(now.getFullYear()),
      ]).then(([a, g]) => setFleet({ a: a || {}, goal: (g?.months || [])[now.getMonth()] })).catch(() => {})
    }
    load()
    const t = setInterval(load, 5 * 60 * 1000)
    return () => clearInterval(t)
  }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  // борта в управлении — грузим, когда открыта страница или раскрыта шапка
  useEffect(() => {
    if (!String(page).startsWith('managed')) return
    const load = async () => {
      try {
        const cur = await getManagedDashboard(month)
        if (cur && cur.trips_count > 0) {
          setManaged(cur)
        } else {
          const all = await getManagedDashboard('')
          setManaged(all && all.trips_count > 0 ? { ...all, scopeLabel: 'всё время' } : (cur || {}))
        }
      } catch { /* ignore */ }
    }
    load()
    const t = setInterval(load, 5 * 60 * 1000)
    return () => clearInterval(t)
  }, [page, open]) // eslint-disable-line react-hooks/exhaustive-deps

  // высота содержимого — для конечного размера капли (меняется вместе со страницей и цифрами)
  useLayoutEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setBodyH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [rect !== null]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setOpen(false) }, [page])
  // нажатие на пустое место шапки: ручка подсвечивается сразу (pointerdown), переключение — на отпускании
  useEffect(() => {
    const bar = barRef.current
    if (!bar) return
    let pressed = false
    const down = e => { if (e.button === 0 && !e.target.closest(INTERACTIVE)) { pressed = true; bar.classList.add('topbar-pressed') } }
    const up = e => {
      bar.classList.remove('topbar-pressed')
      if (pressed && !e.target.closest(INTERACTIVE)) setOpen(o => !o)
      pressed = false
    }
    const cancel = () => { pressed = false; bar.classList.remove('topbar-pressed') }
    bar.addEventListener('pointerdown', down)
    bar.addEventListener('pointerup', up)
    bar.addEventListener('pointercancel', cancel)
    bar.addEventListener('pointerleave', cancel)
    return () => {
      bar.removeEventListener('pointerdown', down); bar.removeEventListener('pointerup', up)
      bar.removeEventListener('pointercancel', cancel); bar.removeEventListener('pointerleave', cancel)
    }
  }, [barRef])

  // клик мимо и Escape — закрыть
  useEffect(() => {
    if (!open) return
    const away = e => { if (!frameRef.current?.contains(e.target) && !barRef.current?.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!rect) return null
  const island = buildIsland(page, meta, goals, orders, now, { mailing, fleet, managed, tasks, leads, kudir, dashboardOrders })
  const reduce = prefersReducedMotion()
  const fullHeight = rect.height + bodyH
  return createPortal(
    <div ref={frameRef} className="topbar-expand" aria-hidden={!open}
      style={{ left: rect.left, top: rect.top, width: rect.width }}>
      <motion.div
        className="topbar-glass-material topbar-drop"
        style={{ height: fullHeight }}
        initial={false}
        animate={{ clipPath: `inset(0px 0px ${open ? 0 : bodyH}px 0px round 20px)` }}
        transition={reduce ? { duration: 0 } : { duration: open ? 0.3 : 0.23, ease: [0.22, 1, 0.36, 1] }} />
      <motion.div
        ref={bodyRef}
        className="topbar-expand-body"
        style={{ top: rect.height, width: rect.width, pointerEvents: open ? 'auto' : 'none' }}
          initial={false} variants={reduce ? undefined : BODY}
          animate={reduce ? { opacity: open ? 1 : 0 } : open ? 'open' : 'closed'}>
          <div className="topbar-expand-head">
            <b>{island.title}</b>
            {island.sub && <span className="island-muted">{island.sub}</span>}
          </div>
          <div className="topbar-expand-grid">
            {island.stats.map(st => (
              <motion.div key={st.label} className="island-stat" variants={reduce ? undefined : STAT}>
                <div className="island-muted">{st.label}</div>
                <div className="island-stat-v" style={st.color && st.bar == null ? { color: st.color } : undefined}>
                  {st.value}{st.bar != null && st.sub && <span className="island-stat-of"> {st.sub}</span>}
                </div>
                {st.bar != null ? <div className="island-bar"><div style={{ width: `${st.bar}%` }} /></div>
                  : st.sub ? <div className="island-stat-sub">{st.sub}</div> : null}
              </motion.div>
            ))}
          </div>
      </motion.div>
    </div>,
    // в том же слое, что и шапка (.app-frame), — чтобы шапка была над каплей
    barRef.current?.closest('.app-frame') || document.body,
  )
}
