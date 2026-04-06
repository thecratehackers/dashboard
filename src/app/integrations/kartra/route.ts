import { processKartraJsonWebhookBody } from "@/lib/integrations/kartra-json-pipeline";

export const runtime = "nodejs";

/**
 * Kartra Outbound API (JSON POST). Responds immediately; work runs on the microtask queue.
 * Configure in Kartra: POST https://<your-host>/integrations/kartra
 * Content-Type: application/json
 */
export async function POST(request: Request) {
  let text = "";
  try {
    text = await request.text();
  } catch {
    // Still acknowledge so Kartra does not retry storm
  }

  queueMicrotask(() => {
    void processKartraJsonWebhookBody(text).catch((e) =>
      console.error("[integrations/kartra] async error:", e)
    );
  });

  return new Response(null, { status: 200 });
}
