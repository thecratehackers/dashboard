import { NextResponse } from "next/server";
import type { StandardKartraEvent } from "@/lib/integrations/kartra-types";

const sampleRaw = {
  transaction_type: "Sale",
  email: "sample@example.com",
  first_name: "Sample",
  last_name: "User",
  product_name: "Crate Hackers Pro",
  transaction_amount: "99.00",
  transaction_date: new Date().toISOString(),
  transaction_id: "kartra-sample-tx-001",
  lead_id: "lead_sample_1",
};

const sampleTransformed: StandardKartraEvent = {
  event_type: "sale",
  timestamp: new Date(sampleRaw.transaction_date).toISOString(),
  customer: {
    email: "sample@example.com",
    name: "Sample User",
  },
  metrics: {
    amount: 99,
    product: "Crate Hackers Pro",
    status: "Sale",
  },
  raw: sampleRaw,
};

/** GET /integrations/kartra/test — static example of the standardized envelope (not live data). */
export async function GET() {
  return NextResponse.json({
    note: "Example standardized payload shape used after transformation (not written to DB).",
    sample_raw_kartra_json: sampleRaw,
    sample_transformed: sampleTransformed,
  });
}
