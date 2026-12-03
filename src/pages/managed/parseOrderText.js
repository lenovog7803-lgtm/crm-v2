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

function deliveryDates(text) {
  // The form prints the order date in the title and the actual times in separate rows.
  const scheduled = Array.from(text.matchAll(new RegExp(`Дата[ \\t]*и[ \\t]*время[^\\d\\n]*${dateParts}`, 'gi')), toISODate).filter(Boolean)
  const forLabel = label => {
    const prefix = `${label}(?:[ \\t]|[:—–|-]){0,12}(?:Дата и время[^\\d\\n]*)?`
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
  const tableRoute = text.match(/(?:^|\n)\s*\|?\s*маршрут перевозки\s*[:|]?\s*([А-ЯЁ][а-яё]+)\s*[-–—→]\s*([А-ЯЁ][а-яё]+)(?=[\s|]|$)/iu)
  if (tableRoute) return { route_from: tableRoute[1], route_to: tableRoute[2] }
  const prepared = text.replace(/^(\s*Маршрут[^\n]*?)\s+\+\s+/gim, '$1 → ')
  const match = prepared.match(/(?:^|\n)(?:Маршрут[\s:—–-]*)?([А-ЯЁ][а-яё]+(?:[ -][А-ЯЁ][а-яё]+)*) *(?:[(\{][^\n)}]*[)}])? *(?:→|->|—|–|\s-\s)[ ,_>»]*([А-ЯЁ][а-яё]+(?:[ -][А-ЯЁ][а-яё]+)*)/m)
  return { route_from: match?.[1], route_to: match?.[2] }
}

function customerContact(text) {
  const start = text.match(/(?:^|\n) *заказчик(?: +перевозчик)?[ :—–-]*/i)
  if (!start) return {}
  const block = text.slice(start.index + start[0].length).trimStart()
    .split(/\n *(?:перевозчик|ИНН|КПП|ОГРН|р\/с)(?=[ :]|\n|$)/i)[0]
  const name = block.match(/^(?:ИП|ООО|АО|ОАО|ЗАО|ПАО|УП) +/i)
  let clientName
  if (name) {
    // When OCR joins the two columns, the next legal form starts the carrier's name.
    const normalized = name[0] + block.slice(name[0].length).split('\n', 1)[0]
      .split(/ +(?:[ОO0©]{3}|ОАО|ЗАО|ПАО|ИП) +/i)[0]
    clientName = normalized.split(/ +(?:тел(?:ефон)?[.:]?|контакт(?:ное лицо)?)[ :]/i)[0].trim()
  }
  const contactText = block.split(/юридический адрес/i, 1)[0]
  return { client_name: clientName, client_phone: firstPhone(contactText) }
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

export function parseOrderText(value) {
  const text = value.normalize('NFKC').replace(/\r/g, '').replace(/[ \t]+/g, ' ')
  const orderNumber = firstGroup(text, /(?:договор\s*[-–—]\s*заявка|заявка|поручение)(?:\s+на\s+разовую\s+перевозку)?\s*(?:№|N[°ºoо0]?[.]?|#)\s*([\wа-яё/-]*\d[\wа-яё/-]*(?:\s+от\s+\d{1,2}[./]\d{1,2}[./]\d{2,4})?)/iu)
  const paymentLine = text.match(/(?:^|\n)[^\n]*?(?:стоимость|ставка|фрахт)[ :—–|\-]*\n? *([\d][\d ]*(?:[.,]\d+)?) *(?:руб\.?|RUB|₽)([^\n]*)/iu)
    || text.match(/(?:^|\n) *([\d][\d ]*(?:[.,]\d+)?) *(?:руб\.?|RUB|₽)([^\n]*)/iu)
  const terms = paymentLine?.[2]?.split(/(?:[.]\s+)?почтовый адрес/i)[0].trim().replace(/\b7\s+6\/д(?=[\s.,])/g, '7 б/д')
  const tax = terms && (/без\s+ндс/i.test(terms) ? 'cash' : /(?:с|включая|в\s*т\.?\s*ч\.?)\s+ндс/i.test(terms) ? 'vat' : undefined)
  const tableRate = firstGroup(text, /(?:^|\n)\s*\|?\s*ставка перевозки\s*[:|]?\s*([\d][\d ]*(?:[.,]\d+)?)\s*(?:\([^\n)]*\)\s*)?(?:руб(?:лей|ля)?\.?|RUB|₽)/iu)
  const tableTerms = firstGroup(text, /(?:^|\n)\s*\|?\s*условия оплаты\s*[:|]?\s*([^\n]+)/iu)
  const cargoRow = text.match(/(?:^|\n)[^\n]*?вес груза[. :|]*([^\n/]+)\s*\/\s*([\d ]+(?:[.,]\d+)?)\s*кг\s*\/\s*(\d+(?:[.,]\d+)?)\s*(?:кб|куб|м[3³])/iu)
  const weight = firstGroup(text, /вес(?:\s+брутто)?\s*[:.]?\s*(?:т\s*[.:]?\s*)?(\d+(?:[.,]\d+)?)\s*(?:тонн|т)(?![а-яё])/iu)
  const volume = firstGroup(text, /об[ъь][её]м\s*[:.]?\s*(\d+(?:[.,]\d+)?)\s*(?:м\s*[30°оo®е]|куб)/iu)
  const cargo = firstGroup(text, /(?:^|\n)груз[ :—–-]+([^\n]+?)(?=\s+вес(?=\s|[:.])|\n|$)/iu)
    || firstGroup(text, /(?:^|\n)([^\n]{3,100}?)\s*[:.]?\s+вес\s+брутто/iu)


  return {
    client_order_number: orderNumber,
    ...customerContact(text),
    ...stopPhones(text),
    ...endpoints(text),
    ...deliveryDates(text),
    cargo: cargo || cargoRow?.[1]?.trim(),
    weight_tons: weight ? number(weight) : cargoRow ? number(cargoRow[2]) / 1000 : undefined,
    volume_m3: number(volume || cargoRow?.[3]),
    rate: number(tableRate || paymentLine?.[1]),
    payment_type: tableTerms && /налич/i.test(tableTerms) ? 'cash' : tax,
    payment_terms: tableTerms || terms || undefined,
  }
}


const numericLabels = { rate: 'ставку', weight_tons: 'вес', volume_m3: 'объём', client_phone: 'телефон заказчика',
  pickup_phone: 'телефон на погрузке', delivery_phone: 'телефон на выгрузке' }

export function parseOrderScan({ text, verificationText }) {
  const fields = parseOrderText(text)
  const uncertain = []
  if (verificationText !== undefined) {
    const verification = parseOrderText(verificationText)
    for (const [field, label] of Object.entries(numericLabels)) {
      if (fields[field] === verification[field]) continue
      delete fields[field]
      uncertain.push(label)
    }
  }
  return { fields, uncertain }
}
