import { moneyGroup } from './managedMoney'
import CrmButton from '../../components/CrmButton'
import ManagedGlassButton from './ManagedGlassButton'
import './managedGlass.css'
import GlassDialog from '../../components/GlassDialog'
import ModalScrim from '../../components/ModalScrim'
import React, { useState, useEffect, useRef } from 'react'
import { getManagedTrips, createManagedTrip } from '../../api'
import { useToast } from '../../components/Toast'
import { mouseOnly } from '../../motion'
import { Loader } from '../../components/Loader'
import { EmptyState } from '../../components/EmptyState'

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

const MONTHS_RU = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const monthKey = t => String(t.last_unload_date || t.start_date || t.created_at || '').slice(0, 7)
const monthTitle = k => {
  if (!k) return 'Без даты'
  const [y, m] = k.split('-')
  return `${MONTHS_RU[+m - 1] || m} ${y}`
}

function groupByMonth(trips) {
  const map = new Map()
  for (const t of trips) {
    const k = monthKey(t)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(t)
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1))
}

function CreateManagedTripModal({ onClose, onCreated }) {
  const { show } = useToast()
  const todayStr = new Date().toISOString().slice(0, 10)

  const [form, setForm] = useState({
    name: '',
    start_date: todayStr,
    truck_plate: '',
    fuel_vat_plan: 115000,
    commission_rate: 8,
  })
  const [saving, setSaving] = useState(false)

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const save = async () => {
    if (saving) return
    setSaving(true)
    try {
      const trip = await createManagedTrip({
        name: form.name.trim(),
        start_date: form.start_date,
        truck_plate: form.truck_plate.trim().toUpperCase(),
        fuel_vat_plan: form.fuel_vat_plan === '' ? 115000 : Number(form.fuel_vat_plan),
        commission_rate: form.commission_rate === '' ? 8 : Number(form.commission_rate),
      })
      onCreated(trip)
    } catch (e) {
      show('Ошибка: ' + (e.message || e), { type: 'error' })
      setSaving(false)
    }
  }

  return (
    <ModalScrim onClick={e => { if (e.target === e.currentTarget) onClose() }} className="dash-modal-scrim">
      <GlassDialog onDismiss={onClose} label="Новый кругорейс" className="dash-modal dash-form" style={{ maxWidth: 460, padding: 26 }}>
        <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', marginBottom: 18 }}>
          Новый кругорейс
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 22 }}>
          <div>
            <div style={labelStyle}>Номер и название рейса</div>
            <input
              autoFocus
              value={form.name}
              onChange={e => set('name', e.target.value)}
              placeholder="Номер присвоится автоматически"
              style={fieldStyle}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div style={labelStyle}>Дата старта</div>
              <input
                type="date"
                value={form.start_date}
                onChange={e => set('start_date', e.target.value)}
                style={fieldStyle}
              />
            </div>
            <div>
              <div style={labelStyle}>Госномер фуры</div>
              <input
                value={form.truck_plate}
                onChange={e => set('truck_plate', e.target.value)}
                placeholder="АТ 8824-7"
                style={{ ...fieldStyle, textTransform: 'uppercase' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div style={labelStyle}>План топлива по НДС (₽)</div>
              <input
                type="number"
                value={form.fuel_vat_plan}
                onChange={e => set('fuel_vat_plan', e.target.value)}
                placeholder="115000"
                style={fieldStyle}
              />
            </div>
            <div>
              <div style={labelStyle}>Моя комиссия (%)</div>
              <input
                type="number"
                step="0.5"
                value={form.commission_rate}
                onChange={e => set('commission_rate', e.target.value)}
                placeholder="8"
                style={fieldStyle}
              />
            </div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.4 }}>
            Комиссия начисляется на сумму ваших загрузок. План по топливу отбивается ставками с НДС.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <CrmButton onClick={onClose} className="btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>
            Отмена
          </CrmButton>
          <CrmButton
            onClick={save}
            disabled={saving}
            className="btn-primary"
            style={{ flex: 2, justifyContent: 'center' }}
          >
            {saving ? 'Создаю…' : 'Создать рейс'}
          </CrmButton>
        </div>
      </GlassDialog>
    </ModalScrim>
  )
}

export default function ManagedTrips({ onOpenTrip }) {
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const localPreview = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  const glassPreview = localPreview && new URLSearchParams(window.location.search).get('glass') === 'liquidgl'
  const toolbarRef = useRef(null)

  useEffect(() => {
    if (!glassPreview || loading || loadError || showCreate) return
    const toolbar = toolbarRef.current
    const viewport = toolbar?.closest('.scroll-area')
    if (!viewport) return
    let cancelled = false
    let lens
    const start = window.setTimeout(async () => {
      try {
        const { default: liquidGL } = await import('liquid-gl')
        if (cancelled) return
        viewport.classList.add('managed-trips-glass-source')
        lens = liquidGL({
          target: '.managed-trips-glass-lens',
          snapshot: '.managed-trips-glass-source',
          zIndex: 1,
          resolution: 1,
          refraction: 0.035,
          bevelDepth: 0.085,
          bevelWidth: 0.16,
          frost: 8,
          tint: getComputedStyle(toolbar).getPropertyValue('--managed-glass-tint').trim(),
          reveal: 'none',
          shadow: false,
          specular: false,
        })
      } catch {
        // The CSS glass remains visible when the renderer cannot start.
      }
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(start)
      lens?.destroy()
      viewport.classList.remove('managed-trips-glass-source')
    }
  }, [glassPreview, loading, loadError, showCreate])

  const load = () => {
    setLoading(true)
    setLoadError(false)
    getManagedTrips()
      .then(r => setTrips(r.trips || []))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <div>
      <div ref={toolbarRef} className={glassPreview ? 'managed-trips-toolbar managed-trips-toolbar-preview' : 'managed-trips-toolbar'}
        data-liquid-ignore={glassPreview ? '' : undefined}>
        {glassPreview && <div className="managed-trips-glass-lens" aria-hidden="true" />}
        <div>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 22, color: 'var(--ink)' }}>
            Борта в управлении
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
            <a href="https://docs.google.com/spreadsheets/d/1qtuq4IZfyWlcT4G_o__xfLLbd7Yd4x8zaej6otoP5rc/edit"
              target="_blank" rel="noopener noreferrer" style={{ color: 'var(--fg-1366f0)', fontWeight: 600 }}>
              Реестр рейсов в Google Таблицах ↗
            </a>
          </div>
        </div>
        <ManagedGlassButton onClick={() => setShowCreate(true)} accent pull disabled={loadError || loading}>
          + Новый рейс
        </ManagedGlassButton>
      </div>

      {loading ? (
        <Loader padding={20} />
      ) : loadError ? (
        <div className="card" style={{ padding: 18 }} role="status">
          Не удалось загрузить рейсы. <CrmButton className="btn-ghost" onClick={load}>Повторить</CrmButton>
        </div>
      ) : trips.length === 0 ? (
        <div className="card">
          <EmptyState
            title="Нет кругорейсов"
            subtitle="Создайте первый рейс чужой фуры для учёта загрузок, отбивки топлива по НДС и расчёта комиссии"
          />
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {groupByMonth(trips).map(([mk, monthTrips]) => (
            <div key={mk}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: 12 }}>
                {monthTitle(mk)} · {monthTrips.length}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))', gap: 14 }}>
                {monthTrips.map(t => {
                  const vatPlan = Number(t.fuel_vat_plan) || 115000
                  const vatFact = Number(t.vat_freight) || 0
                  const vatPct = vatPlan > 0 ? Math.min(100, Math.round((vatFact / vatPlan) * 100)) : 100
                  const vatDone = vatFact >= vatPlan
                  const isClosed = t.status === 'closed'

                  return (
                    <div
                      key={t.id}
                      className="card"
                      onClick={() => onOpenTrip(t.id)}
                      style={{ padding: 18, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 12 }}
                      onPointerEnter={mouseOnly(e => {
                        e.currentTarget.style.transform = 'translateY(-2px)'
                        e.currentTarget.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,0.9), 0 20px 50px -20px rgba(20,30,55,0.25)'
                      })}
                      onPointerLeave={mouseOnly(e => {
                        e.currentTarget.style.transform = 'none'
                        e.currentTarget.style.boxShadow = ''
                      })}
                    >
                      {/* Верхняя строка: Название, госномер и статус */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
                              {t.name || `Рейс №${t.trip_number}`}
                            </span>
                            {t.truck_plate && (
                              <span style={{
                                fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 600,
                                background: 'rgba(var(--ink-rgb), 0.06)', color: 'var(--text-secondary)',
                                padding: '1px 6px', borderRadius: 6,
                              }}>
                                {t.truck_plate}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 2 }}>
                            {[
                              `Старт: ${fmtDate(t.start_date)}`,
                              t.last_unload_date && `Выгрузка: ${fmtDate(t.last_unload_date)}`,
                              t.orders_count ? `Заявок: ${t.orders_count}` : null,
                            ].filter(Boolean).join(' · ')}
                          </div>
                        </div>

                        <span style={{
                          fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 9999,
                          display: 'inline-flex', alignItems: 'center', gap: 5,
                          background: isClosed ? 'rgba(var(--ink-rgb), 0.05)' : 'rgba(var(--rgb-19-102-240), 0.08)',
                          color: isClosed ? 'var(--text-secondary)' : 'var(--fg-1366f0)',
                          border: `1px solid ${isClosed ? 'rgba(var(--ink-rgb), 0.08)' : 'rgba(var(--rgb-19-102-240), 0.2)'}`,
                        }}>
                          <span style={{
                            width: 5, height: 5, borderRadius: '50%',
                            background: isClosed ? 'var(--text-tertiary)' : 'var(--fg-1366f0)',
                          }} />
                          {isClosed ? 'Закрыт' : 'В работе'}
                        </span>
                      </div>

                      {/* Общий фрахт */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 6, borderTop: '1px solid rgba(var(--ink-rgb), 0.06)' }}>
                        <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>Общий фрахт круга:</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 17, fontWeight: 700, color: 'var(--ink)' }}>
                          {moneyGroup(t, 'total_freight')}
                        </span>
                      </div>

                      {/* Отбивка НДС и Комиссия */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {/* Карточка НДС */}
                        <div style={{
                          background: 'rgba(var(--ink-rgb), 0.03)',
                          border: '1px solid rgba(var(--ink-rgb), 0.06)',
                          borderRadius: 10, padding: '8px 10px',
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>НДС топливо</span>
                            <span style={{ fontSize: 10, fontWeight: 600, color: vatDone ? 'var(--fg-1e9e5a)' : 'var(--text-secondary)' }}>
                              {vatPct}%
                            </span>
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 700, color: vatDone ? 'var(--fg-1e9e5a)' : 'var(--ink)' }}>
                            {vatFact.toLocaleString('ru-RU')} / {(vatPlan / 1000).toFixed(0)}k ₽
                          </div>
                          <div style={{ width: '100%', height: 3, background: 'rgba(var(--ink-rgb), 0.08)', borderRadius: 99, marginTop: 6, overflow: 'hidden' }}>
                            <div style={{
                              width: `${vatPct}%`, height: '100%',
                              background: vatDone ? 'var(--fg-1e9e5a)' : 'var(--fg-1366f0)',
                              borderRadius: 99, transition: 'width 0.3s ease',
                            }} />
                          </div>
                        </div>

                        {/* Карточка 8% */}
                        <div style={{
                          background: 'rgba(var(--ink-rgb), 0.03)',
                          border: '1px solid rgba(var(--ink-rgb), 0.06)',
                          borderRadius: 10, padding: '8px 10px',
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>Мои {t.commission_rate ?? 8}%</span>
                            <span style={{
                              fontSize: 9, fontWeight: 600, padding: '1px 5px', borderRadius: 4,
                              background: t.commission_paid ? 'rgba(var(--rgb-30-158-90), 0.1)' : 'rgba(var(--rgb-217-119-6), 0.1)',
                              color: t.commission_paid ? 'var(--fg-1e9e5a)' : 'var(--fg-d97706)',
                            }}>
                              {t.commission_paid ? 'Старая отметка' : 'По заявкам'}
                            </span>
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 700, color: 'var(--fg-1366f0)' }}>
                            {moneyGroup(t, 'commission_amount')}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 4 }}>
                            фрахт: {moneyGroup(t, 'my_freight')}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <CreateManagedTripModal
          onClose={() => setShowCreate(false)}
          onCreated={trip => {
            setTrips(prev => [trip, ...prev])
            setShowCreate(false)
            onOpenTrip(trip.id)
          }}
        />
      )}
    </div>
  )
}
