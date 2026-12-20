export const fmtMoney = n => (n || 0).toLocaleString('ru-RU') + ' BYN'

export function clientPaymentBalance(order) {
  const cents = value => Math.round((Number(value) || 0) * 100)
  const rate = Math.max(0, cents(order.client_rate))
  const recorded = (order.client_payments || []).reduce((sum, payment) => sum + cents(payment.amount), 0)
  const paid = order.client_paid || order.client_cash ? rate : Math.min(rate, Math.max(0, recorded))
  return { received: paid / 100, remaining: (rate - paid) / 100 }
}

// A payment can be entered (PP number/date/amount saved on the order) without
// the paid boolean ever flipping true, if the sum of all entries for that
// side doesn't exactly match the order's rate (bank fee, rounding, wrong
// rate, typo) — the backend only sets client_paid/carrier_paid once the sum
// reconciles exactly. Left undetected, the order looks completely untouched
// ("unpaid") everywhere in the UI even though money was already sent, which
// is how a payment gets sent twice. Surfacing this distinctly is the fix.
export const hasUnreconciledPayment = (order, side) => {
  const paid = side === 'client' ? order.client_paid : order.carrier_paid
  if (paid) return false
  // Cash has no ПП to reconcile against a rate — never flag it.
  if (side === 'client' ? order.client_cash : order.carrier_cash) return false
  const payments = (side === 'client' ? order.client_payments : order.carrier_payments) || []
  const legacyPpNumber = side === 'client' ? order.client_pp_number : order.carrier_pp_number
  return !!legacyPpNumber || payments.some(p => (Number(p.amount) || 0) > 0 || (p.pp_number || '').trim())
}

// Display-only date formatter: "2026-08-18" or "2026-08-18T11:14:22Z" -> "18.08.2026".
// Never use this on values bound to <input type="date">, which require ISO.
export const fmtDate = d => {
  if (!d) return ''
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return d
  const [, y, mo, day] = m
  return `${day}.${mo}.${y}`
}

const LEGAL_FORMS = new Set(['ООО','ОАО','ЗАО','ПАО','АО','ИП','ЧУП','ЧПУП','ЧТУП','ЧТПУП','УП','РУП','СООО','ОДО','КУП','РУПП','ТОО','СП','НП','ФЛ'])

export function leadLegalName(lead) {
  if (lead.legal_name?.trim()) return lead.legal_name.trim()
  for (const candidate of [lead.name, lead.company]) {
    const name = candidate?.trim() || ''
    const prefix = name.match(/^[А-ЯЁ]+(?=\s|[«"“])/i)?.[0]?.toUpperCase()
    if (LEGAL_FORMS.has(prefix)) return name
    const shortened = name
      .replace(/^Общество с ограниченной ответственностью\s+/i, 'ООО ')
      .replace(/^Общество с дополнительной ответственностью\s+/i, 'ОДО ')
      .replace(/^Индивидуальный предприниматель\s+/i, 'ИП ')
      .replace(/^Закрытое акционерное общество\s+/i, 'ЗАО ')
      .replace(/^Открытое акционерное общество\s+/i, 'ОАО ')
    if (shortened !== name) return shortened
    if (/^(?:Частное|Унитарное|Республиканское)\s+[^«"“]*предприятие/i.test(name)) return name
  }
  return ''
}
export const initials = name => {
  const words = (name || '').replace(/[«»"']/g, '').split(/\s+/).filter(Boolean)
  const meaningful = words.filter(w => !LEGAL_FORMS.has(w.toUpperCase()))
  const source = meaningful.length > 0 ? meaningful : words
  return source.map(w => w[0].toUpperCase()).slice(0, 2).join('')
}

// Handles both legacy (active/done) and API (in_progress/delivered/new) statuses
export const statusLabel = s => ({
  new: 'Новая', in_progress: 'В пути', active: 'В пути',
  delivered: 'Доставлено', done: 'Доставлено', cancelled: 'Отменено',
}[s] || s)

export const statusColor = s => ({
  new: 'var(--text-3)', in_progress: 'var(--fg-d97706)', active: 'var(--fg-1366f0)',
  delivered: 'var(--fg-1e9e5a)', done: 'var(--fg-1e9e5a)', cancelled: 'var(--fg-c81923)',
}[s] || 'var(--text-3)')

export const statusBg = s => ({
  new: 'rgba(138,147,160,0.1)', in_progress: 'rgba(var(--rgb-217-119-6), 0.1)', active: 'rgba(var(--rgb-19-102-240), 0.1)',
  delivered: 'rgba(var(--rgb-30-158-90), 0.1)', done: 'rgba(var(--rgb-30-158-90), 0.1)', cancelled: 'rgba(var(--rgb-200-25-35), 0.1)',
}[s] || 'rgba(var(--ink-rgb), 0.05)')

// Deterministic avatar gradient from any string (name, id, etc.)
// цвета — в index.css (--av-N-a/b): в тёмной теме приглушённые пастельные
const GRADIENTS = [0, 1, 2, 3, 4, 5].map(i => [`var(--av-${i}-a)`, `var(--av-${i}-b)`])
export const getGradient = str => {
  let h = 0
  for (const c of (str || '')) h = (h * 31 + c.charCodeAt(0)) & 0xffff
  return GRADIENTS[h % GRADIENTS.length]
}

// Попадает ли дата в период из выбора «Текущий месяц / Прошлый / Квартал / Год / Всё время / 2026-10 / 2026-Q3».
export function inPeriod(raw, period) {
  if (period === 'all') return true
  if (!raw) return false
  const d = new Date(raw)
  if (isNaN(d)) return false
  const now = new Date()
  if (period === 'month') return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
  if (period === 'last_month') {
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    return d.getMonth() === lm.getMonth() && d.getFullYear() === lm.getFullYear()
  }
  if (period === 'quarter') return Math.floor(d.getMonth() / 3) === Math.floor(now.getMonth() / 3) && d.getFullYear() === now.getFullYear()
  if (period === 'year') return d.getFullYear() === now.getFullYear()
  if (/^\d{4}-\d{2}$/.test(period)) return String(raw).slice(0, 7) === period
  if (/^\d{4}-Q[1-4]$/.test(period)) return d.getFullYear() === parseInt(period.slice(0, 4), 10) && Math.floor(d.getMonth() / 3) + 1 === parseInt(period.slice(6), 10)
  return true
}

export const BY_BANKS = {
  AKBB: { bik: 'AKBBBY2X', name: 'ОАО «АСБ Беларусбанк»' },
  BAPB: { bik: 'BAPBBY2X', name: 'ОАО «Белагропромбанк»' },
  BELB: { bik: 'BELBBY2X', name: 'ОАО «Белинвестбанк»' },
  BBRB: { bik: 'BBRBBY2X', name: 'ОАО «Белгазпромбанк»' },
  PJCB: { bik: 'PJCBBY2X', name: 'ОАО «Приорбанк»' },
  ALFA: { bik: 'ALFABY2X', name: 'ЗАО «Альфа-Банк»' },
  SLAN: { bik: 'SLANBY22', name: 'ОАО «Сбер Банк»' },
  MTBK: { bik: 'MTBKBY22', name: 'ЗАО «МТБанк»' },
  VTBZ: { bik: 'VTBZBY2X', name: 'ЗАО «Банк ВТБ (Беларусь)»' },
  BMTB: { bik: 'BMTBBY22', name: 'ЗАО «БНБ-Банк»' },
  BLBB: { bik: 'BLBBBY2X', name: 'ЗАО «БСБ Банк»' },
  PARB: { bik: 'PARBBY2X', name: 'ОАО «Паритетбанк»' },
  TEHN: { bik: 'TEHNBY22', name: 'ОАО «Технобанк»' },
  PBSU: { bik: 'PBSUBY22', name: 'ОАО «Банк Дабрабыт»' },
  RSHB: { bik: 'RSHBBY2X', name: 'ЗАО «РРБ-Банк»' },
  STBK: { bik: 'STBKBY22', name: 'ЗАО «СтатусБанк»' },
  BLNB: { bik: 'BLNBBY2X', name: 'ЗАО «Нео Банк Азия»' },
  ZBRB: { bik: 'ZBRBBY22', name: 'ЗАО «Цептер Банк»' },
  TGBP: { bik: 'TGBPBY2X', name: 'ЗАО «ТК Банк»' },
  NBRB: { bik: 'NBRBBY2X', name: 'Национальный банк Республики Беларусь' },
  POBN: { bik: 'POBNBY2X', name: 'ЗАО «ОптиКурс» НКФО' },
  ERPB: { bik: 'ERPBBY22', name: 'ЗАО «ЕРПБ»' },
  REHB: { bik: 'REHBBY2X', name: 'ОАО «Банк развития Республики Беларусь»' },
}

export const RU_BANKS = {
  '044525225': 'ПАО Сбербанк',
  '044525974': 'АО «ТБанк»',
  '044525593': 'АО «Альфа-Банк»',
  '044525411': 'Филиал «Центральный» Банка ВТБ (ПАО)',
  '044525187': 'Банк ВТБ (ПАО)',
  '044525700': 'АО «Райффайзенбанк»',
  '044525823': 'Банк ГПБ (АО)',
  '044525092': 'ООО «Банк Точка»',
  '044525104': 'ООО «ОЗОН Банк»',
  '044525388': 'ПАО «Совкомбанк»',
  '044525600': 'ПАО «Промсвязьбанк»',
  '044525201': 'АО «АБ «РОССИЯ»',
  '044030653': 'ПАО Сбербанк (Северо-Западный банк)',
  '044030706': 'АО «Альфа-Банк» (Санкт-Петербург)',
}

// Автоматическое определение БИК и Банка по номеру расчетного счета (IBAN)
export function findBankByAccount(acc) {
  if (!acc) return null
  const clean = String(acc).replace(/[\s\-_]/g, '').toUpperCase()
  const m = clean.match(/^BY\d{2}([A-Z]{4})/)
  if (m) {
    const code = m[1]
    const info = BY_BANKS[code]
    if (info) {
      return { bik: info.bik, bank: info.name, code }
    }
  }
  return null
}

// Автоматическое определение Банка по БИК (белорусский или российский)
export function findBankByBik(bik) {
  if (!bik) return null
  const clean = String(bik).replace(/[\s\-_]/g, '').toUpperCase()
  for (const [code, info] of Object.entries(BY_BANKS)) {
    if (clean === code || clean.startsWith(info.bik.slice(0, 8)) || clean === info.bik) {
      return { bik: info.bik, bank: info.name, code }
    }
  }
  if (RU_BANKS[clean]) {
    return { bik: clean, bank: RU_BANKS[clean] }
  }
  return null
}

// Автоформатирование номера телефона (+375 (29) 123-45-67 или +7 (999) 123-45-67)
export function formatPhone(val) {
  if (!val) return ''
  let digits = String(val).replace(/\D/g, '')
  if (!digits) return val

  // Беларусь (код 375 или внутренний 80)
  if (digits.startsWith('80') && digits.length === 11) {
    digits = '375' + digits.slice(2)
  } else if (digits.length === 9 && (digits.startsWith('29') || digits.startsWith('44') || digits.startsWith('33') || digits.startsWith('25') || digits.startsWith('17'))) {
    digits = '375' + digits
  }
  if (digits.startsWith('375') && digits.length === 12) {
    return `+375 (${digits.slice(3, 5)}) ${digits.slice(5, 8)}-${digits.slice(8, 10)}-${digits.slice(10, 12)}`
  }

  // Россия (код 7 или 8)
  if ((digits.startsWith('7') || digits.startsWith('8')) && digits.length === 11) {
    return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`
  }

  return val
}

// Форматирование счета (IBAN) блоками по 4 символа (BY20 AKBB 3012 1234 5678 9000 0000)
export function formatIBAN(val) {
  if (!val) return ''
  const clean = String(val).replace(/[\s\-_]/g, '').toUpperCase()
  if (clean.startsWith('BY') && clean.length <= 28) {
    return clean.replace(/(.{4})/g, '$1 ').trim()
  }
  return clean
}

function isBankName(str) {
  if (!str) return false
  return /банк|bank|сбер|беларусбанк|белагропромбанк|приорбанк|втб|мтбанк|альфа-банк|технобанк|в\s+банке|в\s+цбу|в\s+филиале/i.test(str)
}

// Labelled fields in pasted cards may be on the same line or below a heading.
const REQUISITE_LABELS = /[ \t;,|]+((?:УНП|УНН|ИНН(?:\s*\/\s*КПП)?|КПП|IBAN|р\s*\/\s*с|к\s*\/\s*с|(?:расч[её]тный|корр(?:еспондентский)?\.?)\s+сч[её]т(?:\s*\(IBAN\))?|сч[её]т(?:\s*\(IBAN\))?|БИК(?:\s*(?:\/\s*(?:BIC|SWIFT)|банка|\((?:BIC|SWIFT)\)))?|BIC(?:\s*\/\s*SWIFT)?|SWIFT(?:\s*\/\s*BIC)?|(?:наименование\s+банка|банк(?:\s+получателя)?)|(?:юридический|юрид\.|юр\.|почтовый|почт\.)\s*адрес|директор|руководитель|основание|контактное\s+лицо|диспетчер|логист|менеджер|телефон(?:\s+водителя)?|тел\.|e-?mail|электронная\s+почта|авто|тягач|прицеп|полуприцеп|гос\.?\s*номер|водитель|паспорт|грузоподъ[её]мность|регионы(?:\s+работы)?)\s*[:=])/giu
const IBAN_BY = /(?<![\p{L}\d])[BВ][YУ][ \t-]*\d[ \t-]*\d(?:[ \t-]*[A-ZАВЕКМНОРСТУХ\d]){4}(?:[ \t-]*\d){4}(?:[ \t-]*[A-ZАВЕКМНОРСТУХ\d]){16}(?![\p{L}\d])/iu
const LATIN_LOOKALIKES = Object.fromEntries([...'АВЕКМНОРСТУХ'].map((letter, index) => [letter, 'ABEKMHOPCTYX'[index]]))
const normalizeBankCode = value => value.toUpperCase().replace(/[АВЕКМНОРСТУХ]/g, letter => LATIN_LOOKALIKES[letter])
const RU_ACCOUNT = /^(?:\d[ \t-]*){20}(?!\d)/
const PHONE_NUMBER = /(?<!\d)(?:(?:\+?375|80)[ ()-]*\d{2}|(?:\+?7|8)[ ()-]*\d{3})[ ()-]*\d{3}[ ()-]*\d{2}[ ()-]*\d{2}(?!\d)/g

function readRequisite(lines, label) {
  const pattern = new RegExp(`^(?:${label.source})(?=$|[\\s:=№#–—-])[\\s:=№#–—-]*(.*)$`, 'i')
  for (const [index, line] of lines.entries()) {
    const match = line.match(pattern)
    if (!match) continue
    const next = lines[index + 1] || ''
    const value = match[1] || (/^[^:=]{2,40}[:=]/.test(next) ? '' : next)
    if (value) return value.trim()
  }
  return ''
}

function accountNumber(value) {
  const match = value.match(RU_ACCOUNT)?.[0]
  return match?.replace(/\D/g, '') || ''
}

function phoneNumbers(value) {
  return [...value.matchAll(PHONE_NUMBER)].map(match => formatPhone(match[0]))
}

// Парсер текста реквизитов из письма или карточки предприятия.
export function parseRequisites(raw, kind = 'client') {
  const res = {}
  if (!raw || typeof raw !== 'string') return res

  raw = raw.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[‐‑‒−]/g, '-').replace(REQUISITE_LABELS, '\n$1')
  const lines = raw.split('\n').map(line => line.trim()).filter(Boolean)
  const read = label => readRequisite(lines, label)

  const tax = read(/УНП|УНН|ИНН(?:\s*\/\s*КПП)?/).match(/^(\d{12}|\d{10}|\d{9})(?!\d)(?:\s*\/\s*(\d{9})(?!\d))?/)
  const inn = read(/ИНН(?:\s*\/\s*КПП)?/).match(/^(\d{12}|\d{10})(?!\d)/)?.[1]
  const standaloneTax = lines.find(line => /^[1-7]\d{8}$/.test(line))
  if (tax || standaloneTax) res.unp = tax?.[1] || standaloneTax
  if (inn) res.inn = inn
  const kpp = read(/КПП/).match(/^\d{9}(?!\d)/)?.[0] || tax?.[2]
  if (kpp) res.kpp = kpp

  const accountText = read(/(?:номер\s+)?расч[её]тного\s+сч[её]та|расч[её]тный\s+сч[её]т(?:\s*\(IBAN\))?|текущий\s+сч[её]т|р\s*\/\s*с|сч[её]т(?:\s*\(IBAN\))?|IBAN/)
  const correspondent = read(/корр(?:еспондентский)?\.?\s*(?:сч[её]т|сч\.?)|к\s*\/\s*с/)
  const corrAccount = accountNumber(correspondent)
  if (corrAccount) res.corr_account = corrAccount

  const ibanText = accountText.match(IBAN_BY)?.[0] ||
    lines.filter(line => !/^(?:корр|к\s*\/\s*с)/i.test(line)).join('\n').match(IBAN_BY)?.[0]
  const iban = ibanText && normalizeBankCode(ibanText)
  const numericAccount = accountNumber(accountText)
    || raw.match(/(?<!\d)40[5-8]\d{17}(?!\d)/)?.[0]
  if (iban || numericAccount) res.account = formatIBAN(iban || numericAccount)

  const bikLabel = read(/БИК(?:\s*(?:банка|\/\s*(?:BIC|SWIFT)|\((?:BIC|SWIFT)\)))?|банковский\s+идентификационный\s+код/)
    || read(/BIC(?:\s*\/\s*SWIFT)?|SWIFT(?:\s*\/\s*BIC)?/)
  const numericBik = bikLabel.match(/^\d{9}(?![\p{L}\d])/u)?.[0]
  const swift = normalizeBankCode(bikLabel).match(/^[A-Z\d]{4}[A-Z]{2}[A-Z\d]{2}(?:[A-Z\d]{3})?(?![\p{L}\d])/u)?.[0]
  const accountBank = iban ? findBankByAccount(iban) : null
  const explicitBank = numericBik || swift
  const bankByBik = findBankByBik(explicitBank || bikLabel)
  const bik = explicitBank || bankByBik?.bik || accountBank?.bik
  if (bik) res.bik = bik

  const bank = read(/наименование\s+банка|банк(?:\s+(?:получателя|перевозчика))?|в\s+банке/)
    || lines.find(line => /^(?:ОАО|ЗАО|ПАО|АО|АКБ)?\s*[«"'][^»"']*(?:банк|bank)[^»"']*[»"']/i.test(line))
  const bankName = bank || (explicitBank ? bankByBik?.bank : bankByBik?.bank || accountBank?.bank)
  if (bankName) res.bank = bankName

  // 5. Название организации (Клиент / Перевозчик) - СТРОГО НЕ БАНК!
  for (const l of lines) {
    const labelMatch = l.match(/^(?:Организация|Компания|Наименование(?:\s*организации|\s*предприятия|\s*клиента|\s*перевозчика)?|Клиент|Перевозчик|Фирма)[\s:–—]+(.+)$/i)
    if (labelMatch) {
      const candidate = labelMatch[1].trim()
      if (!isBankName(candidate)) {
        res.name = candidate
        break
      }
    }
  }

  if (!res.name) {
    for (const l of lines) {
      if (isBankName(l) || /^(?:карточка|реквизиты|р\/с|счет|счёт|iban|бик|bic|унп|инн|тел|email)/i.test(l)) continue

      // Полные формы юрлиц (Частное предприятие, Унитарное предприятие, ООО, ЗАО...) с кавычками
      const fullOrgMatch = l.match(/((?:Частное\s+[^\n«"']*предприятие|Общество\s+с\s+ограниченной\s+ответственностью|Закрытое\s+акционерное\s+общество|Открытое\s+акционерное\s+общество|Публичное\s+акционерное\s+общество|Унитарное\s+предприятие|ООО|ОАО|ЗАО|ЧТУП|ЧТПУП|ЧУП|ЧПУП|УП|РУП|СООО|ОДО|ПАО|АО|ИП)\s*[«"'][^»"'\n]+[»"'])/i)
      if (fullOrgMatch && !isBankName(fullOrgMatch[1])) {
        res.name = fullOrgMatch[1].trim()
        break
      }

      // ИП / Индивидуальный предприниматель
      const ipMatch = l.match(/((?:ИП|Индивидуальный\s*предприниматель)\s+[А-Яа-яЁёA-Za-z\.\-\s]+)/i)
      if (ipMatch) {
        let cand = ipMatch[1].split(/[,;\n]|УНП|ИНН/i)[0].trim()
        if (cand && !isBankName(cand)) {
          res.name = cand
          break
        }
      }

      // Юрлица с кавычками: ООО "...", ОАО "..."
      const orgQuotes = l.match(/((?:ООО|ОАО|ЗАО|ЧУП|ЧПУП|УП|РУП|СООО|ОДО|ПАО|АО)\s*[«"'][^»"'\n]+[»"'])/i)
      if (orgQuotes && !isBankName(orgQuotes[1])) {
        res.name = orgQuotes[1].trim()
        break
      }

      // Юрлица без кавычек: ООО Название
      const orgPlain = l.match(/((?:ООО|ОАО|ЗАО|ЧУП|ЧПУП|УП|РУП|СООО|ОДО|ПАО|АО)\s+[А-Яа-яЁёA-Za-z0-9][А-Яа-яЁёA-Za-z0-9 .&\-_]*)/i)
      if (orgPlain && !isBankName(orgPlain[1])) {
        res.name = orgPlain[1].split(/\s+(?:УНП|УНН|ИНН|КПП)\b/i)[0].trim()
        break
      }
    }
  }

  // Если не найдено по шаблонам, проверяем самую первую строку с кавычками
  if (!res.name && lines[0] && /[«"'][^»"'\n]+[»"']/.test(lines[0]) && !isBankName(lines[0])) {
    res.name = lines[0].trim()
  }

  const director = read(/(?:ген(?:\.|еральный)?\s*)?директор|руководитель|фио\s+руководителя/)
  if (director) res.director = director.split(/,|\s+действу[ею]т/i)[0].trim()

  if (/доверенност/i.test(read(/основание|действует\s+на\s+основании/))) res.basis = 'Доверенности'
  else if (/свидетельств/i.test(raw)) res.basis = 'Свидетельства о гос. регистрации'
  else if (/устав/i.test(raw)) res.basis = 'Устава'

  const generalPhone = read(/контактный\s+телефон|тел(?:ефон|\.)?(?:\s+(?:офиса|компании|для\s+связи))?(?!\s+водителя)|моб(?:\.|ильный)?(?!\s+водителя)/)
  const phoneText = lines.filter(line =>
    !/(?:водител|паспорт|корреспондент|р\/с|к\/с|IBAN|БИК|КПП|ИНН|УНП)/i.test(line)
  ).join('\n')
  const labelledPhone = generalPhone.match(/^[+\d(][+\d ()-]{6,23}/)?.[0]
  const phone = phoneNumbers(generalPhone)[0] || (labelledPhone && formatPhone(labelledPhone.trim())) || phoneNumbers(phoneText)[0]
  if (phone) res.phone = phone

  const email = raw.match(/[a-z\d._%+-]+@[a-z\d.-]+\.[a-z]{2,}/i)?.[0]
  if (email) res.email = email

  const legalAddress = read(/(?:юридический|юрид\.|юр\.?|фактический)\s*адрес|адрес(?:\s+(?:местонахождения|регистрации))?/)
  const postalAddress = read(/(?:почтовый|почт\.?)\s*адрес|адрес\s+для\s+корреспонденции/)
  if (postalAddress) res.postal_address = postalAddress
  if (legalAddress) res.legal_address = legalAddress
  if (!res.legal_address) {
    const addressLine = lines.find(line => line !== postalAddress && !/^(?:почт|банк)/i.test(line)
      && /(?:^|\s)(?:г\.\s*[А-Яа-яЁё]+|город\s+[А-Яа-яЁё]+|г\s+[А-Яа-яЁё]+)[,\s]+(?:ул\.|улица|пр\.|проспект|пер\.|тракт)/i.test(line))
    if (addressLine && !isBankName(addressLine)) res.legal_address = addressLine.trim()
  }

  // 11. Для перевозчика (контактное лицо, ТС, прицеп, водитель, паспорт, телефон)
  if (kind === 'carrier') {
    const contact = read(/контактное\s*лицо|контакт|менеджер|диспетчер|логист/)
    const contactName = contact.split(/,|\s(?:тел(?:ефон|\.)?|моб\.?|[+(]?\d)/i)[0].trim()
    if (contactName) res.contact_person = contactName
    else if (res.director) res.contact_person = res.director
    const contactPhone = phoneNumbers(contact)[0]
    if (contactPhone) res.contact_phone = contactPhone

    const driverLabel = /^(?:водитель|фио\s*водителя)(?=$|[\s:–—-])/i
    const driverText = read(/водитель|фио\s*водителя/)
    const driverName = driverText.split(/,|\s(?:тел(?:ефон|\.)?|моб\.?|паспорт|[+(]?\d)/i)[0].trim()
    const driverIndex = lines.findIndex(line => driverLabel.test(line))
    if (driverName) res.driver_name = driverName

    const regions = read(/регионы(?:\s+работы)?|география(?:\s+работы)?|направления(?:\s+работы)?/)
    if (regions) res.regions = regions

    // Паспортные данные водителя и кем выдан
    let passportNum = ''
    let passportIssued = ''
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (/^(?:паспорт(?:\s*данные)?|пасп(?:\.|\s*данные)?|в\/у|водительское\s*удостоверение)[\s:–—]/i.test(l)) {
        passportNum = l.replace(/^(?:паспорт(?:\s*данные)?|пасп(?:\.|\s*данные)?|в\/у|водительское\s*удостоверение)[\s:–—]*/i, '').trim()
      } else if (/^выдан[\s:–—]/i.test(l)) {
        passportIssued = l.trim()
      } else if (/^(?:кем\s*выдан|орган\s*выдачи)[\s:–—]/i.test(l)) {
        passportIssued = 'Выдан ' + l.replace(/^(?:кем\s*выдан|орган\s*выдачи)[\s:–—]*/i, '').trim()
      }
    }

    // Автомобиль, марка, прицеп
    let autoModel = ''
    let trailerModel = ''
    let autoPlate = ''
    let trailerPlate = ''

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (/^(?:авто|автомобиль|тягач|машина|тс|марка(?:\s*тс)?)[\s:–—]/i.test(l)) {
        let clean = l.replace(/^(?:авто|автомобиль|тягач|машина|тс|марка(?:\s*тс)?)[\s:–—]*/i, '').trim()
        const parts = clean.split(/(?:\/|прицеп|полуприцеп|п\/п|п-пр)/i)
        autoModel = parts[0].trim()
        if (parts.length > 1 && parts[1].trim()) trailerModel = parts[1].trim()
      }
      if (/^(?:прицеп|полуприцеп|п\/п|п-пр)[\s:–—]/i.test(l)) {
        trailerModel = l.replace(/^(?:прицеп|полуприцеп|п\/п|п-пр)[\s:–—]*/i, '').trim()
      }
      if (/^(?:гос\.?\s*номер|номер\s*тс|рег\.?\s*знак|номер\s*машины)[\s:–—]/i.test(l)) {
        let clean = l.replace(/^(?:гос\.?\s*номер|номер\s*тс|рег\.?\s*знак|номер\s*машины)[\s:–—]*/i, '').trim()
        const parts = clean.split(/(?:\/|прицеп|полуприцеп|п\/п|п-пр)/i)
        autoPlate = parts[0].trim()
        if (parts.length > 1 && parts[1].trim()) trailerPlate = parts[1].trim()
      }
    }

    // Если номера не найдены по метке гос. номер, ищем по регулярным выражениям номеров
    if (!autoPlate) {
      const plateMatch = raw.match(/\b\d{4}\s*[A-ZА-Я]{2}(?:-[1-7]|\s+[1-7])\b|\b[A-ZА-Я]{2}\s*\d{4}(?:-[1-7]|\s+[1-7])\b|\b[АВЕКМНОРСТУХA-Z]\s*\d{3}\s*[АВЕКМНОРСТУХA-Z]{2}\s*\d{2,3}\b/i)
      if (plateMatch) autoPlate = plateMatch[0].trim()
    }

    // Сохраняем plate
    if (autoPlate && trailerPlate && !autoPlate.includes(trailerPlate)) {
      res.plate = `${autoPlate} / ${trailerPlate}`
    } else if (autoPlate) {
      res.plate = autoPlate
    } else if (trailerPlate) {
      res.plate = trailerPlate
    }

    // Базовый тип ТС
    let baseType = ''
    if (/реф(?:рижератор)?/i.test(raw)) baseType = 'Рефрижератор'
    else if (/изотерм|термос/i.test(raw)) baseType = 'Изотермический'
    else if (/тент|штор|мега|jumbo/i.test(raw)) baseType = 'Тент'
    else if (/цельномет/i.test(raw)) baseType = 'Цельнометаллический'
    else if (/сцепк/i.test(raw)) baseType = 'Сцепка'
    else if (/контейнер/i.test(raw)) baseType = 'Контейнеровоз'
    else if (/площадк/i.test(raw)) baseType = 'Площадка'
    else if (/борт/i.test(raw)) baseType = 'Бортовой'
    else if (/цистерн/i.test(raw)) baseType = 'Автоцистерна'
    else if (/самосвал/i.test(raw)) baseType = 'Самосвал'

    // Грузоподъёмность (т)
    const tonsMatch = read(/грузоподъ[её]мность|тоннаж/).match(/^(\d{1,2}(?:[.,]\d+)?)(?!\d)/) || raw.match(/(?:^|\s|[^\d.,])(\d{1,2}(?:[.,]\d+)?)\s*(?:т|тонн|тн)(?:\s|[.,;]|\n|$)/i)
    if (tonsMatch) {
      res.capacity_tons = tonsMatch[1].replace(',', '.')
    }

    const explicitDriverPhone = read(/тел(?:ефон|\.)?\s+водителя|мобильный\s+водителя/)
    const nearbyDriverPhones = []
    if (driverIndex !== -1) {
      for (const line of lines.slice(driverIndex, driverIndex + 6)) {
        if (/^(?:контакт|менеджер|диспетчер|логист|директор|банк|(?:e-?mail|электронная\s+почта))/i.test(line)) break
        if (/^(?:паспорт|выдан|кем\s+выдан)/i.test(line)) continue
        nearbyDriverPhones.push(...phoneNumbers(line))
      }
    }
    const driverPhones = [...new Set([...phoneNumbers(explicitDriverPhone), ...nearbyDriverPhones])]
    if (!contactPhone && contactName && driverPhones.includes(res.phone)) delete res.phone

    // Форматируем vehicle_type построчно точно по эталону:
    // Авто: [марка] / [прицеп]
    // Гос. номер: [тягач] / [прицеп]
    // Водитель: [ФИО]
    // Паспорт: [серия номер]
    // Выдан [орган дата]
    // [телефоны через / ]
    const vehicleLines = []
    if (autoModel) {
      vehicleLines.push('Авто: ' + autoModel + (trailerModel ? ' / ' + trailerModel : ''))
    } else if (baseType) {
      vehicleLines.push('Авто: ' + baseType + (res.capacity_tons ? ' ' + res.capacity_tons + 'т' : '') + (trailerModel ? ' / ' + trailerModel : ''))
    }
    if (res.plate) {
      vehicleLines.push('Гос. номер: ' + res.plate)
    }
    if (driverName) {
      vehicleLines.push('Водитель: ' + driverName)
    }
    if (passportNum) {
      vehicleLines.push('Паспорт: ' + passportNum)
    }
    if (passportIssued) {
      vehicleLines.push(passportIssued)
    }
    if (driverPhones.length > 0) {
      vehicleLines.push(driverPhones.join(' / '))
    }

    if (vehicleLines.length > 0) {
      res.vehicle_type = vehicleLines.join('\n')
    } else if (baseType) {
      res.vehicle_type = baseType
    }
  }

  return res
}

