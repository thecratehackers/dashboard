/** Kartra IPN-style flat fields (form-encoded or JSON-mapped). */
export interface KartraIPN {
  lead_id?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  company?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  zip?: string;
  ip?: string;
  transaction_id?: string;
  product_name?: string;
  product_price_point?: string;
  transaction_type?: string;
  transaction_amount?: string;
  transaction_date?: string;
  membership_name?: string;
  membership_level?: string;
  membership_active?: string;
}

export type StandardKartraEventType = "sale" | "refund" | "subscription" | "lead";

/** Normalized shape for logging, forwarding, and `/api/events`. */
export interface StandardKartraEvent {
  event_type: StandardKartraEventType;
  timestamp: string;
  customer: {
    email: string;
    name: string;
  };
  metrics: {
    amount: number;
    product: string;
    status: string;
  };
  raw: Record<string, unknown>;
}
