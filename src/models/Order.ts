export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';

export type PaymentMethod = 'cash' | 'gcash' | 'maya' | 'gotyme' | 'bpi' | 'other';

export type OrderFulfillment = 'dine_in' | 'take_out';

export interface Order {
  id: string;
  total_amount: number;
  payment_method: PaymentMethod | null;
  status: OrderStatus | null;
  order_fulfillment?: OrderFulfillment | null;
  discount_id?: string | null;
  created_at: string | null;
  updated_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  source?: 'pos' | 'qr' | null;
  qr_place_id?: string | null;
  qr_place_name?: string | null;
  pay_code?: string | null;
  payment_status?: 'unpaid' | 'pending_review' | 'paid' | null;
  payment_proof_path?: string | null;
  order_number?: number | null;
  customer_token?: string | null;
}

export interface CreateOrderInput {
  total_amount: number;
  payment_method?: PaymentMethod | null;
  status?: OrderStatus | null;
  order_fulfillment?: OrderFulfillment | null;
  discount_id?: string | null;
}

export interface UpdateOrderInput {
  total_amount?: number;
  payment_method?: PaymentMethod | null;
  status?: OrderStatus | null;
  order_fulfillment?: OrderFulfillment | null;
  discount_id?: string | null;
}

