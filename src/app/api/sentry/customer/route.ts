import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';

const SENTRY_API_BASE = 'https://sentry.io/api/0';
const SENTRY_AUTH_TOKEN = process.env.SENTRY_AUTH_TOKEN || '';
const SENTRY_ORG = process.env.SENTRY_ORG || 'glenn-frank-llc';
const SENTRY_PROJECT = process.env.SENTRY_PROJECT || 'v4';

interface SentryTag {
  key: string;
  value: string;
}

interface SentryEvent {
  eventID: string;
  dateCreated?: string;
  user?: {
    email?: string;
    id?: string;
    ip_address?: string;
    geo?: {
      country_code?: string;
      city?: string;
      region?: string;
    };
  };
  tags?: SentryTag[];
  title?: string;
  message?: string;
  contexts?: {
    os?: { name?: string; version?: string };
    browser?: { name?: string; version?: string };
    device?: { family?: string; model?: string; brand?: string };
  };
}

// Get customer data from Sentry by email - NO syncing, pure API
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const email = request.nextUrl.searchParams.get('email');
  if (!email) {
    return NextResponse.json({ error: 'Email required' }, { status: 400 });
  }

  try {
    // Query Sentry for events by this user's email (quotes required)
    const eventsUrl = new URL(`${SENTRY_API_BASE}/projects/${SENTRY_ORG}/${SENTRY_PROJECT}/events/`);
    eventsUrl.searchParams.set('query', `user.email:"${email}"`);
    eventsUrl.searchParams.set('per_page', '100');

    const eventsResponse = await fetch(eventsUrl.toString(), {
      headers: {
        Authorization: `Bearer ${SENTRY_AUTH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      next: { revalidate: 60 }, // Cache for 60 seconds
    });

    if (!eventsResponse.ok) {
      console.error('[Sentry API] Events error:', eventsResponse.status);
      return NextResponse.json({
        found: false,
        email,
        error: `Sentry API error: ${eventsResponse.status}`,
      });
    }

    const events: SentryEvent[] = await eventsResponse.json();

    if (events.length === 0) {
      return NextResponse.json({
        found: false,
        email,
        message: 'No Sentry events found for this email',
      });
    }

    // Extract device information from events
    const devices: Array<{
      platform: string;
      os: string | null;
      osVersion: string | null;
      browser: string | null;
      appVersion: string | null;
      deviceFamily: string | null;
      lastSeen: string;
      eventCount: number;
    }> = [];

    const deviceMap = new Map<string, typeof devices[0]>();
    const errors: Array<{
      id: string;
      title: string;
      date: string;
      platform: string | null;
    }> = [];

    let lastEventDate: string | null = null;
    let firstEventDate: string | null = null;
    const osDistribution: Record<string, number> = {};
    const appVersions: Record<string, number> = {};

    for (const event of events) {
      const tags = event.tags || [];
      const getTag = (key: string) => tags.find(t => t.key === key)?.value;

      const os = getTag('os.name') || getTag('os') || event.contexts?.os?.name;
      const osVersion = event.contexts?.os?.version;
      const browser = getTag('browser.name') || getTag('browser') || event.contexts?.browser?.name;
      const appVersion = getTag('release');
      const deviceFamily = getTag('device.family') || event.contexts?.device?.family;
      const platform = getTag('event.origin') || 'unknown';

      // Track OS distribution
      if (os) {
        osDistribution[os] = (osDistribution[os] || 0) + 1;
      }

      // Track app versions
      if (appVersion) {
        appVersions[appVersion] = (appVersions[appVersion] || 0) + 1;
      }

      // Create device key for deduplication
      const deviceKey = `${os || ''}-${browser || ''}-${deviceFamily || ''}-${appVersion || ''}`;
      const existing = deviceMap.get(deviceKey);

      if (existing) {
        existing.eventCount++;
        if (event.dateCreated && event.dateCreated > existing.lastSeen) {
          existing.lastSeen = event.dateCreated;
        }
      } else {
        deviceMap.set(deviceKey, {
          platform,
          os: os || null,
          osVersion: osVersion || null,
          browser: browser || null,
          appVersion: appVersion || null,
          deviceFamily: deviceFamily || null,
          lastSeen: event.dateCreated || new Date().toISOString(),
          eventCount: 1,
        });
      }

      // Track date range
      if (event.dateCreated) {
        if (!lastEventDate || event.dateCreated > lastEventDate) {
          lastEventDate = event.dateCreated;
        }
        if (!firstEventDate || event.dateCreated < firstEventDate) {
          firstEventDate = event.dateCreated;
        }
      }

      // Track errors
      if (event.title && event.title !== '<unknown>') {
        errors.push({
          id: event.eventID,
          title: event.title,
          date: event.dateCreated || new Date().toISOString(),
          platform: os || null,
        });
      }
    }

    // Convert device map to sorted array (by event count)
    const sortedDevices = Array.from(deviceMap.values())
      .sort((a, b) => b.eventCount - a.eventCount);

    // Get geo info from first event with it
    const geoEvent = events.find(e => e.user?.geo?.country_code);
    const geo = geoEvent?.user?.geo;

    return NextResponse.json({
      found: true,
      email,
      summary: {
        totalEvents: events.length,
        firstSeen: firstEventDate,
        lastSeen: lastEventDate,
        uniqueDevices: sortedDevices.length,
        errorCount: errors.length,
      },
      location: geo ? {
        country: geo.country_code,
        city: geo.city,
        region: geo.region,
      } : null,
      devices: sortedDevices.slice(0, 10), // Top 10 devices
      osDistribution,
      appVersions,
      recentErrors: errors.slice(0, 10), // Last 10 errors
    });
  } catch (error) {
    console.error('[Sentry API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch Sentry data', found: false },
      { status: 500 }
    );
  }
}

