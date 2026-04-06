import { NextRequest, NextResponse } from "next/server";

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || "";
const BUBBLE_DATA_API = "https://app.cratehackers.com/api/1.1/obj";

interface BubbleActivity {
  _id: string;
  "Created Date": string;
  User: string;
  Activity: string;
}

interface BubbleDataResponse {
  response: {
    results: BubbleActivity[];
    count: number;
    remaining: number;
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get("email");
  const bubbleUserId = searchParams.get("bubbleUserId");
  const limit = parseInt(searchParams.get("limit") || "50");

  if (!email && !bubbleUserId) {
    return NextResponse.json(
      { error: "email or bubbleUserId required" },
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

    let userId = bubbleUserId;

    // If we only have email, look up the Bubble user ID first
    if (!userId && email) {
      const userRes = await fetch(
        `https://app.cratehackers.com/api/1.1/wf/getUser`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ email }),
        }
      );

      if (userRes.ok) {
        const userData = await userRes.json();
        userId = userData.response?.user?._id;
      }
    }

    if (!userId) {
      return NextResponse.json({
        found: false,
        email,
        activities: [],
        summary: { total: 0, uniquePages: 0 },
      });
    }

    // Fetch activities for this user
    const constraints = JSON.stringify([
      { key: "User", constraint_type: "equals", value: userId },
    ]);

    const activityRes = await fetch(
      `${BUBBLE_DATA_API}/Activity?constraints=${encodeURIComponent(
        constraints
      )}&limit=${limit}&sort_field=Created%20Date&descending=true`,
      { headers }
    );

    if (!activityRes.ok) {
      throw new Error(`Activity API error: ${activityRes.status}`);
    }

    const activityData: BubbleDataResponse = await activityRes.json();
    const activities = activityData.response?.results || [];
    const totalCount =
      activityData.response.count + activityData.response.remaining;

    // Parse activities into readable format
    const parsedActivities = activities.map((a) => {
      const url = a.Activity || "";
      // Extract path from URL
      const path = url.replace(/^https?:\/\/[^/]+/, "") || url;
      // Categorize the page
      let category = "other";
      if (path.includes("/dashboard")) category = "dashboard";
      else if (path.includes("/crate/") || path.includes("/crate2/"))
        category = "crate";
      else if (path.includes("/crates")) category = "crates";
      else if (path.includes("/settings")) category = "settings";
      else if (path.includes("/admin")) category = "admin";
      else if (path.includes("/profile")) category = "profile";

      return {
        id: a._id,
        timestamp: a["Created Date"],
        url: a.Activity,
        path,
        category,
      };
    });

    // Calculate page counts by category
    const pageCounts: Record<string, number> = {};
    for (const a of parsedActivities) {
      pageCounts[a.category] = (pageCounts[a.category] || 0) + 1;
    }

    // Get unique pages visited
    const uniquePages = new Set(parsedActivities.map((a) => a.path)).size;

    return NextResponse.json({
      found: true,
      email,
      bubbleUserId: userId,
      activities: parsedActivities,
      summary: {
        total: totalCount,
        uniquePages,
        pageCounts,
        firstSeen: activities[activities.length - 1]?.["Created Date"] || null,
        lastSeen: activities[0]?.["Created Date"] || null,
      },
    });
  } catch (error) {
    console.error("[Bubble Activity] Error:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch activity data",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
