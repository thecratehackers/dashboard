import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { freshdeskService, getStatusLabel, getPriorityLabel } from "@/lib/freshdesk";

const SYNC_LOOKBACK_HOURS = 25; // Sync tickets updated in the last 25 hours (slightly more than 1 hour to ensure overlap)

export async function GET() {
  const startTime = Date.now();

  try {
    console.log("════════════════════════════════════════════════════════════");
    console.log("🎫 FRESHDESK TICKET SYNC STARTED");
    console.log("════════════════════════════════════════════════════════════");

    // Calculate the lookback window
    const updatedSince = new Date();
    updatedSince.setHours(updatedSince.getHours() - SYNC_LOOKBACK_HOURS);

    let totalProcessed = 0;
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let page = 1;
    let hasMore = true;

    // Fetch all tickets in the lookback window
    while (hasMore) {
      const { tickets, hasMore: more } = await freshdeskService.getAllTickets(
        page,
        100,
        updatedSince
      );

      if (tickets.length === 0) break;

      console.log(`\n📄 Processing page ${page} (${tickets.length} tickets)...`);

      for (const ticket of tickets) {
        totalProcessed++;

        // Get customer email from requester
        const email = ticket.requester?.email?.toLowerCase();

        if (!email) {
          console.log(`   ⏭️  Ticket #${ticket.id}: No requester email, skipping`);
          totalSkipped++;
          continue;
        }

        // Find customer in our database
        const customer = await prisma.customer.findUnique({
          where: { email },
          select: { id: true },
        });

        if (!customer) {
          // Customer not in our system, skip
          totalSkipped++;
          continue;
        }

        // Check if ticket already exists
        const existingTicket = await prisma.supportTicket.findFirst({
          where: {
            customerId: customer.id,
            externalId: ticket.id.toString(),
          },
        });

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

        if (existingTicket) {
          // Update existing ticket
          await prisma.supportTicket.update({
            where: { id: existingTicket.id },
            data: ticketData,
          });
          totalUpdated++;
        } else {
          // Create new ticket
          await prisma.supportTicket.create({
            data: ticketData,
          });
          totalCreated++;
          console.log(`   ✅ Created ticket #${ticket.id} for ${email}`);
        }
      }

      hasMore = more;
      page++;

      // Small delay between pages to be nice to Freshdesk API
      if (hasMore) {
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    const durationMs = Date.now() - startTime;

    // Log the sync
    await prisma.syncLog.create({
      data: {
        source: "freshdesk",
        jobType: "ticket_sync",
        status: "completed",
        message: `Synced ${totalCreated + totalUpdated} tickets (${totalCreated} new, ${totalUpdated} updated)`,
        recordsProcessed: totalProcessed,
        recordsCreated: totalCreated,
        recordsUpdated: totalUpdated,
        durationMs,
        completedAt: new Date(),
      },
    });

    console.log("\n════════════════════════════════════════════════════════════");
    console.log("✅ FRESHDESK SYNC COMPLETE");
    console.log("════════════════════════════════════════════════════════════");
    console.log(`   Processed: ${totalProcessed}`);
    console.log(`   Created:   ${totalCreated}`);
    console.log(`   Updated:   ${totalUpdated}`);
    console.log(`   Skipped:   ${totalSkipped} (not our customers)`);
    console.log(`   Duration:  ${(durationMs / 1000).toFixed(1)}s`);

    return NextResponse.json({
      success: true,
      processed: totalProcessed,
      created: totalCreated,
      updated: totalUpdated,
      skipped: totalSkipped,
      durationMs,
    });
  } catch (error) {
    console.error("❌ Freshdesk sync error:", error);

    // Log the failure
    await prisma.syncLog.create({
      data: {
        source: "freshdesk",
        jobType: "ticket_sync",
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
        error: "Freshdesk sync failed",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
