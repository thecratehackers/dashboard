import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { freshdeskService, FreshdeskUserData } from '@/lib/freshdesk';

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
    const userData = await freshdeskService.getUserData(email);
    return NextResponse.json(userData);
  } catch (error) {
    console.error('[Freshdesk API] Error fetching user data:', error);
    return NextResponse.json(
      {
        found: false,
        email,
        tickets: [],
        summary: { total: 0, open: 0, pending: 0, resolved: 0, closed: 0 },
      } as FreshdeskUserData,
      { status: 200 }
    );
  }
}

