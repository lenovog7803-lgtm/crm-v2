import { orderCurrency } from './managedMoney.js'

const amount = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const formatMoney = (value, currency) => amount.format(value) + (currency === 'BYN' ? ' BYN' : ' ₽')
const date = value => value ? value.slice(0, 10).split('-').reverse().join('.') : '—'
export const route = o => [o.route_from || o.address_from || '—', o.route_to || o.address_to || '—'].join(' → ')
export const methods = { cash: 'Наличные', bank: 'Безнал' }

export function reportRows(orders) {
  return orders.map(o => {
    // Older "cash" records also include transfers without VAT.
    const terms = String(o.payment_terms || '').toLowerCase()
    const bank = /безнал|на (?:расч[её]тный сч[её]т|р\/с)|банковским переводом/.test(terms)
    const cash = /(?:^|[^а-яё])нал(?:ичн[а-яё]*)?(?![а-яё])/.test(terms)
    const method = o.payment_type === 'vat' ? 'bank'
      : o.payment_type === 'cash' ? (bank && !cash ? 'bank' : 'cash')
      : bank !== cash ? (bank ? 'bank' : 'cash') : ''
    return { ...o, method, currency: orderCurrency(o), minor: Math.round(Number(o.rate) * 100) }
  }).sort((a,b) => (a.load_date || '9999').localeCompare(b.load_date || '9999'))
}

export function totals(rows) {
  const sums = {}
  for (const row of rows) {
    if (!Object.hasOwn(methods, row.method) || !Number.isSafeInteger(row.minor) || row.minor < 0 ||
        (row.rate_currency && !['RUB','BYN'].includes(row.rate_currency))) return null
    const sum = sums[row.currency] ??= { cash: 0, bank: 0 }
    sum[row.method] += row.minor
  }
  return Object.entries(sums).map(([currency, { cash, bank }]) =>
    [cash, bank, cash + bank].map(n => formatMoney(n / 100, currency)))
}

export function tripDocument(trip, rows) {
  const sums = totals(rows)
  if (!sums?.length) throw new Error('Проверьте данные заявок')
  const blue = '#24539A'
  const table = (widths, labels, body) => ({
    table: { widths, headerRows: 1, keepWithHeaderRows: 1, body: [
      labels.map((text,i) => ({ text, bold:true, color:'white', fillColor:blue, alignment:i === widths.length-1 ? 'right':'left' })),
      ...body,
    ] },
    layout: {
      hLineWidth: () => 0, vLineWidth: () => 0,
      paddingTop: () => 8, paddingBottom: () => 8,
      paddingLeft: () => 6, paddingRight: () => 6,
      fillColor: i => i % 2 ? '#F0F5FB' : null,
    },
  })
  return {
    pageSize:'A4', pageMargins:[34,40,34,48],
    defaultStyle:{ fontSize:9, color:'#182C47', lineHeight:1.2 },
    info:{ title:'Отчёт по рейсу №' + trip.trip_number },
    footer:(page,count) => ({ text:'A2 Group    /    ' + page + ' из ' + count, alignment:'right', margin:[0,12,34,0], color:'#617590' }),
    content:[
      {text:'A2 GROUP', color:blue, bold:true, characterSpacing:2},
      {text:'Отчёт по рейсу №' + trip.trip_number, bold:true, fontSize:20, margin:[0,8,0,4]},
      {text:[trip.truck_plate, 'Старт ' + date(trip.start_date), 'Заявок ' + rows.length].filter(Boolean).join('     •     '), margin:[0,0,0,18]},
      table([95,69,'*',58,83], ['Заявка / № клиента','Загрузка\nВыгрузка','Маршрут','Оплата','Фрахт'],
        rows.map(o => [
          {stack:[{text:o.order_number || '—',bold:true},{text:o.client_order_number || '—',color:'#617590'}]},
          date(o.load_date)+'\n'+date(o.unload_date), route(o).replace(' → ', ' — '), methods[o.method],
          {text:formatMoney(o.minor/100,o.currency),alignment:'right',bold:true},
        ])),
      {unbreakable:true, stack:[
        {text:'Итого по ставкам заявок', fontSize:13, bold:true, margin:[0,18,0,8]},
        table(['*','*','*'],['Наличные','Безнал','Всего'], sums.map(([a,b,c])=>[a,b,{text:c,alignment:'right',bold:true,color:blue}])),
      ]},
    ],
  }
}

export async function downloadTrip(trip, rows) {
  const doc = tripDocument(trip, rows)
  const [{default:pdf}, {default:fonts}] = await Promise.all([
    import('pdfmake/build/pdfmake.js'), import('pdfmake/build/vfs_fonts.js'),
  ])
  const blob = await new Promise(resolve => {
    pdf.createPdf(doc, undefined, undefined, fonts).getBlob(resolve, { autoPrint:false })
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'Рейс-' + trip.trip_number + '.pdf'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
