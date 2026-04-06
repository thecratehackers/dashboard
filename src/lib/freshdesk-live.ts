const FRESHDESK_DOMAIN = process.env.FRESHDESK_DOMAIN || "";
const FRESHDESK_API_KEY = process.env.FRESHDESK_API_KEY || "";

const STATUS_MAP: Record<number, string> = {
  2: "Open",
  3: "Pending",
  4: "Resolved",
  5: "Closed",
};

export interface FreshdeskLiveStats {
  open: number;
  pending: number;
  resolved: number;
  closed: number;
  recentTickets: { subject: string; status: string; date: string }[];
}

async function fdFetch(path: string): Promise<any> {
  if (!FRESHDESK_DOMAIN || !FRESHDESK_API_KEY) return null;

  const auth = Buffer.from(FRESHDESK_API_KEY + ":X").toString("base64");
  const url = `https://${FRESHDESK_DOMAIN}/api/v2${path}`;

  const res = await fetch(url, {
    headers: { Authorization: `Basic ${auth}` },
    next: { revalidate: 300 }, // Cache 5 min
  });

  if (!res.ok) {
    console.error(`[Freshdesk] ${path} failed:`, res.status);
    return null;
  }

  return res.json();
}

async function searchCount(statusCode: number): Promise<number> {
  const data = await fdFetch(
    `/search/tickets?query="status:${statusCode}"`
  );
  return data?.total || 0;
}

export async function getFreshdeskLiveStats(): Promise<FreshdeskLiveStats> {
  if (!FRESHDESK_DOMAIN || !FRESHDESK_API_KEY) {
    return { open: 0, pending: 0, resolved: 0, closed: 0, recentTickets: [] };
  }

  try {
    // Get counts by status (sequential to respect rate limits)
    const open = await searchCount(2);
    const pending = await searchCount(3);

    // Get recent tickets (open + pending)
    const recentData = await fdFetch(
      '/search/tickets?query="status:2 OR status:3"'
    );

    const recentTickets = (recentData?.results || [])
      .slice(0, 5)
      .map((t: any) => ({
        subject: t.subject || "(no subject)",
        status: STATUS_MAP[t.status] || "Unknown",
        date: t.created_at?.split("T")[0] || "",
      }));

    // For resolved/closed, use the search API too
    // But these are large numbers — cache aggressively
    const resolved = await searchCount(4);
    const closed = await searchCount(5);

    return { open, pending, resolved, closed, recentTickets };
  } catch (error) {
    console.error("[Freshdesk] Live stats error:", error);
    return { open: 0, pending: 0, resolved: 0, closed: 0, recentTickets: [] };
  }
}
