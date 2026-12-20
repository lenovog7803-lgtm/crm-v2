import CrmButton from '../components/CrmButton'
import { useState, useEffect, useRef } from 'react'
import {
  getMailingState, startMailing, stopMailing, checkMailingInbox,
  getMailingContacts, addMailingContact, updateMailingContact, deleteMailingContact, importMailingContacts,
  getMailingReplies, resolveMailingReply, previewMailing,
  getMailThread, replyMail, downloadMailAttachment,
  getMailingCampaigns, createMailingCampaign, updateMailingCampaign, deleteMailingCampaign,
  getMailboxes, createMailbox, saveMailbox, deleteMailbox, testMailboxConnection, sendMailboxTestEmail,
  startMailboxGoogle, disconnectMailboxGoogle,
  getSuppliers, updateSupplier, deleteSupplier,
} from '../api'
import { useToast } from '../components/Toast'
import { SlidingTabs } from '../components/SlidingTabs'
import { useIsMobile } from '../hooks/useIsMobile'
import { Loader } from '../components/Loader'
import { SwapText } from '../components/Transitions'
import Select from '../components/Select'
import Switch from '../components/Switch'
import { EmptyState } from '../components/EmptyState'
import { iosConfirm } from '../components/IOSAlert'
import { ModalOverlay, ModalHeader } from '../components/Modal'
import SearchField from '../components/SearchField'

// «Рассылка» — холодные письма по базе. Вся логика (лимиты, рабочие часы,
// паузы, напоминания, проверка ответов) живёт в backend/mailing.py, здесь
// только управление и просмотр. Направления (кампании) — свой текст и свои
// контакты; почтовые ящики — подключение, подпись, лимиты и разгон.

const STATUS = {
  new: { label: 'Новый', color: 'var(--text-secondary)', bg: 'rgba(var(--ink-rgb), 0.06)' },
  sent: { label: 'Отправлено', color: 'var(--fg-1366f0)', bg: 'rgba(var(--rgb-19-102-240), 0.08)' },
  followup: { label: 'Напоминание', color: 'var(--fg-7c3aed)', bg: 'rgba(var(--rgb-124-58-237), 0.08)' },
  replied: { label: 'Ответил', color: 'var(--fg-0e9f6e)', bg: 'rgba(14,159,110,0.1)' },
  interested: { label: 'Интерес', color: 'var(--fg-0e9f6e)', bg: 'rgba(14,159,110,0.16)' },
  refused: { label: 'Отказ', color: 'var(--text-3)', bg: 'rgba(var(--ink-rgb), 0.05)' },
  deal: { label: 'Сделка', color: 'var(--fg-047857)', bg: 'rgba(4,120,87,0.16)' },
  bounce: { label: 'Возврат', color: 'var(--fg-e0473b)', bg: 'rgba(var(--rgb-224-71-59), 0.1)' },
  error: { label: 'Ошибка', color: 'var(--fg-e0473b)', bg: 'rgba(var(--rgb-224-71-59), 0.1)' },
  skip: { label: 'Пропуск', color: 'var(--text-tertiary)', bg: 'rgba(var(--ink-rgb), 0.04)' },
}

const tabsWith = (newReplies, withSuppliers) => [
  { key: 'overview', label: 'Обзор' },
  { key: 'replies', label: newReplies ? `Почта · ${newReplies}` : 'Почта' },
  { key: 'contacts', label: 'Контакты' },
  ...(withSuppliers ? [{ key: 'suppliers', label: 'Поставщики' }] : []),
  { key: 'settings', label: 'Настройки' },
]

// Быстрые фильтры контактов — счётчики приходят из /mailing/state (groups)
const GROUPS = [
  { key: '', label: 'Все' },
  { key: 'answered', label: 'Ответили' },
  { key: 'waiting', label: 'Ждём ответа' },
  { key: 'silent', label: 'Молчат после напоминания' },
  { key: 'failed', label: 'Не дошло' },
]

const gmailLink = (login, email) =>
  `https://mail.google.com/mail/${login ? `?authuser=${encodeURIComponent(login)}` : ''}#search/${encodeURIComponent(`from:${email}`)}`

const fmtTs = (ts) => (ts || '').replace('T', ' ').slice(0, 16)

const inputStyle = {
  width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 10,
  border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 13, fontFamily: 'var(--font-sys)', color: 'var(--ink)',
}
const labelStyle = { fontSize: 13, fontWeight: 500, color: 'var(--text-2b)', paddingLeft: 4, marginBottom: 6 }
const sectionTitle = { fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 15, color: 'var(--ink)', marginBottom: 12 }


// Когда рассылка продолжит после дневного лимита: следующий будний день (по Москве).
const nextWorkdayLabel = () => {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Moscow' }))
  const d = new Date(now); d.setDate(d.getDate() + 1)
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1)
  const days = Math.round((new Date(d.toDateString()) - new Date(now.toDateString())) / 864e5)
  if (days === 1) return 'завтра утром'
  return ['в воскресенье', 'в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу'][d.getDay()] + ' утром'
}

const MAILBOX_HEALTH = {
  ok: { label: 'В норме', tone: 'ready' },
  slow: { label: 'Темп снижен', tone: 'warning' },
  paused: { label: 'На паузе', tone: 'warning' },
  stop: { label: 'Отправка остановлена', tone: 'error' },
}

function MailingDisclosure({ title, children, className = '' }) {
  return (
    <details className={`card mailing-disclosure ${className}`}>
      <summary>
        {title}
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </summary>
      <div className="mailing-disclosure-body">{children}</div>
    </details>
  )
}

function MailboxHealth({ mailbox, account }) {
  const { health, sent_today: sent = 0 } = mailbox
  const expired = account?.login_expired ?? mailbox.login_expired
  const status = expired
    ? { label: 'Нужно переподключить Gmail', tone: 'error' }
    : account?.configured === false
      ? { label: 'Почта не подключена', tone: 'warning' }
      : MAILBOX_HEALTH[health?.status]
  const limit = health?.limit ?? 0

  return (
    <article className="mailing-health-item">
      <h3>{mailbox.login || mailbox.name}</h3>
      {status && <div className="mailing-health-status" data-tone={status.tone}>
        <span className="activity-status-dot" aria-hidden="true" />{status.label}
      </div>}
      <div className="mailing-health-metrics">
        <div><small>Сегодня</small><strong>{sent}{limit > 0 && <span> / {limit}</span>}</strong></div>
        <div><small>Возвраты за 7 дней</small><strong>{health?.bounced_7d ?? '—'}{health?.sent_7d > 0 && <span> / {health.sent_7d}</span>}</strong></div>
      </div>
      {limit > 0 && <progress max={limit} value={Math.min(sent, limit)} aria-label="Использование дневного лимита" />}
      {health?.reason && <p>{health.reason}</p>}
    </article>
  )
}

function MailingLog({ entries }) {
  if (entries.length === 0) return <p>Записей пока нет.</p>
  return (
    <ul className="mailing-log">
      {entries.map(entry => {
        const gmailExpired = /invalid_grant|token has been expired or revoked/i.test(entry.detail || '')
        return (
          <li className="mailing-log-row" key={entry.id}>
            <span className="activity-status-dot" aria-hidden="true" data-error={entry.ok === false || gmailExpired} />
            <div className="mailing-log-message">
              <div className="mailing-log-heading">
                <strong>{entry.company || entry.email || entry.kind}</strong>
                {(entry.company || entry.email) && entry.kind && <span>{entry.kind}</span>}
              </div>
              {gmailExpired ? (
                <details className="mailing-log-error">
                  <summary>Gmail требует переподключения</summary>
                  <p>{entry.detail}</p>
                </details>
              ) : entry.detail && <p>{entry.detail}</p>}
            </div>
            {entry.ts && <time dateTime={entry.ts}>{fmtTs(entry.ts).slice(5)}</time>}
          </li>
        )
      })}
    </ul>
  )
}

function Overview({ state, accounts, campaignId, reload, onGoSettings, onGoReplies, onGoContacts }) {
  const { show } = useToast()
  const [busy, setBusy] = useState(false)

  const toggle = async () => {
    setBusy(true)
    try {
      if (state.running) await stopMailing(campaignId)
      else await startMailing(campaignId)
      const what = state.campaign ? `«${state.campaign.name}»` : 'Все направления'
      show(state.running ? `${what}: остановлено` : `${what}: запущено`, { type: 'success' })
      reload()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  const checkInbox = async () => {
    setBusy(true)
    try {
      const r = await checkMailingInbox()
      show(`Ответов: ${r.replied}, возвратов: ${r.bounced}`, { type: 'success' })
      reload()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  const groups = state.groups || {}
  const mailboxes = state.mailboxes || []
  const health = state.health || {}
  const sent = state.sent_today ?? 0
  const limit = state.limit ?? 0
  const activity = state.log || []
  const status = state.running ? 'Рассылка работает' : 'Рассылка остановлена'
  const next = state.running && limit > 0 && sent >= limit
    ? `Следующая отправка ${nextWorkdayLabel()}`
    : [state.state, state.next_at && `Следующая отправка в ${state.next_at}`].filter(Boolean).join(' · ')

  return (
    <div className="mailing-overview">
      <section className="card mailing-send">
        <div className="mailing-status">
          <span className="activity-status-dot" style={{ color: state.running ? 'var(--fg-0e9f6e)' : 'var(--text-secondary)' }} />
          <h2>{status}</h2>
        </div>
        <div className="mailing-tally"><strong>{sent}</strong><span>из {limit} писем сегодня</span></div>
        {limit > 0 && <progress max={limit} value={Math.min(sent, limit)} aria-label="Использование дневного лимита" />}
        {next && <p>{next}</p>}
        {!state.configured && <p>Подключите почту, чтобы запустить рассылку.</p>}
        <div className="mailing-actions">
          {state.configured || state.running
            ? <CrmButton className={state.running ? 'btn-ghost' : 'btn-primary'} onClick={toggle} disabled={busy}>
                {state.running ? 'Остановить' : 'Запустить рассылку'}
              </CrmButton>
            : <CrmButton className="btn-primary" onClick={onGoSettings}>Подключить почту</CrmButton>}
          {state.configured && <CrmButton className="btn-ghost" onClick={checkInbox} disabled={busy}>Проверить входящие</CrmButton>}
        </div>
      </section>

      <section className="card mailing-summary" aria-label="Сводка рассылки">
        <button className="party-row" onClick={onGoReplies}><span>Новые ответы</span><strong>{state.replies_new ?? 0}</strong></button>
        <button className="party-row" onClick={() => onGoContacts('waiting')}><span>Ждём ответа</span><strong>{groups.waiting ?? 0}</strong></button>
        <button className="party-row" onClick={() => onGoContacts('failed')}><span>Не доставлено</span><strong>{groups.failed ?? 0}</strong></button>
        <div className="party-row"><span>В очереди</span><strong>{state.queue_new ?? 0}</strong></div>
      </section>

      <MailingDisclosure title="Состояние почты" className="mailing-health">
        {health.reason && <p>{health.reason}</p>}
        {mailboxes.length === 0 && !health.reason && <p>Нет данных о почте.</p>}
        {mailboxes.length > 0 && <div className="mailing-health-grid">
          {mailboxes.map(mailbox => <MailboxHealth key={mailbox.id} mailbox={mailbox}
            account={accounts.find(account => account.id === mailbox.id)} />)}
        </div>}
      </MailingDisclosure>
      <MailingDisclosure title="Журнал отправки">
        <MailingLog entries={activity} />
      </MailingDisclosure>
    </div>
  )
}

function CampaignTag({ name }) {
  return <span style={{ display: 'inline-block', marginTop: 4, fontSize: 13, color: 'var(--text-3)' }}>{name}</span>
}

// ---------------- Ответы ----------------
const RESOLVE = [
  { status: 'interested', label: 'Интерес', color: 'var(--fg-0e9f6e)' },
  { status: 'deal', label: 'Сделка', color: 'var(--fg-047857)' },
  { status: 'refused', label: 'Отказ', color: 'var(--fg-e0473b)' },
]

function Replies({ campaignId, loginFor, onChanged }) {
  const { show } = useToast()
  const isMobile = useIsMobile()
  const [onlyNew, setOnlyNew] = useState(false)
  const [q, setQ] = useState('')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState(null)

  const load = (silent = false) => {
    if (!silent) setLoading(true)
    getMailingReplies(onlyNew, campaignId)
      .then(r => setItems(Array.isArray(r) ? r : []))
      .catch(e => { if (!silent) show('Ошибка загрузки: ' + e.message, { type: 'error' }) })
      .finally(() => setLoading(false))
  }
  useEffect(() => {
    load()
    // новые письма появляются сами, без обновления страницы
    const t = setInterval(() => { if (!document.hidden) load(true) }, 20000)
    return () => clearInterval(t)
  }, [onlyNew, campaignId]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = (c) => {
    setOpenId(c.id)
    if (c.reply_seen === false) {
      setItems(list => list.map(x => x.id === c.id ? { ...x, reply_seen: true } : x))
      setTimeout(() => onChanged?.(), 800)  // счётчик новых на вкладке
    }
  }
  const patch = (id, upd) => setItems(list => list.map(x => x.id === id ? { ...x, ...upd } : x))
  const query = q.trim().toLowerCase()
  const shown = query ? items.filter(c => [c.company, c.email, c.contact_name, c.reply_snippet].join(' ').toLowerCase().includes(query)) : items
  const current = items.find(c => c.id === openId)

  const list = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <SlidingTabs options={[{ key: 'all', label: 'Все' }, { key: 'new', label: 'Новые' }]} value={onlyNew ? 'new' : 'all'} onChange={k => setOnlyNew(k === 'new')} />
        <SearchField value={q} onChange={setQ} placeholder="Поиск по переписке" style={{ flex: 1, minWidth: 140 }} />
      </div>
      {loading && <Loader padding={30} />}
      {!loading && shown.length === 0 && (
        <div className="ios-widget" style={{ padding: 30, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>
          {onlyNew ? 'Новых писем нет' : 'Здесь появятся компании, которые ответили на рассылку'}
        </div>
      )}
      {shown.length > 0 && (
        <div className="ios-list">
          {shown.map(c => {
            const st = STATUS[c.status] || STATUS.replied
            const unread = c.reply_seen === false
            return (
              <button key={c.id} onClick={() => open(c)} className={`mail-row${c.id === openId ? ' is-active' : ''}`}>
                <span className="mail-dot" style={{ visibility: unread ? 'visible' : 'hidden' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontWeight: unread ? 700 : 600, fontSize: 15, color: 'var(--ink)', flex: 1, minWidth: 0,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.company || c.email}</span>
                    <span style={{ fontSize: 13, color: 'var(--text-3)', flexShrink: 0 }}>{fmtTs(c.replied_at).slice(5)}</span>
                    <svg width="7" height="12" viewBox="0 0 8 13" fill="none" style={{ flexShrink: 0, color: 'rgba(var(--sep-rgb), 0.3)' }}><path d="M1 1.5L6.5 7L1 12.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </div>
                  <div style={{ fontSize: 14, color: 'var(--text-2b)', marginTop: 2, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {(c.reply_snippet || c.reply_subject || '').replace(/\s+/g, ' ')}
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 5 }}>
                    <span style={{ padding: '1px 8px', borderRadius: 99, background: st.bg, color: st.color, fontSize: 12, fontWeight: 600 }}>{st.label}</span>
                    {c.awaiting_reply && <span style={{ fontSize: 12, color: 'var(--text-3)' }}>ждём ответа</span>}
                    {!campaignId && c.campaign_name && <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{c.campaign_name}</span>}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )

  const thread = current
    ? <MailThread key={current.id} contact={current} gmailHref={gmailLink(loginFor(current.campaign_id), current.email)}
        onBack={isMobile ? () => setOpenId(null) : null}
        onPatch={upd => { patch(current.id, upd); onChanged?.() }} />
    : <div className="ios-widget" style={{ padding: 40, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>Выберите переписку слева</div>

  if (isMobile) return current ? thread : list
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 340px) 1fr', gap: 16, alignItems: 'start' }}>
      <div style={{ maxHeight: 'calc(100dvh - 220px)', overflowY: 'auto', paddingRight: 4 }}>{list}</div>
      {thread}
    </div>
  )
}

const fmtSize = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`

function MailThread({ contact: c, gmailHref, onBack, onPatch }) {
  const { show } = useToast()
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sentOk, setSentOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)

  const load = (silent = false) => {
    if (!silent) setErr('')
    getMailThread(c.id).then(setData).catch(e => { if (!silent) setErr(e.message) })
  }
  useEffect(() => {
    load()
    const t = setInterval(() => { if (!document.hidden) load(true) }, 30000)
    return () => clearInterval(t)
  }, [c.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // прокручиваем вниз только когда появилось новое письмо, а не при каждом тихом обновлении
  const count = data?.messages?.length || 0
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [count])

  const send = async () => {
    if (!text.trim()) return
    setSending(true)
    try {
      await replyMail(c.id, text)
      show('Ответ отправлен', { type: 'success' })
      setText('')
      setSentOk(true)
      setTimeout(() => setSentOk(false), 1800)
      onPatch({ awaiting_reply: true })
      setTimeout(load, 1500)  // Gmail показывает отправленное не мгновенно
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setSending(false)
  }

  const resolve = async (status) => {
    setBusy(true)
    try {
      const r = await resolveMailingReply(c.id, status)
      const label = RESOLVE.find(x => x.status === status)?.label
      show(r.supplier_created ? `${label}: добавлен в «Поставщики»` : `Отмечено: ${label}`, { type: 'success' })
      onPatch({ status, reply_seen: true })
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  const download = (m, a) => downloadMailAttachment(c.id, m.id, a.index, a.name).catch(e => show('Ошибка: ' + e.message, { type: 'error' }))

  return (
    <div className="ios-widget" style={{ padding: 0, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(var(--ink-rgb), 0.06)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {onBack && <CrmButton className="ios-sheet-close" onClick={onBack} aria-label="Назад" style={{ fontSize: 20 }}>‹</CrmButton>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.company || c.email}</div>
            <div style={{ fontSize: 12, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {[c.contact_name, c.email, data?.mailbox && `с почты ${data.mailbox}`].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {RESOLVE.map(b => (
            <CrmButton key={b.status} className="btn-ghost" disabled={busy} onClick={() => resolve(b.status)}
              style={c.status === b.status ? { background: b.color, color: '#fff', padding: '7px 14px' } : { color: b.color, padding: '7px 14px' }}>
              {b.label}
            </CrmButton>
          ))}
          <a className="btn-ghost" href={gmailHref} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', padding: '7px 14px' }}>Gmail ↗</a>
        </div>
      </div>

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, background: 'rgba(var(--paper-rgb), 0.55)',
        maxHeight: onBack ? 'none' : 'calc(100dvh - 400px)', minHeight: 200, overflowY: 'auto' }}>
        {!data && !err && <Loader padding={20} state="listening" label="Загрузка переписки…" />}
        {err && <div style={{ color: 'var(--fg-e0473b)', fontSize: 13 }}>{err}</div>}
        {data?.hint && (
          <div style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(var(--rgb-217-119-6), 0.08)', color: 'var(--fg-b45309)', fontSize: 13, fontWeight: 600 }}>{data.hint}</div>
        )}
        {data?.messages?.map(m => (
          <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: m.from_me ? 'flex-end' : 'flex-start' }}>
            <div className={`bubble ${m.from_me ? 'bubble--me' : 'bubble--them'}`}>
              {m.text || '(без текста)'}
              {m.attachments?.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {m.attachments.map(a => (
                    <CrmButton key={a.index} onClick={() => download(m, a)} className="btn-chip" style={{ border: 'none', background: m.from_me ? 'rgba(255,255,255,0.2)' : 'rgba(var(--paper-rgb), 0.8)', color: m.from_me ? '#fff' : 'var(--fg-1366f0)' }}>
                      📎 {a.name} · {fmtSize(a.size)}
                    </CrmButton>
                  ))}
                </div>
              )}
            </div>
            <div className="bubble-meta">{m.from_me ? 'Вы' : (c.contact_name || c.company || c.email)} · {fmtTs(m.date)}</div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="composer">
        <textarea data-plain value={text} onChange={e => setText(e.target.value)} rows={1} placeholder="Ваш ответ…"
          onInput={e => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 180) + 'px' }}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send() }} />
        <CrmButton className="composer-send" disabled={sending || !text.trim()} onClick={send}
          aria-label={sending ? 'Отправляю' : 'Отправить'} title={sentOk ? 'Отправлено' : 'Отправить (⌘ + Enter)'}>
          {sentOk
            ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
            : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="19" x2="12" y2="5" /><polyline points="5 12 12 5 19 12" /></svg>}
        </CrmButton>
      </div>
    </div>
  )
}

// ---------------- Контакты ----------------
const EMPTY_CONTACT = { company: '', email: '', contact_name: '', city: '', priority: '' }

function Contacts({ campaignId, campaignName, onChanged, groups = {}, loginFor, initialGroup = '' }) {
  const { show } = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [group, setGroup] = useState(initialGroup)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)

  const load = () => {
    setLoading(true)
    getMailingContacts(q, status, group, campaignId)
      .then(r => setItems(Array.isArray(r) ? r : []))
      .catch(e => show('Ошибка загрузки: ' + e.message, { type: 'error' }))
      .finally(() => setLoading(false))
  }
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, status, group, campaignId])

  const after = (msg) => { show(msg, { type: 'success' }); load(); onChanged?.() }

  const save = async () => {
    setBusy(true)
    try {
      await addMailingContact({ ...form, campaign_id: campaignId })
      setForm(null)
      after('Контакт добавлен')
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  const setContactStatus = async (c, s) => {
    try {
      await updateMailingContact(c.id, { status: s })
      setItems(list => list.map(x => x.id === c.id ? { ...x, status: s } : x))
      onChanged?.()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  const remove = async (c) => {
    if (!(await iosConfirm(`Удалить «${c.company || c.email}» из рассылки?`))) return
    try {
      await deleteMailingContact(c.id)
      after('Удалено')
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  const onFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const r = await importMailingContacts(file, campaignId)
      after(`В «${campaignName}» добавлено: ${r.added}, пропущено (уже есть): ${r.skipped}`)
    } catch (err) {
      show('Ошибка импорта: ' + err.message, { type: 'error' })
    }
    setBusy(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="orders-toolbar orders-filters mailing-contact-tools">
        <SearchField value={q} onChange={setQ} placeholder="Компания, email, город" style={{ width: 'min(260px, 100%)' }} />
        <Select fit value={group} onChange={e => { setGroup(e.target.value); setStatus('') }}
          className={`orders-pill${group ? ' is-on' : ''}`} aria-label="Группа контактов">
          {GROUPS.map(g => <option key={g.key} value={g.key}>
            {g.key && groups[g.key] !== undefined ? `${g.label} · ${groups[g.key]}` : g.label}
          </option>)}
        </Select>
        <Select fit value={status} onChange={e => setStatus(e.target.value)} className={`orders-pill${status ? ' is-on' : ''}`}>
          <option value="">Все статусы</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </Select>
        <div style={{ flex: 1 }} />
        {campaignId ? (
          <>
            <CrmButton className="btn-ghost" onClick={() => fileRef.current?.click()} disabled={busy}>Импорт xlsx</CrmButton>
            <input ref={fileRef} type="file" accept=".xlsx" onChange={onFile} style={{ display: 'none' }} />
            <CrmButton className="btn-primary" onClick={() => setForm({ ...EMPTY_CONTACT })}>+ Контакт</CrmButton>
          </>
        ) : (
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Чтобы добавить контакты, выберите направление вверху</span>
        )}
      </div>

      {form && (
        <div className="ios-widget" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, alignItems: 'end' }}>
          {[['company', 'Компания'], ['email', 'Email'], ['contact_name', 'Имя контакта'], ['city', 'Город']].map(([k, l]) => (
            <div key={k}>
              <div style={labelStyle}>{l}</div>
              <input value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} style={inputStyle} />
            </div>
          ))}
          <div>
            <div style={labelStyle}>Приоритет</div>
            <Select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))} style={inputStyle}>
              <option value="">—</option><option>A</option><option>B</option><option>C</option>
            </Select>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <CrmButton className="btn-ghost" onClick={() => setForm(null)}>Отмена</CrmButton>
            <CrmButton className="btn-primary" onClick={save} disabled={busy}>Сохранить</CrmButton>
          </div>
        </div>
      )}

      <div className="ios-widget" style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--text-3)', fontSize: 12 }}>
              {['Компания', ...(campaignId ? [] : ['Направление']), 'Email', 'Город', 'Пр.', 'Статус', 'Отправлено', ''].map(h => (
                <th key={h} style={{ padding: '12px 14px', fontWeight: 600, borderBottom: '1px solid rgba(var(--ink-rgb), 0.07)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map(c => (
              <tr key={c.id} style={{ borderBottom: '1px solid rgba(var(--ink-rgb), 0.05)' }}>
                <td style={{ padding: '10px 14px', color: 'var(--ink)', fontWeight: 600 }}>
                  {c.company || '—'}
                  {c.contact_name && <div style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 400 }}>{c.contact_name}</div>}
                </td>
                {!campaignId && <td style={{ padding: '10px 14px', color: 'var(--text-secondary)', fontSize: 12, whiteSpace: 'nowrap' }}>{c.campaign_name}</td>}
                <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>
                  {c.email || <span style={{ color: 'var(--text-quaternary)' }}>нет email</span>}
                  {c.last_error && <div style={{ fontSize: 11, color: 'var(--fg-e0473b)' }}>{c.last_error}</div>}
                  {c.replied_at && <div><a href={gmailLink(loginFor(c.campaign_id), c.email)} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--fg-1366f0)' }}>переписка в Gmail ↗</a></div>}
                </td>
                <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{c.city || ''}</td>
                <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{c.priority || ''}</td>
                <td style={{ padding: '10px 14px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 7, height: 7, borderRadius: 99, flexShrink: 0, background: (STATUS[c.status] || STATUS.new).color }} />
                  <Select
                    value={c.status} className="status-pill"
                    onChange={e => setContactStatus(c, e.target.value)}
                    style={{ border: 'none', background: 'transparent', color: 'var(--ink)', borderRadius: 99, padding: '4px 6px', fontSize: 13, fontWeight: 400, cursor: 'pointer' }}
                  >
                    {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
                  </Select>
                  </span>
                </td>
                <td style={{ padding: '10px 14px', color: 'var(--text-3)', fontSize: 12, whiteSpace: 'nowrap' }}>
                  {c.first_sent || ''}{c.followup_sent ? ` · напом. ${c.followup_sent}` : ''}
                </td>
                <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                  <CrmButton onClick={() => remove(c)} title="Удалить" className="btn-x" style={{ fontSize: 14 }}>✕</CrmButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <Loader padding={30} />}
        {!loading && items.length === 0 && (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13 }}>
            Контактов нет. Загрузите xlsx: колонки «Компания», «Email», «Имя контакта», «Город», «Приоритет».
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------- Настройки направления (письмо) ----------------
const VARS = ['{приветствие}', '{компания}', '{имя_контакта}', '{моё_имя}', '{моя_компания}', '{телефон}']

function CampaignSettings({ campaign, mailboxes, onSaved, onDeleted }) {
  const { show } = useToast()
  const [c, setC] = useState({ ...campaign, subjects: (campaign.subjects || []).join('\n') })
  const [savedOk, setSavedOk] = useState(false)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setC(prev => ({ ...prev, [k]: v }))
  const boxes = c.mailbox_ids?.length ? c.mailbox_ids : [c.mailbox_id || 'main']
  // хотя бы одна почта должна остаться
  const toggleBox = (id) => set('mailbox_ids', boxes.includes(id) ? (boxes.length > 1 ? boxes.filter(x => x !== id) : boxes) : [...boxes, id])

  const payload = () => ({
    name: c.name, kind: c.kind, mailbox_ids: boxes, subjects: c.subjects, body: c.body,
    followup_body: c.followup_body, followup_enabled: !!c.followup_enabled, followup_days: c.followup_days,
  })

  const save = async () => {
    setBusy(true)
    try {
      await updateMailingCampaign(campaign.id, payload())
      show('Направление сохранено', { type: 'success' })
      setSavedOk(true)
      setTimeout(() => setSavedOk(false), 1800)
      onSaved?.()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  const [pvBox, setPvBox] = useState(null)
  const doPreview = async (box = pvBox) => {
    const mailbox_id = boxes.includes(box) ? box : boxes[0]
    setPvBox(mailbox_id)
    try {
      setPreview(await previewMailing({ campaign_id: campaign.id, mailbox_id, subjects: c.subjects, body: c.body, followup_body: c.followup_body }))
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  const remove = async () => {
    if (!(await iosConfirm(`Удалить направление «${campaign.name}»? Контакты и ответы в нём перестанут показываться.`))) return
    try {
      await deleteMailingCampaign(campaign.id)
      show('Направление удалено', { type: 'success' })
      onDeleted?.()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  const area = (k, rows) => (
    <textarea value={c[k] || ''} onChange={e => set(k, e.target.value)} rows={rows} style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }} />
  )
  const hasBlanks = /\[[^\]\n]{2,}\]/.test(`${c.subjects} ${c.body} ${c.followup_enabled ? c.followup_body : ''}`)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, alignItems: 'start' }}>
      <div className="ios-widget" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <div>
            <div style={labelStyle}>Название</div>
            <input value={c.name || ''} onChange={e => set('name', e.target.value)} style={inputStyle} />
          </div>
          <div>
            <div style={labelStyle}>Тип</div>
            <Select value={c.kind} onChange={e => set('kind', e.target.value)} style={inputStyle}>
              <option value="sale">Продажа товара</option>
              <option value="clients">Поиск клиентов</option>
              <option value="purchase">Закупка — ищем поставщиков</option>
            </Select>
          </div>
          <div>
            <div style={labelStyle}>С каких почт{boxes.length > 1 ? ` · ${boxes.length}` : ''}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {mailboxes.map(m => {
                const on = boxes.includes(m.id)
                return (
                  <CrmButton key={m.id} type="button" onClick={() => toggleBox(m.id)} aria-pressed={on} className="btn-chip" style={{ border: `1px solid ${on ? '#2563EB' : 'rgba(var(--ink-rgb), 0.12)'}`, background: on ? 'rgba(37,99,235,0.08)' : 'var(--surface)', color: on ? '#1D4ED8' : 'var(--text-secondary)' }}>
                    {on ? '✓ ' : ''}{m.login || m.name || 'Почта'}
                  </CrmButton>
                )
              })}
            </div>
            {boxes.length > 1 && (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
                Каждая почта шлёт свой дневной лимит, напоминание уходит с той же почты, что и первое письмо.
              </div>
            )}
          </div>
        </div>
        {hasBlanks && (
          <div style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(var(--rgb-217-119-6), 0.08)', color: 'var(--fg-b45309)', fontSize: 13, fontWeight: 600 }}>
            В тексте остались [заготовки в квадратных скобках] — замените их своим текстом, иначе направление не запустится.
          </div>
        )}
        <div>
          <div style={labelStyle}>Темы письма — по одной на строку, выбирается случайно</div>
          {area('subjects', 3)}
        </div>
        <div>
          <div style={labelStyle}>Текст письма</div>
          {area('body', 14)}
        </div>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: 'var(--ink)' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
            <Switch size="sm" aria-label="Отправлять напоминание" checked={!!c.followup_enabled} onChange={e => set('followup_enabled', e.target.checked)} /> Отправлять напоминание через
          </label>
          <input type="number" min={1} value={c.followup_days ?? 4} onChange={e => set('followup_days', e.target.value)} style={{ ...inputStyle, width: 70 }} />
          <span>дней</span>
        </div>
        {c.followup_enabled && (
          <div>
            <div style={labelStyle}>Текст напоминания (уходит ответом в ту же цепочку)</div>
            {area('followup_body', 7)}
          </div>
        )}
        <div style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.6 }}>
          Подставляются в тему и текст: {VARS.map(v => <code key={v} style={{ background: 'rgba(var(--ink-rgb), 0.05)', padding: '1px 5px', borderRadius: 6, marginRight: 4 }}>{v}</code>)}
          <br />Имя, компания и телефон берутся из подписи выбранной почты.
          <br />Варианты слов: <code style={{ background: 'rgba(var(--ink-rgb), 0.05)', padding: '1px 5px', borderRadius: 6 }}>{'{Добрый день|Здравствуйте}'}</code> — в каждое письмо попадёт один вариант наугад, письма не одинаковые слово в слово, так меньше шансов попасть в спам. Нажимайте «Предпросмотр» несколько раз, чтобы увидеть разные варианты.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <CrmButton className="btn-ghost" onClick={() => doPreview()}>Предпросмотр</CrmButton>
          <CrmButton className="btn-primary" onClick={save} disabled={busy}><SwapText>{busy ? 'Сохраняю…' : savedOk ? 'Сохранено ✓' : 'Сохранить'}</SwapText></CrmButton>
          <div style={{ flex: 1 }} />
          <CrmButton className="btn-ghost" onClick={remove} style={{ color: 'var(--fg-e0473b)' }}>Удалить направление</CrmButton>
        </div>
      </div>

      <div className="ios-widget" style={{ padding: 18 }}>
        <div style={sectionTitle}>Предпросмотр</div>
        {preview && boxes.length > 1 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
            <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Письмо с почты:</span>
            {mailboxes.filter(m => boxes.includes(m.id)).map(m => (
              <CrmButton key={m.id} type="button" onClick={() => doPreview(m.id)} className="btn-chip" style={{ border: `1px solid ${pvBox === m.id ? '#2563EB' : 'rgba(var(--ink-rgb), 0.12)'}`, background: pvBox === m.id ? 'rgba(37,99,235,0.08)' : 'var(--surface)', color: pvBox === m.id ? '#1D4ED8' : 'var(--text-secondary)' }}>
                {m.login || m.name}
              </CrmButton>
            ))}
          </div>
        )}
        {!preview && <div style={{ fontSize: 13, color: 'var(--text-tertiary)' }}>Нажмите «Предпросмотр», чтобы увидеть письмо для одной из компаний.</div>}
        {preview && [['Письмо', preview.first], ...(c.followup_enabled ? [['Напоминание', preview.follow]] : [])].map(([title, p]) => (
          <div key={title} style={{ marginBottom: 18 }}>
            <div style={labelStyle}>{title}{preview.company ? ` · ${preview.company}` : ''}</div>
            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)', marginBottom: 8 }}>{p.subject}</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, background: 'var(--fill)', borderRadius: 12, padding: 14 }}>{p.body}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------- Настройки почты (ящик) ----------------
const FIELDS = [
  ['Почта', [
    ['name', 'Название ящика'], ['login', 'Email отправителя'], ['password', 'Пароль приложения', 'password'], ['from_name', 'Имя в поле «От кого»'],
    ['smtp_host', 'SMTP сервер'], ['smtp_port', 'SMTP порт', 'number'],
    ['imap_host', 'IMAP сервер'], ['imap_port', 'IMAP порт', 'number'],
  ]],
  ['Подпись', [['my_name', 'Ваше имя'], ['my_company', 'Компания'], ['phone', 'Телефон']]],
  ['Режим отправки', [
    ['daily_limit', 'Писем в день', 'number'], ['min_delay', 'Пауза от, сек', 'number'], ['max_delay', 'Пауза до, сек', 'number'],
    ['hour_start', 'Начало, час (Мск)', 'number'], ['hour_end', 'Конец, час (Мск)', 'number'],
  ]],
]

const PRESETS = {
  'Яндекс': { smtp_host: 'smtp.yandex.ru', smtp_port: 465, imap_host: 'imap.yandex.ru', imap_port: 993 },
  'Gmail': { smtp_host: 'smtp.gmail.com', smtp_port: 465, imap_host: 'imap.gmail.com', imap_port: 993 },
  'Mail.ru': { smtp_host: 'smtp.mail.ru', smtp_port: 465, imap_host: 'imap.mail.ru', imap_port: 993 },
}

function MailboxSettings({ mailbox, onSaved, onDeleted }) {
  const { show } = useToast()
  const [s, setS] = useState(mailbox)
  const [busy, setBusy] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [conn, setConn] = useState(null)
  const set = (k, v) => setS(prev => ({ ...prev, [k]: v }))

  const save = async () => {
    setBusy(true)
    try {
      const payload = {}
      FIELDS.forEach(([, fs]) => fs.forEach(([k]) => { payload[k] = s[k] }))
      payload.weekdays_only = !!s.weekdays_only
      payload.auto_limit = !!s.auto_limit
      payload.transport = s.transport || 'smtp'
      if (mailbox.password_from_env) delete payload.password
      await saveMailbox(mailbox.id, payload)
      show('Почта сохранена', { type: 'success' })
      onSaved?.()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  // Render free не выпускает SMTP — «Через Google» шлёт по HTTPS через Gmail API.
  // У каждого ящика рассылки свой Gmail — Google-аккаунт CRM (Документы/Календарь) не меняется.
  const connectGoogle = async () => {
    try {
      const r = await startMailboxGoogle(mailbox.id)
      set('transport', 'gmail_api')
      window.open(r.auth_url, '_blank')
      show('После подключения в открывшемся окне вернитесь сюда и обновите страницу', { type: 'info' })
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  const disconnectGoogle = async () => {
    if (!(await iosConfirm('Отключить Gmail от этого ящика рассылки? Google-аккаунт CRM это не затронет.'))) return
    try {
      await disconnectMailboxGoogle(mailbox.id)
      show('Gmail отключён', { type: 'success' })
      onSaved?.()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  const remove = async () => {
    if (!(await iosConfirm(`Удалить ящик «${mailbox.login || mailbox.name}» из рассылки?`))) return
    try {
      await deleteMailbox(mailbox.id)
      show('Ящик удалён', { type: 'success' })
      onDeleted?.()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  const transport = s.transport || 'smtp'

  const testConn = async () => {
    setBusy(true)
    setConn(null)
    try {
      setConn(await testMailboxConnection(mailbox.id))
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  const testEmail = async () => {
    setBusy(true)
    try {
      await sendMailboxTestEmail(mailbox.id, testTo)
      show('Пробное письмо отправлено — проверьте ящик', { type: 'success' })
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="ios-widget" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {mailbox.campaigns?.length > 0 && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>С этой почты идут: <b>{mailbox.campaigns.join(', ')}</b></div>
        )}
        <div>
          <div style={sectionTitle}>Способ отправки</div>
          <SlidingTabs
            options={[{ key: 'gmail_api', label: 'Через Google (Gmail)' }, { key: 'smtp', label: 'SMTP по паролю приложения' }]}
            value={transport}
            onChange={k => set('transport', k)}
          />
          {transport === 'gmail_api' && (
            <div style={{ marginTop: 12, padding: 14, borderRadius: 14, background: 'rgba(var(--rgb-19-102-240), 0.06)', border: '1px solid rgba(var(--rgb-19-102-240), 0.14)' }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Письма уходят через Gmail по HTTPS — работает на любом хостинге. Новый Gmail сначала добавьте в «Test users»
                проекта Google (как janisozalins@gmail.com). Пароль приложения ниже нужен только для проверки ответов по IMAP.
              </div>
              <div style={{ marginTop: 10, fontSize: 13, fontWeight: 600, color: mailbox.gmail_connected ? 'var(--fg-0e9f6e)' : 'var(--text-3)' }}>
                {mailbox.gmail_connected ? `Подключён: ${mailbox.gmail_connected}` : 'Gmail ещё не подключён'}
                {mailbox.gmail_connected && !mailbox.can_read && (
                  <div style={{ marginTop: 6, color: 'var(--fg-b45309)', fontWeight: 600 }}>
                    Чтобы видеть переписку во вкладке «Почта» и ловить ответы, нажмите «Подключить другой Gmail», войдите в этот же аккаунт и разрешите чтение писем.
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <CrmButton className="btn-ghost" onClick={connectGoogle}>{mailbox.gmail_connected ? 'Подключить другой Gmail' : 'Подключить Gmail'}</CrmButton>
                {mailbox.gmail_connected && <CrmButton className="btn-ghost" onClick={disconnectGoogle}>Отключить</CrmButton>}
              </div>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Заполнить серверы:</span>
          {Object.entries(PRESETS).map(([name, p]) => (
            <CrmButton key={name} className="btn-ghost" style={{ padding: '6px 12px' }} onClick={() => setS(prev => ({ ...prev, ...p }))}>{name}</CrmButton>
          ))}
        </div>
        {FIELDS.map(([title, fs]) => (
          <div key={title}>
            <div style={sectionTitle}>{title}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
              {fs.map(([k, l, type]) => (
                <div key={k}>
                  <div style={labelStyle}>{k === 'login' && transport === 'gmail_api' ? 'Ваш Gmail' : k === 'password' && transport === 'gmail_api' ? 'Пароль приложения (для IMAP)' : k === 'daily_limit' && s.auto_limit ? 'Максимум писем в день' : l}</div>
                  <input
                    type={type || 'text'}
                    value={s[k] ?? ''}
                    disabled={k === 'password' && mailbox.password_from_env}
                    placeholder={k === 'password' && mailbox.password_from_env ? 'задан в MAIL_PASSWORD на сервере' : ''}
                    onChange={e => set(k, e.target.value)}
                    style={inputStyle}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 13, color: 'var(--ink)' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
            <Switch size="sm" aria-label="Автоматический лимит писем" checked={!!s.auto_limit} onChange={e => set('auto_limit', e.target.checked)} /> Автоматический разгон и защита от бана
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
            <Switch size="sm" aria-label="Только будни" checked={!!s.weekdays_only} onChange={e => set('weekdays_only', e.target.checked)} /> Только будни
          </label>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.6 }}>
          Для Яндекса и Gmail нужен не обычный пароль, а «пароль приложения» из настроек безопасности почты.
          {s.auto_limit && <><br />Разгон: лимит этого ящика растёт сам по дням отправки — 5 → 10 → 15 → 20 (не выше «Максимума»). Лимит общий на все направления этой почты. Возвратов больше 4% за неделю — темп вдвое ниже, больше 8% — направления этой почты остановятся сами, придёт сообщение в Telegram и задача.</>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <CrmButton className="btn-primary" onClick={save} disabled={busy}>Сохранить</CrmButton>
          <div style={{ flex: 1 }} />
          {mailbox.id !== 'main' && <CrmButton className="btn-ghost" onClick={remove} style={{ color: 'var(--fg-e0473b)' }}>Удалить ящик</CrmButton>}
        </div>
      </div>

      <div className="ios-widget" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={sectionTitle}>Проверка</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <CrmButton className="btn-ghost" onClick={testConn} disabled={busy}>Проверить подключение</CrmButton>
          {conn && (
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Отправка: <b style={{ color: conn.smtp === 'ok' ? 'var(--fg-0e9f6e)' : 'var(--fg-e0473b)' }}>{conn.smtp}</b>
              {conn.imap && <> · Ответы (IMAP): <b style={{ color: conn.imap === 'ok' ? 'var(--fg-0e9f6e)' : 'var(--fg-e0473b)' }}>{conn.imap}</b></>}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="ваш email для пробного письма" style={{ ...inputStyle, width: 280 }} />
          <CrmButton className="btn-ghost" onClick={testEmail} disabled={busy || !testTo}>Отправить пробное</CrmButton>
        </div>
      </div>
    </div>
  )
}

const chip = (active) => ({
  padding: '7px 13px', borderRadius: 99, cursor: 'pointer', fontSize: 14, fontWeight: active ? 500 : 400, fontFamily: 'var(--font-sys)',
  border: 'none',
  background: active ? 'rgba(var(--rgb-19-102-240), 0.1)' : 'transparent', color: active ? 'var(--fg-1366f0)' : 'var(--ink)',
  display: 'inline-flex', alignItems: 'center', gap: 7,
})

function SettingsPage({ campaign, mailboxes, onSaved, onCampaignDeleted }) {
  const { show } = useToast()
  const [section, setSection] = useState(campaign ? 'campaign' : 'mail')
  const [mid, setMid] = useState(campaign?.mailbox_id || 'main')
  const mailbox = mailboxes.find(m => m.id === mid) || mailboxes[0]

  const addMailbox = async () => {
    try {
      const mb = await createMailbox({})
      show('Ящик добавлен — подключите к нему Gmail', { type: 'success' })
      setMid(mb.id)
      onSaved?.()
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SlidingTabs options={[{ key: 'campaign', label: 'Направление и письмо' }, { key: 'mail', label: 'Почта' }]} value={section} onChange={setSection} />
      {section === 'campaign' && (campaign
        ? <CampaignSettings key={campaign.id} campaign={campaign} mailboxes={mailboxes} onSaved={onSaved} onDeleted={onCampaignDeleted} />
        : <div className="ios-widget" style={{ padding: 24, color: 'var(--text-3)', fontSize: 13 }}>Выберите направление вверху страницы — у каждого своё письмо и своя почта.</div>)}
      {section === 'mail' && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {mailboxes.map(m => (
              <button key={m.id} onClick={() => setMid(m.id)} title={m.login_expired ? 'Gmail вышел из аккаунта — войдите заново' : undefined}
                style={{ ...chip(m.id === mailbox?.id), ...(m.login_expired ? { boxShadow: 'inset 0 0 0 2px var(--fg-e0473b)', color: m.id === mailbox?.id ? undefined : 'var(--fg-e0473b)' } : {}) }}>
                <span style={{ width: 7, height: 7, borderRadius: 99, background: m.login_expired ? 'var(--fg-e0473b)' : m.configured ? 'var(--fg-0e9f6e)' : 'var(--text-quaternary)' }} />
                {m.login || m.name}
              </button>
            ))}
            <button onClick={addMailbox} style={{ ...chip(false), background: 'transparent', color: 'var(--fg-1366f0)' }}>+ Почта</button>
          </div>
          {mailbox && <MailboxSettings key={mailbox.id + (mailbox.gmail_connected || '')} mailbox={mailbox} onSaved={onSaved}
            onDeleted={() => { setMid('main'); onSaved?.() }} />}
        </>
      )}
    </div>
  )
}

// ---------------- Поставщики (ответы направлений «закупка») ----------------
const SUP_STAGES = {
  interested: { label: 'Интерес', color: 'var(--fg-0e9f6e)', bg: 'rgba(14,159,110,0.12)' },
  negotiation: { label: 'Переговоры', color: 'var(--fg-7c3aed)', bg: 'rgba(var(--rgb-124-58-237), 0.1)' },
  deal: { label: 'Работаем', color: 'var(--fg-047857)', bg: 'rgba(4,120,87,0.16)' },
  refused: { label: 'Отказ', color: 'var(--text-3)', bg: 'rgba(var(--ink-rgb), 0.05)' },
}

function SupplierCard({ s, onChange, onRemove }) {
  const { show } = useToast()
  const [note, setNote] = useState('')
  const [phone, setPhone] = useState(s.phone || '')
  const st = SUP_STAGES[s.stage] || SUP_STAGES.interested

  const patch = async (data) => {
    try {
      onChange(await updateSupplier(s.id, data))
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  return (
    <div className="ios-widget" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>{s.company}</div>
          <CampaignTag name={s.product} kind="purchase" />
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{[s.contact_name, s.email, s.city, s.site].filter(Boolean).join(' · ')}</div>
        </div>
        <Select value={s.stage} className="status-pill" onChange={e => patch({ stage: e.target.value })}
          style={{ alignSelf: 'flex-start', border: 'none', background: st.bg, color: st.color, borderRadius: 99, padding: '5px 10px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
          {Object.entries(SUP_STAGES).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
        </Select>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={phone} onChange={e => setPhone(e.target.value)} onBlur={() => phone !== (s.phone || '') && patch({ phone })}
          placeholder="Телефон" style={{ ...inputStyle, width: 180 }} />
        <a className="btn-ghost" href={gmailLink('', s.email)} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Переписка в Gmail ↗</a>
        <div style={{ flex: 1 }} />
        <CrmButton onClick={onRemove} title="Убрать из списка" className="btn-x" style={{ fontSize: 14 }}>✕</CrmButton>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Заметка: цена, условия, договорённости…"
          onKeyDown={e => { if (e.key === 'Enter' && note.trim()) { patch({ note }); setNote('') } }} style={inputStyle} />
        <CrmButton className="btn-ghost" disabled={!note.trim()} onClick={() => { patch({ note }); setNote('') }}>Добавить</CrmButton>
      </div>
      {(s.notes || []).length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
          {s.notes.map((n, i) => (
            <div key={i} style={{ fontSize: 13, color: 'var(--ink)', background: 'var(--fill)', borderRadius: 10, padding: '8px 10px', whiteSpace: 'pre-wrap' }}>
              {n.text}
              <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 3 }}>{n.author} · {fmtTs(n.date)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Suppliers({ campaignId }) {
  const { show } = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [stage, setStage] = useState('')

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true)
      getSuppliers({ campaign_id: campaignId || '', stage, q })
        .then(r => setItems(Array.isArray(r) ? r : []))
        .catch(e => show('Ошибка загрузки: ' + e.message, { type: 'error' }))
        .finally(() => setLoading(false))
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, stage, q])

  const remove = async (s) => {
    if (!(await iosConfirm(`Убрать «${s.company}» из поставщиков?`))) return
    try {
      await deleteSupplier(s.id)
      setItems(list => list.filter(x => x.id !== s.id))
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {[['', 'Все'], ...Object.entries(SUP_STAGES).map(([k, x]) => [k, x.label])].map(([k, l]) => (
          <button key={k} onClick={() => setStage(k)} style={chip(stage === k)}>{l}</button>
        ))}
        <div style={{ flex: 1 }} />
        <SearchField value={q} onChange={setQ} placeholder="Компания, товар, email" style={{ width: 240 }} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
        Сюда попадают поставщики, ответившие на направления «закупка», когда во «Ответах» нажимаете «Интерес» или «Сделка».
      </div>
      {loading && <Loader padding={30} />}
      {!loading && items.length === 0 && (
        <div className="ios-widget"><EmptyState title="Поставщиков пока нет" subtitle="Здесь появятся компании, ответившие на направления «закупка» с интересом" /></div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 14 }}>
        {items.map(s => (
          <SupplierCard key={s.id} s={s} onRemove={() => remove(s)}
            onChange={upd => upd && setItems(list => list.map(x => x.id === upd.id ? upd : x))} />
        ))}
      </div>
    </div>
  )
}

// ---------------- Направления: переключатель ----------------
function NewCampaignForm({ mailboxes, onCreated, onCancel }) {
  const { show } = useToast()
  const [f, setF] = useState({ name: '', kind: 'sale', mailbox_id: 'main' })
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setBusy(true)
    try {
      const c = await createMailingCampaign(f)
      show(`Направление «${c.name}» создано — напишите для него письмо`, { type: 'success' })
      onCreated(c)
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
    setBusy(false)
  }

  return (
    <div className="mailing-campaign-form">
      <div>
        <div style={labelStyle}>Название</div>
        <input autoFocus value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} placeholder="Краска — закупка" style={inputStyle} />
      </div>
      <div>
        <div style={labelStyle}>Тип</div>
        <Select value={f.kind} onChange={e => setF(x => ({ ...x, kind: e.target.value }))} style={inputStyle}>
          <option value="sale">Продажа товара</option>
          <option value="clients">Поиск клиентов</option>
          <option value="purchase">Закупка — ищем поставщиков</option>
        </Select>
      </div>
      <div>
        <div style={labelStyle}>С какой почты</div>
        <Select value={f.mailbox_id} onChange={e => setF(x => ({ ...x, mailbox_id: e.target.value }))} style={inputStyle}>
          {mailboxes.map(m => <option key={m.id} value={m.id}>{m.login || m.name}</option>)}
        </Select>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <CrmButton className="btn-ghost" onClick={onCancel}>Отмена</CrmButton>
        <CrmButton className="btn-primary" onClick={create} disabled={busy || !f.name.trim()}>Создать</CrmButton>
      </div>
    </div>
  )
}

function CampaignBar({ campaigns, value, onChange, onAdd }) {
  return (
    <div className="orders-filters mailing-actions">
      <Select fit value={value} onChange={e => onChange(e.target.value)}
        className={`orders-pill${value ? ' is-on' : ''}`} aria-label="Направление рассылки">
        <option value="">Все направления</option>
        {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <CrmButton className="btn-ghost" onClick={onAdd}>Новое направление</CrmButton>
    </div>
  )
}

// ---------------- Страница ----------------
const CAMPAIGN_KEY = 'mailing_campaign'

// Google в тестовом режиме выкидывает из Gmail раз в 7 дней — такие ящики горят красным,
// нажатие открывает вход Google; по возвращении во вкладку CRM ящики перепроверяются.
export function ExpiredMailboxes({ mailboxes }) {
  const { show } = useToast()
  const [expanded, setExpanded] = useState(false)
  const expired = (mailboxes || []).filter(m => m.login_expired)
  if (!expired.length) return null
  const relogin = async (m) => {
    try {
      const r = await startMailboxGoogle(m.id)
      window.open(r.auth_url, '_blank')
    } catch (e) {
      show('Ошибка: ' + e.message, { type: 'error' })
    }
  }
  return (
    <section className="card mailbox-notice" aria-label="Почта отключена">
      <span className="mailbox-notice-dot" aria-hidden="true" />
      <div className="mailbox-notice-copy">
        <strong>Почта отключена</strong>
        <span>Отправка и проверка ответов с этих ящиков приостановлены.</span>
      </div>
      <CrmButton type="button" className="btn-primary" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}>
        Переподключить
      </CrmButton>
      {expanded && (
        <div className="mailbox-notice-accounts">
          {expired.map(m => (
            <CrmButton key={m.id} type="button" onClick={() => relogin(m)} className="btn-ghost" aria-label={`Войти в ${m.login || m.name}`}>
              {m.login || m.name}
            </CrmButton>
          ))}
        </div>
      )}
    </section>
  )
}

export default function Mailing() {
  const { show } = useToast()
  const [tab, setTab] = useState('overview')
  const [campaigns, setCampaigns] = useState(null)
  const [mailboxes, setMailboxes] = useState(null)
  const [campaignId, setCampaignIdRaw] = useState(() => { try { return localStorage.getItem(CAMPAIGN_KEY) || '' } catch { return '' } })
  const [state, setState] = useState(null)
  const [contactsGroup, setContactsGroup] = useState('')
  const [adding, setAdding] = useState(false)

  const setCampaignId = (id) => {
    setCampaignIdRaw(id)
    try { localStorage.setItem(CAMPAIGN_KEY, id) } catch {}
  }

  const loadCampaigns = () => getMailingCampaigns().then(list => {
    setCampaigns(list)
    // выбранное направление удалили (или его нет на этом устройстве) — показываем все
    if (campaignId && !list.some(c => c.id === campaignId)) setCampaignId('')
  }).catch(e => show('Ошибка загрузки направлений: ' + e.message, { type: 'error' }))
  const loadMailboxes = () => getMailboxes().then(setMailboxes).catch(e => show('Ошибка загрузки почты: ' + e.message, { type: 'error' }))
  const loadState = () => {
    // те же данные — шапке (сводка рассылки): своего долгого запроса к почте она не делает
    return getMailingState(campaignId).then(s => { setState(s); window.dispatchEvent(new CustomEvent('crm:mailing-state', { detail: s })) }).catch(e => show('Ошибка загрузки рассылки: ' + e.message, { type: 'error' }))
  }
  const reloadAll = () => { loadState(); loadCampaigns(); loadMailboxes() }

  useEffect(() => {
    loadCampaigns()
    loadMailboxes()
    // вернулись из вкладки входа Google — перепроверяем ящики
    const onFocus = () => loadMailboxes()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setState(null)
    loadState()
    const t = setInterval(() => { loadState(); loadCampaigns() }, 20000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId])

  const campaign = (campaigns || []).find(c => c.id === campaignId) || null
  const hasPurchase = (campaigns || []).some(c => c.kind === 'purchase')
  const loginFor = (cid) => {
    const c = (campaigns || []).find(x => x.id === cid)
    const ids = c?.mailbox_ids?.length ? c.mailbox_ids : [c?.mailbox_id || 'main']
    return (mailboxes || []).filter(m => ids.includes(m.id)).map(m => m.login).filter(Boolean).join(', ')
  }
  const ready = state && campaigns && mailboxes

  return (
    <div className="mailing-page">
      <div className="orders-toolbar mailing-toolbar">
        <div className="mailing-tabs">
          <SlidingTabs options={tabsWith(state?.replies_new, hasPurchase)} value={tab} onChange={t => { setContactsGroup(''); setTab(t) }} />
        </div>
        {campaigns && <CampaignBar campaigns={campaigns} value={campaignId}
          onChange={id => setCampaignId(id)} onAdd={() => setAdding(true)} />}
      </div>

      <ExpiredMailboxes mailboxes={mailboxes} />

      {adding && mailboxes && (
        <ModalOverlay onClose={() => setAdding(false)}>
          <ModalHeader title="Новое направление" onClose={() => setAdding(false)} />
          <NewCampaignForm mailboxes={mailboxes} onCancel={() => setAdding(false)}
            onCreated={c => { setAdding(false); loadCampaigns(); setCampaignId(c.id); setTab('settings') }} />
        </ModalOverlay>
      )}

      {!ready && <Loader padding={40} />}
      {ready && (
        <>
          {tab === 'overview' && <Overview state={state} accounts={mailboxes} campaignId={campaignId} reload={() => { loadState(); loadCampaigns() }}
            onGoSettings={() => setTab('settings')} onGoReplies={() => setTab('replies')}
            onGoContacts={g => { setContactsGroup(g); setTab('contacts') }} />}
          {tab === 'replies' && <Replies key={campaignId} campaignId={campaignId} loginFor={loginFor} onChanged={() => { loadState(); loadCampaigns() }} />}
          {tab === 'contacts' && <Contacts key={campaignId + contactsGroup} campaignId={campaignId} campaignName={campaign?.name}
            onChanged={loadState} groups={state.groups} loginFor={loginFor} initialGroup={contactsGroup} />}
          {tab === 'suppliers' && <Suppliers campaignId={campaign?.kind === 'purchase' ? campaignId : ''} />}
          {tab === 'settings' && <SettingsPage key={campaignId} campaign={campaign} mailboxes={mailboxes} onSaved={reloadAll}
            onCampaignDeleted={() => { setCampaignId(''); reloadAll() }} />}
        </>
      )}
    </div>
  )
}
