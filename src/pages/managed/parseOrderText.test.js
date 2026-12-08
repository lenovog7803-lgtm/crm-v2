import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseOrderScan, parseOrderText } from './parseOrderText.js'

test('assigns the route by column headings, including reversed columns and repeat stops', () => {
  const columns = [
    ['ВЫГРУЗКА', 'ПОГРУЗКА'],
    ['Адрес: 1. г. Минск, ул. Складская, 2', 'Адрес: г. Брест, ул. Южная, 1'],
    ['2. г. Минск, ул. Северная, 3', ''],
    ['Дата: 10.12.2026', 'Дата: 09.12.2026'],
    ['Телефон: Дадут на погрузке', 'Телефон: +375 29 111-22-33'],
    ['Примечание: по заявке', 'Согласованная ставка за перевозку: 4000 (четыре тысячи белорусских рублей)'],
    ['', 'Условия и форма оплаты: Банковская карта, в день выгрузки'],
  ]
  const order = parseOrderText([
    'Договор — заявка на перевозку груза № 41 от 08.12.2026',
    'Заказчик: ИП Иванов Иван Иванович, ответственный менеджер: Петров',
    'Тел. +375 29 555-66-77',
    ...columns.map(([left, right]) => left.padEnd(55) + right),
  ].join('\n'))

  assert.equal(order.client_order_number, '41 от 08.12.2026')
  assert.equal(order.client_name, 'ИП Иванов Иван Иванович')
  assert.equal(order.client_phone, '+375295556677')
  assert.equal(order.route_from, 'Брест')
  assert.equal(order.route_to, 'Минск')
  assert.equal(order.load_date, '2026-12-09')
  assert.equal(order.unload_date, '2026-12-10')
  assert.equal(order.pickup_phone, '+375291112233')
  assert.equal(order.delivery_phone, undefined)
  assert.match(order.address_to, /Складская.*\n2\. г\. Минск, ул\. Северная/)
  assert.equal(order.rate, 4000)
  assert.equal(order.rate_currency, 'BYN')
  assert.match(order.payment_terms, /в день выгрузки/)
  assert.equal(order.payment_type, undefined)
})

test('reads text from chat and verifies money when two OCR passes disagree', () => {
  const text = 'Маршрут: Минск → Москва\nПогрузка 09.12.2026\nВыгрузка 10.12.2026\nСтавка: 45 000 ₽\nОплата: без НДС'
  const order = parseOrderText(text)
  assert.equal(order.route_from, 'Минск')
  assert.equal(order.rate, 45000)
  assert.equal(order.payment_type, 'cash')
  const result = parseOrderScan({ text, verificationText: text.replace('45 000', '15 000') })
  assert.equal(result.fields.rate, undefined)
  assert.equal(result.fields.rate_currency, 'RUB')
  assert.deepEqual(result.uncertain, ['ставку'])
})

test('does not take the currency of a different priced row on another page', () => {
  const { fields } = parseOrderScan({ pages: [
    { text: 'Ставка: 45 000' },
    { text: 'Фрахт: 300 BYN' },
  ] })
  assert.equal(fields.rate, 45000)
  assert.equal(fields.rate_currency, undefined)
})

test('finds addresses and dates in vertical sections of pasted text', () => {
  const order = parseOrderText([
    'Погрузка',
    'Адрес: г. Брест, склад 1',
    'Дата: 09.12.2026',
    'Разгрузка',
    'Адрес: г. Минск, склад 2',
    'Дата: 10.12.2026',
  ].join('\n'))
  assert.deepEqual([order.route_from, order.route_to, order.load_date, order.unload_date],
    ['Брест', 'Минск', '2026-12-09', '2026-12-10'])
})
