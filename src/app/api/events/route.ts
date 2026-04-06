import { NextResponse } from "next/server";
import { processStandardKartraEventPayload } from "@/lib/integrations/kartra-json-pipeline";

export const runtime = "nodejs";

const SECRET = process.env.EVENTS_INGEST_SECRET ?? process.env.CRON_SECRET ?? "";

/**
 * Optional ingress for pre-standardized events (internal tools, tests).
 * If EVENTS_INGEST_SECRET or CRON_SECRET is set, require:
 *   Authorization: Bearer <secret>
 */
export async function POST(request: Request) {
  if (SECRET) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    await processStandardKartraEventPayload(body);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "invalid_payload";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
