import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';
const BUBBLE_DATA_API = 'https://app.cratehackers.com/api/1.1/obj';

interface BubbleLog {
  _id: string;
  'Created Date': string;
}

interface BubbleDataResponse {
  response: {
    results: BubbleLog[];
    count: number;
    remaining: number;
  };
}

async function getDesktopUsage(bubbleUserId: string): Promise<{
  totalFetches: number;
  recentFetches: number;
  lastUsedAt: Date | null;
}> {
  const headers = {
    Authorization: `Bearer ${BUBBLE_API_KEY}`,
    'Content-Type': 'application/json',
  };

  const constraints = JSON.stringify([
    { key: 'user', constraint_type: 'equals', value: bubbleUserId },
  ]);

  // Get total count and most recent
  const recentRes = await fetch(
    `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(constraints)}&limit=1&sort_field=Created%20Date&descending=true`,
    { headers }
  );

  if (!recentRes.ok) {
    return { totalFetches: 0, recentFetches: 0, lastUsedAt: null };
  }

  const recentData: BubbleDataResponse = await recentRes.json();
  const totalFetches = (recentData.response?.count || 0) + (recentData.response?.remaining || 0);

  if (totalFetches === 0) {
    return { totalFetches: 0, recentFetches: 0, lastUsedAt: null };
  }

  const lastUsedAt = recentData.response?.results?.[0]?.['Created Date']
    ? new Date(recentData.response.results[0]['Created Date'])
    : null;

  // Get last 7 days count
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const recentConstraints = JSON.stringify([
    { key: 'user', constraint_type: 'equals', value: bubbleUserId },
    { key: 'Created Date', constraint_type: 'greater than', value: sevenDaysAgo.toISOString() },
  ]);

  const last7Res = await fetch(
    `${BUBBLE_DATA_API}/Log?constraints=${encodeURIComponent(recentConstraints)}&limit=1`,
    { headers }
  );

  let recentFetches = 0;
  if (last7Res.ok) {
    const last7Data: BubbleDataResponse = await last7Res.json();
    recentFetches = (last7Data.response?.count || 0) + (last7Data.response?.remaining || 0);
  }

  return { totalFetches, recentFetches, lastUsedAt };
}

async function backfillDesktopUsage(limit?: number) {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('🖥️  DESKTOP APP USAGE BACKFILL');
  console.log('═══════════════════════════════════════════════════════════\n');

  if (!BUBBLE_API_KEY) {
    console.error('❌ BUBBLE_API_KEY not set');
    process.exit(1);
  }

  // Find customers with bubbleUserId but no desktop usage data
  const customers = await prisma.customer.findMany({
    where: {
      bubbleUserId: { not: null },
      desktopFetches: 0,
    },
    orderBy: { purchasedAt: 'desc' },
    take: limit,
    select: {
      id: true,
      email: true,
      bubbleUserId: true,
      purchasedAt: true,
    },
  });

  console.log(`Found ${customers.length} customers to process${limit ? ` (limited to ${limit})` : ''}\n`);

  let processed = 0;
  let updated = 0;
  let withUsage = 0;

  for (const customer of customers) {
    processed++;

    if (!customer.bubbleUserId) continue;

    try {
      const usage = await getDesktopUsage(customer.bubbleUserId);

      await prisma.customer.update({
        where: { id: customer.id },
        data: {
          desktopFetches: usage.totalFetches,
          desktopRecentFetches: usage.recentFetches,
          desktopLastUsedAt: usage.lastUsedAt,
        },
      });

      updated++;
      if (usage.totalFetches > 0) {
        withUsage++;
        console.log(`✅ ${customer.email}: ${usage.totalFetches} fetches (${usage.recentFetches} recent)`);
      }

      // Progress update every 50 customers
      if (processed % 50 === 0) {
        console.log(`\n📊 Progress: ${processed}/${customers.length} (${withUsage} with usage)\n`);
      }

      // Small delay to respect API limits
      await new Promise(r => setTimeout(r, 100));
    } catch (error) {
      console.error(`❌ ${customer.email}: ${error}`);
    }
  }

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('✅ BACKFILL COMPLETE');
  console.log(`   Processed: ${processed}`);
  console.log(`   Updated: ${updated}`);
  console.log(`   With desktop usage: ${withUsage}`);
  console.log('═══════════════════════════════════════════════════════════\n');

  // Count remaining
  const remaining = await prisma.customer.count({
    where: {
      bubbleUserId: { not: null },
      desktopFetches: 0,
    },
  });

  if (remaining > 0) {
    console.log(`📋 ${remaining} customers still need processing`);
    console.log('   Run again without limit to process all\n');
  }
}

// Parse command line args
const args = process.argv.slice(2);
const limitArg = args.find(a => a.startsWith('--limit='));
const limit = limitArg ? parseInt(limitArg.split('=')[1]) : undefined;

backfillDesktopUsage(limit)
  .catch(console.error)
  .finally(() => prisma.$disconnect());
