import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const sql = readFileSync(resolve(process.cwd(), 'migrations/migration_add_qr_counter_ordering.sql'), 'utf8')

describe('qr counter ordering migration', () => {
  it('adds qr_places and order ticket columns', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS qr_places/i)
    expect(sql).toMatch(/pay_code/)
    expect(sql).toMatch(/order_number/)
    expect(sql).toMatch(/customer_token/)
    expect(sql).toMatch(/payment_status/)
  })

  it('defines public ticket RPCs and staff mark-paid', () => {
    expect(sql).toMatch(/CREATE.*FUNCTION get_qr_place/i)
    expect(sql).toMatch(/CREATE.*FUNCTION create_qr_order/i)
    expect(sql).toMatch(/CREATE.*FUNCTION get_qr_ticket/i)
    expect(sql).toMatch(/CREATE.*FUNCTION mark_qr_order_paid/i)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION get_qr_place/i)
  })

  it('returns QR ticket columns from get_orders and locks staff RPCs', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION get_orders/i)
    expect(sql).toMatch(/o\.order_number/)
    expect(sql).toMatch(/o\.pay_code/)
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION list_awaiting_payment_orders/i)
    expect(sql).toMatch(/store_sessions/)
    expect(sql).toMatch(/auth\.uid\(\)/)
    expect(sql).toMatch(/pending_review/)
    expect(sql).toMatch(/apply_unpaid_qr_adjustments/)
  })

  it('drops old order RPCs before widening them and keeps customer tokens off staff lists', () => {
    expect(sql).toMatch(/DROP FUNCTION IF EXISTS get_orders/i)
    expect(sql).toMatch(/DROP FUNCTION IF EXISTS create_order/i)
    expect(sql).toMatch(/DROP FUNCTION IF EXISTS get_order/i)
    expect(sql).not.toMatch(/o\.customer_token/)
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/)
    expect(sql).toMatch(/original_amount/)
    expect(sql).toMatch(/FROM menu_items/)
    expect(sql).toMatch(/"roleId" IN \(0, 1\)/)
    expect(sql).not.toMatch(/RETURNS SETOF orders/)
  })

  it('issues a pay code for both cash and GCash QR orders', () => {
    expect(sql).not.toMatch(/IF p_payment_method = 'cash' THEN\s+LOOP/)
    expect(sql).toMatch(/v_code := lpad/)
  })

  it('stores a customer burger note on order items', () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS note TEXT/i)
    expect(sql).toMatch(/v_item->>'note'/)
    expect(sql).toMatch(/oi\.note/)
  })

  it('lets admin upload the shop GCash QR and lets customers read it', () => {
    expect(sql).toMatch(/shop-gcash-qr/)
    expect(sql).toMatch(/storage\.objects/)
    expect(sql).toMatch(/bucket_id = 'shop-gcash-qr'/)
    expect(sql).toMatch(/FOR INSERT/)
    expect(sql).toMatch(/FOR SELECT/)
  })
})

describe('qr storage policy follow-up migration', () => {
  it('adds the live storage policies needed to save the shop GCash QR', () => {
    const followUp = readFileSync(resolve(process.cwd(), 'migrations/migration_add_qr_storage_policies.sql'), 'utf8')
    expect(followUp).toMatch(/bucket_id = 'shop-gcash-qr'/)
    expect(followUp).toMatch(/bucket_id = 'qr-payment-proofs'/)
    expect(followUp).toMatch(/FOR INSERT/)
    expect(followUp).toMatch(/FOR SELECT/)
    expect(followUp).toMatch(/FOR UPDATE/)
  })
})

describe('qr GCash pay code follow-up migration', () => {
  it('makes live create_qr_order issue a pay code for GCash too', () => {
    const followUp = readFileSync(resolve(process.cwd(), 'migrations/migration_add_qr_gcash_pay_code.sql'), 'utf8')
    expect(followUp).toMatch(/CREATE OR REPLACE FUNCTION create_qr_order/)
    expect(followUp).not.toMatch(/IF p_payment_method = 'cash' THEN/)
    expect(followUp).toMatch(/v_code := lpad/)
  })
})

describe('qr mark paid follow-up migration', () => {
  it('qualifies orders.id so mark paid is not ambiguous and does not rewrite other rows', () => {
    const followUp = readFileSync(resolve(process.cwd(), 'migrations/migration_fix_qr_mark_paid.sql'), 'utf8')
    expect(followUp).toMatch(/CREATE OR REPLACE FUNCTION mark_qr_order_paid/)
    expect(followUp).toMatch(/WHERE o\.id = p_id/)
    expect(followUp).toMatch(/COALESCE\(o\.order_number, next_order_number\(\)\)/)
    expect(followUp).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN)\b/i)
  })
})

describe('qr get_order_items follow-up migration', () => {
  it('drops the extra get_order_items overload that blocks ticket item loads', () => {
    const followUp = readFileSync(resolve(process.cwd(), 'migrations/migration_fix_qr_get_order_items.sql'), 'utf8')
    expect(followUp).toMatch(/DROP FUNCTION IF EXISTS get_order_items\(UUID, UUID, INTEGER, INTEGER\)/)
    expect(followUp).not.toMatch(/DROP FUNCTION IF EXISTS get_order_items\(UUID\)/)
    expect(followUp).not.toMatch(/CREATE( OR REPLACE)? FUNCTION get_order_items/)
    expect(followUp).not.toMatch(/\b(UPDATE|DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN)\b/i)
  })
})

describe('qr create_order_items_batch follow-up migration', () => {
  it('returns explicit columns so the added note column cannot break item saves', () => {
    const followUp = readFileSync(resolve(process.cwd(), 'migrations/migration_fix_qr_create_order_items_batch.sql'), 'utf8')
    expect(followUp).toMatch(/CREATE OR REPLACE FUNCTION create_order_items_batch/)
    expect(followUp).not.toMatch(/RETURNING \*;/)
    expect(followUp).toMatch(/RETURNING\s+order_items\.id,[\s\S]*order_items\.drink_option;/)
  })
})
