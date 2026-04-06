import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { parseCSVLine } from "@/lib/kartra-csv";

/**
 * Import Kartra transactions CSV into the Transaction table.
 * Paul's recommendation: Transaction table as single source of truth.
 * Deduplicates by processorTransactionId to prevent double-counting.
 */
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
    const lines = csvContent.split("\n").filter((l) => l.trim());

    if (lines.length < 2) {
      return NextResponse.json({ error: "CSV is empty" }, { status: 400 });
    }

    const headers = parseCSVLine(lines[0]);

    // Map header names to indices
    const headerMap: Record<string, number> = {};
    headers.forEach((h, i) => {
      headerMap[h.trim()] = i;
    });

    // Parse date format: "12/4/25 12:27" → Date
    function parseDate(raw: string): Date {
      const match = raw.match(
        /(\d{1,2})\/(\d{1,2})\/(\d{2})\s+(\d{1,2}):(\d{2})/
      );
      if (!match) return new Date();
      const [, month, day, year, hour, minute] = match;
      return new Date(
        2000 + parseInt(year),
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute)
      );
    }

    // Map transaction type from Kartra CSV format
    function mapTransactionType(raw: string): string {
      const lower = raw.toLowerCase().trim();
      if (lower === "sale" || lower === "initial_sale") return "sale";
      if (lower === "rebill" || lower === "recurring") return "rebill";
      if (lower === "refund") return "refund";
      if (lower === "cancellation" || lower === "cancel") return "cancellation";
      if (lower === "failed" || lower === "failed_payment") return "failed_payment";
      return lower || "sale";
    }

    let created = 0;
    let skipped = 0; // Duplicates
    let errors: string[] = [];

    // Process in batches to avoid pool exhaustion
    const BATCH_SIZE = 50;
    for (let batchStart = 1; batchStart < lines.length; batchStart += BATCH_SIZE) {
      const batchEnd = Math.min(batchStart + BATCH_SIZE, lines.length);
      const batchData = [];

      for (let i = batchStart; i < batchEnd; i++) {
        const values = parseCSVLine(lines[i]);
        if (values.length < headers.length) continue;

        const get = (key: string) => values[headerMap[key]] || "";

        const email = get("Buyer_Email")?.toLowerCase().trim();
        if (!email) continue;

        const processorTxId = get("Processor_transaction_id")?.trim();
        const amount = parseFloat(get("Amount (USD)")) || 0;
        const revenue = parseFloat(get("Revenue (USD)")) || 0;
        const basePrice = parseFloat(get("Base_Price (USD)")) || 0;
        const couponDiscount = parseFloat(get("Coupon_discount (USD)")) || 0;

        batchData.push({
          email,
          transactionType: mapTransactionType(get("Transaction_Type")),
          product: get("Product") || null,
          amount,
          basePrice: basePrice || null,
          couponCode: get("Coupon_code") || null,
          couponDiscount: couponDiscount || null,
          revenue: revenue || null,
          processor: get("Processor") || null,
          processorTransactionId: processorTxId || `csv-${email}-${get("Date")}-${i}`,
          subscriptionId: get("subscription_id") || null,
          pricePoint: parseInt(get("Price_point")) || null,
          paymentNumber: parseInt(get("Subscription_payment_number")) || null,
          isTrial: get("Trial") === "Yes",
          isAutomaticCancellation: get("Automatic_Cancellation") === "Yes",
          occurredAt: parseDate(get("Date")),
          source: "kartra_csv",
          rawData: JSON.stringify(
            Object.fromEntries(headers.map((h, idx) => [h, values[idx]]))
          ),
        });
      }

      // Upsert each transaction — skip if processorTransactionId already exists
      for (const tx of batchData) {
        try {
          await prisma.transaction.upsert({
            where: { processorTransactionId: tx.processorTransactionId },
            create: tx,
            update: {}, // Don't update existing — Paul says no conflicts
          });
          created++;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Unknown";
          if (msg.includes("Unique constraint")) {
            skipped++;
          } else {
            errors.push(`Row ${tx.email}: ${msg}`);
          }
        }
      }
    }

    // Link transactions to customers where possible
    await prisma.$executeRaw`
      UPDATE "Transaction" t
      SET "customerId" = c.id
      FROM "Customer" c
      WHERE t.email = c.email AND t."customerId" IS NULL
    `;

    // Update churnType on customers based on transaction data
    // Automatic cancellation = involuntary churn (failed payment)
    await prisma.$executeRaw`
      UPDATE "Customer" c
      SET "churnType" = CASE
        WHEN EXISTS (
          SELECT 1 FROM "Transaction" t
          WHERE t.email = c.email
          AND t."transactionType" = 'cancellation'
          AND t."isAutomaticCancellation" = true
        ) THEN 'involuntary'
        WHEN c."canceledAt" IS NOT NULL THEN 'voluntary'
        ELSE NULL
      END
    `;

    return NextResponse.json({
      success: true,
      created,
      skipped,
      errors: errors.slice(0, 10),
      totalErrors: errors.length,
      totalRows: lines.length - 1,
    });
  } catch (error) {
    console.error("[Kartra Transaction Import] Error:", error);
    return NextResponse.json(
      { error: "Import failed", details: error instanceof Error ? error.message : "Unknown" },
      { status: 500 }
    );
  }
}
