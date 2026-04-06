import { prisma } from './prisma';

export type JourneyStage =
  | 'purchased'
  | 'logged_in'
  | 'engaged'
  | 'churned';

export const STAGE_ORDER: JourneyStage[] = [
  'purchased',
  'logged_in',
  'engaged',
  'churned',
];

export const STAGE_LABELS: Record<JourneyStage, string> = {
  purchased: 'Purchased',
  logged_in: 'Logged In',
  engaged: 'Engaged',
  churned: 'Churned',
};

export function calculateStage(customer: {
  purchasedAt: Date | null;
  firstLoginAt: Date | null;
  firstActivityAt: Date | null;
  canceledAt: Date | null;
}): JourneyStage {
  if (customer.canceledAt) return 'churned';
  if (customer.firstActivityAt) return 'engaged';
  if (customer.firstLoginAt) return 'logged_in';
  if (customer.purchasedAt) return 'purchased';
  return 'purchased';
}

export function calculateStuckDays(
  stage: JourneyStage,
  customer: {
    purchasedAt: Date | null;
    firstLoginAt: Date | null;
    firstActivityAt: Date | null;
  }
): number {
  const now = new Date();
  let stageDate: Date | null = null;

  switch (stage) {
    case 'purchased':
      stageDate = customer.purchasedAt;
      break;
    case 'logged_in':
      // Use firstLoginAt but cap at purchasedAt (can't be stuck longer than customer tenure)
      stageDate = customer.firstLoginAt;
      if (stageDate && customer.purchasedAt && stageDate < customer.purchasedAt) {
        stageDate = customer.purchasedAt;
      }
      break;
    case 'engaged':
      // Use firstActivityAt but cap at purchasedAt
      stageDate = customer.firstActivityAt;
      if (stageDate && customer.purchasedAt && stageDate < customer.purchasedAt) {
        stageDate = customer.purchasedAt;
      }
      break;
    default:
      return 0;
  }

  if (!stageDate) return 0;

  const diffMs = now.getTime() - stageDate.getTime();
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  
  // Never return negative days
  return Math.max(0, days);
}

export async function getFunnelStats(daysBack = 30): Promise<{
  stages: { stage: JourneyStage; count: number; percentage: number }[];
  total: number;
}> {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - daysBack);

  const customers = await prisma.customer.findMany({
    where: {
      purchasedAt: {
        gte: startDate,
      },
    },
    select: {
      currentStage: true,
    },
  });

  const total = customers.length;
  const stageCounts: Record<string, number> = {};

  // Initialize all stages with 0
  for (const stage of STAGE_ORDER) {
    stageCounts[stage] = 0;
  }

  // Count customers at each stage
  for (const customer of customers) {
    const stage = customer.currentStage as JourneyStage;
    stageCounts[stage] = (stageCounts[stage] || 0) + 1;
  }

  // For funnel, we want cumulative counts (everyone who reached this stage or beyond)
  const cumulativeCounts: Record<string, number> = {};
  let cumulative = 0;

  // Start from the end and work backwards for cumulative
  const reversedStages = [...STAGE_ORDER].reverse().filter(s => s !== 'churned');

  for (const stage of reversedStages) {
    cumulative += stageCounts[stage];
    cumulativeCounts[stage] = cumulative;
  }

  // Build funnel stages (exclude churned from funnel visualization)
  const stages = STAGE_ORDER
    .filter(s => s !== 'churned')
    .map(stage => ({
      stage,
      count: cumulativeCounts[stage] || 0,
      percentage: total > 0 ? Math.round((cumulativeCounts[stage] / total) * 100) : 0,
    }));

  return { stages, total };
}

export async function getStuckCustomers(
  stage: JourneyStage,
  minDaysStuck = 3,
  limit = 50
): Promise<Array<{
  id: string;
  email: string;
  name: string | null;
  daysStuck: number;
  planType: string | null;
}>> {
  const customers = await prisma.customer.findMany({
    where: {
      currentStage: stage,
      stuckSinceDays: {
        gte: minDaysStuck,
      },
    },
    orderBy: {
      stuckSinceDays: 'desc',
    },
    take: limit,
    select: {
      id: true,
      email: true,
      name: true,
      stuckSinceDays: true,
      planType: true,
    },
  });

  return customers.map(c => ({
    id: c.id,
    email: c.email,
    name: c.name,
    daysStuck: c.stuckSinceDays,
    planType: c.planType,
  }));
}

export async function updateCustomerStage(customerId: string): Promise<void> {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
  });

  if (!customer) return;

  const stage = calculateStage(customer);
  const stuckDays = calculateStuckDays(stage, customer);

  await prisma.customer.update({
    where: { id: customerId },
    data: {
      currentStage: stage,
      stuckSinceDays: stuckDays,
    },
  });
}

export async function updateAllCustomerStages(): Promise<number> {
  const customers = await prisma.customer.findMany();
  let updated = 0;

  for (const customer of customers) {
    const stage = calculateStage(customer);
    const stuckDays = calculateStuckDays(stage, customer);

    if (customer.currentStage !== stage || customer.stuckSinceDays !== stuckDays) {
      await prisma.customer.update({
        where: { id: customer.id },
        data: {
          currentStage: stage,
          stuckSinceDays: stuckDays,
        },
      });
      updated++;
    }
  }

  return updated;
}
