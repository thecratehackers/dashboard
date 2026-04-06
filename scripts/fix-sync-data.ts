import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function fixSyncData() {
  console.log('🔧 Starting data fix...\n');

  // 1. Get current status
  const [total, synced, notFound, needsSync] = await Promise.all([
    prisma.customer.count(),
    prisma.customer.count({ where: { bubbleUserId: { not: null } } }),
    prisma.customer.count({ where: { totalLogins: -1 } }),
    prisma.customer.count({ where: { bubbleUserId: null, totalLogins: 0 } }),
  ]);

  console.log('📊 Current Status:');
  console.log(`   Total customers: ${total}`);
  console.log(`   Synced (has Bubble ID): ${synced}`);
  console.log(`   Marked "not found" (-1): ${notFound}`);
  console.log(`   Needs sync (0): ${needsSync}`);
  console.log('');

  // 2. Reset all "not found" customers so they can be retried
  if (notFound > 0) {
    console.log(`🔄 Resetting ${notFound} "not found" customers for retry...`);
    const resetResult = await prisma.customer.updateMany({
      where: { totalLogins: -1 },
      data: {
        totalLogins: 0,
        updatedAt: new Date(),
      },
    });
    console.log(`   ✅ Reset ${resetResult.count} customers\n`);
  }

  // 3. Recalculate stages for all customers with activity data
  console.log('📈 Recalculating journey stages...');
  
  const customersWithData = await prisma.customer.findMany({
    where: {
      OR: [
        { firstLoginAt: { not: null } },
        { cratesCreated: { gt: 0 } },
        { tracksAdded: { gt: 0 } },
        { canceledAt: { not: null } },
      ],
    },
  });

  let stageUpdates = 0;
  let activityFixes = 0;

  for (const customer of customersWithData) {
    let newStage = 'purchased';
    let newFirstActivity = customer.firstActivityAt;

    // Calculate correct stage
    if (customer.canceledAt) {
      newStage = 'churned';
    } else if (customer.cratesCreated > 0 || customer.tracksAdded > 0) {
      newStage = 'engaged';
      // Fix firstActivityAt if missing but has activity
      if (!newFirstActivity && customer.firstLoginAt) {
        newFirstActivity = customer.firstLoginAt;
        activityFixes++;
      }
    } else if (customer.firstLoginAt) {
      newStage = 'logged_in';
    }

    // Calculate stuck days
    let stuckDays = 0;
    const now = new Date();
    
    if (newStage === 'purchased' && customer.purchasedAt) {
      stuckDays = Math.floor((now.getTime() - customer.purchasedAt.getTime()) / (1000 * 60 * 60 * 24));
    } else if (newStage === 'logged_in' && customer.firstLoginAt) {
      stuckDays = Math.floor((now.getTime() - customer.firstLoginAt.getTime()) / (1000 * 60 * 60 * 24));
    } else if (newStage === 'engaged' && newFirstActivity) {
      stuckDays = Math.floor((now.getTime() - newFirstActivity.getTime()) / (1000 * 60 * 60 * 24));
    }

    // Update if changed
    if (
      customer.currentStage !== newStage ||
      customer.stuckSinceDays !== stuckDays ||
      customer.firstActivityAt?.getTime() !== newFirstActivity?.getTime()
    ) {
      await prisma.customer.update({
        where: { id: customer.id },
        data: {
          currentStage: newStage,
          stuckSinceDays: stuckDays,
          firstActivityAt: newFirstActivity,
        },
      });
      stageUpdates++;
    }
  }

  console.log(`   ✅ Updated ${stageUpdates} customer stages`);
  console.log(`   ✅ Fixed ${activityFixes} missing firstActivityAt dates\n`);

  // 4. Get final status
  const stageDistribution = await prisma.customer.groupBy({
    by: ['currentStage'],
    _count: { id: true },
  });

  console.log('📊 Stage Distribution After Fix:');
  for (const stage of stageDistribution) {
    console.log(`   ${stage.currentStage}: ${stage._count.id}`);
  }

  // 5. Count at-risk customers
  const atRisk = await prisma.customer.count({
    where: {
      currentStage: { in: ['purchased', 'logged_in'] },
      stuckSinceDays: { gte: 3 },
    },
  });

  console.log(`\n⚠️  At-risk customers (3+ days stuck): ${atRisk}`);

  // Final status
  const finalNeedsSync = await prisma.customer.count({
    where: { bubbleUserId: null, totalLogins: 0 },
  });

  console.log(`\n🔄 Customers ready for next sync: ${finalNeedsSync}`);
  console.log('\n✅ Data fix complete!');
  console.log('   Run your sync cron jobs to fetch fresh data from Bubble.');
}

fixSyncData()
  .catch((e) => {
    console.error('❌ Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
