import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const BUBBLE_API_BASE = 'https://app.cratehackers.com/api/1.1';
const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';

interface KartraEvent {
  _id: string;
  Email: string;
  Activity: string;
  'Access Level': string;
  'Created Date': string;
}

const headers = {
  Authorization: `Bearer ${BUBBLE_API_KEY}`,
  'Content-Type': 'application/json',
};

async function fetchAllEvents(activityType: string): Promise<Map<string, { date: Date; plan: string }>> {
  const results = new Map<string, { date: Date; plan: string }>();
  let cursor = 0;
  const BATCH = 100;

  while (true) {
    const url = new URL(`${BUBBLE_API_BASE}/obj/Kartra`);
    url.searchParams.append('constraints', JSON.stringify([
      { key: 'Activity', constraint_type: 'text contains', value: activityType }
    ]));
    url.searchParams.append('limit', BATCH.toString());
    url.searchParams.append('cursor', cursor.toString());
    url.searchParams.append('sort_field', 'Created Date');
    url.searchParams.append('descending', 'true');

    const res = await fetch(url.toString(), { headers });
    if (!res.ok) break;

    const data = await res.json();
    const events: KartraEvent[] = data.response?.results || [];
    if (events.length === 0) break;

    for (const e of events) {
      const email = e.Email?.toLowerCase();
      if (!email) continue;
      const eventDate = new Date(e['Created Date']);
      const existing = results.get(email);
      // Keep the most recent event for each email
      if (!existing || eventDate > existing.date) {
        results.set(email, { date: eventDate, plan: e['Access Level'] });
      }
    }

    cursor += BATCH;
    const remaining = data.response?.remaining || 0;
    process.stdout.write(`\r   Fetched ${results.size} unique emails (${cursor} events)...`);
    if (remaining === 0) break;
    await new Promise(r => setTimeout(r, 30));
  }

  return results;
}

async function main() {
  console.log('🚀 Fast Kartra Sync\n');

  if (!BUBBLE_API_KEY) {
    console.error('❌ BUBBLE_API_KEY not set');
    process.exit(1);
  }

  // 1. Fetch all grants
  console.log('📦 Fetching grants (purchases)...');
  const grants = await fetchAllEvents('membership_granted');
  console.log(`\n   ✅ ${grants.size} unique customers with grants\n`);

  // 2. Fetch all revokes
  console.log('📦 Fetching revokes (cancellations)...');
  const revokes = await fetchAllEvents('membership_revoked');
  console.log(`\n   ✅ ${revokes.size} unique customers with revokes\n`);

  // 3. Determine churn status for each customer
  console.log('📊 Processing churn status...');
  const churnedEmails: string[] = [];
  const activeEmails: string[] = [];

  for (const [email, revokeData] of revokes) {
    const grantData = grants.get(email);
    // Churned if revoke is more recent than grant (or no grant)
    if (!grantData || revokeData.date > grantData.date) {
      churnedEmails.push(email);
    } else {
      activeEmails.push(email);
    }
  }

  console.log(`   Churned: ${churnedEmails.length}`);
  console.log(`   Re-activated: ${activeEmails.length}\n`);

  // 4. Bulk update churned customers
  console.log('📝 Updating churned customers...');
  let updatedChurned = 0;
  const CHUNK = 100;

  for (let i = 0; i < churnedEmails.length; i += CHUNK) {
    const chunk = churnedEmails.slice(i, i + CHUNK);
    
    for (const email of chunk) {
      const revokeData = revokes.get(email)!;
      try {
        await prisma.customer.updateMany({
          where: { email },
          data: {
            canceledAt: revokeData.date,
            currentStage: 'churned',
            stuckSinceDays: 0,
          },
        });
        updatedChurned++;
      } catch {
        // Customer might not exist, skip
      }
    }
    
    process.stdout.write(`\r   Updated ${Math.min(i + CHUNK, churnedEmails.length)}/${churnedEmails.length}...`);
  }
  console.log(`\n   ✅ ${updatedChurned} customers marked as churned\n`);

  // 5. Clear canceledAt for re-activated customers
  console.log('📝 Clearing re-activated customers...');
  let clearedActive = 0;

  for (let i = 0; i < activeEmails.length; i += CHUNK) {
    const chunk = activeEmails.slice(i, i + CHUNK);
    
    for (const email of chunk) {
      try {
        const customer = await prisma.customer.findUnique({ 
          where: { email },
          select: { id: true, canceledAt: true, firstActivityAt: true, firstLoginAt: true }
        });
        
        if (customer?.canceledAt) {
          let newStage = 'purchased';
          if (customer.firstActivityAt) newStage = 'engaged';
          else if (customer.firstLoginAt) newStage = 'logged_in';
          
          await prisma.customer.update({
            where: { email },
            data: { canceledAt: null, currentStage: newStage },
          });
          clearedActive++;
        }
      } catch {
        // Skip errors
      }
    }
    
    process.stdout.write(`\r   Processed ${Math.min(i + CHUNK, activeEmails.length)}/${activeEmails.length}...`);
  }
  console.log(`\n   ✅ ${clearedActive} customers un-churned\n`);

  // 6. Fix purchase dates for customers missing them
  console.log('📝 Fixing missing purchase dates...');
  let fixedDates = 0;

  const missingDates = await prisma.customer.findMany({
    where: { purchasedAt: null },
    select: { email: true },
  });

  for (const customer of missingDates) {
    const grantData = grants.get(customer.email);
    if (grantData) {
      await prisma.customer.update({
        where: { email: customer.email },
        data: { purchasedAt: grantData.date, planType: grantData.plan },
      });
      fixedDates++;
    }
  }
  console.log(`   ✅ ${fixedDates} purchase dates fixed\n`);

  // 7. Final stats
  const finalStats = await prisma.customer.groupBy({
    by: ['currentStage'],
    _count: { id: true },
  });

  const churned30d = await prisma.customer.count({
    where: {
      purchasedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      canceledAt: { not: null },
    },
  });

  console.log('═'.repeat(50));
  console.log('📊 SYNC COMPLETE');
  console.log('═'.repeat(50));
  console.log('\nStage Distribution:');
  for (const s of finalStats) {
    console.log(`   ${s.currentStage.padEnd(12)} ${s._count.id}`);
  }
  console.log(`\nChurned in last 30 days: ${churned30d}`);
}

main()
  .catch(e => {
    console.error('❌ Error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
