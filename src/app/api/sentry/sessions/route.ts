import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';

const SENTRY_API_BASE = 'https://sentry.io/api/0';
const SENTRY_AUTH_TOKEN = process.env.SENTRY_AUTH_TOKEN || '';
const SENTRY_ORG = process.env.SENTRY_ORG || 'glenn-frank-llc';
const SENTRY_PROJECT_ID = '4506148248551424'; // v4 project ID

// Get session stats from Sentry
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const statsPeriod = request.nextUrl.searchParams.get('period') || '30d';

  try {
    // Fetch session data
    const sessionsUrl = new URL(`${SENTRY_API_BASE}/organizations/${SENTRY_ORG}/sessions/`);
    sessionsUrl.searchParams.set('project', SENTRY_PROJECT_ID);
    sessionsUrl.searchParams.set('field', 'sum(session)');
    sessionsUrl.searchParams.set('field', 'count_unique(user)');
    sessionsUrl.searchParams.set('statsPeriod', statsPeriod);
    sessionsUrl.searchParams.set('interval', '1d');

    const sessionsResponse = await fetch(sessionsUrl.toString(), {
      headers: {
        Authorization: `Bearer ${SENTRY_AUTH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      next: { revalidate: 300 }, // Cache for 5 minutes
    });

    if (!sessionsResponse.ok) {
      const text = await sessionsResponse.text();
      console.error('[Sentry Sessions] Error:', sessionsResponse.status, text);
      return NextResponse.json({ error: 'Failed to fetch sessions' }, { status: 500 });
    }

    const sessionsData = await sessionsResponse.json();

    // Fetch OS distribution from tags
    const osUrl = new URL(`${SENTRY_API_BASE}/projects/${SENTRY_ORG}/v4/tags/os.name/values/`);
    const osResponse = await fetch(osUrl.toString(), {
      headers: {
        Authorization: `Bearer ${SENTRY_AUTH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      next: { revalidate: 300 },
    });

    const osData = osResponse.ok ? await osResponse.json() : [];

    // Fetch device family distribution
    const deviceUrl = new URL(`${SENTRY_API_BASE}/projects/${SENTRY_ORG}/v4/tags/device.family/values/`);
    const deviceResponse = await fetch(deviceUrl.toString(), {
      headers: {
        Authorization: `Bearer ${SENTRY_AUTH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      next: { revalidate: 300 },
    });

    const deviceData = deviceResponse.ok ? await deviceResponse.json() : [];

    // Fetch release versions
    const releaseUrl = new URL(`${SENTRY_API_BASE}/projects/${SENTRY_ORG}/v4/tags/release/values/`);
    const releaseResponse = await fetch(releaseUrl.toString(), {
      headers: {
        Authorization: `Bearer ${SENTRY_AUTH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      next: { revalidate: 300 },
    });

    const releaseData = releaseResponse.ok ? await releaseResponse.json() : [];

    // Process sessions data
    const groups = sessionsData.groups?.[0];
    const totalSessions = groups?.totals?.['sum(session)'] || 0;
    const uniqueUsers = groups?.totals?.['count_unique(user)'] || 0;
    const dailySessions = groups?.series?.['sum(session)'] || [];

    return NextResponse.json({
      period: statsPeriod,
      sessions: {
        total: totalSessions,
        uniqueUsers,
        dailyAverage: dailySessions.length > 0 
          ? Math.round(totalSessions / dailySessions.length) 
          : 0,
        series: dailySessions,
      },
      platforms: {
        os: osData.slice(0, 10).map((item: { value: string; count: number }) => ({
          name: item.value,
          count: item.count,
        })),
        devices: deviceData.slice(0, 10).map((item: { value: string; count: number }) => ({
          name: item.value,
          count: item.count,
        })),
      },
      releases: releaseData.slice(0, 10).map((item: { value: string; count: number }) => ({
        version: item.value,
        count: item.count,
      })),
    });
  } catch (error) {
    console.error('[Sentry Sessions] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch Sentry data' },
      { status: 500 }
    );
  }
}



