import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { parseKartraCSV, getImportSummary } from "@/lib/kartra-csv";
import { calculateStage, calculateStuckDays } from "@/lib/journey";

export async function POST(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const csvContent = await file.text();
    const customers = parseKartraCSV(csvContent);
    const summary = getImportSummary(customers);

    // Create sync log
    const syncLog = await prisma.syncLog.create({
      data: {
        source: "kartra_csv",
        status: "running",
        message: `Importing ${customers.length} customers from CSV`,
      },
    });

    let created = 0;
    let updated = 0;
    const errors: string[] = [];

    for (const customer of customers) {
      try {
        const existing = await prisma.customer.findUnique({
          where: { email: customer.email },
        });

        const customerData = {
          kartraLeadId: customer.kartraLeadId,
          name: customer.name,
          company: customer.company,
          country: customer.country,
          state: customer.state,
          city: customer.city,
          planType: customer.planType,
          pricePoint: customer.pricePoint,
          amountPaid: customer.amountPaid,
          purchasedAt: customer.purchasedAt,
          processor: customer.processor,
        };

        if (existing) {
          // Update if this purchase is older (original) or has more data
          await prisma.customer.update({
            where: { email: customer.email },
            data: {
              ...customerData,
              // Keep the OLDEST purchase date (original purchase)
              purchasedAt:
                customer.purchasedAt < (existing.purchasedAt || new Date())
                  ? customer.purchasedAt
                  : existing.purchasedAt,
            },
          });
          updated++;
        } else {
          // Calculate initial stage
          const tempCustomer = {
            purchasedAt: customer.purchasedAt,
            firstLoginAt: null,
            firstActivityAt: null,
            canceledAt: null,
          };
          const stage = calculateStage(tempCustomer);
          const stuckDays = calculateStuckDays(stage, tempCustomer);

          const newCustomer = await prisma.customer.create({
            data: {
              email: customer.email,
              ...customerData,
              currentStage: stage,
              stuckSinceDays: stuckDays,
            },
          });

          // Create purchase event
          await prisma.customerEvent.create({
            data: {
              customerId: newCustomer.id,
              eventType: "purchase",
              source: "kartra",
              occurredAt: customer.purchasedAt,
              eventData: JSON.stringify({
                planType: customer.planType,
                amount: customer.amountPaid,
                processor: customer.processor,
              }),
            },
          });

          // Store raw import data
          await prisma.importRecord.create({
            data: {
              customerId: newCustomer.id,
              source: "kartra_csv",
              rawData: JSON.stringify(customer.rawData),
            },
          });

          created++;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        errors.push(`${customer.email}: ${message}`);
      }
    }

    // Update sync log
    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: errors.length > 0 ? "completed_with_errors" : "success",
        message:
          errors.length > 0
            ? `Completed with ${errors.length} errors`
            : "Import successful",
        recordsProcessed: customers.length,
        recordsCreated: created,
        recordsUpdated: updated,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      summary,
      created,
      updated,
      errors: errors.slice(0, 10), // Return first 10 errors
      totalErrors: errors.length,
    });
  } catch (error) {
    console.error("[Import] Error:", error);
    return NextResponse.json(
      { error: "Failed to import CSV" },
      { status: 500 }
    );
  }
}
