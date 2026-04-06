import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type"); // sale, rebill, refund, cancellation, failed_payment
  const product = url.searchParams.get("product");
  const dateFrom = url.searchParams.get("from");
  const dateTo = url.searchParams.get("to");
  const search = url.searchParams.get("search"); // email search
  const page = parseInt(url.searchParams.get("page") || "1");
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "50"), 200);

  // Build where clause
  const where: Record<string, unknown> = {};

  if (type) where.transactionType = type;
  if (product) where.product = { contains: product, mode: "insensitive" };
  if (search) where.email = { contains: search, mode: "insensitive" };

  if (dateFrom || dateTo) {
    where.occurredAt = {};
    if (dateFrom) (where.occurredAt as Record<string, unknown>).gte = new Date(dateFrom);
    if (dateTo) (where.occurredAt as Record<string, unknown>).lte = new Date(dateTo + "T23:59:59Z");
  }

  try {
    const [transactions, total, summary] = await Promise.all([
      prisma.transaction.findMany({
        where: where as any,
        orderBy: { occurredAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          email: true,
          transactionType: true,
          product: true,
          amount: true,
          revenue: true,
          processor: true,
          processorTransactionId: true,
          subscriptionId: true,
          paymentNumber: true,
          isTrial: true,
          isAutomaticCancellation: true,
          occurredAt: true,
          source: true,
        },
      }),
      prisma.transaction.count({ where: where as any }),
      // Summary aggregation for the filtered set
      prisma.transaction.aggregate({
        where: where as any,
        _sum: { amount: true, revenue: true },
        _count: true,
      }),
    ]);

    // Type breakdown for filtered set
    const typeBreakdown = await prisma.transaction.groupBy({
      by: ["transactionType"],
      where: where as any,
      _count: true,
      _sum: { amount: true },
    });

    return NextResponse.json({
      transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      summary: {
        totalTransactions: summary._count,
        totalAmount: summary._sum.amount || 0,
        totalRevenue: summary._sum.revenue || 0,
        byType: typeBreakdown.map((t) => ({
          type: t.transactionType,
          count: t._count,
          amount: t._sum.amount || 0,
        })),
      },
    });
  } catch (error) {
    console.error("[Transactions] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch transactions" },
      { status: 500 }
    );
  }
}
