import { formatMoney, moneyGroup } from './managedMoney'
import CrmButton from '../../components/CrmButton'
import { useState, useEffect } from 'react'
import { getManagedDashboard } from '../../api'
import { CountUp } from '../../components/CountUp'
import { PillBtn } from '../fleet/fleetUi'
import { Loader } from '../../components/Loader'
import Select from '../../components/Select'
import CardGradient from '../../components/CardGradient'
import { mouseOnly } from '../../motion'
import { BarChart } from '../../bklit/charts/bar-chart'
import { Bar } from '../../bklit/charts/bar'
import { BarXAxis } from '../../bklit/charts/bar-x-axis'
import { Grid } from '../../bklit/charts/grid'
import { ChartTooltip } from '../../bklit/charts/tooltip'
import '../../bklit/bklit.css'

const money = v => formatMoney(v)
const fmtDate = v => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? String(v).slice(0, 10) : d.toLocaleDateString('ru-RU') }
const MONTHS_FULL = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const monthLabel = m => { const [y, mo] = String(m).split('-'); return `${MONTHS_FULL[+mo - 1] || mo} ${y}` }
const mShort = m => { const [y, mo] = String(m).split('-'); return `${MONTHS_SHORT[+mo - 1] || mo} ${String(y).slice(2)}` }

function MonthlyChart({ rows, currency = 'RUB' }) {
  if (!rows || rows.length === 0) {
    return <div style={{ fontSize: 12, color: 'var(--text-tertiary)', padding: '20px 0' }}>Пока нет рейсов для графика</div>
  }
  const data = rows.map(r => {
    const amounts = r.currency_totals?.[currency] || (currency === 'RUB' ? r : {})
    return {
      month: mShort(r.month), fullMonth: monthLabel(r.month),
      commission: Math.max(0, amounts.commission_amount || 0),
      total: amounts.total_freight || 0, vat: amounts.vat_freight || 0,
      trips: r.trips_count || 0,
    }
  })
  return (
    <div className="bklit" style={{ height: 220 }}>
      <BarChart data={data} xDataKey="month" aspectRatio="auto" margin={{ left: 8, right: 8, top: 12, bottom: 28 }}>
        <Grid horizontal />
        <Bar dataKey="commission" fill="var(--chart-line-primary)" lineCap="round" />
        <BarXAxis />
        <ChartTooltip
          dotColor={() => 'var(--chart-line-primary)'}
          rows={p => [
            { color: 'var(--chart-line-primary)', label: 'Комиссия', value: formatMoney(p.commission, currency) },
            { color: 'var(--fg-7c3aed)', label: 'Общий фрахт', value: formatMoney(p.total, currency) },
            { color: 'var(--fg-148f48)', label: 'С НДС', value: formatMoney(p.vat, currency) },
          ]}
        />
      </BarChart>
    </div>
  )
}

export default function ManagedDashboard({ onOpenTrip, onNav }) {
  const [d, setD] = useState(null)
  const [month, setMonth] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let current = true
    setLoadError(false)
    getManagedDashboard(month)
      .then(data => { if (current) setD(data) })
      .catch(() => { if (current) setLoadError(true) })
    return () => { current = false }
  }, [month, retry])

  if (loadError) return (
    <div className="card" style={{ padding: 18 }} role="status">
      Не удалось загрузить дашборд. <CrmButton className="btn-ghost" onClick={() => setRetry(value => value + 1)}>Повторить</CrmButton>
    </div>
  )
  if (!d) return <Loader padding={20} />

  const trips = d.trips || []
  const byn = d.currency_totals?.BYN

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 800, fontSize: 22, color: 'var(--ink)' }}>Дашборд</div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Борта в управлении</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <PillBtn variant="edit" icon="plus" onClick={() => onNav?.('managed-trips')}>К рейсам</PillBtn>
          <Select value={month} onChange={e => setMonth(e.target.value)} style={{ height: 38, fontSize: 13 }}>
            <option value="">Всё время</option>
            {(d.months || []).map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </Select>
        </div>
      </div>

      {/* Hero row */}
      <div className="dashboard-big-grid" style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr', gap: 16 }}>
        {/* Синяя карточка: Моя комиссия */}
        <div className="grad-card grad-blue" style={{ padding: '24px 26px' }}>
          <CardGradient tone="blue" />
          <div>
            <div className="grad-kicker">Моя комиссия</div>
            <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 800, fontSize: 40, letterSpacing: '-0.03em', lineHeight: 1, marginTop: 4, color: '#fff' }}>
              <CountUp value={d.commission_amount} />
            </div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 6 }}>RUB{byn?.commission_amount ? ` · ${formatMoney(byn.commission_amount, 'BYN')}` : ''}</div>
            <div style={{ display: 'flex', gap: 24, marginTop: 20 }}>
              <div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', marginBottom: 2 }}>Получено по заявкам</div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{moneyGroup(d, 'commission_paid_sum')}</div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', marginBottom: 2 }}>Остаток по заявкам</div>
                <div style={{ fontWeight: 700, fontSize: 15, color: '#FFE2C2' }}>{moneyGroup(d, 'commission_remaining')}</div>
              </div>
            </div>
            <div style={{ fontSize: 12, marginTop: 8, color: '#fff' }}>
              На счёт: {moneyGroup(d, 'bank_received')}<br />Наличными: {moneyGroup(d, 'cash_received')}
            </div>
          </div>
        </div>

        {/* Общий фрахт кругов */}
        <div className="ios-widget" style={{ padding: '24px 24px' }}>
          <div className="grad-kicker" style={{ color: 'var(--fg-1366f0)' }}>Общий фрахт кругов</div>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 800, fontSize: 30, letterSpacing: '-0.02em', color: 'var(--ink)' }}>
            <CountUp value={d.total_freight} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 6 }}>RUB</div>
          <div style={{ marginTop: 14, fontSize: 12, color: 'var(--text-3)', fontWeight: 600 }}>
            мои загрузки {moneyGroup(d, 'my_freight')}
            {byn?.total_freight > 0 && <div>Фрахт в BYN: {formatMoney(byn.total_freight, 'BYN')}</div>}
          </div>
        </div>

        {/* Отбито по НДС */}
        <div className="ios-widget" style={{ padding: '24px 24px' }}>
          <div className="grad-kicker" style={{ color: 'var(--fg-148f48)' }}>Фрахт с НДС (топливо)</div>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 800, fontSize: 30, letterSpacing: '-0.02em', color: 'var(--ink)' }}>
            <CountUp value={d.vat_freight} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 6 }}>RUB</div>
          <div style={{ marginTop: 14, fontSize: 12, color: 'var(--text-3)', fontWeight: 600 }}>
            топливо отбито: {d.vat_completed_count} из {d.trips_count}
          </div>
        </div>
      </div>

      {/* KPI strip */}
      <div className="dashboard-stat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12 }}>
        {[
          { label: 'Всего рейсов', val: d.trips_count, fmt: v => String(Math.round(v)), color: 'var(--ink)' },
          { label: 'В работе', val: d.active_count, fmt: v => String(Math.round(v)), color: 'var(--fg-1366f0)' },
          { label: 'Закрыто', val: d.closed_count, fmt: v => String(Math.round(v)), color: 'var(--fg-148f48)' },
          { label: 'Выдано авансов', val: d.advances_amount, fmt: money, color: 'var(--fg-d97706)' },
        ].map(item => (
          <div key={item.label} className="ios-widget" style={{ padding: '16px 18px' }}>
            <div style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 600 }}>{item.label}</div>
            <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 800, fontSize: 22, color: item.color, marginTop: 6 }}>
              <CountUp value={item.val} format={item.fmt} />
            </div>
          </div>
        ))}
      </div>

      {/* График по месяцам */}
      <div className="ios-widget" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
            Комиссия по месяцам
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Наведите на столбик для деталей</span>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-3)' }}>RUB</div>
        <MonthlyChart rows={d.by_month || []} />
        {(d.by_month || []).some(row => row.currency_totals?.BYN?.total_freight > 0) && <>
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>BYN</div>
          <MonthlyChart rows={d.by_month} currency="BYN" />
        </>}
      </div>

      {/* Список рейсов за период */}
      <div className="ios-widget" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
            {month ? `Рейсы за ${monthLabel(month)}` : 'Все рейсы'} ({trips.length})
          </div>
          <button
            onClick={() => onNav?.('managed-trips')}
            style={{ background: 'none', border: 'none', color: 'var(--fg-1366f0)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'var(--font-sys)' }}
          >
            Открыть все →
          </button>
        </div>

        {trips.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-3)', padding: '16px 0' }}>
            За выбранный период рейсов нет.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {trips.map(t => (
              <div
                key={t.id}
                onClick={() => onOpenTrip?.(t.id)}
                {...mouseOnly({})}
                style={{
                  display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
                  padding: '12px 14px', borderRadius: 12, cursor: 'pointer',
                  background: 'rgba(var(--ink-rgb), 0.03)',
                  border: '1px solid rgba(var(--ink-rgb), 0.06)',
                }}
              >
                <span style={{
                  padding: '3px 9px', borderRadius: 99, fontSize: 11, fontWeight: 700,
                  background: t.status === 'closed' ? 'rgba(20, 143, 72, 0.12)' : 'rgba(19, 102, 240, 0.12)',
                  color: t.status === 'closed' ? 'var(--fg-148f48)' : 'var(--fg-1366f0)',
                }}>
                  {t.status === 'closed' ? 'Закрыт' : 'В работе'}
                </span>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>
                    {t.name} {t.truck_plate ? `· ${t.truck_plate}` : ''}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
                    {[
                      t.route_summary || 'Маршрут не указан',
                      t.last_unload_date ? `Выгрузка: ${fmtDate(t.last_unload_date)}` : (t.start_date ? `Старт: ${fmtDate(t.start_date)}` : null),
                      `Заявок: ${t.orders_count || 0}`,
                    ].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 12, color: 'var(--text-3)' }}>НДС топливо</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: t.fuel_vat_completed ? 'var(--fg-148f48)' : 'var(--ink)' }}>
                    {money(t.vat_freight)} / {money(t.fuel_vat_plan)}
                  </div>
                </div>
                <div style={{ textAlign: 'right', minWidth: 110 }}>
                  <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Мои {t.commission_rate ?? 8}%</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--fg-1366f0)' }}>
                    {moneyGroup(t, 'commission_amount')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
