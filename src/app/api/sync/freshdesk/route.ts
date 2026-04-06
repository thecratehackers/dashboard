import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { freshdeskService, getStatusLabel, getPriorityLabel } from "@/lib/freshdesk";

// Full sync - fetches ALL tickets (for initial import)
export async function POST() {
  const startTime = Date.now();

  try {
    console.log("════════════════════════════════════════════════════════════");
    console.log("🎫 FRESHDESK FULL SYNC STARTED");
    console.log("════════════════════════════════════════════════════════════");

    let totalProcessed = 0;
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let page = 1;
    let hasMore = true;

    // Fetch ALL tickets (no date filter)
    while (hasMore) {
      const { tickets, hasMore: more } = await freshdeskService.getAllTickets(
        page,
        100
      );

      if (tickets.length === 0) break;

      console.log(`\n📄 Processing page ${page} (${tickets.length} tickets)...`);

      for (const ticket of tickets) {
        totalProcessed++;

        // Get customer email from requester
        const email = ticket.requester?.email?.toLowerCase();

        if (!email) {
          totalSkipped++;
          continue;
        }

        // Find customer in our database
        const customer = await prisma.customer.findUnique({
          where: { email },
          select: { id: true },
        });

        if (!customer) {
          totalSkipped++;
          continue;
        }

        const ticketData = {
          customerId: customer.id,
          externalId: ticket.id.toString(),
          subject: ticket.subject || null,
          status: getStatusLabel(ticket.status),
          priority: getPriorityLabel(ticket.priority),
          category: ticket.type || null,
          createdAt: new Date(ticket.created_at),
          resolvedAt: ticket.stats?.resolved_at
            ? new Date(ticket.stats.resolved_at)
            : ticket.stats?.closed_at
            ? new Date(ticket.stats.closed_at)
            : null,
        };

        try {
          // Upsert - create if not exists, update if exists
          await prisma.supportTicket.upsert({
            where: {
              customerId_externalId: {
                customerId: customer.id,
                externalId: ticket.id.toString(),
              },
            },
            create: ticketData,
            update: ticketData,
          });
          totalCreated++;
        } catch (e) {
          // If upsert fails, try update
          const existing = await prisma.supportTicket.findFirst({
            where: {
              customerId: customer.id,
              externalId: ticket.id.toString(),
            },
          });

          if (existing) {
            await prisma.supportTicket.update({
              where: { id: existing.id },
              data: ticketData,
            });
            totalUpdated++;
          }
        }

        // Log progress every 100 tickets
        if (totalProcessed % 100 === 0) {
          console.log(`   Progress: ${totalProcessed} processed, ${totalCreated} synced`);
        }
      }

      hasMore = more;
      page++;

      // Small delay between pages
      if (hasMore) {
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    const durationMs = Date.now() - startTime;

    // Log the sync
    await prisma.syncLog.create({
      data: {
        source: "freshdesk",
        jobType: "full_sync",
        status: "completed",
        message: `Full sync: ${totalCreated} tickets synced`,
        recordsProcessed: totalProcessed,
        recordsCreated: totalCreated,
        recordsUpdated: totalUpdated,
        durationMs,
        completedAt: new Date(),
      },
    });

    console.log("\n════════════════════════════════════════════════════════════");
    console.log("✅ FRESHDESK FULL SYNC COMPLETE");
    console.log("════════════════════════════════════════════════════════════");
    console.log(`   Processed: ${totalProcessed}`);
    console.log(`   Synced:    ${totalCreated}`);
    console.log(`   Skipped:   ${totalSkipped} (not our customers)`);
    console.log(`   Duration:  ${(durationMs / 1000).toFixed(1)}s`);

    return NextResponse.json({
      success: true,
      processed: totalProcessed,
      synced: totalCreated,
      skipped: totalSkipped,
      durationMs,
    });
  } catch (error) {
    console.error("❌ Freshdesk full sync error:", error);

    await prisma.syncLog.create({
      data: {
        source: "freshdesk",
        jobType: "full_sync",
        status: "failed",
        message: error instanceof Error ? error.message : "Unknown error",
        errorDetails:
          error instanceof Error ? error.stack : JSON.stringify(error),
        durationMs: Date.now() - startTime,
        completedAt: new Date(),
      },
    });

    return NextResponse.json(
      {
        error: "Freshdesk full sync failed",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

// GET shows sync stats
export async function GET() {
  const [ticketCount, lastSync, customerWithTickets] = await Promise.all([
    prisma.supportTicket.count(),
    prisma.syncLog.findFirst({
      where: { source: "freshdesk" },
      orderBy: { startedAt: "desc" },
    }),
    prisma.customer.count({
      where: { tickets: { some: {} } },
    }),
  ]);

  return NextResponse.json({
    totalTickets: ticketCount,
    customersWithTickets: customerWithTickets,
    lastSync: lastSync
      ? {
          status: lastSync.status,
          recordsProcessed: lastSync.recordsProcessed,
          recordsCreated: lastSync.recordsCreated,
          startedAt: lastSync.startedAt,
          completedAt: lastSync.completedAt,
        }
      : null,
  });
}
