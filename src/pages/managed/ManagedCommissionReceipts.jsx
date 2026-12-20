import Select from '../../components/Select'
import CrmButton from '../../components/CrmButton'
import { useRef, useState } from 'react'
import { addManagedCommissionReceipt, voidManagedCommissionReceipt } from '../../api'
import { iosConfirm } from '../../components/IOSAlert'
import { commissionReceipts, formatMoney, managedCurrencies, orderCurrency, receiptAmounts } from './managedMoney'

const labels = { bank: 'На счёт', cash: 'Наличными' }
const dayInMinsk = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Minsk' }).format(new Date())

export default function ManagedCommissionReceipts({ order, commissionRate = 8, legacySettled, onSave }) {
  const rateCurrency = orderCurrency(order)
  const [form, setForm] = useState({ amount: '', currency: rateCurrency, method: 'bank', received_date: dayInMinsk() })
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(null)
  const locked = useRef(false)
  const amounts = receiptAmounts(order)
  const receipts = commissionReceipts(order)
  const myLoad = order.is_my_load !== false
  const expected = myLoad ? (order.commission_expected_minor ?? Math.round((Number(order.rate) || 0) * commissionRate)) : 0
  const applied = amounts[rateCurrency].bank + amounts[rateCurrency].cash
  const legacyRub = legacySettled && rateCurrency === 'RUB'
  if (!myLoad && !receipts.length) return null

  const change = (key, value) => {
    pending.current = null
    setForm(prev => ({ ...prev, [key]: value }))
  }

  async function save(event) {
    event.preventDefault()
    if (locked.current) return
    const amount = form.amount.trim().replace(',', '.')
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setError('Введите положительную сумму, до двух знаков после запятой.')
      return
    }
    locked.current = true
    setBusy(true)
    setError('')
    try {
      pending.current ||= crypto.randomUUID()
      const saved = await addManagedCommissionReceipt(order.id, { ...form, amount, id: pending.current })
      onSave(saved)
      pending.current = null
      setForm(prev => ({ ...prev, amount: '' }))
      setOpen(false)
    } catch (e) {
      setError(e.message || 'Не удалось сохранить')
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  async function voidReceipt(receipt) {
    if (locked.current || !(await iosConfirm('Отменить эту отметку о получении комиссии?'))) return
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError('')
    try {
      onSave(await voidManagedCommissionReceipt(order.id, receipt.id))
    } catch (e) {
      setError(e.message || 'Не удалось отменить')
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  return (
    <section className="managed-order-more" aria-label="Комиссия по заявке">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong>Моя комиссия · {commissionRate}%</strong>
        {myLoad && <CrmButton type="button" className="btn-ghost" onClick={() => setOpen(v => !v)} disabled={busy}>
          {open ? 'Свернуть' : '+ Отметить поступление'}
        </CrmButton>}
      </div>
      {myLoad && <p>Начислено: {formatMoney(expected / 100, rateCurrency)}{legacyRub
        ? ' · Рейс ранее отмечен общим платежом без разбивки'
        : ` · Осталось: ${formatMoney(Math.max(0, expected - applied) / 100, rateCurrency)}`}</p>}
      <p>На счёт: {managedCurrencies.filter(c => c === rateCurrency || amounts[c].bank).map(c => formatMoney(amounts[c].bank / 100, c)).join(' · ')}</p>
      <p>Наличными: {managedCurrencies.filter(c => c === rateCurrency || amounts[c].cash).map(c => formatMoney(amounts[c].cash / 100, c)).join(' · ')}</p>
      {open && <form onSubmit={save} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))', alignItems: 'end', gap: 8, marginBottom: 8 }}>
        <label>Сумма<input className="form-input" inputMode="decimal" required disabled={busy} value={form.amount}
          onChange={e => change('amount', e.target.value)} /></label>
        <label>Валюта<Select aria-label="Валюта" className="form-input" disabled={busy} value={form.currency}
          onChange={e => change('currency', e.target.value)}>{managedCurrencies.map(c => <option key={c}>{c}</option>)}</Select></label>
        <label>Способ<Select aria-label="Способ" className="form-input" disabled={busy} value={form.method}
          onChange={e => change('method', e.target.value)}>{Object.entries(labels).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</Select></label>
        <label>Дата получения<input className="form-input" type="date" disabled={busy} required max={dayInMinsk()}
          value={form.received_date} onChange={e => change('received_date', e.target.value)} /></label>
        {form.currency !== rateCurrency && <small style={{ gridColumn: '1 / -1' }}>Запишется отдельно и не уменьшит остаток в {rateCurrency} без пересчёта.</small>}
        <CrmButton type="submit" className="btn-primary" disabled={busy}>{busy ? 'Сохраняю…' : 'Сохранить'}</CrmButton>
      </form>}
      {error && <p className="managed-order-file-error" role="alert">{error}</p>}
      {receipts.length > 0 && <ul style={{ padding: 0, listStyle: 'none' }}>
        {receipts.map(r => <li key={r.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <time dateTime={r.received_date}>{r.received_date?.split('-').reverse().join('.')}</time>
          <span>{labels[r.method]} · {formatMoney(r.amount_minor / 100, r.currency)}</span>
          <CrmButton type="button" className="btn-ghost" disabled={busy} onClick={() => voidReceipt(r)}>Отменить отметку</CrmButton>
        </li>)}
      </ul>}
    </section>
  )
}
