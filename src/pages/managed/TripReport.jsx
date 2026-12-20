import Select from '../../components/Select'
import { useState } from 'react'
import GlassDialog from '../../components/GlassDialog'
import ModalScrim from '../../components/ModalScrim'
import ManagedGlassButton from './ManagedGlassButton'
import { formatMoney } from './managedMoney'
import { downloadTrip, methods, reportRows, route, totals } from './tripReportPdf.js'

export default function TripReport({ trip, orders }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sums = rows && totals(rows)
  const close = () => { if (!busy) setRows(null) }
  async function save(items) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await downloadTrip(trip, items)
      setRows(null)
    } catch {
      setError('Не удалось создать PDF. Повторите попытку.')
    } finally { setBusy(false) }
  }

  return <>
    <ManagedGlassButton disabled={!orders.length || busy} onClick={() => {
      setError('')
      const items = reportRows(orders)
      if (totals(items)) save(items)
      else setRows(items)
    }}>{busy ? 'Готовлю…' : 'Скачать PDF'}</ManagedGlassButton>
    {error && !rows && <span role="alert">{error}</span>}
    {rows && <ModalScrim className="dash-modal-scrim" onClick={e => { if (e.target === e.currentTarget) close() }}>
      <GlassDialog className="dash-modal dash-form" label="Отчёт по рейсу" onDismiss={close}
        style={{ maxWidth: 620, padding: 22, display:'flex', flexDirection:'column', gap:14 }}>
        <h2 style={{fontSize:19, fontWeight:700}}>Отчёт по рейсу №{trip.trip_number}</h2>
        <p style={{fontSize:13, color:'var(--text-secondary)'}}>Проверьте способы оплаты. Изменения действуют только для этого PDF.</p>
        <div style={{overflowY:'auto', minHeight:0, maxHeight:'48dvh'}}>
          {rows.map((o,i) => <label key={o.id} className="trip-report-row">
            <span style={{flex:'1 1 190px', overflowWrap:'anywhere'}}>
              <strong>{route(o)}</strong><br/>
              <span style={{color:'var(--text-secondary)'}}>{o.order_number} · {formatMoney(o.minor/100,o.currency)}</span>
            </span>
            <Select aria-label="Способ оплаты" disabled={busy} value={o.method} onChange={e => {
              const method = e.target.value
              setRows(prev => prev.map((row,k) => i === k ? {...row,method} : row))
            }}>
              <option value="" disabled>Уточните оплату</option>
              {Object.entries(methods).map(([key,title]) => <option key={key} value={key}>{title}</option>)}
            </Select>
          </label>)}
        </div>
        {sums ? sums.map(([cash, bank, total]) => <div key={total} className="trip-report-summary">
          <span>Наличные<strong>{cash}</strong></span>
          <span>Безнал<strong>{bank}</strong></span>
          <span>Всего<strong>{total}</strong></span>
        </div>) : <p role="status">{rows.some(row => !row.method)
          ? 'Выберите способ оплаты для каждой заявки. Без НДС возможен и безнал.'
          : 'Проверьте суммы и валюты в заявках.'}</p>}
        {error && <p role="alert">{error}</p>}
        <div style={{display:'flex',justifyContent:'flex-end',gap:10}}>
          <ManagedGlassButton disabled={busy} onClick={close}>Отмена</ManagedGlassButton>
          <ManagedGlassButton accent disabled={!sums || busy} onClick={() => save(rows)}>{busy ? 'Готовлю…' : 'Скачать PDF'}</ManagedGlassButton>
        </div>
      </GlassDialog>
    </ModalScrim>}
  </>
}
