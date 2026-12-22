import ManagedCommissionReceipts from './ManagedCommissionReceipts'
import CrmButton from '../../components/CrmButton'
import ManagedGlassButton from './ManagedGlassButton'
import { GlassCard } from './liquid-glass/glass-card'
import './managedGlass.css'
import { formatMoney, orderCurrency } from './managedMoney'
import { useRef, useState } from 'react'
import { downloadManagedOrderFile, updateManagedOrder } from '../../api'
import GlassDialog from '../../components/GlassDialog'
import ModalScrim from '../../components/ModalScrim'

const fileCardOptics = { borderAlpha: 0, outlineAlpha: 0, mirror: 0, refraction: 0.6 }

function formatDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('.') : value
}

const contactFields = [
  ['Телефон заказчика', 'client_phone'],
  ['Телефон на погрузке', 'pickup_phone'],
  ['Телефон на выгрузке', 'delivery_phone'],
]

function driverText(order) {
  const cargo = [
    order.cargo,
    order.weight_tons && `${order.weight_tons} т`,
    order.volume_m3 && `${order.volume_m3} м³`,
  ].filter(Boolean).join(' · ')
  const contacts = (order.notes || '').split('\n').filter(line =>
    /^\s*(?:контакт(?:ное лицо)?|тел(?:ефон)?\.?) +(?:на +)?(?:погрузке|загрузке|выгрузке|разгрузке)\s*[:—–-]/i.test(line))
  const stop = (label, city, date, address) => {
    const details = [city, formatDate(date), address].filter(Boolean).join(' · ')
    return details && `${label}: ${details}`
  }
  return [
    order.order_number && `Заявка ${order.order_number}`,
    order.client_order_number && `Номер у заказчика: ${order.client_order_number}`,
    stop('Погрузка', order.route_from, order.load_date, order.address_from),
    stop('Выгрузка', order.route_to, order.unload_date, order.address_to),
    cargo && `Груз: ${cargo}`,
    ...contactFields.map(([label, key]) => order[key] && `${label}: ${order[key]}`),
    ...contacts,
  ].filter(Boolean).join('\n')
}

function Details({ rows }) {
  return (
    <dl className="managed-order-modal-details">
      {rows.filter(([, value]) => value).map(([label, value]) => (
        <div key={label} className="party-row"><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  )
}

function phoneLink(value) {
  const number = value?.replace(/[^\d+]/g, '')
  return number && <a href={`tel:${number}`}>{value}</a>
}

function RouteStop({ label, date, address, phone }) {
  return (
    <div className="managed-order-stop">
      <div className="managed-order-stop-heading">
        <h3>{label}</h3>
        {date && <time dateTime={date}>{formatDate(date)}</time>}
      </div>
      {(address || phone) && (
        <div className="managed-order-stop-info">
          {address && <span style={{ whiteSpace: 'pre-wrap' }}>{address}</span>}
          {phoneLink(phone)}
        </div>
      )}
    </div>
  )
}

export default function ManagedOrderDetailModal({ order, onClose, onEdit, onDelete, onMove, onAttachmentSaved, commissionRate, legacySettled }) {
  const [moving, setMoving] = useState(false)
  const [moveError, setMoveError] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [fileError, setFileError] = useState('')
  const [attaching, setAttaching] = useState(false)
  const [copied, setCopied] = useState(false)
  const [manualCopy, setManualCopy] = useState(false)
  const fileInput = useRef(null)
  const money = formatMoney(order.rate, orderCurrency(order))

  async function move() {
    setMoving(true)
    setMoveError('')
    try {
      await onMove()
    } catch (error) {
      setMoveError(error.message || 'Не удалось перенести заявку.')
      setMoving(false)
    }
  }

  async function attach(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setFileError('')
    if (file.size > 10 * 1024 * 1024) {
      setFileError('Файл заявки должен быть не больше 10 МБ.')
      return
    }
    setAttaching(true)
    try {
      onAttachmentSaved(await updateManagedOrder(order.id, {}, file))
    } catch (error) {
      setFileError(error.message)
    } finally {
      setAttaching(false)
    }
  }

  async function copyForDriver() {
    try {
      await navigator.clipboard.writeText(driverText(order))
      setCopied(true)
    } catch {
      setManualCopy(true)
    }
  }

  async function download() {
    setDownloading(true)
    setFileError('')
    try {
      await downloadManagedOrderFile(order.id, order.source_file.name)
    } catch (error) {
      setFileError(error.message)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <ModalScrim className="dash-modal-scrim" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <GlassDialog className="dash-modal managed-order-detail" label="Карточка заявки" onDismiss={onClose}>
        <header className="managed-order-modal-header">
          <div>
            <p>{order.order_number || 'Заявка'}</p>
            <h2>{order.route_from || '—'} → {order.route_to || '—'}</h2>
          </div>
          <CrmButton type="button" className="btn-icon" data-dialog-dismiss aria-label="Закрыть">×</CrmButton>
        </header>

        <section className="managed-order-route" aria-label="Погрузка и выгрузка">
          <RouteStop label="Погрузка" date={order.load_date} address={order.address_from} phone={order.pickup_phone} />
          <RouteStop label="Выгрузка" date={order.unload_date} address={order.address_to} phone={order.delivery_phone} />
        </section>

        <div className="managed-order-resources">
          {(order.client_name || order.client_phone || order.client_contact || order.client_email) && (
            <div className="managed-order-resource">
              <div>
                <span>Заказчик</span>
                {order.client_name && <strong>{order.client_name}</strong>}
                {order.client_contact && <div>{order.client_contact}</div>}
                {order.client_email && <a style={{ overflowWrap: 'anywhere' }} href={'mailto:' + order.client_email}>{order.client_email}</a>}
              </div>
              {phoneLink(order.client_phone)}
            </div>
          )}
          <GlassCard className="managed-order-resource managed-glass-file-card rounded-xl" tint={0.4}
            backdrop=".managed-order-detail" except=".managed-glass-button" optics={fileCardOptics}>
            <div>
              <span>Файл заявки</span>
              {!order.source_file && <small>Не прикреплён</small>}
            </div>
            {order.source_file ? (
              <ManagedGlassButton size="sm" onClick={download} disabled={downloading}>
                {downloading ? 'Скачиваю…' : 'Скачать'}
              </ManagedGlassButton>
            ) : (
              <>
                <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp" hidden onChange={attach} />
                <ManagedGlassButton size="sm" onClick={() => fileInput.current?.click()} disabled={attaching}>
                  {attaching ? 'Прикрепляю…' : 'Прикрепить файл'}
                </ManagedGlassButton>
              </>
            )}
          </GlassCard>
          {fileError && <p className="managed-order-file-error" role="alert">{fileError}</p>}
        </div>

        <ManagedCommissionReceipts key={order.id} order={order} commissionRate={commissionRate} legacySettled={legacySettled} onSave={onAttachmentSaved} />

        <details className="managed-order-more">
          <summary>Подробности заявки</summary>
          <Details rows={[
            ['Номер у заказчика', order.client_order_number],
            ['Владелец груза', order.cargo_owner],
            ['Направление', order.direction === 'backward' ? 'Обратный рейс' : 'Прямой рейс'],
            ['Груз', order.cargo],
            ['Вес', order.weight_tons ? `${order.weight_tons} т` : null],
            ['Объём', order.volume_m3 ? `${order.volume_m3} м³` : null],
            ['Ставка', `${money} · ${order.payment_type === 'vat' ? 'с НДС' : 'без НДС'}`],
            ['Условия оплаты', order.payment_terms],
            ['Загрузка', order.is_my_load === false ? 'Владельца машины' : 'Моя'],
            ['Примечания', order.notes],
          ]} />
          <CrmButton type="button" className="btn-ghost managed-order-delete" disabled={moving} onClick={onDelete}>Удалить заявку</CrmButton>
        </details>

        {manualCopy && <textarea className="form-input" aria-label="Текст для водителя" readOnly
          value={driverText(order)} rows={6} onFocus={event => event.currentTarget.select()} />}

        {moveError && <p role="alert">{moveError}</p>}
        <footer className="managed-order-modal-actions">
          <ManagedGlassButton size="sm" onClick={move} disabled={moving || attaching}>
            {moving ? 'Переношу…' : order.direction === 'backward' ? 'Перенести в прямой рейс' : 'Перенести в обратку'}
          </ManagedGlassButton>
          <ManagedGlassButton size="sm" disabled={moving || attaching} onClick={onEdit}>Изменить</ManagedGlassButton>
          <ManagedGlassButton size="sm" accent className="managed-glass-copy" onClick={copyForDriver}>
            Скопировать для водителя
          </ManagedGlassButton>
          {copied && <span className="managed-order-copy-status" role="status">Скопировано</span>}
        </footer>
      </GlassDialog>
    </ModalScrim>
  )
}
