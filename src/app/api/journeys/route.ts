import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const page = parseInt(searchParams.get("page") || "1", 10);
  const limit = parseInt(searchParams.get("limit") || "50", 10);
  const stage = searchParams.get("stage");
  const search = searchParams.get("search");
  const daysBack = parseInt(searchParams.get("daysBack") || "30", 10);
  const sortBy = searchParams.get("sortBy") || "purchasedAt";
  const sortOrder = searchParams.get("sortOrder") || "desc";
  const customerType = searchParams.get("customerType"); // new, returning, all

  try {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - daysBack);

    // Build base date filter based on customer type
    let dateFilter: Record<string, unknown>;

    if (customerType === "new") {
      // New customers: first purchase in date range AND purchaseCount = 1
      dateFilter = {
        purchasedAt: { gte: startDate },
        purchaseCount: 1,
      };
    } else if (customerType === "returning") {
      // Returning customers: re-purchased in date range AND purchaseCount > 1
      dateFilter = {
        lastPurchasedAt: { gte: startDate },
        purchaseCount: { gt: 1 },
      };
    } else {
      // All: purchased OR re-purchased in date range
      dateFilter = {
        OR: [
          { purchasedAt: { gte: startDate } },
          { lastPurchasedAt: { gte: startDate } },
        ],
      };
    }

    const where: Record<string, unknown> = { ...dateFilter };

    if (stage && stage !== "all") {
      if (stage === "at_risk") {
        where.currentStage = { in: ["purchased", "logged_in"] };
        where.stuckSinceDays = { gte: 3 };
      } else {
        where.currentStage = stage;
      }
    }

    if (search) {
      where.AND = [
        dateFilter,
        {
          OR: [
            { email: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } },
            { company: { contains: search, mode: "insensitive" } },
          ],
        },
      ];
      // Remove the top-level OR since we're using AND now
      delete where.OR;
      delete where.purchasedAt;
      delete where.lastPurchasedAt;
      delete where.purchaseCount;
    }

    const [customers, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          email: true,
          name: true,
          company: true,
          planType: true,
          currentStage: true,
          stuckSinceDays: true,
          purchasedAt: true,
          lastPurchasedAt: true,
          purchaseCount: true,
          firstLoginAt: true,
          lastLoginAt: true,
          appDownloadedAt: true,
          totalLogins: true,
          cratesCreated: true,
          desktopFetches: true,
          desktopRecentFetches: true,
          desktopLastUsedAt: true,
          _count: {
            select: {
              tickets: true,
              errors: true,
            },
          },
        },
      }),
      prisma.customer.count({ where }),
    ]);

    return NextResponse.json({
      customers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("[Journeys] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch journeys" },
      { status: 500 },
    );
  }
}
