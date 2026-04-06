import { NextRequest, NextResponse } from "next/server";

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || "";
const BUBBLE_DATA_API = "https://app.cratehackers.com/api/1.1/obj";
const BUBBLE_WORKFLOW_API = "https://app.cratehackers.com/api/1.1/wf";

interface BubbleLogCount {
  hasDesktopUsage: boolean;
  totalFetches: number;
  last7DaysFetches: number;
}

interface BubbleDataResponse {
  response: {
    results: Array<{ _id: string; "Created Date": string; user: string }>;
    count: number;
    remaining: number;
  };
}

export async function POST(request: NextRequest) {
  try {
    const { emails } = await request.json();

    if (!emails || !Array.isArray(emails) || emails.length === 0) {
      return NextResponse.json({ error: "Emails array required" }, { status: 400 });
    }

    if (!BUBBLE_API_KEY) {
      return NextResponse.json({ error: "Bubble API not configured" }, { status: 500 });
    }

    const headers = {
      Authorization: `Bearer ${BUBBLE_API_KEY}`,
      "Content-Type": "application/json",
    };

    const results: Record<string, BubbleLogCount> = {};

    // Initialize all emails with default values
    for (const email of emails) {
      results[email] = {
        hasDesktopUsage: false,
        totalFetches: 0,
        last7DaysFetches: 0,
      };
    }

    // Batch lookup: Get Bubble user IDs for all emails
    // We'll process in parallel but limit concurrency
    const BATCH_SIZE = 10;
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    for (let i = 0; i < emails.length; i += BATCH_SIZE) {
      const batch = emails.slice(i, i + BATCH_SIZE);

      const promises = batch.map(async (email: string) => {
        try {
          // Get Bubble user ID
          const userRes = await fetch(`${BUBBLE_WORKFLOW_API}/getUser`, {
            method: "POST",
            headers,
            body: JSON.stringify({ email }),
          });

          if (!userRes.ok) return;

          const userData = await userRes.json();
          const bubbleUserId = userData.response?.user?._id;

          if (!bubbleUserId) return;

          // Get total log count for this user
          const constraints = JSON.stringify([
            { key: "user", constraint_type: "equals", value: bubbleUserId },
          ]);

          const logRes = await fetch(
            `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(
              constraints
            )}&limit=1`,
            { headers }
          );

          if (!logRes.ok) return;

          const logData: BubbleDataResponse = await logRes.json();
          const totalFetches =
            (logData.response?.count || 0) + (logData.response?.remaining || 0);

          if (totalFetches === 0) return;

          // Get last 7 days count
          const recentConstraints = JSON.stringify([
            { key: "user", constraint_type: "equals", value: bubbleUserId },
            {
              key: "Created Date",
              constraint_type: "greater than",
              value: sevenDaysAgo.toISOString(),
            },
          ]);

          const recentRes = await fetch(
            `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(
              recentConstraints
            )}&limit=1`,
            { headers }
          );

          let last7DaysFetches = 0;
          if (recentRes.ok) {
            const recentData: BubbleDataResponse = await recentRes.json();
            last7DaysFetches =
              (recentData.response?.count || 0) +
              (recentData.response?.remaining || 0);
          }

          results[email] = {
            hasDesktopUsage: true,
            totalFetches,
            last7DaysFetches,
          };
        } catch (e) {
          console.error(`[Bubble Logs Batch] Error for ${email}:`, e);
        }
      });

      await Promise.all(promises);

      // Small delay between batches to be nice to Bubble API
      if (i + BATCH_SIZE < emails.length) {
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    return NextResponse.json({ users: results });
  } catch (error) {
    console.error("[Bubble Logs Batch] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch desktop usage data", users: {} },
      { status: 500 }
    );
  }
}
