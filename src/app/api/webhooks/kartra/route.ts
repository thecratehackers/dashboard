import { NextResponse } from "next/server";
import { ingestKartraIpn } from "@/lib/integrations/kartra-ingest";
import { prisma } from "@/lib/prisma";
import type { KartraIPN } from "@/lib/integrations/kartra-types";

// Kartra IPN (form-encoded). Set URL in Kartra: https://<your-host>/api/webhooks/kartra

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const data: KartraIPN = {};

    formData.forEach((value, key) => {
      (data as Record<string, string>)[key] = value.toString();
    });

    console.log("[Kartra Webhook] Received:", JSON.stringify(data));

    const result = await ingestKartraIpn(data);

    if (result.status === "missing_email") {
      console.error("[Kartra Webhook] Missing email");
      return NextResponse.json({ error: "Missing email" }, { status: 400 });
    }

    if (result.status === "ignored") {
      console.log(`[Kartra Webhook] Ignored: ${result.reason}`);
      return NextResponse.json({ status: "ignored", reason: result.reason });
    }

    return NextResponse.json({ status: "success" });
  } catch (error) {
    console.error("[Kartra Webhook] Error:", error);

    await prisma.syncLog.create({
      data: {
        source: "kartra",
        jobType: "webhook",
        status: "failed",
        message: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      },
    });

    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: "active",
    webhook: "kartra",
    message: "Send POST (form-encoded IPN) from Kartra to this endpoint, or JSON to /integrations/kartra",
  });
}
