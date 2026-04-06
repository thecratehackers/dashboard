import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { STAGE_ORDER, STAGE_LABELS, type JourneyStage } from "@/lib/journey";

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const daysBack = parseInt(searchParams.get("daysBack") || "30", 10);
  const customerType = searchParams.get("customerType") || "all";

  try {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - daysBack);

    // Get all customers with recent activity (purchased OR re-purchased in date range)
    const customers = await prisma.customer.findMany({
      where: {
        OR: [
          { purchasedAt: { gte: startDate } },
          { lastPurchasedAt: { gte: startDate } },
        ],
      },
      select: {
        purchasedAt: true,
        lastPurchasedAt: true,
        purchaseCount: true,
        firstLoginAt: true,
        firstActivityAt: true,
        canceledAt: true,
        currentStage: true,
        stuckSinceDays: true,
      },
    });

    // All customers who purchased or re-purchased in date range
    const allPurchasesInRange = customers.filter(
      (c) =>
        (c.lastPurchasedAt && c.lastPurchasedAt >= startDate) ||
        (c.purchasedAt && c.purchasedAt >= startDate),
    );

    // First-time purchasers only (purchased in range AND purchaseCount = 1)
    const newCustomers = customers.filter(
      (c) =>
        c.purchasedAt && c.purchasedAt >= startDate && c.purchaseCount === 1,
    );

    // Returning customers (re-purchased in range AND purchaseCount > 1)
    const returningCustomers = customers.filter(
      (c) =>
        c.lastPurchasedAt &&
        c.lastPurchasedAt >= startDate &&
        c.purchaseCount > 1,
    );

    let cohortCustomers = allPurchasesInRange;

    if (customerType === "new") {
      cohortCustomers = newCustomers;
    } else if (customerType === "returning") {
      cohortCustomers = returningCustomers;
    }

    const total = cohortCustomers.length;
    const totalNew = newCustomers.length;
    const totalReturning = returningCustomers.length;

    // Count customers who have reached each milestone
    const milestoneCounts: Record<string, number> = {
      purchased: total,
      logged_in: cohortCustomers.filter((c) => c.firstLoginAt).length,
      engaged: cohortCustomers.filter((c) => c.firstActivityAt).length,
    };

    const atRiskStages: JourneyStage[] = ["purchased", "logged_in"];
    const atRiskCount = cohortCustomers.filter(
      (c) =>
        atRiskStages.includes(c.currentStage as JourneyStage) &&
        c.stuckSinceDays >= 3,
    ).length;
    const churnedCount = cohortCustomers.filter(
      (c) => c.canceledAt && c.canceledAt >= startDate,
    ).length;

    milestoneCounts.at_risk = atRiskCount;
    milestoneCounts.churned = churnedCount;

    const funnelLabels: Record<string, string> = {
      ...STAGE_LABELS,
      at_risk: "At risk",
    };

    const primaryStages: JourneyStage[] = ["purchased", "logged_in", "engaged"];
    const funnelStages = [...primaryStages, "at_risk", "churned"];

    const funnel = funnelStages.map((stage, index) => {
      const count = milestoneCounts[stage] || 0;
      const isPrimaryStage = primaryStages.includes(stage as JourneyStage);
      const prevStage =
        isPrimaryStage && index > 0 ? funnelStages[index - 1] : null;
      const prevCount = prevStage ? milestoneCounts[prevStage] || total : total;
      const dropoff =
        prevStage && prevCount > 0
          ? Math.round(((prevCount - count) / prevCount) * 100)
          : 0;

      return {
        stage,
        label: funnelLabels[stage] || stage,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
        dropoff,
      };
    });

    // Count customers currently stuck at each stage
    const stuckCounts: Record<string, number> = {};
    for (const stage of STAGE_ORDER) {
      stuckCounts[stage] = cohortCustomers.filter(
        (c) => c.currentStage === stage,
      ).length;
    }

    return NextResponse.json({
      funnel,
      stuckCounts,
      summary: {
        total,
        totalNew,
        totalReturning,
        atRisk: atRiskCount,
        churned: churnedCount,
        churnedFromNew: churnedCount,
        conversionRate:
          total > 0 ? Math.round((milestoneCounts.engaged / total) * 100) : 0,
      },
      dateRange: {
        start: startDate.toISOString(),
        end: new Date().toISOString(),
        daysBack,
      },
    });
  } catch (error) {
    console.error("[Funnel Stats] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch funnel stats" },
      { status: 500 },
    );
  }
}
