import Select from '../../components/Select'
import CrmButton from '../../components/CrmButton'
import GlassDialog from '../../components/GlassDialog'
import ModalScrim from '../../components/ModalScrim'
import React, { useEffect, useRef, useState } from 'react'
import { createManagedOrder, getManagedOrderFile, updateManagedOrder } from '../../api'
import { parseOrderScan, parseOrderText } from './parseOrderText'
import { prepareOrderRecognition, recognizeOrderFile } from './recognizeOrderFile'
import { useToast } from '../../components/Toast'
import { SlidingTabs } from '../../components/SlidingTabs'

const iStyle = {
  width: '100%', height: 38, padding: '0 12px', borderRadius: 10,
  border: '1px solid rgba(var(--ink-rgb), 0.14)', background: 'rgba(var(--paper-rgb), 0.8)',
  fontFamily: 'var(--font-sys)', fontSize: 13, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box',
}

const labelSt = {
  fontSize: 12, fontWeight: 600, color: 'var(--text-tertiary)',
  marginBottom: 4, display: 'block',
}

function Field({ label, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <label style={labelSt}>{label}</label>
      {children}
    </div>
  )
}

function Grid2({ children }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>{children}</div>
}

export function ManagedOrderModal({ tripId, order, direction = 'forward', onClose, onSaved }) {
  const { show } = useToast()
  const editing = !!order?.id

  const [form, setForm] = useState({
    client_order_number: order?.client_order_number || '',
    client_name: order?.client_name || '',
    client_phone: order?.client_phone || '',
    client_contact: order?.client_contact || '',
    client_email: order?.client_email || '',
    pickup_phone: order?.pickup_phone || '',
    delivery_phone: order?.delivery_phone || '',
    cargo_owner: order?.cargo_owner || '',
    route_from: order?.route_from || '',
    address_from: order?.address_from || '',
    route_to: order?.route_to || '',
    address_to: order?.address_to || '',
    load_date: order?.load_date || '',
    unload_date: order?.unload_date || '',
    cargo: order?.cargo || '',
    weight_tons: order?.weight_tons != null ? order.weight_tons : '',
    volume_m3: order?.volume_m3 != null ? order.volume_m3 : '',
    rate: order?.rate != null ? order.rate : '',
    rate_currency: order?.rate_currency === 'BYN' ? 'BYN' : 'RUB',
    payment_type: order?.payment_type || 'vat', // 'vat' | 'cash'
    payment_terms: order?.payment_terms || '',
    is_my_load: order?.is_my_load !== undefined ? !!order.is_my_load : true,
    direction: order?.direction || direction,
    notes: order?.notes || '',
  })

  const [rawText, setRawText] = useState('')
  const [parsing, setParsing] = useState(false)
  const [parseOpen, setParseOpen] = useState(!editing)
  const [parseSuccessMsg, setParseSuccessMsg] = useState('')
  const [saving, setSaving] = useState(false)
  const [parseError, setParseError] = useState('')
  const [progress, setProgress] = useState(null)
  const fileInput = useRef(null)
  const textTimer = useRef(null)
  const processingFile = useRef(false)
  const paymentTypeChosen = useRef(false)
  const currencyChosen = useRef(false)
  const [sourceFile, setSourceFile] = useState(null)
  const [offlineReady, setOfflineReady] = useState(false)

  useEffect(() => {
    let current = true
    prepareOrderRecognition().then(() => { if (current) setOfflineReady(true) }).catch(() => {})
    return () => {
      current = false
      clearTimeout(textTimer.current)
    }
  }, [])

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const applyParsedData = (d, uncertain = []) => {
    const found = Object.fromEntries(Object.entries(d).filter(([, value]) => value != null && value !== '' && !Number.isNaN(value)))
    const filledCount = Object.keys(found).length
    if (!filledCount) {
      setParseError('Не удалось найти поля заявки. Попробуйте более чёткий снимок или введите данные вручную.')
      return
    }
    setForm(prev => ({
      ...prev,
      ...found,
      notes: prev.notes || found.notes || '',
      payment_type: found.payment_type || (!editing && (found.rate != null || found.payment_terms) && !paymentTypeChosen.current ? '' : prev.payment_type),
      rate_currency: found.rate_currency || (!editing && found.rate != null && !currencyChosen.current ? '' : prev.rate_currency),
    }))
    setParseSuccessMsg(`Заполнено полей: ${filledCount}. Проверьте данные перед сохранением.`)
    const missing = [
      ['route_from', 'город погрузки'], ['route_to', 'город выгрузки'],
      ['load_date', 'дату погрузки'], ['unload_date', 'дату выгрузки'], ['rate', 'ставку'],
    ].filter(([key, label]) => found[key] == null && !form[key] && !uncertain.includes(label)).map(([, label]) => label)
    const notices = []
    if (uncertain.length) notices.push(`Проверьте по файлу: ${uncertain.join(', ')}.`)
    if (missing.length) notices.push(`Заполните вручную: ${missing.join(', ')}.`)
    if (notices.length) setParseError(notices.join(' '))
  }

  const applyText = (text) => {
    clearTimeout(textTimer.current)
    if (!text.trim() || processingFile.current) return
    setParseError('')
    setParseSuccessMsg('')
    applyParsedData(parseOrderText(text))
  }

  const updateText = (text) => {
    setRawText(text)
    clearTimeout(textTimer.current)
    if (text.trim()) textTimer.current = setTimeout(() => applyText(text), 450)
  }

  const processFile = async (file) => {
    if (!file || processingFile.current || saving) return
    if (file.size > 10 * 1024 * 1024) {
      setParseError('Файл заявки должен быть не больше 10 МБ.')
      return
    }
    const supported = /\.(?:pdf|jpe?g|png|webp|bmp)$/i.test(file.name)
      || /^(application\/pdf|image\/(jpeg|png|webp|bmp))$/.test(file.type)
    if (!supported) {
      setParseError('Выберите PDF, JPEG, PNG, WebP или BMP.')
      return
    }
    clearTimeout(textTimer.current)
    processingFile.current = true
    setSourceFile(file)
    setParsing(true)
    setParseOpen(true)
    setProgress(null)
    setParseError('')
    setParseSuccessMsg('')
    try {
      const scan = await recognizeOrderFile(file, setProgress)
      const { fields, uncertain } = parseOrderScan(scan)
      applyParsedData(fields, uncertain)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setParseError(message === 'Выберите PDF или изображение'
        ? message
        : !offlineReady && !navigator.onLine
          ? 'Компоненты ещё не загружены. Откройте карточку рейса с интернетом один раз.'
          : 'Не удалось прочитать файл. Проверьте формат и чёткость скана.')
    } finally {
      processingFile.current = false
      setParsing(false)
    }
  }

  const recognizeSavedContacts = async () => {
    if (processingFile.current || saving) return
    clearTimeout(textTimer.current)
    processingFile.current = true
    setParsing(true)
    setParseOpen(true)
    setProgress(null)
    setParseError('')
    setParseSuccessMsg('')
    try {
      const file = await getManagedOrderFile(order.id, order.source_file.name)
      const scan = await recognizeOrderFile(file, setProgress)
      const { fields } = parseOrderScan(scan)
      const missing = ['client_phone', 'pickup_phone', 'delivery_phone'].filter(key => fields[key] && !form[key].trim())
      if (!missing.length) {
        setParseError('В файле не найдено телефонов для незаполненных полей.')
        return
      }
      setForm(prev => ({
        ...prev,
        ...Object.fromEntries(missing.filter(key => !prev[key].trim()).map(key => [key, fields[key]])),
      }))
      setParseSuccessMsg('Телефоны заполнены. Проверьте их и сохраните заявку.')
    } catch (error) {
      setParseError(error.message)
    } finally {
      processingFile.current = false
      setParsing(false)
    }
  }

  const handlePaste = (event) => {
    const file = [...(event.clipboardData?.files || [])].find(item =>
      item.type === 'application/pdf' || item.type.startsWith('image/')
      || /\.(?:pdf|jpe?g|png|webp|bmp)$/i.test(item.name))
    if (file) {
      event.preventDefault()
      processFile(file)
      return
    }

    if (!event.target.matches('[data-order-paste]')) return
    const text = event.clipboardData?.getData('text/plain')
    if (!text?.trim()) return
    event.preventDefault()
    setRawText(text)
    applyText(text)
  }

  const handleFileDrag = event => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = parsing ? 'none' : 'copy'
  }

  const handleFileDrop = event => {
    const file = event.dataTransfer.files[0]
    if (!file) return
    event.preventDefault()
    event.stopPropagation()
    processFile(file)
  }

  const save = async (e) => {
    e.preventDefault()
    if (!form.route_from.trim() || !form.route_to.trim() || saving || parsing) return
    if (!form.payment_type || !form.rate_currency) {
      show('Укажите валюту фрахта и условия по НДС.', { type: 'error' })
      return
    }
    setSaving(true)
    try {
      const payload = {
        ...form,
        rate: Number(form.rate) || 0,
        weight_tons: Number(form.weight_tons) || 0,
        volume_m3: Number(form.volume_m3) || 0,
      }
      if (editing) {
        await updateManagedOrder(order.id, payload, sourceFile)
        show('Заявка обновлена', { type: 'success' })
      } else {
        await createManagedOrder(tripId, payload, sourceFile)
        show('Заявка добавлена в рейс', { type: 'success' })
      }
      onSaved()
    } catch (e) {
      show('Ошибка: ' + (e.message || e), { type: 'error' })
      setSaving(false)
    }
  }

  return (
    <ModalScrim onClick={e => { if (e.target === e.currentTarget) onClose() }} className="dash-modal-scrim">
      <GlassDialog
        onDismiss={onClose} label="Заявка на рейс"
        onPaste={handlePaste}
        onDragOver={handleFileDrag}
        onDrop={handleFileDrop}
        className="dash-modal dash-form"
        style={{ maxWidth: 540, padding: 26, maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>
            {editing ? `Заявка ${order.order_number || ''}` : 'Новая заявка в рейс'}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <CrmButton
              type="button"
              className="btn-ghost"
              onClick={() => setParseOpen(!parseOpen)}
              style={{
                padding: '6px 10px', fontSize: 12, borderRadius: 8,
                background: parseOpen ? 'rgba(var(--rgb-19-102-240), 0.1)' : undefined,
                color: parseOpen ? 'var(--fg-1366f0)' : undefined,
              }}
            >
              Автозаполнение
            </CrmButton>
          </div>
        </div>

        {/* Блок быстрой вставки текста и AI-разбора */}
        {parseOpen && (
          <div className="dialog-form-section dialog-form-divider" style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink)', marginBottom: 6 }}>
              Автозаполнение заявки
            </div>
            {offlineReady && <p role="status" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 8px' }}>
              Распознавание готово без интернета
            </p>}
            <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp,image/jpeg,image/png,image/webp,image/bmp" hidden
              onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) processFile(file)
              }} />
            <CrmButton type="button" className="btn-ghost" disabled={parsing}
              onClick={() => fileInput.current?.click()} style={{ marginBottom: 8 }}>
              {parsing ? `Распознаю файл${progress === null ? '…' : ` · ${progress}%`}` : 'Выбрать PDF или фото'}
            </CrmButton>
            {!parsing && <span style={{ fontSize: 12, marginInlineStart: 8, color: 'var(--text-secondary)' }}>
              или перетащите файл в это окно
            </span>}
            {parseError && <p role="alert" style={{ fontSize: 12, color: 'var(--fg-e0473b)' }}>{parseError}</p>}
            <textarea
              autoFocus
              data-order-paste
              disabled={parsing || saving}
              value={rawText}
              onChange={e => updateText(e.target.value)}
              placeholder="Вставьте сюда текст заявки из мессенджера, почты или АТИ (маршрут, даты, заказчик, сумма, условия оплаты с НДС / без НДС)..."
              style={{
                ...iStyle, height: 80, padding: '8px 10px', resize: 'vertical',
                fontSize: 12, lineHeight: 1.4, marginBottom: 10,
              }}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12, color: 'var(--fg-1e9e5a)', fontWeight: 600 }}>
                {parseSuccessMsg}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <CrmButton
                  type="button"
                  className="btn-ghost"
                  disabled={parsing}
                  onClick={() => { clearTimeout(textTimer.current); setParseOpen(false); setRawText('') }}
                  style={{ padding: '6px 12px', fontSize: 12 }}
                >
                  Скрыть
                </CrmButton>
                <CrmButton
                  type="button"
                  className="btn-primary"
                  disabled={parsing || !rawText.trim()}
                  onClick={() => applyText(rawText)}
                  style={{ padding: '6px 14px', fontSize: 12 }}
                >
                  {parsing ? 'Распознаю…' : 'Заполнить из текста'}
                </CrmButton>
              </div>
            </div>
          </div>
        )}

        {(sourceFile || order?.source_file) && (
          <div className="managed-order-file">
            <div>
              <small>Файл заявки</small>
              <strong>{sourceFile?.name || order.source_file.name}</strong>
            </div>
            {sourceFile && <CrmButton type="button" className="btn-ghost" disabled={parsing || saving}
              onClick={() => setSourceFile(null)}>Открепить</CrmButton>}
            {!sourceFile && order?.source_file && (
              <CrmButton type="button" className="btn-ghost" disabled={parsing || saving}
                onClick={recognizeSavedContacts}>Распознать контакты</CrmButton>
            )}
          </div>
        )}

        <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Направление рейса и Номер заявки клиента */}
          <Grid2>
            <Field label="Направление">
              <SlidingTabs
                options={[
                  { key: 'forward', label: 'Прямой рейс' },
                  { key: 'backward', label: 'Обратка' },
                ]}
                value={form.direction}
                onChange={v => set('direction', v)}
                fontSize={12}
              />
            </Field>
            <Field label="Номер заявки клиента">
              <input
                value={form.client_order_number}
                onChange={e => set('client_order_number', e.target.value)}
                placeholder="Например: № 451 от 30.11.2026"
                style={iStyle}
              />
            </Field>
          </Grid2>

          {/* Клиент / Заказчик и Владелец груза */}
          <Grid2>
            <Field label="Заказчик (плательщик)">
              <input
                value={form.client_name}
                onChange={e => set('client_name', e.target.value)}
                placeholder="ООО «Экспедитор»"
                style={iStyle}
              />
            </Field>
            <Field label="Телефон заказчика">
              <input type="tel" value={form.client_phone} onChange={e => set('client_phone', e.target.value)}
                placeholder="+7 или +375" style={iStyle} />
            </Field>
          </Grid2>
          <Grid2>
            <Field label="Контактное лицо заказчика">
              <input value={form.client_contact} maxLength={180} placeholder="Имя и фамилия"
                onChange={e => set('client_contact', e.target.value)} style={iStyle} />
            </Field>
            <Field label="Почта заказчика">
              <input type="email" value={form.client_email} maxLength={254} placeholder="name@example.com"
                onChange={e => set('client_email', e.target.value)} style={iStyle} />
            </Field>
          </Grid2>
          <Grid2>
            <Field label="Владелец груза (отправитель)">
              <input
                value={form.cargo_owner}
                onChange={e => set('cargo_owner', e.target.value)}
                placeholder="ОАО «Завод»"
                style={iStyle}
              />
            </Field>
          </Grid2>

          {/* Маршрут */}
          <Grid2>
            <Field label="Город погрузки">
              <input
                required
                value={form.route_from}
                onChange={e => set('route_from', e.target.value)}
                placeholder="Минск"
                style={iStyle}
              />
            </Field>
            <Field label="Город выгрузки">
              <input
                required
                value={form.route_to}
                onChange={e => set('route_to', e.target.value)}
                placeholder="Москва"
                style={iStyle}
              />
            </Field>
          </Grid2>

          {/* Точные адреса */}
          <Grid2>
            <Field label="Точный адрес погрузки">
              <textarea
                rows={form.address_from.includes('\n') ? 3 : 2}
                value={form.address_from}
                onChange={e => set('address_from', e.target.value)}
                placeholder="ул. Промышленная, 15, склад 2"
                style={{ ...iStyle, padding: '8px 12px', height: 'auto', resize: 'vertical' }}
              />
            </Field>
            <Field label="Точный адрес выгрузки">
              <textarea
                rows={form.address_to.includes('\n') ? 3 : 2}
                value={form.address_to}
                onChange={e => set('address_to', e.target.value)}
                placeholder="МКАД 14 км, терминал Б"
                style={{ ...iStyle, padding: '8px 12px', height: 'auto', resize: 'vertical' }}
              />
            </Field>
          </Grid2>

          <Grid2>
            <Field label="Телефон на погрузке">
              <input type="tel" value={form.pickup_phone} onChange={e => set('pickup_phone', e.target.value)}
                placeholder="+7 или +375" style={iStyle} />
            </Field>
            <Field label="Телефон на выгрузке">
              <input type="tel" value={form.delivery_phone} onChange={e => set('delivery_phone', e.target.value)}
                placeholder="+7 или +375" style={iStyle} />
            </Field>
          </Grid2>

          {/* Даты */}
          <Grid2>
            <Field label="Дата погрузки">
              <input
                type="date"
                value={form.load_date}
                onChange={e => set('load_date', e.target.value)}
                style={fieldStyleToInput(iStyle)}
              />
            </Field>
            <Field label="Дата выгрузки">
              <input
                type="date"
                value={form.unload_date}
                onChange={e => set('unload_date', e.target.value)}
                style={fieldStyleToInput(iStyle)}
              />
            </Field>
          </Grid2>

          {/* Груз, вес, объём */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
            <Field label="Груз">
              <input
                value={form.cargo}
                onChange={e => set('cargo', e.target.value)}
                placeholder="Оборудование, паллеты"
                style={iStyle}
              />
            </Field>
            <Field label="Вес, т">
              <input
                type="number"
                step="any"
                value={form.weight_tons}
                onChange={e => set('weight_tons', e.target.value)}
                placeholder="20.0"
                style={iStyle}
              />
            </Field>
            <Field label="Объём, м³">
              <input
                type="number"
                step="any"
                value={form.volume_m3}
                onChange={e => set('volume_m3', e.target.value)}
                placeholder="82"
                style={iStyle}
              />
            </Field>
          </div>

          {/* Сумма фрахта и Тип оплаты */}
          <div className="dialog-form-section dialog-form-divider">
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.8fr', gap: 12, alignItems: 'center' }}>
              <Field label="Сумма фрахта">
                <input
                  required
                  type="number"
                  min="0" step="0.01"
                  value={form.rate}
                  onChange={e => set('rate', e.target.value)}
                  placeholder="Введите сумму"
                  style={{ ...iStyle, fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 15 }}
                />
              </Field>

              <Field label="Условия оплаты">
                <SlidingTabs
                  options={[
                    { key: 'vat', label: 'Безнал с НДС' },
                    { key: 'cash', label: 'Нал / Без НДС' },
                  ]}
                  value={form.payment_type}
                  onChange={v => { paymentTypeChosen.current = true; set('payment_type', v) }}
                  fontSize={11}
                />
              </Field>
            </div>

            <Field label="Валюта фрахта">
              <Select required aria-label="Валюта фрахта" value={form.rate_currency}
                onChange={e => { currencyChosen.current = true; set('rate_currency', e.target.value) }} style={iStyle}>
                {!form.rate_currency && <option value="">Выберите валюту</option>}
                <option value="RUB">RUB · российские рубли</option>
                <option value="BYN">BYN · белорусские рубли</option>
              </Select>
            </Field>
            <div>
              <Field label="Сроки оплаты">
                <input
                  value={form.payment_terms}
                  onChange={e => set('payment_terms', e.target.value)}
                  placeholder="Например: 5 б.д. по оригиналам / по сканам / на выгрузке"
                  style={iStyle}
                />
              </Field>
            </div>

            <div style={{ marginTop: 10, fontSize: 11, color: form.payment_type === 'vat' ? 'var(--fg-1366f0)' : 'var(--text-tertiary)' }}>
              {form.payment_type === 'vat'
                ? (form.rate_currency === 'BYN' ? '• Фрахт в BYN учитывается отдельно от плана топлива в RUB' : '• Заявка идёт в зачёт отбивки топлива по НДС')
                : form.payment_type === 'cash' ? '• Заявка без НДС (не входит в лимит топлива)'
                  : 'НДС не указан в заявке. Выберите условия по НДС.'}
            </div>
          </div>

          {/* Чекбокс «Моя загрузка (8%)» */}
          <div
            onClick={() => set('is_my_load', !form.is_my_load)}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '12px 14px', borderRadius: 10, cursor: 'pointer',
              background: form.is_my_load ? 'rgba(var(--rgb-19-102-240), 0.06)' : 'rgba(var(--ink-rgb), 0.02)',
              border: `1px solid ${form.is_my_load ? 'rgba(var(--rgb-19-102-240), 0.25)' : 'rgba(var(--ink-rgb), 0.08)'}`,
              transition: 'all 0.15s ease',
            }}
          >
            <input
              type="checkbox"
              checked={form.is_my_load}
              onChange={e => set('is_my_load', e.target.checked)}
              onClick={e => e.stopPropagation()}
              style={{ width: 16, height: 16, accentColor: 'var(--fg-1366f0)', cursor: 'pointer' }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: form.is_my_load ? 'var(--fg-1366f0)' : 'var(--ink)' }}>
                Моя загрузка
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 2 }}>
                {form.is_my_load
                  ? 'За эту загрузку начисляется комиссия по ставке рейса'
                  : 'Заявку нашёл хозяин машины: фрахт учитывается в круге и в НДС, комиссия за эту загрузку не начисляется'}
              </div>
            </div>
          </div>

          {/* Примечания */}
          <Field label="Примечания / контакты на загрузке">
            <textarea
              value={form.notes}
              onChange={e => set('notes', e.target.value)}
              placeholder="Адреса складов, контакты водителя или кладовщика..."
              style={{ ...iStyle, height: 60, padding: '8px 12px', resize: 'vertical' }}
            />
          </Field>

          {/* Кнопки */}
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <CrmButton type="button" onClick={onClose} className="btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>
              Отмена
            </CrmButton>
            <CrmButton
              type="submit"
              disabled={saving || parsing || !form.route_from || !form.route_to}
              className="btn-primary"
              style={{ flex: 2, justifyContent: 'center' }}
            >
              {saving ? 'Сохраняю…' : (editing ? 'Сохранить изменения' : 'Добавить заявку')}
            </CrmButton>
          </div>
        </form>
      </GlassDialog>
    </ModalScrim>
  )
}

function fieldStyleToInput(base) {
  return { ...base, padding: '0 10px' }
}
