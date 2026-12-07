export const managedCurrencies = ['RUB', 'BYN']
export const orderCurrency = order => order?.rate_currency === 'BYN' ? 'BYN' : 'RUB'
export const formatMoney = (value, currency = 'RUB') =>
  `${Number(value || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${currency === 'BYN' ? 'BYN' : '₽'}`
export const moneyGroup = (record, key) => {
  const rub = record?.currency_totals?.RUB?.[key] ?? record?.[key] ?? 0
  const byn = record?.currency_totals?.BYN?.[key] ?? 0
  return [rub || !byn ? formatMoney(rub) : '', byn ? formatMoney(byn, 'BYN') : ''].filter(Boolean).join(' · ')
}
export const commissionReceipts = order => (order?.commission_receipts || []).filter(r => !r.voided_at)
export function receiptAmounts(order) {
  const result = { RUB: { cash: 0, bank: 0 }, BYN: { cash: 0, bank: 0 } }
  for (const r of commissionReceipts(order)) {
    if (result[r.currency] && (r.method === 'cash' || r.method === 'bank')) {
      result[r.currency][r.method] += Number(r.amount_minor || 0)
    }
  }
  return result
}
