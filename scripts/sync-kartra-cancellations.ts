import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const BUBBLE_API_BASE = 'https://app.cratehackers.com/api/1.1';
const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';
const BATCH_SIZE = 100;

interface KartraEvent {
  _id: string;
  Email: string;
  Activity: string;
  'Access Level': string;
  'Created Date': string;
}

interface BubbleResponse {
  response: {
    results: KartraEvent[];
    count: number;
    remaining: number;
  };
}

const headers = {
  Authorization: `Bearer ${BUBBLE_API_KEY}`,
  'Content-Type': 'application/json',
};

async function fetchKartraEvents(
  activityType: 'membership_granted' | 'membership_revoked',
  cursor = 0
): Promise<{ events: KartraEvent[]; remaining: number }> {
  const url = new URL(`${BUBBLE_API_BASE}/obj/Kartra`);
  url.searchParams.append(
    'constraints',
    JSON.stringify([{ key: 'Activity', constraint_type: 'text contains', value: activityType }])
  );
  url.searchParams.append('limit', BATCH_SIZE.toString());
  url.searchParams.append('cursor', cursor.toString());
  url.searchParams.append('sort_field', 'Created Date');
  url.searchParams.append('descending', 'true');

  const res = await fetch(url.toString(), { headers });
  if (!res.ok) return { events: [], remaining: 0 };

  const data: BubbleResponse = await res.json();
  return {
    events: data.response?.results || [],
    remaining: data.response?.remaining || 0,
  };
}

async function syncKartraData() {
  console.log('🚀 Syncing Kartra purchase and cancellation data...\n');

  if (!BUBBLE_API_KEY) {
    console.error('❌ BUBBLE_API_KEY not set!');
    process.exit(1);
  }

  // Build a map of email -> latest grant and revoke dates
  const customerEvents: Map<string, { latestGrant: Date | null; latestRevoke: Date | null; plan: string | null }> = new Map();

  // 1. Fetch all grants (purchases)
  console.log('📦 Fetching all membership_granted events...');
  let cursor = 0;
  let totalGrants = 0;

  while (true) {
    const { events, remaining } = await fetchKartraEvents('membership_granted', cursor);
    if (events.length === 0) break;

    for (const event of events) {
      const email = event.Email?.toLowerCase();
      if (!email) continue;

      const eventDate = new Date(event['Created Date']);
      const existing = customerEvents.get(email) || { latestGrant: null, latestRevoke: null, plan: null };

      if (!existing.latestGrant || eventDate > existing.latestGrant) {
        existing.latestGrant = eventDate;
        existing.plan = event['Access Level'] || existing.plan;
      }
      customerEvents.set(email, existing);
      totalGrants++;
    }

    cursor += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${totalGrants} grants...`);
    if (remaining === 0) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  console.log(`\r   ✅ Processed ${totalGrants} grant events`);

  // 2. Fetch all revokes (cancellations)
  console.log('\n📦 Fetching all membership_revoked events...');
  cursor = 0;
  let totalRevokes = 0;

  while (true) {
    const { events, remaining } = await fetchKartraEvents('membership_revoked', cursor);
    if (events.length === 0) break;

    for (const event of events) {
      const email = event.Email?.toLowerCase();
      if (!email) continue;

      const eventDate = new Date(event['Created Date']);
      const existing = customerEvents.get(email) || { latestGrant: null, latestRevoke: null, plan: null };

      if (!existing.latestRevoke || eventDate > existing.latestRevoke) {
        existing.latestRevoke = eventDate;
      }
      customerEvents.set(email, existing);
      totalRevokes++;
    }

    cursor += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${totalRevokes} revokes...`);
    if (remaining === 0) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  console.log(`\r   ✅ Processed ${totalRevokes} revoke events`);

  // 3. Update database
  console.log('\n📊 Updating database...');
  let updated = 0;
  let created = 0;
  let churnSet = 0;
  let purchaseDateFixed = 0;

  const emails = Array.from(customerEvents.keys());
  const batchSize = 50;

  for (let i = 0; i < emails.length; i += batchSize) {
    const batch = emails.slice(i, i + batchSize);

    for (const email of batch) {
      const data = customerEvents.get(email)!;

      // Determine if currently churned (revoke is more recent than grant)
      const isChurned = data.latestRevoke && (!data.latestGrant || data.latestRevoke > data.latestGrant);

      const customer = await prisma.customer.findUnique({ where: { email } });

      if (customer) {
        const updates: Record<string, unknown> = {};

        // Fix purchasedAt if we have a grant date
        if (data.latestGrant) {
          // Use the OLDEST grant as purchase date, but if current is null, use latest
          if (!customer.purchasedAt) {
            updates.purchasedAt = data.latestGrant;
            purchaseDateFixed++;
          }
        }

        // Set or clear canceledAt based on churn status
        if (isChurned && !customer.canceledAt) {
          updates.canceledAt = data.latestRevoke;
          updates.currentStage = 'churned';
          updates.stuckSinceDays = 0;
          churnSet++;
        } else if (!isChurned && customer.canceledAt) {
          // They re-subscribed
          updates.canceledAt = null;
          // Recalculate stage
          if (customer.firstActivityAt) {
            updates.currentStage = 'engaged';
          } else if (customer.firstLoginAt) {
            updates.currentStage = 'logged_in';
          } else {
            updates.currentStage = 'purchased';
          }
        }

        // Update plan type
        if (data.plan && data.plan !== customer.planType) {
          updates.planType = data.plan;
        }

        if (Object.keys(updates).length > 0) {
          await prisma.customer.update({ where: { email }, data: updates });
          updated++;
        }
      } else {
        // Create new customer
        await prisma.customer.create({
          data: {
            email,
            purchasedAt: data.latestGrant,
            canceledAt: isChurned ? data.latestRevoke : null,
            planType: data.plan,
            currentStage: isChurned ? 'churned' : 'purchased',
            source: 'kartra',
          },
        });
        created++;
        if (isChurned) churnSet++;
      }
    }

    process.stdout.write(`\r   Processing ${Math.min(i + batchSize, emails.length)}/${emails.length}...`);
  }

  console.log(`\r   ✅ Processed ${emails.length} customers`);

  // 4. Final stats
  const finalChurned = await prisma.customer.count({ where: { canceledAt: { not: null } } });
  const finalStages = await prisma.customer.groupBy({
    by: ['currentStage'],
    _count: { id: true },
  });

  console.log('\n' + '='.repeat(50));
  console.log('📊 KARTRA SYNC COMPLETE');
  console.log('='.repeat(50));
  console.log(`   Customers updated:     ${updated}`);
  console.log(`   Customers created:     ${created}`);
  console.log(`   Churn status set:      ${churnSet}`);
  console.log(`   Purchase dates fixed:  ${purchaseDateFixed}`);
  console.log(`   Total churned now:     ${finalChurned}`);
  console.log('');
  console.log('📈 Stage Distribution:');
  for (const s of finalStages) {
    console.log(`   ${s.currentStage.padEnd(12)} ${s._count.id}`);
  }
}

syncKartraData()
  .catch((e) => {
    console.error('❌ Fatal error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
