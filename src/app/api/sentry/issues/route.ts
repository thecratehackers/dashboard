import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { sentryService } from '@/lib/sentry';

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
    const issues = await sentryService.getIssuesByUser(email);

    // Calculate summary
    const summary = {
      total: issues.length,
      unresolved: issues.filter((i) => i.level === 'error' || i.level === 'fatal').length,
      byLevel: issues.reduce(
        (acc, issue) => {
          const level = issue.level || 'unknown';
          acc[level] = (acc[level] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>
      ),
    };

    return NextResponse.json({
      found: issues.length > 0,
      email,
      issues,
      summary,
    });
  } catch (error) {
    console.error('[Sentry API] Error fetching user issues:', error);
    return NextResponse.json(
      {
        found: false,
        email,
        issues: [],
        summary: { total: 0, unresolved: 0, byLevel: {} },
      },
      { status: 200 }
    );
  }
}

