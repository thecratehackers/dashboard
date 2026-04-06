import { prisma } from "@/lib/prisma";
import {
  ingestKartraIpn,
  ingestKartraLeadEvent,
} from "./kartra-ingest";
import { standardToKartraIpn, transformKartraJsonPayload } from "./kartra-transform";
import type { StandardKartraEvent } from "./kartra-types";

const RAW_STORE_MAX = 12000;

/** Safe console line: keys only, no body dump. */
export function logKartraJsonReceipt(info: {
  keys: string[];
  eventHint?: string;
  error?: string;
}): void {
  const parts = [`keys=${info.keys.slice(0, 40).join(",")}`];
  if (info.eventHint) parts.push(`hint=${info.eventHint}`);
  if (info.error) parts.push(`err=${info.error}`);
  console.log(`[Kartra JSON adapter] ${parts.join(" ")}`);
}

async function storeRawFailure(
  message: string,
  rawBody: string,
  errorDetails?: string
): Promise<void> {
  try {
    await prisma.syncLog.create({
      data: {
        source: "kartra",
        jobType: "kartra_json_adapter",
        status: "failed",
        message: message.slice(0, 2000),
        errorDetails: (errorDetails ?? rawBody).slice(0, RAW_STORE_MAX),
        completedAt: new Date(),
      },
    });
  } catch (e) {
    console.error("[Kartra JSON adapter] syncLog write failed:", e);
  }
}

/** Internal forwarder: standard event → existing ingest paths. */
export async function forwardKartraStandardEvent(standard: StandardKartraEvent): Promise<void> {
  if (standard.event_type === "lead") {
    await ingestKartraLeadEvent(standard);
    return;
  }

  const ipn = standardToKartraIpn(standard);
  const result = await ingestKartraIpn(ipn);
  if (result.status === "missing_email") {
    throw new Error("missing email");
  }
  if (result.status === "ignored") {
    await prisma.syncLog.create({
      data: {
        source: "kartra",
        jobType: "kartra_json_adapter",
        status: "success",
        message: `ignored: ${result.reason}`,
        recordsProcessed: 0,
        completedAt: new Date(),
      },
    });
  }
}

/**
 * Full async pipeline for POST /integrations/kartra (fire-and-forget).
 */
export async function processKartraJsonWebhookBody(rawBody: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "invalid_json";
    logKartraJsonReceipt({ keys: [], error: msg });
    await storeRawFailure("kartra_json_parse_error", rawBody, msg);
    return;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    logKartraJsonReceipt({ keys: [], error: "not_object" });
    await storeRawFailure("kartra_json_not_object", rawBody);
    return;
  }

  const raw = parsed as Record<string, unknown>;
  logKartraJsonReceipt({
    keys: Object.keys(raw),
    eventHint: String(raw.event_type ?? raw.event ?? raw.type ?? ""),
  });

  let standard: StandardKartraEvent;
  let error: string | undefined;
  try {
    const out = transformKartraJsonPayload(raw);
    standard = out.standard;
    error = out.error;
    if (error === "missing_email") {
      await storeRawFailure("kartra_json_missing_email", rawBody);
      return;
    }

    if (standard.event_type === "lead") {
      await ingestKartraLeadEvent(standard);
      return;
    }

    if (!out.ipn) {
      await storeRawFailure("kartra_json_no_ipn", rawBody);
      return;
    }

    const result = await ingestKartraIpn(out.ipn);
    if (result.status === "missing_email") {
      await storeRawFailure("kartra_json_missing_email", rawBody);
      return;
    }
    if (result.status === "ignored") {
      await prisma.syncLog.create({
        data: {
          source: "kartra",
          jobType: "kartra_json_adapter",
          status: "success",
          message: `ignored: ${result.reason}`,
          recordsProcessed: 0,
          completedAt: new Date(),
        },
      });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[Kartra JSON adapter] processing error:", e);
    await storeRawFailure("kartra_json_processing_error", rawBody, msg);
  }
}

/** Validate + forward body already shaped as StandardKartraEvent (e.g. from POST /api/events). */
export async function processStandardKartraEventPayload(body: unknown): Promise<void> {
  if (!body || typeof body !== "object") {
    throw new Error("Invalid body");
  }
  const o = body as Record<string, unknown>;
  const event_type = o.event_type;
  if (
    event_type !== "sale" &&
    event_type !== "refund" &&
    event_type !== "subscription" &&
    event_type !== "lead"
  ) {
    throw new Error("Invalid event_type");
  }
  const customer = o.customer;
  const metrics = o.metrics;
  const raw = o.raw;
  if (!customer || typeof customer !== "object" || !metrics || typeof metrics !== "object") {
    throw new Error("Invalid customer or metrics");
  }
  const c = customer as Record<string, unknown>;
  const m = metrics as Record<string, unknown>;
  const standard: StandardKartraEvent = {
    event_type,
    timestamp: typeof o.timestamp === "string" ? o.timestamp : new Date().toISOString(),
    customer: {
      email: String(c.email ?? ""),
      name: String(c.name ?? ""),
    },
    metrics: {
      amount: typeof m.amount === "number" ? m.amount : Number(m.amount) || 0,
      product: String(m.product ?? ""),
      status: String(m.status ?? ""),
    },
    raw: raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {},
  };
  await forwardKartraStandardEvent(standard);
}
