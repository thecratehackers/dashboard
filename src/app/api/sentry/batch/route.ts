import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';

const SENTRY_API_BASE = 'https://sentry.io/api/0';
const SENTRY_AUTH_TOKEN = process.env.SENTRY_AUTH_TOKEN || '';
const SENTRY_ORG = process.env.SENTRY_ORG || 'glenn-frank-llc';
const SENTRY_PROJECT = process.env.SENTRY_PROJECT || 'v4';

interface UserTag {
  value: string;
  count: number;
}

// Get batch user data from Sentry tags (no syncing, fast lookup)
// Returns which emails have Sentry data and their primary OS
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { emails } = await request.json();
    
    if (!emails || !Array.isArray(emails) || emails.length === 0) {
      return NextResponse.json({ error: 'Emails array required' }, { status: 400 });
    }

    // Fetch ALL user tags from Sentry (this is cached/fast)
    const userTagsUrl = new URL(`${SENTRY_API_BASE}/projects/${SENTRY_ORG}/${SENTRY_PROJECT}/tags/user/values/`);
    const userTagsResponse = await fetch(userTagsUrl.toString(), {
      headers: {
        Authorization: `Bearer ${SENTRY_AUTH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      next: { revalidate: 300 }, // Cache for 5 minutes
    });

    if (!userTagsResponse.ok) {
      console.error('[Sentry Batch] Tags error:', userTagsResponse.status);
      return NextResponse.json({ users: {} });
    }

    const userTags: UserTag[] = await userTagsResponse.json();

    // Build a map of emails that exist in Sentry
    // The format is "email:user@example.com" or "ip:xxx"
    const sentryEmailMap = new Map<string, { eventCount: number }>();
    
    for (const tag of userTags) {
      if (tag.value.startsWith('email:')) {
        const email = tag.value.replace('email:', '').toLowerCase();
        sentryEmailMap.set(email, { eventCount: tag.count });
      }
    }

    // Match requested emails against Sentry data
    const results: Record<string, { 
      hasSentryData: boolean; 
      eventCount: number;
    }> = {};

    for (const email of emails) {
      const normalizedEmail = email.toLowerCase();
      const sentryData = sentryEmailMap.get(normalizedEmail);
      
      results[email] = {
        hasSentryData: !!sentryData,
        eventCount: sentryData?.eventCount || 0,
      };
    }

    return NextResponse.json({ 
      users: results,
      totalSentryUsers: sentryEmailMap.size,
    });
  } catch (error) {
    console.error('[Sentry Batch] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch Sentry data', users: {} },
      { status: 500 }
    );
  }
}



