import { documentFieldLines, readOrderLayout, spacedTextRows } from './orderDocumentLayout.js'

const dateParts = '(\\d{1,2})[./](\\d{1,2})[./](\\d{4}|\\d{2})(?!\\d)'

function toISODate(match) {
  if (!match) return undefined
  const [, day, month, rawYear] = match
  const year = rawYear.length === 2 ? `20${rawYear}` : rawYear
  const value = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : undefined
}

function firstGroup(text, pattern) {
  return text.match(pattern)?.[1]?.trim() || undefined
}

function number(value) {
  return value === undefined ? undefined : Number(value.replace(/\s/g, '').replace(',', '.'))
}

const monthNames = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ')

function normalizeDates(text) {
  return text.replace(/\b(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)\s+(\d{4})/gi,
    (_, day, month, year) => [day, monthNames.indexOf(month.toLowerCase()) + 1, year].join('.'))
    .replace(/\b(20\d{2})-(\d{2})-(\d{2})\b/g, '$3.$2.$1')
}

function labeledValue(text, pattern) {
  return firstGroup(text, new RegExp(`(?:^|\\n) *\\|? *(?:${pattern}) *[:|–—-] *([^\\n]+)`, 'i'))
}

function stopDetails(text) {
  const details = {}
  let side
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim().replace(/^\|\s*/, '')
    const marker = line.match(/^(?:\d+\s+место\s*[:.]?\s*\()?((?:по|за|вы|раз)грузк[аиуе])(?=[\s:).—–-]|$)/i)
    if (marker) side = /^(?:по|за)/i.test(marker[1]) ? 'from' : 'to'
    const address = line.match(/^адрес\s+((?:по|за|вы|раз)грузки)(?:\s+и\s+конт[.\s]*лицо)?\s*[:|—–]?\s*(.+)$/i)
    if (address) {
      side = /^(?:по|за)/i.test(address[1]) ? 'from' : 'to'
      details[`address_${side}`] ||= address[2].trim()
    } else if (/^(?:\d+\.\s*(?:цена|предоставленный)|перевозчик|заказчик|водитель|условия оплаты|ставка перевозки)/i.test(line)) {
      side = undefined
    }
    if (!side) continue
    const suffix = side === 'from' ? 'load_date' : 'unload_date'
    if (marker || /^дата(?:\s+(?:и время|погрузки|загрузки|выгрузки|разгрузки))?\s*[:|—–]/i.test(line)) {
      details[suffix] ||= toISODate(line.match(new RegExp(dateParts)))
    }
    details[`address_${side}`] ||= firstGroup(line, /^адрес\s*[:|—–]\s*(.+)$/iu)
    if (address || /^контакт(?:ное лицо)?\s*[:|—–-]|^тел(?:ефон)?\.?\s*[:|]/i.test(line)) {
      const field = side === 'from' ? 'pickup_phone' : 'delivery_phone'
      details[field] ||= firstPhone(line)
    }
  }
  return details
}

function deliveryDates(text) {
  // The form prints the order date in the title and the actual times in separate rows.
  const scheduled = Array.from(text.matchAll(new RegExp(`Дата[ \\t]*и[ \\t]*время[^\\d\\n]*${dateParts}`, 'gi')), toISODate).filter(Boolean)
  const forLabel = label => {
    const prefix = `${label}(?:[ \\t]|[:—–|-]){0,12}(?:Дата(?: и время)?[ \\t:]*)?`
    const range = text.match(new RegExp(`${prefix}(\\d{1,2})\\s*[-–—]\\s*${dateParts}`, 'i'))
    return (range && toISODate([range[0], range[1], range[3], range[4]]))
      || toISODate(text.match(new RegExp(prefix + dateParts, 'i')))
  }
  return {
    load_date: forLabel('(?:Дата (?:за|по)грузки|Погрузка|Загрузка)') || scheduled[0],
    unload_date: forLabel('(?:Дата (?:вы|раз)грузки|Выгрузка|Разгрузка)') || scheduled[1],
  }
}

function endpoints(text) {
  const labeled = labeledValue(text, 'маршрут(?: перевозки)?')
    || firstGroup(text, /(?:^|\n) *\|? *маршрут перевозки +([^\n]+)/iu)
  const route = labeled?.replace(/\([^)]*\)/g, '').trim().split(/\s*(?:→|->|⇒|—|–|\s-\s|\s+в\s+)\s*|(?<=[а-яё])-(?=[А-ЯЁ])/u)
  if (route?.length === 2) {
    const cities = route.map(city => city.trim().replace(/^(?:г(?:ород)?[. ]+|д(?:еревня)?[. ]+)/i, '').trim())
    if (cities.every(city => /^[А-ЯЁа-яё][А-ЯЁа-яё -]*$/u.test(city))) return { route_from: cities[0], route_to: cities[1] }
  }
  const compact = text.match(/^ *(?:г\. ?)?([А-ЯЁ][а-яё]+)-(?:г\. ?)?([А-ЯЁ][а-яё]+) *(?=\n|$)/u)
  if (compact) return { route_from: compact[1], route_to: compact[2] }
  const routeFrom = labeledValue(text, 'откуда|город (?:по|за)грузки')
  const routeTo = labeledValue(text, 'куда|город (?:вы|раз)грузки')
  if (routeFrom || routeTo) return { route_from: routeFrom, route_to: routeTo }
  const prepared = text.replace(/^(\s*Маршрут[^\n]*?)\s+\+\s+/gim, '$1 → ')
  const match = prepared.match(/(?:^|\n)(?:Маршрут[\s:—–-]*)?([А-ЯЁ][а-яё]+(?:[ -][А-ЯЁ][а-яё]+)*) *(?:[(\{][^\n)}]*[)}])? *(?:→|->|—|–|\s-\s)[ ,_>»]*([А-ЯЁ][а-яё]+(?:[ -][А-ЯЁ][а-яё]+)*)/m)
  return { route_from: match?.[1], route_to: match?.[2] }
}

function customerContact(text) {
  const legalName = firstGroup(text, /(?:^|\n) *(?:Общество с ограниченной ответственностью|ООО)\s*["«]([^"»]+)["»]\s*,?\s*именуем(?:ое|ый)\s+(?:в\s+дальнейшем|далее)\s+["«]?заказчик/i)
  const client = labeledValue(text, 'клиент')
  const fallbackName = legalName ? `ООО «${legalName}»` : client?.split(/[,;] *(?:тел|контакт)/i, 1)[0]
  const start = text.match(/(?:^|\n) *заказчик(?: +перевозчик)?[ :—–-]*/i)
  if (!start) return { client_name: fallbackName, client_phone: client ? firstPhone(client) : undefined }
  const block = text.slice(start.index + start[0].length).trimStart()
    .split(/\n *(?:перевозчик|ИНН|КПП|ОГРН|р\/с)(?=[ :]|\n|$)/i)[0]
  const name = block.match(/^(?:ИП|ООО|АО|ОАО|ЗАО|ПАО|УП) +/i)
  let clientName
  if (name) {
    // When OCR joins the two columns, the next legal form starts the carrier's name.
    const normalized = name[0] + block.slice(name[0].length).split('\n', 1)[0]
      .split(/ +(?:[ОO0©]{3}|ОАО|ЗАО|ПАО|ИП) +/i)[0]
    clientName = normalized.split(/[,;]? +(?:тел(?:ефон)?[.:]?|контакт(?:ное лицо)?|ответственный менеджер|менеджер)[ :]/i)[0].trim()
  }
  const contactText = block.split(/юридический адрес|\n\s*(?:погрузка|загрузка|выгрузка|разгрузка|груз|водитель)(?=[\s:])/i, 1)[0]
  return { client_name: clientName || fallbackName, client_phone: clientName ? firstPhone(contactText) : client ? firstPhone(client) : undefined }
}

function firstPhone(text) {
  const match = text.match(/(?:^|[^\d+])((?:(?:\+?7|8)(?:[ ()\u2010-\u2014-]*\d){10}|\+?375(?:[ ()\u2010-\u2014-]*\d){9}))(?![\d-])/m)
  if (!match) return undefined
  const digits = match[1].replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('8')) return `+7${digits.slice(1)}`
  if (/^(?:7\d{10}|375\d{9})$/.test(digits)) return `+${digits}`
  return undefined
}

function stopPhones(text) {
  const result = {}
  let field
  let acceptsFollowingLine = false
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const heading = line.match(/^(?:дата(?: и время)?\s+|(?:контакт(?:ное лицо)?|тел(?:ефон)?\.?)\s+(?:на\s+)?|адрес\s+)?(погрузк[аиуе]|загрузк[аиуе]|выгрузк[аиуе]|разгрузк[аиуе])(?=[\s.:—–-]|$)/i)
    if (heading) {
      field = /^(?:по|за)/i.test(heading[1]) ? 'pickup_phone' : 'delivery_phone'
      acceptsFollowingLine = false
    } else if (/^(?:тип\s+(?:по|за|вы|раз)грузки|груз(?:оотправитель|ополучатель)?|транспорт|перевозчик|заказчик|водитель|требования|стоимость|дополнительные условия)(?=[\s.:—–-]|$)/i.test(line)) {
      field = undefined
      acceptsFollowingLine = false
    }
    const contactLine = /^(?:[а-яё]{1,3}\s+)?адрес(?=[\s.:—–-]|$)|^(?:контакт(?:ное лицо)?|тел(?:ефон)?\.?)\s*[:.—–-]/i.test(line)
    if (field && !result[field] && (heading || contactLine || acceptsFollowingLine)) result[field] = firstPhone(line)
    acceptsFollowingLine = Boolean(field && (heading || contactLine))
  }
  return result
}

function cityFromAddress(address) {
  return firstGroup(address || '', /(?:^|[\s,])(?:г\.\s*|город\s+)([А-ЯЁа-яё][А-ЯЁа-яё -]*)(?=[,;\d]|$)/iu)
}

function layoutFields(rows) {
  const { from, to, cargo } = readOrderLayout(rows)
  const fields = {}
  for (const [stop, side, date, phone] of [
    [from, 'from', 'load_date', 'pickup_phone'],
    [to, 'to', 'unload_date', 'delivery_phone'],
  ]) {
    if (!stop) continue
    if (stop.address) fields['address_' + side] = stop.address
    const city = cityFromAddress(stop.address)
    if (city) fields['route_' + side] = city
    const day = toISODate(normalizeDates(stop.date || '').match(new RegExp(dateParts)))
    if (day) fields[date] = day
    if (stop.phone) fields[phone] = firstPhone(stop.phone)
  }
  const parseMeasure = (value) => number(firstGroup(value || '', /^(\d+(?:[.,]\d+)?)(?:\s*(?:т|тонн|кг|м[3³]|куб))?$/iu))
  const weight = parseMeasure(cargo.weight_tons)
  const volume = parseMeasure(cargo.volume_m3)
  if (cargo.cargo) fields.cargo = cargo.cargo
  if (weight !== undefined) fields.weight_tons = /кг/i.test(cargo.weightUnit || '') ? weight / 1000 : weight
  if (volume !== undefined) fields.volume_m3 = volume
  const notes = [
    from?.time && `Время погрузки: ${from.time}`,
    to?.time && `Время выгрузки: ${to.time}`,
    /^\d+$/.test(cargo.places || '') && `Грузовых мест: ${cargo.places}`,
    cargo.truck && `Тип транспорта: ${cargo.truck}`,
    cargo.packaging && `Комплектация: ${cargo.packaging}`,
  ].filter(Boolean)
  if (notes.length) fields.notes = notes.join('\n')
  return fields
}

export function parseOrderText(value, rows = spacedTextRows(value)) {
  const text = normalizeDates(value.normalize('NFKC').replace(/\r/g, '').replace(/[ \t]+/g, ' '))
  const labeled = normalizeDates(documentFieldLines(rows).normalize('NFKC'))
  const pricing = labeled + '\n' + text
  const stop = stopDetails(text)
  const route = endpoints(text)
  const orderNumber = firstGroup(text, /(?:договор\s*[-–—]\s*заявка|заявка|поручение)(?:\s+на\s+(?:разовую\s+)?перевозку(?:\s+груза)?)?\s*(?:[А-ЯЁ]{1,3} *[-–]? *)?(?:№|N[°ºoо0]?[.]?|#)\s*([\wа-яё/-]*\d[\wа-яё/-]*(?:\s+от\s+\d{1,2}[./]\d{1,2}[./]\d{2,4})?)/iu)
  const bynRate = firstGroup(text, /(?:^|\n)\s*(?:(?:\d+\.\s*)?(?:ставка|фрахт|стоимость)(?:\s+перевозки)?[ :—–|\-]*\n?\s*|)(\d[\d ]*(?:[.,]\d+)?)\s*(?:BYN\b|Br\b|бел(?:орусских|орусских\s+рублей|\.)\s*руб(?:лей|ля)?\.?)/iu)
  const paymentLine = text.match(/(?:^|\n)[^\n]*?(?:стоимость|ставка|фрахт)[ :—–|\-]*\n? *([\d][\d ]*(?:[.,]\d+)?) *(?:руб\.?|RUB|₽)([^\n]*)/iu)
    || text.match(/(?:^|\n) *([\d][\d ]*(?:[.,]\d+)?) *(?:руб\.?|RUB|₽)([^\n]*)/iu)
  const tableTerms = labeledValue(pricing, 'условия (?:и форма )?оплаты|форма оплаты|оплата')
  const namedRate = pricing.match(/(?:^|\n)\s*(?:\d+\.\s*)?(?:согласованная\s+)?(?:ставка(?:\s+(?:за\s+)?перевозк[уи])?|фрахт|стоимость\s+перевозки)\s*[:|—–-]\s*(\d[\d ]*(?:[.,]\d+)?)\s*([^\n]*)/iu)
  const namedCurrency = namedRate && (
    /\bBYN\b|\bBr\b|бел(?:орусск[а-яё]*\s*|\.\s*)руб/iu.test(namedRate[2]) ? 'BYN'
      : /руб(?:лей|ля)?\.?|\bRUB\b|₽/iu.test(namedRate[2]) ? 'RUB' : undefined)
  const priceSection = firstGroup(text, /(?:^|\n)\s*(?:\d+\.\s*)?цена и условия оплаты\s*:?([\s\S]*?)(?=\n\s*\d+\.\s*[А-ЯЁ]|$)/iu)
  const priceLine = priceSection && priceSection.match(/(?:^|\n) *(\d[\d ]*(?:[.,]\d+)?)\s*(?:\([^\n)]*руб[^\n)]*\)|(?:руб(?:лей|ля)?\.?|RUB|₽))([^\n]*(?:\n[^\n]+)?)/iu)
  const chatRate = firstGroup(text, /(?:^|\n)\s*(?:ставка|фрахт|стоимость)(?:\s+перевозки)?\s*[:—–-]?\s*(\d[\d ]*(?:[.,]\d+)?)\s*(?:руб(?:лей|ля)?\.?|RUB|₽)/iu)
  const tableRate = firstGroup(text, /(?:^|\n)\s*\|?\s*ставка перевозки\s*[:|]?\s*([\d][\d ]*(?:[.,]\d+)?)\s*(?:\([^\n)]*\)\s*)?(?:руб(?:лей|ля)?\.?|RUB|₽)/iu)
  const terms = (tableTerms || priceLine?.[2] || paymentLine?.[2])?.split(/(?:[.]\s+)?почтовый адрес/i)[0].trim().replace(/\b7\s+6\/д(?=[\s.,])/g, '7 б/д')
  const taxText = [terms, namedRate?.[2]].filter(Boolean).join(' ')
  const tax = /без\s+ндс|ндс\s+не\s+(?:облагается|предусмотрен)|наличк|(?:^|\s)наличными/i.test(taxText) ? 'cash'
    : /(?:^|[^а-яё])ндс(?:[^а-яё]|$)/i.test(taxText) ? 'vat' : undefined
  const cargoRow = text.match(/(?:^|\n)[^\n]*?вес груза[. :|]*([^\n/]+)\s*\/\s*([\d ]+(?:[.,]\d+)?)\s*кг\s*\/\s*(\d+(?:[.,]\d+)?)\s*(?:кб|куб|м[3³])/iu)
  const tableWeight = firstGroup(text, /вес *\(тонн\) *: *(\d+(?:[.,]\d+)?)/iu)
  const tableVolume = firstGroup(text, /об[ъь][её]м *\(м[3³]\) *: *(\d+(?:[.,]\d+)?)/iu)
  const weight = firstGroup(text, /вес(?:\s+брутто)?\s*[:.]?\s*(?:т\s*[.:]?\s*)?(\d+(?:[.,]\d+)?)\s*(?:тонн|т)(?![а-яё])/iu)
  const volume = firstGroup(text, /об[ъь][её]м\s*[:.]?\s*(\d+(?:[.,]\d+)?)\s*(?:м\s*[30°оo®е]|куб)/iu)
  const cargo = firstGroup(text, /(?:^|\n) *груз\s*\/\s*параметры *: *([^/\n]+)/iu)
    || firstGroup(text, /(?:^|\n)груз[ :—–-]+([^\n]+?)(?=\s+вес(?=\s|[:.])|\n|$)/iu)
    || firstGroup(text, /(?:^|\n)([^\n]{3,100}?)\s*[:.]?\s+вес\s+брутто/iu)


  const customer = customerContact(text)
  const labeledCustomer = customerContact(labeled)
  return {
    client_order_number: orderNumber,
    client_name: labeledCustomer.client_name || customer.client_name,
    client_phone: customer.client_phone || labeledCustomer.client_phone,
    ...stopPhones(text),
    route_from: route.route_from || cityFromAddress(stop.address_from),
    route_to: route.route_to || cityFromAddress(stop.address_to),
    ...deliveryDates(text),
    ...Object.fromEntries(Object.entries(stop).filter(([, value]) => value !== undefined)),
    cargo: cargo || cargoRow?.[1]?.trim(),
    weight_tons: (weight || tableWeight) ? number(weight || tableWeight) : cargoRow ? number(cargoRow[2]) / 1000 : undefined,
    volume_m3: number(volume || tableVolume || cargoRow?.[3]),
    rate: number(namedRate?.[1] || bynRate || tableRate || chatRate || priceLine?.[1] || paymentLine?.[1]),
    rate_currency: namedRate ? namedCurrency : bynRate ? 'BYN' : (tableRate || chatRate || priceLine || paymentLine) ? 'RUB' : undefined,
    payment_type: tax,
    payment_terms: terms || undefined,
    ...layoutFields(rows),
  }
}


const numericLabels = { rate: 'ставку', rate_currency: 'валюту', weight_tons: 'вес', volume_m3: 'объём', client_phone: 'телефон заказчика',
  pickup_phone: 'телефон на погрузке', delivery_phone: 'телефон на выгрузке' }

export function parseOrderScan({ text, rows, pages, verificationText, verificationRows }) {
  // Parse each page with its own coordinate system, and keep fields from the first match.
  const fields = pages ? pages.reduce((result, page) => {
    const found = parseOrderText(page.text, page.rows)
    if (result.rate === undefined && found.rate !== undefined) {
      result.rate = found.rate
      result.rate_currency = found.rate_currency
    }
    for (const [key, value] of Object.entries(found)) {
      if (key === 'rate' || key === 'rate_currency') continue
      if (value !== undefined && result[key] === undefined) result[key] = value
    }
    return result
  }, {}) : parseOrderText(text, rows)
  const uncertain = []
  if (verificationText !== undefined) {
    const verification = parseOrderText(verificationText, verificationRows)
    for (const [field, label] of Object.entries(numericLabels)) {
      if (fields[field] === verification[field]) continue
      delete fields[field]
      uncertain.push(label)
    }
  }
  return { fields, uncertain }
}
