import { NextRequest, NextResponse } from "next/server";

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || "";
const BUBBLE_DATA_API = "https://app.cratehackers.com/api/1.1/obj";
const BUBBLE_WORKFLOW_API = "https://app.cratehackers.com/api/1.1/wf";

interface UnifiedActivity {
  id: string;
  type: "desktop" | "web" | "login";
  timestamp: string;
  label: string;
  detail?: string;
  icon: string;
}

interface BubbleDataResponse<T> {
  response: {
    results: T[];
    count: number;
    remaining: number;
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get("email");
  const limit = parseInt(searchParams.get("limit") || "50");

  if (!email) {
    return NextResponse.json({ error: "email required" }, { status: 400 });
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

    // Get Bubble user ID first
    const userRes = await fetch(`${BUBBLE_WORKFLOW_API}/getUser`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email }),
    });

    let bubbleUserId: string | null = null;
    if (userRes.ok) {
      const userData = await userRes.json();
      bubbleUserId = userData.response?.user?._id || null;
    }

    const activities: UnifiedActivity[] = [];

    // Fetch all data sources in parallel
    const fetchPromises: Promise<void>[] = [];

    // 1. Logins (App table) - by email
    const loginConstraints = JSON.stringify([
      { key: "email", constraint_type: "equals", value: email },
    ]);

    fetchPromises.push(
      fetch(
        `${BUBBLE_DATA_API}/App?constraints=${encodeURIComponent(
          loginConstraints
        )}&limit=${limit}&sort_field=Created%20Date&descending=true`,
        { headers }
      )
        .then((res) => res.json())
        .then((data: BubbleDataResponse<{ _id: string; "Created Date": string }>) => {
          const logins = data.response?.results || [];
          for (const login of logins) {
            activities.push({
              id: `login-${login._id}`,
              type: "login",
              timestamp: login["Created Date"],
              label: "Logged in",
              icon: "🔐",
            });
          }
        })
        .catch((e) => console.error("Failed to fetch logins:", e))
    );

    // 2. Web Activity (Activity table) - by user ID
    if (bubbleUserId) {
      const activityConstraints = JSON.stringify([
        { key: "User", constraint_type: "equals", value: bubbleUserId },
      ]);

      fetchPromises.push(
        fetch(
          `${BUBBLE_DATA_API}/Activity?constraints=${encodeURIComponent(
            activityConstraints
          )}&limit=${limit}&sort_field=Created%20Date&descending=true`,
          { headers }
        )
          .then((res) => res.json())
          .then(
            (
              data: BubbleDataResponse<{
                _id: string;
                "Created Date": string;
                Activity: string;
              }>
            ) => {
              const webActivities = data.response?.results || [];
              for (const activity of webActivities) {
                const url = activity.Activity || "";
                const path = url.replace(/^https?:\/\/[^/]+/, "") || "/";

                // Categorize
                let label = "Viewed page";
                if (path.includes("/crate/")) {
                  label = "Viewed crate";
                } else if (path.includes("/crates")) {
                  label = "Viewed crates list";
                } else if (path.includes("/dashboard")) {
                  label = "Viewed dashboard";
                } else if (path.includes("/settings")) {
                  label = "Opened settings";
                } else if (path.includes("/admin")) {
                  label = "Accessed admin";
                }

                activities.push({
                  id: `web-${activity._id}`,
                  type: "web",
                  timestamp: activity["Created Date"],
                  label,
                  detail: path,
                  icon: "📱",
                });
              }
            }
          )
          .catch((e) => console.error("Failed to fetch web activity:", e))
      );

      // 3. Desktop App (Log table) - by user ID
      const logConstraints = JSON.stringify([
        { key: "user", constraint_type: "equals", value: bubbleUserId },
      ]);

      fetchPromises.push(
        fetch(
          `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(
            logConstraints
          )}&limit=${limit}&sort_field=Created%20Date&descending=true`,
          { headers }
        )
          .then((res) => res.json())
          .then(
            (
              data: BubbleDataResponse<{
                _id: string;
                "Created Date": string;
                text: string;
              }>
            ) => {
              const logs = data.response?.results || [];
              for (const log of logs) {
                const action = log.text || "getcrates";
                let label = "Fetched crates";
                if (action.includes("getcrates")) {
                  label = "Fetched crates (desktop)";
                }

                activities.push({
                  id: `desktop-${log._id}`,
                  type: "desktop",
                  timestamp: log["Created Date"],
                  label,
                  detail: action,
                  icon: "🖥️",
                });
              }
            }
          )
          .catch((e) => console.error("Failed to fetch desktop logs:", e))
      );
    }

    // Wait for all fetches
    await Promise.all(fetchPromises);

    // Sort by timestamp (newest first)
    activities.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    // Limit total results
    const limitedActivities = activities.slice(0, limit);

    // Calculate summary stats
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const last7Days = limitedActivities.filter(
      (a) => new Date(a.timestamp) >= sevenDaysAgo
    );
    const last30Days = limitedActivities.filter(
      (a) => new Date(a.timestamp) >= thirtyDaysAgo
    );

    const typeBreakdown = {
      desktop: limitedActivities.filter((a) => a.type === "desktop").length,
      web: limitedActivities.filter((a) => a.type === "web").length,
      login: limitedActivities.filter((a) => a.type === "login").length,
    };

    return NextResponse.json({
      found: activities.length > 0,
      email,
      bubbleUserId,
      activities: limitedActivities,
      summary: {
        total: limitedActivities.length,
        last7Days: last7Days.length,
        last30Days: last30Days.length,
        typeBreakdown,
        firstActivity: limitedActivities[limitedActivities.length - 1]?.timestamp || null,
        lastActivity: limitedActivities[0]?.timestamp || null,
      },
    });
  } catch (error) {
    console.error("[Unified Activity] Error:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch unified activity",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
