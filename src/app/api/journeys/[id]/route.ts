import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { sentryService } from '@/lib/sentry';
import { bubbleService } from '@/lib/bubble';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        events: {
          orderBy: { occurredAt: 'desc' },
          take: 100,
        },
        tickets: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        errors: {
          orderBy: { occurredAt: 'desc' },
          take: 20,
        },
      },
    });

    if (!customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    // Fetch LIVE data from Bubble and Sentry in parallel
    const [bubbleData, sentryData] = await Promise.all([
      bubbleService.syncUserData(customer.email),
      sentryService.getUserDeviceData(customer.email),
    ]);

    // Use live Bubble data, fall back to synced data
    const liveLogins = bubbleData.totalLogins > 0 ? bubbleData.totalLogins : customer.totalLogins;
    const liveCrates = bubbleData.cratesCreated > 0 ? bubbleData.cratesCreated : customer.cratesCreated;
    const liveLastLogin = bubbleData.lastLogin || customer.lastLoginAt;
    const liveFirstLogin = bubbleData.firstLogin || customer.firstLoginAt;

    // Build timeline from events
    const timeline = customer.events.map(event => ({
      id: event.id,
      type: event.eventType,
      source: event.source,
      date: event.occurredAt,
      data: event.eventData ? JSON.parse(event.eventData) : null,
    }));

    // Add milestone markers (using live data where available)
    const milestones = [
      { type: 'purchase', date: customer.purchasedAt, label: 'Purchased' },
      { type: 'email_sent', date: customer.passwordEmailSentAt, label: 'Password Email Sent' },
      { type: 'email_opened', date: customer.passwordEmailOpenedAt, label: 'Email Opened' },
      { type: 'first_login', date: liveFirstLogin, label: 'First Login' },
      { type: 'first_activity', date: customer.firstActivityAt || (liveCrates > 0 ? liveFirstLogin : null), label: 'First Activity' },
      { type: 'app_download', date: customer.appDownloadedAt, label: 'App Downloaded' },
      { type: 'canceled', date: customer.canceledAt, label: 'Canceled' },
    ].filter(m => m.date !== null);

    return NextResponse.json({
      customer: {
        id: customer.id,
        email: customer.email,
        name: customer.name,
        company: customer.company,
        country: customer.country,
        state: customer.state,
        city: customer.city,
        planType: customer.planType,
        amountPaid: customer.amountPaid,
        currentStage: customer.currentStage,
        stuckSinceDays: customer.stuckSinceDays,
        totalLogins: liveLogins,
        cratesCreated: liveCrates,
        tracksAdded: bubbleData.tracksAdded || customer.tracksAdded,
        lastLoginAt: liveLastLogin,
        firstLoginAt: liveFirstLogin,
        createdAt: customer.createdAt,
      },
      milestones,
      timeline,
      tickets: customer.tickets,
      errors: customer.errors,
      devices: sentryData?.devices || [],
      // Include data source info for debugging
      dataSource: {
        bubble: bubbleData.totalLogins > 0 ? 'live' : 'synced',
        sentry: sentryData ? 'live' : 'none',
      },
    });
  } catch (error) {
    console.error('[Journey Detail] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch journey' },
      { status: 500 }
    );
  }
}


