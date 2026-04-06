import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bubbleService } from "@/lib/bubble";
import { calculateStage, calculateStuckDays } from "@/lib/journey";

const CRON_SECRET = process.env.CRON_SECRET || "";

// Full sync of recent customers (last N days) - purchases, logins, crates, cancels
export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const providedSecret = authHeader?.replace("Bearer ", "");

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const daysBack = body.daysBack || 30;
  const batchSize = body.batchSize || 50;

  const startTime = Date.now();
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - daysBack);

  const syncLog = await prisma.syncLog.create({
    data: {
      source: "recent",
      jobType: "sync",
      status: "running",
      message: `Full sync of last ${daysBack} days`,
    },
  });

  try {
    // Get recent grants from Bubble
    const { events: grants } = await bubbleService.getAllKartraGrants(
      batchSize,
      0,
      sinceDate
    );

    // Get recent revokes for cancellation tracking
    const { events: revokes } = await bubbleService.getAllKartraRevokes(
      batchSize,
      0,
      sinceDate
    );

    // Build email -> latest grant/revoke map
    const customerMap = new Map<
      string,
      {
        email: string;
        planType: string;
        purchasedAt: Date;
        canceledAt: Date | null;
      }
    >();

    // Process grants
    for (const grant of grants) {
      const email = grant.Email?.toLowerCase();
      if (!email) continue;

      const purchasedAt = new Date(grant["Created Date"]);
      const existing = customerMap.get(email);

      // Keep OLDEST purchase date (original purchase)
      if (!existing || purchasedAt < existing.purchasedAt) {
        customerMap.set(email, {
          email,
          planType: grant["Access Level"] || "Standard",
          purchasedAt,
          canceledAt: null,
        });
      }
    }

    // Process revokes - mark as canceled if revoke is after grant
    for (const revoke of revokes) {
      const email = revoke.Email?.toLowerCase();
      if (!email) continue;

      const canceledAt = new Date(revoke["Created Date"]);
      const existing = customerMap.get(email);

      if (existing && canceledAt > existing.purchasedAt) {
        existing.canceledAt = canceledAt;
      }
    }

    let created = 0;
    let updated = 0;
    let withLogins = 0;

    // Process each customer
    for (const [email, data] of customerMap) {
      // Get login/crate data from Bubble
      const bubbleData = await bubbleService.syncUserData(email);

      const customerData = {
        email,
        planType: data.planType,
        purchasedAt: data.purchasedAt,
        canceledAt: data.canceledAt,
        bubbleUserId: bubbleData.bubbleUserId,
        firstLoginAt: bubbleData.firstLogin,
        lastLoginAt: bubbleData.lastLogin,
        totalLogins: bubbleData.totalLogins,
        cratesCreated: bubbleData.cratesCreated,
        tracksAdded: bubbleData.tracksAdded,
        firstActivityAt:
          bubbleData.cratesCreated > 0 ? bubbleData.firstLogin : null,
        source: "recent_sync",
      };

      // Calculate stage
      const stage = calculateStage(customerData);
      const stuckDays = calculateStuckDays(stage, customerData);

      // Upsert customer
      const existing = await prisma.customer.findUnique({ where: { email } });

      if (existing) {
        await prisma.customer.update({
          where: { email },
          data: {
            ...customerData,
            currentStage: stage,
            stuckSinceDays: stuckDays,
          },
        });
        updated++;
      } else {
        await prisma.customer.create({
          data: {
            ...customerData,
            currentStage: stage,
            stuckSinceDays: stuckDays,
          },
        });
        created++;
      }

      if (bubbleData.totalLogins > 0) withLogins++;

      // Small delay
      await new Promise((r) => setTimeout(r, 20));
    }

    const duration = Date.now() - startTime;

    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: "success",
        message: `Synced ${customerMap.size} customers (${daysBack}d)`,
        recordsProcessed: customerMap.size,
        recordsCreated: created,
        recordsUpdated: updated,
        durationMs: duration,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      daysBack,
      processed: customerMap.size,
      created,
      updated,
      withLogins,
      duration: `${duration}ms`,
    });
  } catch (error) {
    console.error("[Recent Sync] Error:", error);

    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: "failed",
        message: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      },
    });

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Sync failed" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const providedSecret = authHeader?.replace("Bearer ", "");

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const daysBack = parseInt(searchParams.get("daysBack") || "30", 10);

  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - daysBack);

  // Preview what would be synced
  const { events: grants, remaining: grantsRemaining } =
    await bubbleService.getAllKartraGrants(1, 0, sinceDate);
  const { events: revokes, remaining: revokesRemaining } =
    await bubbleService.getAllKartraRevokes(1, 0, sinceDate);

  return NextResponse.json({
    preview: true,
    daysBack,
    sinceDate: sinceDate.toISOString(),
    grants: grants.length + grantsRemaining,
    revokes: revokes.length + revokesRemaining,
  });
}
