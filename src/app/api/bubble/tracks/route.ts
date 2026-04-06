import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { bubbleService } from '@/lib/bubble';

const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || '';
const BUBBLE_API_BASE = 'https://app.cratehackers.com/api/1.1/obj';

interface BubbleTrack {
  _id: string;
  'Created Date': string;
  'Modified Date'?: string;
  'Created By'?: string;
  Title?: string;
  Artist?: string;
  Album?: string;
  BPM?: number;
  Key?: string;
  Genre?: string;
  Year?: number;
  Duration?: number;
  artwork_url?: string;
  crate?: string;
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const email = request.nextUrl.searchParams.get('email');
  const limit = request.nextUrl.searchParams.get('limit') || '50';

  if (!email) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  try {
    // First get the user ID
    const user = await bubbleService.getUserByEmail(email);
    if (!user?._id) {
      return NextResponse.json({ found: false, email, tracks: [] });
    }

    const constraints = JSON.stringify([
      { key: 'Created By', constraint_type: 'equals', value: user._id },
    ]);

    const url = new URL(`${BUBBLE_API_BASE}/Track`);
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
      return NextResponse.json({ found: false, email, tracks: [] });
    }

    const data = await res.json();
    const results: BubbleTrack[] = data.response?.results || [];
    const totalCount = (data.response?.count || 0) + (data.response?.remaining || 0);

    const tracks = results.map((track) => ({
      id: track._id,
      title: track.Title || 'Unknown Track',
      artist: track.Artist || 'Unknown Artist',
      album: track.Album || null,
      bpm: track.BPM || null,
      key: track.Key || null,
      genre: track.Genre || null,
      year: track.Year || null,
      duration: track.Duration || null,
      artwork: track.artwork_url || null,
      crateId: track.crate || null,
      createdAt: track['Created Date'],
    }));

    // Group by genre
    const genreBreakdown: Record<string, number> = {};
    for (const track of tracks) {
      if (track.genre) {
        genreBreakdown[track.genre] = (genreBreakdown[track.genre] || 0) + 1;
      }
    }

    // BPM range
    const bpms = tracks.filter((t) => t.bpm).map((t) => t.bpm!);
    const avgBpm = bpms.length > 0 ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length) : null;

    return NextResponse.json({
      found: tracks.length > 0,
      email,
      bubbleUserId: user._id,
      tracks,
      summary: {
        total: totalCount,
        avgBpm,
        genreBreakdown,
        firstTrack: tracks.length > 0 ? tracks[tracks.length - 1].createdAt : null,
        lastTrack: tracks.length > 0 ? tracks[0].createdAt : null,
      },
    });
  } catch (error) {
    console.error(`Failed to fetch tracks for ${email}:`, error);
    return NextResponse.json({ error: 'Failed to fetch tracks' }, { status: 500 });
  }
}
