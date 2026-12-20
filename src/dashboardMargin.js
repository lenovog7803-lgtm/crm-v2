export const unloadDay = order => String(order.unload_date || '').slice(0, 10)
const rate = value => Number(value) || 0
export const orderMargin = order => rate(order.client_rate) - rate(order.carrier_rate)

export function dashboardFinancialOrders(orders) {
  return orders.filter(order => {
    const day = unloadDay(order)
    return !order.deleted && order.status !== 'cancelled'
      && /^\d{4}-\d{2}-\d{2}$/.test(day)
      && !Number.isNaN(Date.parse(day))
  })
}

export function summarizeDashboardMargin(orders) {
  const revenue = orders.reduce((sum, order) => sum + rate(order.client_rate), 0)
  const cost = orders.reduce((sum, order) => sum + rate(order.carrier_rate), 0)
  const margin = revenue - cost
  return {
    revenue,
    cost,
    margin,
    tripCount: orders.length,
    marginPercent: revenue > 0 ? margin / revenue * 100 : 0,
    averageMargin: orders.length ? margin / orders.length : 0,
  }
}
