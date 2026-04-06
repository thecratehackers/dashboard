import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bubbleService } from "@/lib/bubble";
import { calculateStage, calculateStuckDays } from "@/lib/journey";

const CRON_SECRET = process.env.CRON_SECRET || "";

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const providedSecret = authHeader?.replace("Bearer ", "");

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const daysBack = body.daysBack || 30;
  const full = body.full || false; // If true, also sync login/crate data

  if (full) {
    return runFullSync(daysBack);
  }

  return runKartraSync(body.cursor || 0, daysBack);
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const providedSecret = authHeader?.replace("Bearer ", "");

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const daysBack = parseInt(searchParams.get("daysBack") || "30", 10);

  return runKartraSync(0, daysBack);
}

// Full sync: get customers + their login/crate data
async function runFullSync(daysBack: number) {
  const startTime = Date.now();
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - daysBack);

  const syncLog = await prisma.syncLog.create({
    data: {
      source: "kartra",
      jobType: "sync",
      status: "running",
      message: `Full sync last ${daysBack} days`,
    },
  });

  try {
    // Get grants (purchases)
    const { events: grants, remaining: grantsRemaining } =
      await bubbleService.getAllKartraGrants(100, 0, sinceDate);

    // Get revokes (cancellations)
    const { events: revokes } = await bubbleService.getAllKartraRevokes(
      100,
      0,
      sinceDate
    );

    // Build customer map
    const customerMap = new Map<
      string,
      {
        planType: string;
        purchasedAt: Date;
        canceledAt: Date | null;
      }
    >();

    for (const grant of grants) {
      const email = grant.Email?.toLowerCase();
      if (!email) continue;
      const purchasedAt = new Date(grant["Created Date"]);
      const existing = customerMap.get(email);
      // Keep the OLDEST purchase date (original purchase)
      if (!existing || purchasedAt < existing.purchasedAt) {
        customerMap.set(email, {
          planType: grant["Access Level"] || "Standard",
          purchasedAt,
          canceledAt: null,
        });
      }
    }

    // Mark cancellations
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

    for (const [email, kartraData] of customerMap) {
      // Get login/crate data from Bubble
      const bubbleData = await bubbleService.syncUserData(email);

      const customerData = {
        planType: kartraData.planType,
        purchasedAt: kartraData.purchasedAt,
        canceledAt: kartraData.canceledAt,
        bubbleUserId: bubbleData.bubbleUserId,
        firstLoginAt: bubbleData.firstLogin,
        lastLoginAt: bubbleData.lastLogin,
        totalLogins: bubbleData.totalLogins,
        cratesCreated: bubbleData.cratesCreated,
        tracksAdded: bubbleData.tracksAdded,
        firstActivityAt:
          bubbleData.cratesCreated > 0 ? bubbleData.firstLogin : null,
        source: "kartra_full",
      };

      const stage = calculateStage(customerData);
      const stuckDays = calculateStuckDays(stage, customerData);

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
            email,
            ...customerData,
            currentStage: stage,
            stuckSinceDays: stuckDays,
          },
        });
        created++;
      }

      if (bubbleData.totalLogins > 0) withLogins++;
      await new Promise((r) => setTimeout(r, 20));
    }

    const duration = Date.now() - startTime;

    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: "success",
        message: `Full: ${created} new, ${updated} updated, ${withLogins} with logins`,
        recordsProcessed: customerMap.size,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsRemaining: grantsRemaining,
        durationMs: duration,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      mode: "full",
      daysBack,
      processed: customerMap.size,
      created,
      updated,
      withLogins,
      grantsRemaining,
      duration: `${duration}ms`,
    });
  } catch (error) {
    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: "failed",
        message: error instanceof Error ? error.message : "Unknown",
        completedAt: new Date(),
      },
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Sync failed" },
      { status: 500 }
    );
  }
}

// Quick sync: just Kartra data
async function runKartraSync(startCursor: number, daysBack: number) {
  const startTime = Date.now();
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - daysBack);

  try {
    const BATCH_SIZE = 100;
    const { events, remaining } = await bubbleService.getAllKartraGrants(
      BATCH_SIZE,
      startCursor,
      sinceDate
    );

    if (events.length === 0) {
      return NextResponse.json({
        success: true,
        mode: "quick",
        processed: 0,
        created: 0,
        updated: 0,
        cursor: startCursor,
        remaining: 0,
        complete: true,
        daysBack,
      });
    }

    const emailMap = new Map<string, { planType: string; purchasedAt: Date }>();
    for (const event of events) {
      const email = event.Email?.toLowerCase();
      if (!email) continue;
      const purchasedAt = new Date(event["Created Date"]);
      const existing = emailMap.get(email);
      // Keep OLDEST purchase date (original purchase)
      if (!existing || purchasedAt < existing.purchasedAt) {
        emailMap.set(email, {
          planType: event["Access Level"] || "Standard",
          purchasedAt,
        });
      }
    }

    const emails = Array.from(emailMap.keys());
    const existingCustomers = await prisma.customer.findMany({
      where: { email: { in: emails } },
      select: { email: true, purchasedAt: true },
    });
    const existingMap = new Map(existingCustomers.map((c) => [c.email, c]));

    let created = 0;
    let updated = 0;

    for (const [email, data] of emailMap) {
      const existing = existingMap.get(email);
      if (existing) {
        // Only update if new date is OLDER than existing (keep original purchase)
        if (!existing.purchasedAt || data.purchasedAt < existing.purchasedAt) {
          await prisma.customer.update({
            where: { email },
            data: {
              planType: data.planType,
              purchasedAt: data.purchasedAt,
              source: "kartra",
            },
          });
        }
        updated++;
      } else {
        await prisma.customer.create({
          data: {
            email,
            planType: data.planType,
            purchasedAt: data.purchasedAt,
            currentStage: "purchased",
            source: "kartra",
          },
        });
        created++;
      }
    }

    await prisma.syncLog.create({
      data: {
        source: "kartra",
        jobType: "sync",
        status: remaining === 0 ? "success" : "partial",
        message: `Quick: ${created} new, ${updated} updated`,
        recordsProcessed: emailMap.size,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsRemaining: remaining,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      mode: "quick",
      processed: emailMap.size,
      created,
      updated,
      cursor: startCursor + BATCH_SIZE,
      remaining,
      complete: remaining === 0,
      daysBack,
      duration: `${Date.now() - startTime}ms`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Sync failed" },
      { status: 500 }
    );
  }
}
