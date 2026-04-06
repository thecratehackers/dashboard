import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';
const BUBBLE_API_BASE = 'https://app.cratehackers.com/api/1.1/obj';

interface BubbleLogin {
  _id: string;
  'Created Date': string;
  email?: string;
  device?: string;
  ip_address?: string;
  location?: string;
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const email = request.nextUrl.searchParams.get('email');
  const limit = request.nextUrl.searchParams.get('limit') || '100';

  if (!email) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  try {
    const constraints = JSON.stringify([
      { key: 'email', constraint_type: 'equals', value: email },
    ]);

    const url = new URL(`${BUBBLE_API_BASE}/App`);
    url.searchParams.append('constraints', constraints);
    url.searchParams.append('limit', limit);
    url.searchParams.append('sort_field', 'Created Date');
    url.searchParams.append('descending', 'true');

    const res = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${BUBBLE_API_KEY}`,
        'Content-Type': 'application/json',
      },
    });

    if (!res.ok) {
      console.error(`Bubble API error: ${res.status}`);
      return NextResponse.json({ found: false, email, logins: [] });
    }

    const data = await res.json();
    const results: BubbleLogin[] = data.response?.results || [];
    const totalCount = (data.response?.count || 0) + (data.response?.remaining || 0);

    const logins = results.map((login) => ({
      id: login._id,
      timestamp: login['Created Date'],
      device: login.device || null,
      ipAddress: login.ip_address || null,
      location: login.location || null,
    }));

    // Calculate session patterns
    const loginDates = logins.map((l) => new Date(l.timestamp));
    const daysBetweenLogins: number[] = [];
    
    for (let i = 0; i < loginDates.length - 1; i++) {
      const diff = loginDates[i].getTime() - loginDates[i + 1].getTime();
      const days = diff / (1000 * 60 * 60 * 24);
      daysBetweenLogins.push(days);
    }

    const avgDaysBetween = daysBetweenLogins.length > 0
      ? daysBetweenLogins.reduce((a, b) => a + b, 0) / daysBetweenLogins.length
      : 0;

    // Group logins by day
    const loginsByDay: Record<string, number> = {};
    for (const login of logins) {
      const day = new Date(login.timestamp).toISOString().split('T')[0];
      loginsByDay[day] = (loginsByDay[day] || 0) + 1;
    }

    // Last 7 days activity
    const last7Days = [];
    for (let i = 0; i < 7; i++) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const day = date.toISOString().split('T')[0];
      last7Days.push({
        date: day,
        count: loginsByDay[day] || 0,
      });
    }

    return NextResponse.json({
      found: logins.length > 0,
      email,
      logins,
      summary: {
        total: totalCount,
        firstLogin: logins.length > 0 ? logins[logins.length - 1].timestamp : null,
        lastLogin: logins.length > 0 ? logins[0].timestamp : null,
        avgDaysBetweenLogins: Math.round(avgDaysBetween * 10) / 10,
        activeDays: Object.keys(loginsByDay).length,
      },
      last7Days,
      loginsByDay,
    });
  } catch (error) {
    console.error(`Failed to fetch logins for ${email}:`, error);
    return NextResponse.json({ error: 'Failed to fetch logins' }, { status: 500 });
  }
}
