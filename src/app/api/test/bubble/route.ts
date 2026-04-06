import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { bubbleService } from '@/lib/bubble';

const BUBBLE_API_BASE = 'https://app.cratehackers.com/api/1.1/obj';
const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';

async function exploreBubbleTable(tableName: string, limit = 5): Promise<unknown> {
  try {
    const url = `${BUBBLE_API_BASE}/${tableName}?limit=${limit}`;
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${BUBBLE_API_KEY}`,
      },
    });
    
    if (!response.ok) {
      return { error: `${response.status} ${response.statusText}` };
    }
    
    const data = await response.json();
    return {
      count: data.response?.count || 0,
      remaining: data.response?.remaining || 0,
      total: (data.response?.count || 0) + (data.response?.remaining || 0),
      sample: data.response?.results || [],
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const testEmail = searchParams.get('email');
  const exploreTable = searchParams.get('table');

  const results: Record<string, unknown> = {};

  // If exploring a specific table
  if (exploreTable) {
    results[exploreTable] = await exploreBubbleTable(exploreTable, 10);
    return NextResponse.json(results);
  }

  // Test connection to Data API
  const connectionTest = await bubbleService.testConnection();
  results.dataApiConnection = connectionTest;

  // Explore Kartra-related tables
  console.log('[Test] Exploring Bubble tables for Kartra data...');
  
  const tablesToExplore = ['access', 'Access', 'kartra', 'Kartra', 'KARTRA', 'webhook', 'Webhook', 'transaction', 'Transaction'];
  
  for (const table of tablesToExplore) {
    const tableData = await exploreBubbleTable(table, 3);
    if (tableData && typeof tableData === 'object' && !('error' in tableData)) {
      results[`table_${table}`] = tableData;
    }
  }

  // If email provided, test the getUser workflow
  if (testEmail) {
    console.log(`[Test] Testing getUser workflow with email: ${testEmail}`);
    
    const syncResult = await bubbleService.syncUserData(testEmail);
    results.syncResult = {
      found: !!syncResult.user,
      bubbleUserId: syncResult.bubbleUserId,
      totalLogins: syncResult.totalLogins,
      firstLogin: syncResult.firstLogin,
      lastLogin: syncResult.lastLogin,
      cratesCreated: syncResult.cratesCreated,
    };
  }

  return NextResponse.json(results);
}
