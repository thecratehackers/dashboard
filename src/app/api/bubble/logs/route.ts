import { NextRequest, NextResponse } from "next/server";

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || "";
const BUBBLE_DATA_API = "https://app.cratehackers.com/api/1.1/obj";

interface BubbleLog {
  _id: string;
  "Created Date": string;
  text: string;
  user: string;
}

interface BubbleDataResponse {
  response: {
    results: BubbleLog[];
    count: number;
    remaining: number;
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const bubbleUserId = searchParams.get("bubbleUserId");

  if (!bubbleUserId) {
    return NextResponse.json(
      { error: "bubbleUserId required" },
      { status: 400 }
    );
  }

  if (!BUBBLE_API_KEY) {
    return NextResponse.json(
      { error: "Bubble API not configured" },
      { status: 500 }
    );
  }

  try {
    const headers = {
      Authorization: `Bearer ${BUBBLE_API_KEY}`,
      "Content-Type": "application/json",
    };

    const constraints = JSON.stringify([
      { key: "user", constraint_type: "equals", value: bubbleUserId },
    ]);

    // Get most recent log (for last use)
    const recentRes = await fetch(
      `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(
        constraints
      )}&limit=1&sort_field=Created%20Date&descending=true`,
      { headers }
    );

    if (!recentRes.ok) {
      throw new Error(`Log API error: ${recentRes.status}`);
    }

    const recentData: BubbleDataResponse = await recentRes.json();
    const recentLogs = recentData.response?.results || [];
    const totalCount =
      (recentData.response?.count || 0) +
      (recentData.response?.remaining || 0);

    if (totalCount === 0) {
      return NextResponse.json({
        found: false,
        bubbleUserId,
        summary: {
          totalFetches: 0,
          firstUse: null,
          lastUse: null,
          daysSinceLastUse: null,
          usedDesktopApp: false,
        },
      });
    }

    // Get oldest log (for first use)
    const oldestRes = await fetch(
      `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(
        constraints
      )}&limit=1&sort_field=Created%20Date&descending=false`,
      { headers }
    );

    const oldestData: BubbleDataResponse = await oldestRes.json();
    const oldestLogs = oldestData.response?.results || [];

    const lastUse = recentLogs[0]?.["Created Date"] || null;
    const firstUse = oldestLogs[0]?.["Created Date"] || null;

    // Calculate days since last use
    let daysSinceLastUse: number | null = null;
    if (lastUse) {
      const lastUseDate = new Date(lastUse);
      const now = new Date();
      daysSinceLastUse = Math.floor(
        (now.getTime() - lastUseDate.getTime()) / (1000 * 60 * 60 * 24)
      );
    }

    // Get last 7 days activity for frequency
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const recentConstraints = JSON.stringify([
      { key: "user", constraint_type: "equals", value: bubbleUserId },
      {
        key: "Created Date",
        constraint_type: "greater than",
        value: sevenDaysAgo.toISOString(),
      },
    ]);

    const last7DaysRes = await fetch(
      `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(
        recentConstraints
      )}&limit=1`,
      { headers }
    );

    const last7DaysData: BubbleDataResponse = await last7DaysRes.json();
    const last7DaysCount =
      (last7DaysData.response?.count || 0) +
      (last7DaysData.response?.remaining || 0);

    // Get last 30 days for monthly frequency
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const last30Constraints = JSON.stringify([
      { key: "user", constraint_type: "equals", value: bubbleUserId },
      {
        key: "Created Date",
        constraint_type: "greater than",
        value: thirtyDaysAgo.toISOString(),
      },
    ]);

    const last30DaysRes = await fetch(
      `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(
        last30Constraints
      )}&limit=1`,
      { headers }
    );

    const last30DaysData: BubbleDataResponse = await last30DaysRes.json();
    const last30DaysCount =
      (last30DaysData.response?.count || 0) +
      (last30DaysData.response?.remaining || 0);

    return NextResponse.json({
      found: true,
      bubbleUserId,
      summary: {
        totalFetches: totalCount,
        firstUse,
        lastUse,
        daysSinceLastUse,
        usedDesktopApp: true,
        last7DaysFetches: last7DaysCount,
        last30DaysFetches: last30DaysCount,
        avgDailyLast7: parseFloat((last7DaysCount / 7).toFixed(1)),
        avgDailyLast30: parseFloat((last30DaysCount / 30).toFixed(1)),
      },
    });
  } catch (error) {
    console.error("[Bubble Logs] Error:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch log data",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
