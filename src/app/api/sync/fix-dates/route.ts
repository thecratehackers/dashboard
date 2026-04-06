import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { bubbleService } from '@/lib/bubble';

const CRON_SECRET = process.env.CRON_SECRET || '';

// Fix customers where purchasedAt is AFTER firstLoginAt (impossible - login can't be before purchase)
// This corrects corrupted data from the previous sync bug
export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const dryRun = body.dryRun !== false; // Default to dry run
  const limit = body.limit || 100;

  try {
    // Find customers where firstLoginAt is BEFORE purchasedAt (impossible scenario)
    // Use raw query to filter at database level for efficiency
    const needsFix = await prisma.$queryRaw<Array<{
      id: string;
      email: string;
      purchasedAt: Date;
      firstLoginAt: Date;
      bubbleUserId: string | null;
    }>>`
      SELECT id, email, "purchasedAt", "firstLoginAt", "bubbleUserId"
      FROM "Customer"
      WHERE "firstLoginAt" IS NOT NULL
        AND "purchasedAt" IS NOT NULL
        AND "firstLoginAt" < "purchasedAt"
      ORDER BY "purchasedAt" DESC
      LIMIT ${limit}
    `;

    const results: Array<{
      email: string;
      oldPurchasedAt: Date | null;
      newPurchasedAt: Date | null;
      firstLoginAt: Date | null;
      fixed: boolean;
      source: string;
    }> = [];

    for (const customer of needsFix) {
      let newPurchasedAt: Date | null = null;
      let source = 'none';

      // Option 1: Try to get real purchase date from Bubble/Kartra
      if (customer.email) {
        try {
          const kartraGrants = await bubbleService.getKartraGrantsByEmail(customer.email);
          if (kartraGrants.length > 0) {
            // Get the OLDEST grant date
            const oldestGrant = kartraGrants.reduce((oldest, current) => {
              const currentDate = new Date(current['Created Date']);
              return currentDate < oldest ? currentDate : oldest;
            }, new Date(kartraGrants[0]['Created Date']));
            
            // Only use Kartra date if it's before the first login
            if (customer.firstLoginAt && oldestGrant <= customer.firstLoginAt) {
              newPurchasedAt = oldestGrant;
              source = 'kartra';
            }
          }
        } catch (e) {
          console.error(`[Fix Dates] Error getting Kartra data for ${customer.email}:`, e);
        }
      }

      // Option 2: If Kartra date didn't help, use a date before firstLoginAt
      if (!newPurchasedAt && customer.firstLoginAt) {
        // Set purchase to start of the day they first logged in
        newPurchasedAt = new Date(customer.firstLoginAt);
        newPurchasedAt.setHours(0, 0, 0, 0);
        source = 'inferred_from_login';
      }

      if (newPurchasedAt && !dryRun) {
        await prisma.customer.update({
          where: { id: customer.id },
          data: { purchasedAt: newPurchasedAt },
        });
      }

      results.push({
        email: customer.email,
        oldPurchasedAt: customer.purchasedAt,
        newPurchasedAt,
        firstLoginAt: customer.firstLoginAt,
        fixed: !dryRun && newPurchasedAt !== null,
        source,
      });

      // Rate limit Bubble API calls
      if (source === 'kartra') {
        await new Promise(r => setTimeout(r, 100));
      }
    }

    return NextResponse.json({
      dryRun,
      totalCorrupted: needsFix.length,
      checked: results.length,
      wouldFix: results.filter(r => r.newPurchasedAt !== null).length,
      fixed: dryRun ? 0 : results.filter(r => r.fixed).length,
      results: results.slice(0, 20), // Show first 20 results
    });
  } catch (error) {
    console.error('[Fix Dates] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Fix failed' },
      { status: 500 }
    );
  }
}

// GET to preview corrupted customers
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Count customers where firstLoginAt < purchasedAt
  const allWithBothDates = await prisma.customer.findMany({
    where: {
      firstLoginAt: { not: null },
      purchasedAt: { not: null },
    },
    select: {
      email: true,
      purchasedAt: true,
      firstLoginAt: true,
    },
  });

  const corrupted = allWithBothDates.filter(c => 
    c.firstLoginAt && c.purchasedAt && c.firstLoginAt < c.purchasedAt
  );

  return NextResponse.json({
    totalWithBothDates: allWithBothDates.length,
    corrupted: corrupted.length,
    samples: corrupted.slice(0, 10).map(c => ({
      email: c.email,
      purchasedAt: c.purchasedAt,
      firstLoginAt: c.firstLoginAt,
      daysOff: c.purchasedAt && c.firstLoginAt 
        ? Math.round((c.purchasedAt.getTime() - c.firstLoginAt.getTime()) / (1000 * 60 * 60 * 24))
        : 0,
    })),
  });
}



