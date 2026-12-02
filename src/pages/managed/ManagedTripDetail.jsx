import GlassDialog from '../../components/GlassDialog'
import ModalScrim from '../../components/ModalScrim'
import React, { useState, useEffect, useCallback } from 'react'
import {
  getManagedTrip, updateManagedTrip, deleteManagedTrip,
  deleteManagedOrder
} from '../../api'
import { useToast } from '../../components/Toast'
import { prepareOrderRecognition } from './recognizeOrderFile'
import ManagedOrderDetailModal from './ManagedOrderDetailModal'
import { ManagedOrderModal } from './ManagedOrderModal'
import { SlidingTabs } from '../../components/SlidingTabs'
import { Loader } from '../../components/Loader'
import { PillBtn } from '../fleet/fleetUi'
import { iosConfirm } from '../../components/IOSAlert'
import { mouseOnly } from '../../motion'

const fieldStyle = {
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid rgba(var(--ink-rgb), 0.14)',
  fontSize: 13,
  background: 'rgba(var(--paper-rgb), 0.8)',
  color: 'var(--ink)',
  boxSizing: 'border-box',
  width: '100%',
  outline: 'none',
  fontFamily: 'var(--font-sys)',
}

const labelStyle = {
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--text-tertiary)',
  marginBottom: 4,
}

function fmtDate(v) {
  if (!v) return '—'
  const d = new Date(v)
  return isNaN(d) ? String(v).slice(0, 10) : d.toLocaleDateString('ru-RU')
}

// Модалка редактирования рейса
function EditManagedTripModal({ trip, onClose, onSaved }) {
  const { show } = useToast()
  const [form, setForm] = useState({
    name: trip.name || '',
    truck_plate: trip.truck_plate || '',
    start_date: trip.start_date || '',
    fuel_vat_plan: trip.fuel_vat_plan || 115000,
    commission_rate: trip.commission_rate != null ? trip.commission_rate : 8,
    advances_amount: trip.advances_amount || 0,
    status: trip.status || 'active',
    notes: trip.notes || '',
  })
  const [saving, setSaving] = useState(false)

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || saving) return
    setSaving(true)
    try {
      const updated = await updateManagedTrip(trip.id, {
        name: form.name.trim(),
        truck_plate: form.truck_plate.trim().toUpperCase(),
        start_date: form.start_date,
        fuel_vat_plan: form.fuel_vat_plan === '' ? 115000 : Number(form.fuel_vat_plan),
        commission_rate: form.commission_rate === '' ? 8 : Number(form.commission_rate),
        advances_amount: Number(form.advances_amount) || 0,
        status: form.status,
        notes: form.notes,
      })
      show('Рейс сохранён', { type: 'success' })
      onSaved(updated)
    } catch (err) {
      show('Ошибка: ' + (err.message || err), { type: 'error' })
      setSaving(false)
    }
  }

  return (
    <ModalScrim onClick={e => { if (e.target === e.currentTarget) onClose() }} className="dash-modal-scrim">
      <GlassDialog onDismiss={onClose} label="Редактирование рейса" className="dash-modal dash-form" style={{ maxWidth: 460, padding: 26 }}>
        <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', marginBottom: 18 }}>
          Настройки кругорейса
        </div>

        <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div style={labelStyle}>Номер и название</div>
            <input value={form.name} onChange={e => set('name', e.target.value)} style={fieldStyle} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div style={labelStyle}>Дата старта</div>
              <input type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} style={fieldStyle} />
            </div>
            <div>
              <div style={labelStyle}>Госномер фуры</div>
              <input value={form.truck_plate} onChange={e => set('truck_plate', e.target.value)} style={{ ...fieldStyle, textTransform: 'uppercase' }} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div style={labelStyle}>План топлива с НДС (₽)</div>
              <input type="number" value={form.fuel_vat_plan} onChange={e => set('fuel_vat_plan', e.target.value)} style={fieldStyle} />
            </div>
            <div>
              <div style={labelStyle}>Комиссия (%)</div>
              <input type="number" step="0.5" value={form.commission_rate} onChange={e => set('commission_rate', e.target.value)} style={fieldStyle} />
            </div>
          </div>

          <div>
            <div style={labelStyle}>Выданный аванс налом (₽)</div>
            <input type="number" value={form.advances_amount} onChange={e => set('advances_amount', e.target.value)} placeholder="0" style={fieldStyle} />
          </div>

          <div>
            <div style={labelStyle}>Примечания</div>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} style={{ ...fieldStyle, height: 60, resize: 'vertical' }} />
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <button type="button" onClick={onClose} className="btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>Отмена</button>
            <button type="submit" disabled={saving || !form.name.trim()} className="btn-primary" style={{ flex: 2, justifyContent: 'center' }}>
              {saving ? 'Сохраняю…' : 'Сохранить'}
            </button>
          </div>
        </form>
      </GlassDialog>
    </ModalScrim>
  )
}

function OrderCard({ order, onOpen }) {
  const dates = [order.load_date, order.unload_date].filter(Boolean).map(fmtDate).join(' → ')
  return (
    <button type="button" className="card managed-order-card" onClick={onOpen}>
      <span className="managed-order-card-top">
        <span className="managed-order-number">{order.order_number || 'Заявка'}</span>
        <span>{order.payment_type === 'vat' ? 'С НДС' : 'Без НДС'}</span>
      </span>
      <span className="managed-order-card-route">
        <strong>{order.route_from || '—'} → {order.route_to || '—'}</strong>
        <strong>{Number(order.rate || 0).toLocaleString('ru-RU')} ₽</strong>
      </span>
      <span className="managed-order-customer">{order.client_name || 'Заказчик не указан'}</span>
      <span className="managed-order-card-tail">
        <span>{dates}</span>
        <span>{order.source_file && 'Файл · '}Открыть <span aria-hidden="true">›</span></span>
      </span>
    </button>
  )
}

export default function ManagedTripDetail({ tripId, onBack }) {
  const { show } = useToast()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [editingTrip, setEditingTrip] = useState(false)
  const [editingOrder, setEditingOrder] = useState(null)
  const [viewingOrder, setViewingOrder] = useState(null)
  const [addDirection, setAddDirection] = useState(null) // 'forward' | 'backward' | null

  const load = useCallback(() => {
    if (!tripId) { setLoading(false); return }
    return getManagedTrip(tripId)
      .then(res => setData(res))
      .catch(e => show('Ошибка: ' + (e.message || e), { type: 'error' }))
      .finally(() => setLoading(false))
  }, [tripId, show])

  useEffect(() => {
    prepareOrderRecognition().catch(() => {})
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <Loader padding={20} />
  if (!data) return (
    <div className="card" style={{ padding: 18 }} role="status">
      Не удалось открыть рейс. <button className="btn-ghost" onClick={onBack}>К рейсам</button>
    </div>
  )

  const { trip, forward = [], backward = [] } = data

  const vatPlan = Number(trip.fuel_vat_plan ?? 115000)
  const vatFact = Number(trip.vat_freight) || 0
  const vatRemaining = Number(trip.fuel_vat_remaining) || 0
  const vatCompleted = Boolean(trip.fuel_vat_completed)
  const vatPct = vatPlan > 0 ? Math.min(100, Math.round((vatFact / vatPlan) * 100)) : 100

  const totalFreight = Number(trip.total_freight) || 0
  const myFreight = Number(trip.my_freight) || 0
  const commRate = Number(trip.commission_rate ?? 8)
  const commAmount = Number(trip.commission_amount) || 0
  const advances = Number(trip.advances_amount) || 0
  const commRemaining = Number(trip.commission_remaining) || 0
  const isPaid = Boolean(trip.commission_paid)

  // Переключение статуса выплаты комиссии
  const toggleCommissionPaid = async () => {
    try {
      const nextPaid = !isPaid
      await updateManagedTrip(tripId, { commission_paid: nextPaid })
      setData(prev => ({
        ...prev,
        trip: { ...prev.trip, commission_paid: nextPaid }
      }))
      show(nextPaid ? 'Отмечено: комиссия получена' : 'Отметка снята', { type: 'info' })
    } catch (e) {
      show('Ошибка: ' + (e.message || e), { type: 'error' })
    }
  }

  // Переключение статуса рейса
  const handleStatusChange = async (newStatus) => {
    try {
      await updateManagedTrip(tripId, { status: newStatus })
      setData(prev => ({
        ...prev,
        trip: { ...prev.trip, status: newStatus }
      }))
    } catch (e) {
      show('Ошибка: ' + (e.message || e), { type: 'error' })
    }
  }

  // Удаление рейса
  const handleRemoveTrip = async () => {
    if (!(await iosConfirm('Удалить рейс со всеми заявками?'))) return
    try {
      await deleteManagedTrip(tripId)
      show('Рейс удалён', { type: 'info' })
      onBack()
    } catch (e) {
      show('Ошибка: ' + (e.message || e), { type: 'error' })
    }
  }

  // Удаление заявки
  const handleDeleteOrder = async (orderId) => {
    if (!(await iosConfirm('Удалить заявку из этого рейса?'))) return
    try {
      await deleteManagedOrder(orderId)
      setViewingOrder(null)
      show('Заявка удалена', { type: 'info' })
      load()
    } catch (e) {
      show('Ошибка: ' + (e.message || e), { type: 'error' })
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Шапка: Кнопка назад, название, госномер, действия */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <PillBtn variant="neutral" icon="back" onClick={onBack}>
          Все рейсы
        </PillBtn>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'var(--font-sys)', fontWeight: 800, fontSize: 20, color: 'var(--ink)' }}>
              {trip.name || `Рейс №${trip.trip_number}`}
            </span>
            {trip.truck_plate && (
              <span style={{
                fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 700,
                background: 'rgba(var(--ink-rgb), 0.06)', color: 'var(--text-secondary)',
                padding: '2px 8px', borderRadius: 8,
              }}>
                {trip.truck_plate}
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
            Старт: {fmtDate(trip.start_date)} · Заявок: {data.orders?.length || 0}
          </div>
        </div>

        <PillBtn variant="edit" icon="edit" onClick={() => setEditingTrip(true)}>
          Настройки рейса
        </PillBtn>
        <PillBtn variant="delete" icon="delete" onClick={handleRemoveTrip}>
          Удалить
        </PillBtn>
      </div>

      {/* Переключатель статуса рейса («В работе» / «Закрыт») */}
      <div style={{ maxWidth: 260 }}>
        <SlidingTabs
          options={[
            { key: 'active', label: 'В работе' },
            { key: 'closed', label: 'Закрыт' },
          ]}
          value={trip.status || 'active'}
          onChange={handleStatusChange}
          fontSize={12}
        />
      </div>

      {/* ── Верхний дашборд из 4 карточек Apple Liquid Glass ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
        {/* Карточка 1: Отбивка топлива (НДС) */}
        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-tertiary)' }}>
                ОТБИВКА ТОПЛИВА (НДС)
              </span>
              <span style={{
                fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 9999,
                background: vatCompleted ? 'rgba(var(--rgb-30-158-90), 0.12)' : 'rgba(var(--rgb-19-102-240), 0.1)',
                color: vatCompleted ? 'var(--fg-1e9e5a)' : 'var(--fg-1366f0)',
              }}>
                {vatPct}%
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 8 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 20, fontWeight: 700, color: vatCompleted ? 'var(--fg-1e9e5a)' : 'var(--ink)' }}>
                {vatFact.toLocaleString('ru-RU')}
              </span>
              <span style={{ fontSize: 13, color: 'var(--text-tertiary)' }}>
                / {vatPlan.toLocaleString('ru-RU')} ₽
              </span>
            </div>

            {/* Прогресс-бар */}
            <div style={{ width: '100%', height: 6, background: 'rgba(var(--ink-rgb), 0.08)', borderRadius: 99, overflow: 'hidden', marginBottom: 10 }}>
              <div style={{
                width: `${vatPct}%`, height: '100%',
                background: vatCompleted ? 'var(--fg-1e9e5a)' : 'var(--fg-1366f0)',
                borderRadius: 99, transition: 'width 0.3s ease',
              }} />
            </div>
          </div>

          <div>
            {vatCompleted ? (
              <div style={{
                padding: '6px 10px', borderRadius: 8,
                background: 'rgba(var(--rgb-30-158-90), 0.1)',
                color: 'var(--fg-1e9e5a)', fontSize: 12, fontWeight: 600,
                display: 'flex', alignItems: 'center', gap: 6,
              }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--fg-1e9e5a)' }} />
                Топливо отбито (можно брать нал)
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Осталось добрать с НДС: <b style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink)' }}>{vatRemaining.toLocaleString('ru-RU')} ₽</b>
              </div>
            )}
          </div>
        </div>

        {/* Карточка 2: Общий фрахт круга */}
        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: 8 }}>
              ОБЩИЙ ФРАХТ КРУГА
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 22, fontWeight: 800, color: 'var(--ink)', marginBottom: 4 }}>
              {totalFreight.toLocaleString('ru-RU')} ₽
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Всего заявок в рейсе: {data.orders?.length || 0}
            </div>
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', paddingTop: 10, borderTop: '1px solid rgba(var(--ink-rgb), 0.06)' }}>
            Включает как ваши загрузки, так и загрузки хозяина
          </div>
        </div>

        {/* Карточка 3: Фрахт моих загрузок */}
        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: 8 }}>
              ФРАХТ МОИХ ЗАГРУЗОК
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 22, fontWeight: 800, color: 'var(--fg-1366f0)', marginBottom: 4 }}>
              {myFreight.toLocaleString('ru-RU')} ₽
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Заявок под {commRate}% комиссии: {data.orders?.filter(o => o.is_my_load !== false).length || 0}
            </div>
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', paddingTop: 10, borderTop: '1px solid rgba(var(--ink-rgb), 0.06)' }}>
            База для начисления комиссии
          </div>
        </div>

        {/* Карточка 4: Моя комиссия */}
        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-tertiary)' }}>
                МОИ {commRate}% НАЛОМ
              </span>

              {/* Кнопка статуса выплаты */}
              <button
                onClick={toggleCommissionPaid}
                className="btn-bare"
                style={{
                  fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 9999,
                  background: isPaid ? 'rgba(var(--rgb-30-158-90), 0.12)' : 'rgba(var(--rgb-217-119-6), 0.12)',
                  color: isPaid ? 'var(--fg-1e9e5a)' : 'var(--fg-d97706)',
                  cursor: 'pointer',
                }}
              >
                {isPaid ? '✓ Забрал' : 'Не забрал'}
              </button>
            </div>

            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 22, fontWeight: 800, color: 'var(--fg-1366f0)', marginBottom: 4 }}>
              {commAmount.toLocaleString('ru-RU')} ₽
            </div>

            {advances > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 2 }}>
                Выдано авансом: <span style={{ fontFamily: 'var(--font-mono)' }}>{advances.toLocaleString('ru-RU')} ₽</span>
              </div>
            )}
          </div>

          <div style={{ paddingTop: 8, borderTop: '1px solid rgba(var(--ink-rgb), 0.06)' }}>
            <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>Остаток на руки: </span>
            <b style={{ fontFamily: 'var(--font-mono)', fontSize: 14, color: commRemaining > 0 ? 'var(--ink)' : 'var(--fg-1e9e5a)' }}>
              {commRemaining.toLocaleString('ru-RU')} ₽
            </b>
          </div>
        </div>
      </div>

      {/* ── Нижний блок: Заявки кругорейса ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))', gap: 18 }}>
        {/* Секция: Прямой рейс */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>
              Прямой рейс ({forward.length})
            </div>
            <button
              onClick={() => setAddDirection('forward')}
              className="btn-ghost"
              style={{ padding: '6px 12px', fontSize: 12, borderRadius: 8, color: 'var(--fg-1366f0)' }}
            >
              + Заявка на прямой
            </button>
          </div>

          {forward.length === 0 ? (
            <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>
              Нет заявок на прямом направлении
            </div>
          ) : (
            forward.map(order => (
              <OrderCard
                key={order.id}
                order={order}
                onOpen={() => setViewingOrder(order)}
              />
            ))
          )}
        </div>

        {/* Секция: Обратка */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>
              Обратка ({backward.length})
            </div>
            <button
              onClick={() => setAddDirection('backward')}
              className="btn-ghost"
              style={{ padding: '6px 12px', fontSize: 12, borderRadius: 8, color: 'var(--fg-1366f0)' }}
            >
              + Заявка на обратку
            </button>
          </div>

          {backward.length === 0 ? (
            <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>
              Нет заявок на обратном направлении
            </div>
          ) : (
            backward.map(order => (
              <OrderCard
                key={order.id}
                order={order}
                onOpen={() => setViewingOrder(order)}
              />
            ))
          )}
        </div>
      </div>

      {/* Модалка настроек рейса */}
      {editingTrip && (
        <EditManagedTripModal
          trip={trip}
          onClose={() => setEditingTrip(false)}
          onSaved={() => {
            setEditingTrip(false)
            load()
          }}
        />
      )}

      {/* Модалка добавления заявки */}
      {addDirection && (
        <ManagedOrderModal
          tripId={tripId}
          direction={addDirection}
          onClose={() => setAddDirection(null)}
          onSaved={() => {
            setAddDirection(null)
            load()
          }}
        />
      )}

      {viewingOrder && (
        <ManagedOrderDetailModal order={viewingOrder}
          onClose={() => setViewingOrder(null)}
          onAttachmentSaved={saved => {
            setViewingOrder(current => current?.id === saved.id ? saved : current)
            load()
          }}
          onEdit={() => { setEditingOrder(viewingOrder); setViewingOrder(null) }}
          onDelete={() => handleDeleteOrder(viewingOrder.id)} />
      )}

      {/* Модалка редактирования заявки */}
      {editingOrder && (
        <ManagedOrderModal
          tripId={tripId}
          order={editingOrder}
          direction={editingOrder.direction}
          onClose={() => setEditingOrder(null)}
          onSaved={() => {
            setEditingOrder(null)
            load()
          }}
        />
      )}
    </div>
  )
}
