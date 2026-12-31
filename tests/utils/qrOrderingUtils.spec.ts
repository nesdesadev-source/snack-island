import { describe, expect, it } from 'vitest'
import {
  slugFromPlaceName,
  generatePayCode,
  needsTakeOutBox,
  takeOutBoxCount,
  customerMenuTab,
  formatPayCodeLabel,
  formatWaitingNumberLabel,
  createQrId,
  customerMobileViewport
} from '../../src/modules/qr/qrOrderingUtils'

describe('qrOrderingUtils', () => {
  it('slugs N&F Guesthouse to nf-guesthouse', () => {
    expect(slugFromPlaceName('N&F Guesthouse')).toBe('nf-guesthouse')
  })

  it('issues a 4-digit code, including leading zeros, unused by current unpaid codes', () => {
    const code = generatePayCode(['0042', '4821'])
    expect(code).toMatch(/^\d{4}$/)
    expect(['0042', '4821']).not.toContain(code)
  })

  it('boxes burgers and fries except Solo Fries', () => {
    expect(needsTakeOutBox({ name: 'Island Burger', category: 'Snack' })).toBe(true)
    expect(needsTakeOutBox({ name: 'Group Fries', category: 'Side' })).toBe(true)
    expect(needsTakeOutBox({ name: 'Solo Fries', category: 'Side' })).toBe(false)
    expect(needsTakeOutBox({ name: 'Solo Fries with Drinks', category: 'Combo' })).toBe(false)
    expect(needsTakeOutBox({ name: 'Iced Tea', category: 'Drink' })).toBe(false)
    expect(takeOutBoxCount(
      [
        { name: 'Group Fries', category: 'Side' },
        { name: 'Solo Fries', category: 'Side' },
        { name: 'Island Burger', category: 'Snack' }
      ],
      'take_out'
    )).toBe(2)
  })

  it('maps customer tabs and ticket labels', () => {
    expect(customerMenuTab({ name: 'Island Burger', category: 'Snack' })).toBe('burgers')
    expect(customerMenuTab({ name: 'Burger Meal', category: 'Combo' })).toBe('meals')
    expect(customerMenuTab({ name: 'Iced Tea', category: 'Drink' })).toBe('drinks')
    expect(formatWaitingNumberLabel(null)).toBe('after paid')
    expect(formatWaitingNumberLabel(12847)).toBe('12847')
    expect(formatPayCodeLabel('4821')).toBe('Pay code 4821')
  })

  it('locks the customer viewport to a phone width', () => {
    expect(customerMobileViewport(980)).toBe('width=430, initial-scale=1, maximum-scale=1, viewport-fit=cover')
    expect(customerMobileViewport(390)).toBe('width=390, initial-scale=1, maximum-scale=1, viewport-fit=cover')
    expect(customerMobileViewport(980)).not.toContain('device-width')
  })

  it('creates a ticket id when crypto.randomUUID is missing', () => {
    const original = crypto.randomUUID
    Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined })
    try {
      expect(createQrId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: original })
    }
  })
})
