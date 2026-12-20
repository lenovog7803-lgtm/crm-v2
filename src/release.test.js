import test from 'node:test'
import assert from 'node:assert/strict'
import { dashboardFinancialOrders, summarizeDashboardMargin, unloadDay } from './dashboardMargin.js'
import { reportRows, totals, tripDocument } from './pages/managed/tripReportPdf.js'
import pdf from 'pdfmake/build/pdfmake.js'
import fonts from 'pdfmake/build/vfs_fonts.js'

test('December unloading includes November pickups and excludes cancelled orders', () => {
  const order = { load_date:'2026-11-30', unload_date:'2026-12-01', client_rate:2000, carrier_rate:1700 }
  const valid = dashboardFinancialOrders([order, {...order,status:'cancelled'}, {...order,deleted:true}, {...order,unload_date:''}])
  assert.equal(unloadDay(valid[0]), '2026-12-01')
  assert.deepEqual(summarizeDashboardMargin(valid), { revenue:2000,cost:1700,margin:300,tripCount:1,marginPercent:15,averageMargin:300 })
})

test('Trip PDF sorts both legs together and separates currencies and methods', async () => {
  const rows = reportRows([
    { order_number:'1', rate:35000, payment_type:'vat', load_date:'2026-12-02', route_from:'Минск', route_to:'Москва' },
    { order_number:'2', rate:12000, payment_type:'cash', load_date:'2026-12-01' },
    { order_number:'3', rate:500, rate_currency:'BYN', payment_type:'cash', payment_terms:'безнал без НДС' },
  ])
  assert.equal(rows[0].order_number, '2')
  assert.deepEqual(totals(rows).map(group=>group.map(s=>s.replace(/\s/g,''))), [['12000,00₽','35000,00₽','47000,00₽'],['0,00BYN','500,00BYN','500,00BYN']])
  const doc = tripDocument({trip_number:2,start_date:'2026-12-01'},rows)
  const buffer = await new Promise(resolve=>pdf.createPdf(doc,undefined,undefined,fonts).getBuffer(resolve))
  assert.equal(buffer.slice(0,4).toString(), '%PDF')
})
