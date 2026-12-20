import assert from 'node:assert/strict'
import test from 'node:test'
import { parseRequisites } from './utils.js'

test('fills bank details from a Belarusian IBAN without consuming the next line', () => {
  const values = parseRequisites([
    'ООО «Демо Транс»; УНП: 192000020',
    'Расчётный счёт (IBAN): BY13 NBRB 3600 9000 0000 2Z00 AB00',
    'Директор: Иванов Иван Иванович',
    'Юр. адрес: 220001, г. Минск, ул. Тестовая, 10',
  ].join('\n'), 'carrier')

  assert.equal(values.account, 'BY13 NBRB 3600 9000 0000 2Z00 AB00')
  assert.equal(values.bik, 'NBRBBY2X')
  assert.equal(values.director, 'Иванов Иван Иванович')
  assert.equal(values.legal_address, '220001, г. Минск, ул. Тестовая, 10')
})

test('normalizes copied Cyrillic bank-code characters while preserving a supplied branch BIC', () => {
  const values = parseRequisites('р/с: BY12 АКВВ 3012 1234 5678 9000 0000; БИК (SWIFT): AKBBBY2X777', 'carrier')
  assert.equal(values.account, 'BY12 AKBB 3012 1234 5678 9000 0000')
  assert.equal(values.bik, 'AKBBBY2X777')
})

test('keeps Russian BIK, tax data and correspondent account separate', () => {
  const values = parseRequisites([
    'ООО Демо Транс',
    'ИНН/КПП: 7701234567 / 770101001',
    'SWIFT: SABRRUMM; Банк: ПАО Сбербанк; БИК банка: 044525225; р/с: 40702 810 1 3812 0000010; Корр. счёт: 30101810400000000225',
  ].join('\n'), 'carrier')

  assert.equal(values.name, 'ООО Демо Транс')
  assert.equal(values.unp, '7701234567')
  assert.equal(values.inn, '7701234567')
  assert.equal(values.kpp, '770101001')
  assert.equal(values.account, '40702810138120000010')
  assert.equal(values.bik, '044525225')
  assert.equal(values.corr_account, '30101810400000000225')
  assert.deepEqual(parseRequisites('р/с: 40702810138120000010', 'carrier'), { account: '40702810138120000010' })
})

test('separates dispatcher and driver details and fills the remaining carrier fields', () => {
  const values = parseRequisites([
    'Диспетчер: Петров Пётр, +375 (29) 111-22-33',
    'Email: demo@example.com',
    'Водитель: Сидоров Сергей Сергеевич',
    'Телефон водителя: +375 (44) 333-44-55',
    'Тягач: Volvo / Schmitz',
    'Гос. номер: АТ 8824-7 / АА 5678-7',
    'Паспорт: МС1234567',
    'Выдан: РУВД',
    'Грузоподъёмность: 19,5 т; Регионы работы: РБ, РФ',
  ].join('\n'), 'carrier')

  assert.equal(values.contact_person, 'Петров Пётр')
  assert.equal(values.contact_phone, '+375 (29) 111-22-33')
  assert.equal(values.driver_name, 'Сидоров Сергей Сергеевич')
  assert.equal(values.email, 'demo@example.com')
  assert.equal(values.plate, 'АТ 8824-7 / АА 5678-7')
  assert.equal(values.capacity_tons, '19.5')
  assert.equal(values.regions, 'РБ, РФ')
  assert.match(values.vehicle_type, /МС1234567/)
  assert.match(values.vehicle_type, /\+375 \(44\) 333-44-55/)
  assert.doesNotMatch(values.vehicle_type, /111-22-33/)
})

test('ignores a lone driver phone as a dispatcher phone', () => {
  const values = parseRequisites('Диспетчер: Петров Пётр\nТелефон водителя: +375 44 333 44 55', 'carrier')
  assert.equal(values.phone, undefined)
  assert.equal(values.contact_phone, undefined)
})

test('supports the shared client parser and ignores unrelated text', () => {
  const values = parseRequisites('Клиент: Тестовая компания; УНП: 192000020; E-mail: client@example.com')
  assert.equal(values.name, 'Тестовая компания')
  assert.equal(values.email, 'client@example.com')
  assert.deepEqual(parseRequisites('Добрый день', 'carrier'), {})
})
