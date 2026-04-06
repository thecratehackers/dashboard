import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const BUBBLE_API_BASE = 'https://app.cratehackers.com/api/1.1';
const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';
const BATCH_SIZE = 100;
const CONCURRENCY = 10; // Process 10 customers in parallel

interface BubbleDataResponse<T> {
  response: {
    results: T[];
    count: number;
    remaining: number;
  };
}

interface BubbleAppLogin {
  _id: string;
  'Created Date': string;
  email?: string;
}

interface BubbleUser {
  _id: string;
  email?: string;
}

interface BubbleWorkflowResponse {
  status: string;
  response?: {
    user?: BubbleUser;
  };
}

const headers = {
  Authorization: `Bearer ${BUBBLE_API_KEY}`,
  'Content-Type': 'application/json',
};

async function fetchData<T>(
  endpoint: string,
  params?: Record<string, string>
): Promise<BubbleDataResponse<T> | null> {
  try {
    const url = new URL(`${BUBBLE_API_BASE}/obj/${endpoint}`);
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        url.searchParams.append(key, value);
      });
    }
    const response = await fetch(url.toString(), { method: 'GET', headers });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function getUserByEmail(email: string): Promise<BubbleUser | null> {
  try {
    const response = await fetch(`${BUBBLE_API_BASE}/wf/getUser`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email }),
    });
    if (!response.ok) return null;
    const result: BubbleWorkflowResponse = await response.json();
    if (result?.status === 'success' && result.response) {
      const user = (result.response as { user?: BubbleUser }).user;
      if (user?._id) return user;
    }
    return null;
  } catch {
    return null;
  }
}

async function getLoginsByEmail(email: string): Promise<{
  count: number;
  firstLogin: Date | null;
  lastLogin: Date | null;
}> {
  const constraints = JSON.stringify([
    { key: 'email', constraint_type: 'equals', value: email },
  ]);

  const [lastResult, firstResult] = await Promise.all([
    fetchData<BubbleAppLogin>('App', {
      constraints,
      limit: '1',
      sort_field: 'Created Date',
      descending: 'true',
    }),
    fetchData<BubbleAppLogin>('App', {
      constraints,
      limit: '1',
      sort_field: 'Created Date',
      descending: 'false',
    }),
  ]);

  if (!lastResult?.response || lastResult.response.count === 0) {
    return { count: 0, firstLogin: null, lastLogin: null };
  }

  const count = lastResult.response.count + lastResult.response.remaining;
  const lastLogin = lastResult.response.results?.[0]?.['Created Date']
    ? new Date(lastResult.response.results[0]['Created Date'])
    : null;
  const firstLogin = firstResult?.response?.results?.[0]?.['Created Date']
    ? new Date(firstResult.response.results[0]['Created Date'])
    : null;

  return { count, firstLogin, lastLogin };
}

async function getCratesCount(userId: string): Promise<number> {
  const constraints = JSON.stringify([
    { key: 'Created By', constraint_type: 'equals', value: userId },
  ]);
  const result = await fetchData<{ _id: string }>('Crate', { constraints, limit: '1' });
  return result?.response ? result.response.count + result.response.remaining : 0;
}

function calculateStage(customer: {
  purchasedAt: Date | null;
  firstLoginAt: Date | null;
  firstActivityAt: Date | null;
  canceledAt: Date | null;
}): string {
  if (customer.canceledAt) return 'churned';
  if (customer.firstActivityAt) return 'engaged';
  if (customer.firstLoginAt) return 'logged_in';
  return 'purchased';
}

function calculateStuckDays(
  stage: string,
  customer: { purchasedAt: Date | null; firstLoginAt: Date | null; firstActivityAt: Date | null }
): number {
  const now = new Date();
  let stageDate: Date | null = null;
  switch (stage) {
    case 'purchased': stageDate = customer.purchasedAt; break;
    case 'logged_in': stageDate = customer.firstLoginAt; break;
    case 'engaged': stageDate = customer.firstActivityAt; break;
    default: return 0;
  }
  if (!stageDate) return 0;
  return Math.floor((now.getTime() - stageDate.getTime()) / (1000 * 60 * 60 * 24));
}

type Customer = Awaited<ReturnType<typeof prisma.customer.findFirst>>;

async function syncCustomer(customer: NonNullable<Customer>): Promise<'updated' | 'notfound' | 'error'> {
  try {
    const [loginData, user] = await Promise.all([
      getLoginsByEmail(customer.email),
      getUserByEmail(customer.email),
    ]);

    if (loginData.count > 0 || user) {
      const userId = user?._id || null;
      const cratesCount = userId ? await getCratesCount(userId) : 0;
      const hasActivity = cratesCount > 0;

      const updatedData = {
        bubbleUserId: userId,
        firstLoginAt: loginData.firstLogin,
        lastLoginAt: loginData.lastLogin,
        totalLogins: loginData.count,
        cratesCreated: cratesCount,
        firstActivityAt: hasActivity ? loginData.firstLogin : customer.firstActivityAt,
      };

      const tempCustomer = { ...customer, ...updatedData };
      const stage = calculateStage(tempCustomer);
      const stuckDays = calculateStuckDays(stage, tempCustomer);

      await prisma.customer.update({
        where: { id: customer.id },
        data: { ...updatedData, currentStage: stage, stuckSinceDays: stuckDays },
      });

      return 'updated';
    } else {
      await prisma.customer.update({
        where: { id: customer.id },
        data: { totalLogins: -1, updatedAt: new Date() },
      });
      return 'notfound';
    }
  } catch {
    return 'error';
  }
}

async function processInParallel<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  concurrency: number
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map(fn));
    results.push(...batchResults);
  }
  return results;
}

async function bulkSync() {
  console.log('🚀 Starting FAST bulk sync from Bubble...');
  console.log(`   Concurrency: ${CONCURRENCY} parallel requests`);
  console.log(`   Batch size: ${BATCH_SIZE}\n`);

  if (!BUBBLE_API_KEY) {
    console.error('❌ BUBBLE_API_KEY not set!');
    process.exit(1);
  }

  const testResult = await fetchData<{ _id: string }>('User', { limit: '1' });
  if (!testResult) {
    console.error('❌ Failed to connect to Bubble API');
    process.exit(1);
  }
  console.log('✅ Connected to Bubble API\n');

  let totalProcessed = 0;
  let totalUpdated = 0;
  let totalNotFound = 0;
  let totalErrors = 0;
  let batchNum = 0;
  const startTime = Date.now();

  while (true) {
    const customers = await prisma.customer.findMany({
      where: {
        OR: [
          { bubbleUserId: null, totalLogins: 0 },
          { totalLogins: -1 },
        ],
      },
      orderBy: { purchasedAt: 'desc' },
      take: BATCH_SIZE,
    });

    if (customers.length === 0) {
      console.log('\n✅ All customers synced!');
      break;
    }

    batchNum++;
    const batchStart = Date.now();

    const results = await processInParallel(
      customers as NonNullable<Customer>[],
      syncCustomer,
      CONCURRENCY
    );

    const batchUpdated = results.filter((r) => r === 'updated').length;
    const batchNotFound = results.filter((r) => r === 'notfound').length;
    const batchErrors = results.filter((r) => r === 'error').length;

    totalProcessed += customers.length;
    totalUpdated += batchUpdated;
    totalNotFound += batchNotFound;
    totalErrors += batchErrors;

    const batchTime = ((Date.now() - batchStart) / 1000).toFixed(1);
    const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
    const rate = (totalProcessed / ((Date.now() - startTime) / 1000)).toFixed(1);

    const remaining = await prisma.customer.count({
      where: {
        OR: [
          { bubbleUserId: null, totalLogins: 0 },
          { totalLogins: -1 },
        ],
      },
    });

    const eta = remaining > 0 ? ((remaining / parseFloat(rate)) / 60).toFixed(0) : 0;

    console.log(
      `📦 Batch ${batchNum}: ${batchUpdated} updated, ${batchNotFound} not found in ${batchTime}s | ` +
      `Total: ${totalUpdated} | Remaining: ${remaining} | Rate: ${rate}/s | ETA: ${eta}min`
    );
  }

  const totalTime = ((Date.now() - startTime) / 1000 / 60).toFixed(1);

  console.log('\n' + '='.repeat(70));
  console.log('📊 SYNC COMPLETE');
  console.log('='.repeat(70));
  console.log(`   Processed: ${totalProcessed}`);
  console.log(`   Updated:   ${totalUpdated}`);
  console.log(`   Not found: ${totalNotFound}`);
  console.log(`   Errors:    ${totalErrors}`);
  console.log(`   Time:      ${totalTime} minutes`);
  console.log('='.repeat(70));

  const stages = await prisma.customer.groupBy({
    by: ['currentStage'],
    _count: { id: true },
  });

  console.log('\n📈 Final Stage Distribution:');
  for (const s of stages) {
    console.log(`   ${s.currentStage}: ${s._count.id}`);
  }
}

bulkSync()
  .catch((e) => {
    console.error('❌ Fatal error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
