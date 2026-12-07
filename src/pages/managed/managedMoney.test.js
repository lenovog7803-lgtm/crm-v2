import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moneyGroup, orderCurrency, receiptAmounts } from './managedMoney.js'
import { parseOrderText } from './parseOrderText.js'

test('рубли разных стран не складываются', () => {
  const values = { currency_totals: { RUB: { commission_amount: 400 }, BYN: { commission_amount: 40 } } }
  assert.equal(moneyGroup(values, 'commission_amount'), '400 ₽ · 40 BYN')
  assert.equal(orderCurrency({}), 'RUB')
})

test('поступления отделяются по способу и валюте; отменённые не считаются', () => {
  const order = { commission_receipts: [
    { currency: 'RUB', method: 'cash', amount_minor: 1900 },
    { currency: 'BYN', method: 'cash', amount_minor: 436 },
    { currency: 'BYN', method: 'bank', amount_minor: 1200 },
    { currency: 'BYN', method: 'bank', amount_minor: 900, voided_at: '2026-12-01' },
  ] }
  assert.deepEqual(receiptAmounts(order), { RUB: { cash: 1900, bank: 0 }, BYN: { cash: 436, bank: 1200 } })
})

test('импорт сохраняет валюту явно указанной ставки', () => {
  const byn = parseOrderText('Ставка: 1200,50 BYN')
  const rub = parseOrderText('Ставка: 65 000 RUB')
  assert.deepEqual([byn.rate, byn.rate_currency], [1200.5, 'BYN'])
  assert.deepEqual([rub.rate, rub.rate_currency], [65000, 'RUB'])
})
