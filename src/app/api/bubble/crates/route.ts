import { NextRequest, NextResponse } from "next/server";

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || "";
const BUBBLE_DATA_API = "https://app.cratehackers.com/api/1.1/obj";

interface BubbleCrate {
  _id: string;
  Title: string;
  Description?: string;
  "Created Date": string;
  "Modified Date"?: string;
  "Created By": string;
  Type?: string;
  Category?: string[];
  Status?: string;
  Published?: string;
  Live?: boolean;
  Image?: string;
  Tracks?: string[];
  Bookmarks?: number;
  saveCount?: number;
}

interface BubbleDataResponse {
  response: {
    results: BubbleCrate[];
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
        crates: [],
        summary: { total: 0 },
      });
    }

    // Fetch crates created by this user
    const constraints = JSON.stringify([
      { key: "Created By", constraint_type: "equals", value: userId },
    ]);

    const crateRes = await fetch(
      `${BUBBLE_DATA_API}/Crate?constraints=${encodeURIComponent(
        constraints
      )}&limit=${limit}&sort_field=${encodeURIComponent("Created Date")}&descending=true`,
      { headers }
    );

    if (!crateRes.ok) {
      throw new Error(`Crate API error: ${crateRes.status}`);
    }

    const crateData: BubbleDataResponse = await crateRes.json();
    const crates = crateData.response?.results || [];
    const totalCount =
      crateData.response.count + crateData.response.remaining;

    // Parse crates into a cleaner format
    const parsedCrates = crates.map((c) => ({
      id: c._id,
      title: c.Title || "Untitled",
      description: c.Description || null,
      createdAt: c["Created Date"],
      updatedAt: c["Modified Date"] || c["Created Date"],
      type: c.Type || null,
      category: Array.isArray(c.Category) ? null : c.Category || null,
      status: c.Status || null,
      published: !!c.Published,
      live: c.Live || false,
      image: c.Image || null,
      trackCount: c.Tracks?.length || 0,
      bookmarks: c.saveCount || 0,
    }));

    // Calculate summary stats
    const publishedCount = parsedCrates.filter((c) => c.published).length;
    const liveCount = parsedCrates.filter((c) => c.live).length;
    const totalTracks = parsedCrates.reduce((sum, c) => sum + c.trackCount, 0);

    // Get category breakdown
    const categoryBreakdown: Record<string, number> = {};
    for (const c of parsedCrates) {
      if (c.category) {
        categoryBreakdown[c.category] = (categoryBreakdown[c.category] || 0) + 1;
      }
    }

    return NextResponse.json({
      found: true,
      email,
      bubbleUserId: userId,
      crates: parsedCrates,
      summary: {
        total: totalCount,
        published: publishedCount,
        live: liveCount,
        totalTracks,
        categoryBreakdown,
      },
    });
  } catch (error) {
    console.error("[Bubble Crates] Error:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch crate data",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
