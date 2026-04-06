import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';
const BUBBLE_BASE_URL = 'https://app.cratehackers.com/api/1.1/obj';
const headers = {
  Authorization: `Bearer ${BUBBLE_API_KEY}`,
  'Content-Type': 'application/json',
};

interface KartraEvent {
  _id: string;
  Email: string;
  Activity: string;
  'Created Date': string;
}

async function getKartraGrantsForEmail(email: string): Promise<KartraEvent[]> {
  const constraints = JSON.stringify([
    { key: 'Email', constraint_type: 'equals', value: email },
    { key: 'Activity', constraint_type: 'text contains', value: 'membership_granted' },
  ]);

  const url = `${BUBBLE_BASE_URL}/Kartra?constraints=${encodeURIComponent(constraints)}&limit=100&sort_field=Created%20Date&descending=false`;

  const res = await fetch(url, { headers });
  const data = await res.json();
  return data.response?.results || [];
}

async function main() {
  console.log('═'.repeat(60));
  console.log('📊 BACKFILLING PURCHASE COUNTS');
  console.log('═'.repeat(60));
  console.log('');

  const customers = await prisma.customer.findMany({
    select: { id: true, email: true, purchasedAt: true },
  });

  console.log(`Found ${customers.length} customers to process\n`);

  let processed = 0;
  let updated = 0;
  let errors = 0;
  const batchSize = 10;

  for (let i = 0; i < customers.length; i += batchSize) {
    const batch = customers.slice(i, i + batchSize);

    await Promise.all(
      batch.map(async (customer) => {
        try {
          const grants = await getKartraGrantsForEmail(customer.email);

          if (grants.length === 0) {
            return;
          }

          const purchaseCount = grants.length;
          const sortedGrants = grants.sort(
            (a, b) =>
              new Date(b['Created Date']).getTime() - new Date(a['Created Date']).getTime()
          );
          const lastPurchasedAt = new Date(sortedGrants[0]['Created Date']);
          const firstPurchasedAt = new Date(sortedGrants[sortedGrants.length - 1]['Created Date']);

          const updateData: Record<string, unknown> = {
            purchaseCount,
            lastPurchasedAt,
          };

          if (!customer.purchasedAt || customer.purchasedAt > firstPurchasedAt) {
            updateData.purchasedAt = firstPurchasedAt;
          }

          await prisma.customer.update({
            where: { id: customer.id },
            data: updateData,
          });

          if (purchaseCount > 1) {
            console.log(
              `  ♻️  ${customer.email} → ${purchaseCount} purchases (returning customer)`
            );
          }

          updated++;
        } catch (err) {
          console.error(`  ❌ ${customer.email}: ${err}`);
          errors++;
        }
      })
    );

    processed += batch.length;

    if (processed % 100 === 0 || processed === customers.length) {
      const pct = ((processed / customers.length) * 100).toFixed(1);
      console.log(`\n📈 Progress: ${processed}/${customers.length} (${pct}%)`);
      console.log(`   Updated: ${updated} | Errors: ${errors}\n`);
    }
  }

  const returningCustomers = await prisma.customer.count({
    where: { purchaseCount: { gt: 1 } },
  });

  const multipleReturns = await prisma.customer.count({
    where: { purchaseCount: { gt: 2 } },
  });

  console.log('');
  console.log('═'.repeat(60));
  console.log('✅ BACKFILL COMPLETE');
  console.log('═'.repeat(60));
  console.log(`   Total processed: ${processed}`);
  console.log(`   Updated: ${updated}`);
  console.log(`   Errors: ${errors}`);
  console.log('');
  console.log('   Returning customers (2+ purchases):', returningCustomers);
  console.log('   Super loyalists (3+ purchases):', multipleReturns);

  await prisma.$disconnect();
}

main().catch(console.error);
