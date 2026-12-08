const pickupHeading = /^(?:(?:место|пункт)\s+)?(?:по|за)грузк[аи]\s*[:.]?$/iu
const deliveryHeading = /^(?:(?:место|пункт)\s+)?(?:вы|раз)грузк[аи]\s*[:.]?$/iu
const addressLabel = /^адрес(?:\s+(?:по|за|вы|раз)грузки)?\s*[:.]?\s*/iu
const dateLabel = /^дата(?:\s+и\s+время)?\s*[:.]?\s*/iu
const timeLabel = /^время\s*[:.]?\s*/iu
const phoneLabel = /^(?:телефон|тел\.)\s*[:.]?\s*/iu
const stopEnd = /^(?:наименование|характер груза|особые условия|(?:согласованная\s+)?ставка|цена|перевозчик|водитель)/iu
const cargoColumn = /(?:наименование(?:\s+и\s+характер)?(?:\s+груза)?|характер\s+груза|^груз$)/iu
const cargoColumns = {
  cargo: cargoColumn,
  weight_tons: /^(?:вес|масса)(?=[\s,(]|$)/iu,
  volume_m3: /^об[ъь][её]м(?=[\s,(]|$)/iu,
  places: /^(?:кол\s*[-–]?\s*во|количество)\s*(?:мест)?$/iu,
  truck: /(?:требуемый\s+тип|(?:тип|вид)\s+(?:тс|транспорта))$/iu,
  packaging: /^комплектация\s+груза$/iu,
}

export function documentRows(tokens, tolerance) {
  const rows = []
  for (const token of tokens.filter(token => token.text.trim()).sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1)
    if (row && token.y - row.y <= tolerance) row.tokens.push(token)
    else rows.push({ y: token.y, tokens: [token] })
  }
  return rows.map(({ tokens }) => tokens.sort((a, b) => a.x - b.x))
}

export const rowText = row => row.map(token => token.text).join(' ').trim()

function cells(row) {
  const groups = []
  for (const token of row) {
    const last = groups.at(-1)
    const gap = last ? token.x - last.end : Infinity
    const character = token.width / Math.max(1, token.text.length)
    if (gap > Math.max(0, character * 2.4)) {
      groups.push({ ...token, end: token.x + token.width })
    } else {
      last.text += ' ' + token.text
      last.end = Math.max(last.end, token.x + token.width)
    }
  }
  return groups
}

export function spacedTextRows(text) {
  const lines = text.replace(/\t/g, '    ').split('\n')
  if (!lines.some(line => /\S {3,}\S/.test(line))) return []
  return lines.map(line => Array.from(line.matchAll(/\S(?:.*?\S)?(?= {3,}|\s*$)/g), match => ({
    text: match[0],
    x: match.index,
    width: match[0].length,
  })))
}

function splitStops(rows) {
  const headings = rows.findIndex(row => row.some(c => pickupHeading.test(c.text)) &&
    row.some(c => deliveryHeading.test(c.text)))
  if (headings < 0) return {}
  const first = rows[headings].find(c => pickupHeading.test(c.text))
  const second = rows[headings].find(c => deliveryHeading.test(c.text))
  const section = rows.slice(headings + 1, headings + 26)
  const end = section.findIndex(row => row.some(c => stopEnd.test(c.text)))
  const details = end < 0 ? section : section.slice(0, end)
  const starts = details.map(row => row.filter(c => addressLabel.test(c.text) || dateLabel.test(c.text)))
    .find(labels => labels.length === 2 && labels[0].x < Math.max(first.x, second.x) && labels[1].x > Math.min(first.x, second.x))
  const midpoint = (first.x + first.end + second.x + second.end) / 4
  const rightEdge = starts?.[1].x
  const leftOf = c => rightEdge === undefined ? c.x < midpoint : c.x < rightEdge
  const left = details.map(row => rowText(row.filter(leftOf)))
  const right = details.map(row => rowText(row.filter(c => !leftOf(c))))
  return first.x < second.x ? { from: left, to: right } : { from: right, to: left }
}

function collectStop(lines) {
  const result = { address: [] }
  // An address can start above its label when a table vertically centers the label.
  const hasAddress = lines.some(line => addressLabel.test(line) ||
    /^(?:\d+\.\s*)?(?:г\.|город\s|д\.|деревня\s|пос\.)/iu.test(line))
  let readingAddress = hasAddress
  for (const line of lines) {
    if (!line) continue
    const label = [
      ['date', dateLabel], ['time', timeLabel], ['phone', phoneLabel],
      ['contact', /^(?:контакт(?:ное лицо)?|фио)\s*[:.]?/iu],
    ].find(([, pattern]) => pattern.test(line))
    if (label) {
      readingAddress = false
      const [field, pattern] = label
      result[field] ||= line.replace(pattern, '').trim()
    } else if (readingAddress) {
      const value = line.replace(addressLabel, '').replace(/(\d)\s*-\s*([а-яё])(?=\s|$)/giu, '$1-$2').trim()
      if (value) result.address.push(value)
    }
  }
  result.address = result.address.join('\n')
    .replace(/\n(?!\d+\.\s)/g, ' ')
  return result
}

function readCargoTable(grouped, rows) {
  const index = grouped.findIndex(row => row.some(c => cargoColumn.test(c.text)) &&
    row.some(c => cargoColumns.weight_tons.test(c.text) || cargoColumns.volume_m3.test(c.text)))
  if (index < 0) return {}
  // Some headers wrap while their neighbors are vertically centered.
  const headerCells = [grouped[index], grouped[index - 1] || [], grouped[index + 1] || []].flat()
  const headings = Object.entries(cargoColumns).flatMap(([field, pattern]) => {
    const cell = headerCells.find(c => pattern.test(c.text))
    return cell ? [{ field, center: (cell.x + cell.end) / 2, start: cell.x, end: cell.end }] : []
  }).sort((a, b) => a.center - b.center)
  const read = row => {
    const groups = Object.fromEntries(headings.map(({ field }) => [field, []]))
    for (const token of row) {
      const center = token.x + token.width / 2
      const found = headings.find((heading, i) => {
        const next = headings[i + 1]
        return !next || center < (heading.end + next.start) / 2
      })
      groups[found.field].push(token)
    }
    return Object.fromEntries(Object.entries(groups).map(([field, tokens]) => [field, rowText(tokens)]))
  }
  for (const row of rows.slice(index + 1, index + 5)) {
    const entry = read(row)
    if (stopEnd.test(entry.cargo)) break
    if (entry.cargo && [entry.weight_tons, entry.volume_m3, entry.places].some(value => /^\d/.test(value || ''))) {
      return { ...entry, weightUnit: grouped[index].find(c => cargoColumns.weight_tons.test(c.text))?.text }
    }
  }
  return {}
}

// Keep labeled values accessible even when they are in a table's right column.
const fieldLabel = /^(?:заказчик|клиент|согласованная\s+ставка\s+за\s+перевозку|ставка(?:\s+(?:за\s+)?перевозк[уи])?|фрахт|стоимость\s+перевозки|условия\s+(?:и\s+форма\s+)?оплаты|форма\s+оплаты|оплата)(?:\s*[:—–]|$)/iu

export function documentFieldLines(rows) {
  return rows.flatMap(row => {
    const grouped = cells(row)
    return grouped.flatMap((cell, index) => {
      const match = cell.text.match(fieldLabel)
      if (!match) return []
      const nextLabel = grouped.findIndex((entry, pos) => pos > index && fieldLabel.test(entry.text))
      const remainder = cell.text.slice(match[0].length).trim()
      const adjacent = grouped.slice(index + 1, nextLabel < 0 ? undefined : nextLabel)
      const value = remainder || rowText(adjacent)
      return value ? [match[0].replace(/[\s:—–]+$/, '') + ': ' + value] : []
    })
  }).join('\n')
}

export function readOrderLayout(rows) {
  const grouped = rows.map(cells)
  const stops = splitStops(grouped)
  return {
    from: stops.from ? collectStop(stops.from) : undefined,
    to: stops.to ? collectStop(stops.to) : undefined,
    cargo: readCargoTable(grouped, rows),
  }
}
