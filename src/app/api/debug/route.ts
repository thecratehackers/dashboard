import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bubbleService } from "@/lib/bubble";

const CRON_SECRET = process.env.CRON_SECRET || "";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const providedSecret = authHeader?.replace("Bearer ", "");

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action");
  const daysBack = parseInt(searchParams.get("daysBack") || "0", 10);

  // Fix corrupted dates (where firstLoginAt < purchasedAt)
  if (action === "fixDates") {
    const dryRun = searchParams.get("dryRun") !== "false";
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    return fixDates({ dryRun, limit });
  }

  // Preview corrupted dates count
  if (action === "checkDates") {
    const allWithBothDates = await prisma.customer.findMany({
      where: {
        firstLoginAt: { not: null },
        purchasedAt: { not: null },
      },
      select: { email: true, purchasedAt: true, firstLoginAt: true },
    });

    const corrupted = allWithBothDates.filter(
      (c) => c.firstLoginAt && c.purchasedAt && c.firstLoginAt < c.purchasedAt
    );

    return NextResponse.json({
      action: "checkDates",
      totalWithBothDates: allWithBothDates.length,
      corrupted: corrupted.length,
      samples: corrupted.slice(0, 10).map((c) => ({
        email: c.email,
        purchasedAt: c.purchasedAt?.toISOString(),
        firstLoginAt: c.firstLoginAt?.toISOString(),
        daysOff:
          c.purchasedAt && c.firstLoginAt
            ? Math.round(
                (c.purchasedAt.getTime() - c.firstLoginAt.getTime()) /
                  (1000 * 60 * 60 * 24)
              )
            : 0,
      })),
    });
  }

  // If daysBack specified, show what would be cleaned up
  if (daysBack > 0) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysBack);

    const total = await prisma.customer.count();
    const toKeep = await prisma.customer.count({
      where: { purchasedAt: { gte: cutoffDate } },
    });

    return NextResponse.json({
      preview: true,
      daysBack,
      cutoffDate: cutoffDate.toISOString(),
      total,
      toKeep,
      toDelete: total - toKeep,
    });
  }

  const customerCount = await prisma.customer.count();
  const withBubbleUser = await prisma.customer.count({
    where: { bubbleUserId: { not: null } },
  });
  const withLogins = await prisma.customer.count({
    where: { totalLogins: { gt: 0 } },
  });
  const notChecked = await prisma.customer.count({ where: { totalLogins: 0 } });
  const checkedNoUser = await prisma.customer.count({
    where: { totalLogins: -1 },
  });

  const recentSyncLogs = await prisma.syncLog.findMany({
    orderBy: { startedAt: "desc" },
    take: 10,
  });

  const sampleWithLogins = await prisma.customer.findMany({
    where: { totalLogins: { gt: 0 } },
    take: 5,
    orderBy: { totalLogins: "desc" },
    select: {
      email: true,
      totalLogins: true,
      cratesCreated: true,
      bubbleUserId: true,
      currentStage: true,
    },
  });

  return NextResponse.json({
    customerCount,
    withBubbleUser,
    withLogins,
    notChecked,
    checkedNoUser,
    recentSyncLogs,
    sampleWithLogins,
  });
}

// POST with action parameter: "cleanup" (default) or "fixDates"
export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const providedSecret = authHeader?.replace("Bearer ", "");

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const action = body.action || "cleanup";

  if (action === "fixDates") {
    return fixDates(body);
  }

  // Default: cleanup old customers
  const daysBack = body.daysBack || 180;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysBack);

  try {
    const totalBefore = await prisma.customer.count();

    const deleted = await prisma.customer.deleteMany({
      where: {
        OR: [{ purchasedAt: { lt: cutoffDate } }, { purchasedAt: null }],
      },
    });

    const totalAfter = await prisma.customer.count();

    return NextResponse.json({
      success: true,
      action: "cleanup",
      daysBack,
      cutoffDate: cutoffDate.toISOString(),
      totalBefore,
      deleted: deleted.count,
      totalAfter,
    });
  } catch (error) {
    console.error("[Cleanup] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Cleanup failed" },
      { status: 500 }
    );
  }
}

// Fix corrupted dates (where firstLoginAt < purchasedAt - impossible)
async function fixDates(body: { dryRun?: boolean; limit?: number }) {
  const dryRun = body.dryRun !== false;
  const limit = body.limit || 50;

  try {
    const allWithBothDates = await prisma.customer.findMany({
      where: {
        firstLoginAt: { not: null },
        purchasedAt: { not: null },
      },
      select: {
        id: true,
        email: true,
        purchasedAt: true,
        firstLoginAt: true,
      },
      take: 1000,
    });

    const corrupted = allWithBothDates
      .filter(
        (c) => c.firstLoginAt && c.purchasedAt && c.firstLoginAt < c.purchasedAt
      )
      .slice(0, limit);

    const results: Array<{
      email: string;
      oldPurchasedAt: string;
      newPurchasedAt: string;
      firstLoginAt: string;
      fixed: boolean;
      source: string;
      wouldFix: boolean;
    }> = [];

    for (const customer of corrupted) {
      let newPurchasedAt: Date | null = null;
      let source = "none";

      // Try to get original from Kartra
      try {
        const kartraGrants = await bubbleService.getKartraGrantsByEmail(
          customer.email
        );
        if (kartraGrants.length > 0) {
          const oldestGrant = kartraGrants.reduce((oldest, current) => {
            const currentDate = new Date(current["Created Date"]);
            return currentDate < oldest ? currentDate : oldest;
          }, new Date(kartraGrants[0]["Created Date"]));

          // Only use Kartra date if it's BEFORE firstLoginAt
          if (customer.firstLoginAt && oldestGrant <= customer.firstLoginAt) {
            newPurchasedAt = oldestGrant;
            source = "kartra";
          }
        }
      } catch {
        // Ignore Kartra errors
      }

      // Fallback: if Kartra didn't help, use start of day of firstLoginAt
      if (!newPurchasedAt && customer.firstLoginAt) {
        newPurchasedAt = new Date(customer.firstLoginAt);
        newPurchasedAt.setHours(0, 0, 0, 0);
        source = "inferred_from_login";
      }

      // Only update if the new date is actually different and earlier
      const shouldFix =
        newPurchasedAt &&
        customer.purchasedAt &&
        newPurchasedAt < customer.purchasedAt;

      if (shouldFix && !dryRun) {
        await prisma.customer.update({
          where: { id: customer.id },
          data: { purchasedAt: newPurchasedAt },
        });
      }

      results.push({
        email: customer.email,
        oldPurchasedAt: customer.purchasedAt?.toISOString() || "",
        newPurchasedAt: newPurchasedAt?.toISOString() || "",
        firstLoginAt: customer.firstLoginAt?.toISOString() || "",
        fixed: !dryRun && !!shouldFix,
        source,
        wouldFix: !!shouldFix,
      });

      if (source === "kartra") {
        await new Promise((r) => setTimeout(r, 50));
      }
    }

    return NextResponse.json({
      action: "fixDates",
      dryRun,
      totalCorrupted: corrupted.length,
      processed: results.length,
      fixed: dryRun ? 0 : results.filter((r) => r.fixed).length,
      results: results.slice(0, 20),
    });
  } catch (error) {
    console.error("[Fix Dates] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Fix failed" },
      { status: 500 }
    );
  }
}