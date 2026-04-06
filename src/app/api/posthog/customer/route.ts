import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { posthogService, PostHogUserData } from '@/lib/posthog';

export const dynamic = 'force-dynamic';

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
    const userData = await posthogService.getUserData(email);
    return NextResponse.json(userData);
  } catch (error) {
    console.error('[PostHog API] Error fetching user data:', error);
    return NextResponse.json(
      {
        found: false,
        email,
        error: 'Failed to fetch PostHog data',
        summary: {
          totalEvents: 0,
          totalSessions: 0,
          totalPageviews: 0,
          firstSeen: null,
          lastSeen: null,
        },
        recentEvents: [],
        sessions: [],
        recordings: [],
        eventCounts: {},
      } as PostHogUserData,
      { status: 200 }
    );
  }
}

