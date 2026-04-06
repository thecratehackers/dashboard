import type { KartraIPN, StandardKartraEvent, StandardKartraEventType } from "./kartra-types";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Shallow + one nested layer (data / payload / body / lead / transaction). */
function collectObjects(raw: Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [raw];
  const nestedKeys = ["data", "payload", "body", "event_data", "eventData", "lead", "transaction", "subscription"];
  for (const k of nestedKeys) {
    const inner = raw[k];
    if (isRecord(inner)) out.push(inner);
  }
  return out;
}

function firstString(objs: Record<string, unknown>[], keys: string[]): string {
  for (const obj of objs) {
    for (const key of keys) {
      const v = obj[key];
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        return String(v).trim();
      }
    }
  }
  return "";
}

function firstNumber(objs: Record<string, unknown>[], keys: string[]): number {
  for (const obj of objs) {
    for (const key of keys) {
      const v = obj[key];
      if (v === undefined || v === null) continue;
      const n = typeof v === "number" ? v : parseFloat(String(v).replace(/[^0-9.-]/g, ""));
      if (!Number.isNaN(n)) return n;
    }
  }
  return 0;
}

function normalizeTransactionType(v: string): string {
  const s = v.trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

/** Map Kartra-ish strings to standard event_type. */
export function detectKartraEventType(raw: Record<string, unknown>): StandardKartraEventType {
  const objs = collectObjects(raw);

  const explicit = firstString(objs, [
    "event_type",
    "eventType",
    "event",
    "type",
    "action",
    "webhook_event",
  ]).toLowerCase();

  if (explicit.includes("lead") || explicit === "tag" || explicit.includes("optin")) {
    return "lead";
  }
  if (explicit.includes("refund")) return "refund";
  if (explicit.includes("sale") || explicit.includes("purchase") || explicit.includes("payment")) {
    return "sale";
  }
  if (explicit.includes("subscription") || explicit.includes("rebill") || explicit.includes("cancel")) {
    return "subscription";
  }

  const tt = firstString(objs, ["transaction_type", "transactionType", "txn_type"]).toLowerCase();
  if (tt === "refund") return "refund";
  if (tt === "sale") return "sale";
  if (tt === "rebill") return "subscription";
  if (tt === "cancellation") return "subscription";

  const membership = firstString(objs, ["membership_active", "membershipActive"]).toLowerCase();
  if (membership === "no" || membership === "false" || membership === "0") {
    return "subscription";
  }

  const hasTxn =
    firstString(objs, ["transaction_id", "transactionId", "product_name", "productName"]) !== "";
  const email = firstString(objs, ["email", "lead_email", "leadEmail", "buyer_email"]);

  if (!hasTxn && email) {
    return "lead";
  }

  return "sale";
}

function isoTimestamp(objs: Record<string, unknown>[]): string {
  const rawDate = firstString(objs, [
    "transaction_date",
    "transactionDate",
    "date",
    "occurred_at",
    "occurredAt",
    "created_at",
    "createdAt",
    "timestamp",
  ]);
  if (rawDate) {
    const d = new Date(rawDate);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function buildCustomerName(objs: Record<string, unknown>[]): { email: string; name: string } {
  const email = firstString(objs, [
    "email",
    "lead_email",
    "leadEmail",
    "buyer_email",
    "Buyer_Email",
  ]).toLowerCase();

  const full = firstString(objs, [
    "name",
    "full_name",
    "fullName",
    "buyer_name",
    "Buyer_Name",
  ]);
  if (full) return { email, name: full };

  const first = firstString(objs, ["first_name", "firstName", "firstname"]);
  const last = firstString(objs, ["last_name", "lastName", "lastname"]);
  const name = [first, last].filter(Boolean).join(" ");
  return { email, name };
}

function metricsForStandard(
  eventType: StandardKartraEventType,
  objs: Record<string, unknown>[]
): { amount: number; product: string; status: string } {
  const amount = firstNumber(objs, [
    "transaction_amount",
    "transactionAmount",
    "amount",
    "price",
    "total",
  ]);
  const product = firstString(objs, ["product_name", "productName", "product", "membership_name", "membershipName"]);
  let status = firstString(objs, ["transaction_type", "transactionType", "status", "state"]);

  if (eventType === "subscription") {
    const tt = status.toLowerCase() || firstString(objs, ["transaction_type", "transactionType"]).toLowerCase();
    if (tt.includes("cancel")) status = "cancellation";
    else if (tt.includes("rebill") || tt.includes("sale")) status = "rebill";
    else if (!status) status = "rebill";
  }

  if (eventType === "lead") {
    return { amount: 0, product: product || "", status: status || "lead" };
  }

  return { amount, product, status: status || "" };
}

/** Map standard event + fields to IPN shape for `ingestKartraIpn`. */
export function standardToKartraIpn(standard: StandardKartraEvent): KartraIPN {
  const raw = standard.raw;
  const objs = collectObjects(raw);
  const leadId = firstString(objs, ["lead_id", "leadId"]);
  const company = firstString(objs, ["company"]);
  const country = firstString(objs, ["country"]);
  const state = firstString(objs, ["state"]);
  const city = firstString(objs, ["city"]);
  const txId = firstString(objs, ["transaction_id", "transactionId"]);
  const pricePoint = firstString(objs, ["product_price_point", "productPricePoint"]);
  const membershipLevel = firstString(objs, ["membership_level", "membershipLevel"]);

  const name = standard.customer.name.trim();
  const parts = name ? name.split(/\s+/) : [];
  const first_name = parts[0] || firstString(objs, ["first_name", "firstName"]);
  const last_name =
    parts.length > 1 ? parts.slice(1).join(" ") : firstString(objs, ["last_name", "lastName"]);

  let transaction_type: string | undefined;
  if (standard.event_type === "sale") transaction_type = "Sale";
  else if (standard.event_type === "refund") transaction_type = "Refund";
  else if (standard.event_type === "subscription") {
    const st = standard.metrics.status.toLowerCase();
    transaction_type = st.includes("cancel") ? "Cancellation" : "Rebill";
  }

  return {
    email: standard.customer.email,
    first_name,
    last_name,
    lead_id: leadId || undefined,
    company: company || undefined,
    country: country || undefined,
    state: state || undefined,
    city: city || undefined,
    transaction_id: txId || undefined,
    product_name: standard.metrics.product || undefined,
    product_price_point: pricePoint || undefined,
    transaction_type,
    transaction_amount:
      standard.metrics.amount !== 0 ? String(standard.metrics.amount) : firstString(objs, ["transaction_amount", "transactionAmount"]) || undefined,
    transaction_date: standard.timestamp,
    membership_level: membershipLevel || undefined,
  };
}

/**
 * Parse arbitrary Kartra JSON into standard envelope + compatibility IPN.
 * Never throws; returns error string on unrecoverable issues (e.g. no email for non-lead).
 */
export function transformKartraJsonPayload(raw: Record<string, unknown>): {
  standard: StandardKartraEvent;
  ipn: KartraIPN | null;
  error?: string;
} {
  const event_type = detectKartraEventType(raw);
  const objs = collectObjects(raw);
  const { email, name } = buildCustomerName(objs);
  const timestamp = isoTimestamp(objs);
  const metrics = metricsForStandard(event_type, objs);

  const standard: StandardKartraEvent = {
    event_type,
    timestamp,
    customer: { email, name },
    metrics,
    raw,
  };

  if (!email) {
    return { standard, ipn: null, error: "missing_email" };
  }

  if (event_type === "lead") {
    return { standard, ipn: null };
  }

  const ipn = standardToKartraIpn(standard);
  if (!ipn.transaction_type) {
    const tt = normalizeTransactionType(metrics.status || firstString(objs, ["transaction_type", "transactionType"]));
    if (tt === "Sale" || tt === "Rebill" || tt === "Refund" || tt === "Cancellation") {
      ipn.transaction_type = tt;
    } else {
      ipn.transaction_type = event_type === "sale" ? "Sale" : event_type === "refund" ? "Refund" : "Rebill";
    }
  }

  return { standard, ipn };
}
