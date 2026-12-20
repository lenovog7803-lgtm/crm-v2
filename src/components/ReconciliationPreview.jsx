import CrmButton from './CrmButton'
import DocumentAction from './DocumentAction'
import { useEffect, useState } from 'react'
import { generateReconciliation, previewReconciliation } from '../api'
import GlassDialog from './GlassDialog'
import ModalScrim from './ModalScrim'

const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'BYN', currencyDisplay: 'code' })
const formatAmount = value => money.format(Number(value))

function StatementRows({ title, rows, allocations, total }) {
  return (
    <section className="act-preview-section">
      <h3>{title}</h3>
      {rows.length === 0 && <p className="act-preview-muted">Нет операций за период</p>}
      {rows.map((row, index) => {
        const orders = allocations?.[index]
        const content = <><span>{row.doc || 'Заявка'}<small>{row.date}</small></span><strong>{formatAmount(row.sum)}</strong></>
        return orders?.length ? (
          <details key={index}>
            <summary className="act-preview-row" tabIndex={0}>{content}</summary>
            <ul className="act-preview-allocations">
              {orders.map(order => (
                <li key={order.order_id} className="act-preview-row">
                  <span>{order.order_number || 'Заявка без номера'}</span><strong>{formatAmount(order.amount)}</strong>
                </li>
              ))}
            </ul>
          </details>
        ) : <div key={index} className="act-preview-row">{content}</div>
      })}
      <div className="act-preview-row act-preview-total"><span>Итого</span><strong>{formatAmount(total)}</strong></div>
    </section>
  )
}

export default function ReconciliationPreview({ request, onClose, onGenerated }) {
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [stale, setStale] = useState(false)
  const [documentUrl, setDocumentUrl] = useState('')

  useEffect(() => {
    let current = true
    previewReconciliation(request).then(result => {
      if (current) setPreview(result)
    }).catch(() => {
      if (current) setError('Не удалось загрузить предпросмотр.')
    })
    return () => { current = false }
  }, [request, attempt])

  function reload() {
    setError('')
    setStale(false)
    setPreview(null)
    setAttempt(value => value + 1)
  }

  async function generate() {
    setSaving(true)
    setError('')
    try {
      const result = await generateReconciliation({ ...request, preview_revision: preview.revision })
      if (result.url) {
        setDocumentUrl(result.url)
        onGenerated()
      } else {
        throw new Error(result.doc_error || 'Не удалось создать документ.')
      }
    } catch (failure) {
      let detail
      try { detail = JSON.parse(failure.message).detail } catch { /* Network error */ }
      if (typeof detail === 'string' && detail.includes('Обновите предпросмотр')) setStale(true)
      setError(typeof detail === 'string' ? detail : failure.message || 'Не удалось создать документ.')
      throw failure
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalScrim className="dash-modal-scrim" onClick={event => {
      if (event.target === event.currentTarget && !saving) onClose()
    }}>
      <GlassDialog className="dash-modal act-preview" label="Предпросмотр акта сверки" onDismiss={() => { if (!saving) onClose() }}>
        <header className="act-preview-head">
          <div>
            <h2>Предпросмотр акта сверки</h2>
            {preview && <p className="act-preview-muted">{preview.counterparty_name} · {preview.period_label}</p>}
          </div>
          <CrmButton type="button" className="btn-icon" data-dialog-dismiss aria-label="Закрыть" disabled={saving}>×</CrmButton>
        </header>
        {preview ? (
          <>
            <div className="act-preview-row"><span>Начальный остаток</span><strong>{formatAmount(preview.opening_balance)}</strong></div>
            <div className="act-preview-grid">
              <StatementRows title="Начисления" rows={preview.right_rows} total={preview.right_total} />
              <StatementRows title={request.type === 'carrier' ? 'Оплаты перевозчику' : 'Оплаты клиента'}
                rows={preview.left_rows} allocations={preview.payment_allocations} total={preview.left_total} />
            </div>
            <div className="act-preview-row act-preview-balance">
              <span>Конечный остаток{preview.closing_balance !== 0 && <small>{preview.balance_side_text}</small>}</span>
              <strong>{formatAmount(Math.abs(preview.closing_balance))}</strong>
            </div>
          </>
        ) : !error && <p role="status" className="act-preview-muted">Загружаем данные акта…</p>}
        {error && <p role="alert" className="act-preview-error">{error}</p>}
        <footer className="act-preview-actions">
          {documentUrl ? <a className="btn-primary" href={documentUrl} target="_blank" rel="noopener noreferrer">Открыть документ</a>
            : stale || (!preview && error) ? <CrmButton type="button" className="btn-ghost" onClick={reload}>Обновить предпросмотр</CrmButton>
              : preview && <DocumentAction onAction={generate} aria-label="Сформировать акт">Сформировать акт</DocumentAction>}
        </footer>
      </GlassDialog>
    </ModalScrim>
  )
}
