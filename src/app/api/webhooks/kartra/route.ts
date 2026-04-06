import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

// Kartra IPN (Instant Payment Notification) webhook
// Set this URL in Kartra: https://cockpit.on-forge.com/api/webhooks/kartra

interface KartraIPN {
  // Lead info
  lead_id?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  company?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  zip?: string;
  ip?: string;

  // Transaction info
  transaction_id?: string;
  product_name?: string;
  product_price_point?: string;
  transaction_type?: string; // Sale, Rebill, Refund, Cancellation
  transaction_amount?: string;
  transaction_date?: string;

  // Membership info
  membership_name?: string;
  membership_level?: string;
  membership_active?: string;
}

export async function POST(request: Request) {
  try {
    // Parse form data (Kartra sends form-encoded data)
    const formData = await request.formData();
    const data: KartraIPN = {};
    
    formData.forEach((value, key) => {
      (data as Record<string, string>)[key] = value.toString();
    });

    console.log('[Kartra Webhook] Received:', JSON.stringify(data));

    // Validate required fields
    if (!data.email) {
      console.error('[Kartra Webhook] Missing email');
      return NextResponse.json({ error: 'Missing email' }, { status: 400 });
    }

    // Only process Crate Hackers transactions
    const productName = data.product_name?.toLowerCase() || '';
    if (!productName.includes('crate hackers')) {
      console.log(`[Kartra Webhook] Ignoring non-CrateHackers product: ${data.product_name}`);
      return NextResponse.json({ status: 'ignored', reason: 'Not Crate Hackers product' });
    }

    const email = data.email.toLowerCase();
    const transactionType = data.transaction_type;

    // Find or create customer
    let customer = await prisma.customer.findUnique({
      where: { email },
    });

    const customerData = {
      kartraLeadId: data.lead_id || undefined,
      name: [data.first_name, data.last_name].filter(Boolean).join(' ') || undefined,
      company: data.company || undefined,
      country: data.country || undefined,
      state: data.state || undefined,
      city: data.city || undefined,
      planType: data.membership_level || undefined,
      pricePoint: data.product_price_point ? parseInt(data.product_price_point) : undefined,
      source: 'kartra_webhook',
    };

    if (!customer) {
      // Create new customer
      customer = await prisma.customer.create({
        data: {
          email,
          ...customerData,
          purchasedAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
          currentStage: 'purchased',
        },
      });
      console.log(`[Kartra Webhook] Created customer: ${email}`);
    }

    // Handle different transaction types
    switch (transactionType) {
      case 'Sale':
        // New purchase
        await prisma.customer.update({
          where: { email },
          data: {
            ...customerData,
            purchasedAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
            amountPaid: data.transaction_amount ? parseFloat(data.transaction_amount) : undefined,
            canceledAt: null, // Clear any previous cancellation
          },
        });

        // Create event
        await prisma.customerEvent.create({
          data: {
            customerId: customer.id,
            eventType: 'purchase',
            eventData: JSON.stringify({
              product: data.product_name,
              amount: data.transaction_amount,
              transactionId: data.transaction_id,
            }),
            source: 'kartra',
            occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
          },
        });

        console.log(`[Kartra Webhook] Sale recorded for: ${email}`);
        break;

      case 'Rebill':
        // Subscription rebill
        const currentAmountPaid = customer.amountPaid || 0;
        const rebillAmount = data.transaction_amount ? parseFloat(data.transaction_amount) : 0;

        await prisma.customer.update({
          where: { email },
          data: {
            amountPaid: currentAmountPaid + rebillAmount,
          },
        });

        await prisma.customerEvent.create({
          data: {
            customerId: customer.id,
            eventType: 'rebill',
            eventData: JSON.stringify({
              product: data.product_name,
              amount: data.transaction_amount,
              transactionId: data.transaction_id,
            }),
            source: 'kartra',
            occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
          },
        });

        console.log(`[Kartra Webhook] Rebill recorded for: ${email}`);
        break;

      case 'Refund':
        // Refund
        await prisma.customerEvent.create({
          data: {
            customerId: customer.id,
            eventType: 'refund',
            eventData: JSON.stringify({
              product: data.product_name,
              amount: data.transaction_amount,
              transactionId: data.transaction_id,
            }),
            source: 'kartra',
            occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
          },
        });

        console.log(`[Kartra Webhook] Refund recorded for: ${email}`);
        break;

      case 'Cancellation':
        // Subscription cancelled
        await prisma.customer.update({
          where: { email },
          data: {
            canceledAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
          },
        });

        await prisma.customerEvent.create({
          data: {
            customerId: customer.id,
            eventType: 'cancel',
            eventData: JSON.stringify({
              product: data.product_name,
              transactionId: data.transaction_id,
            }),
            source: 'kartra',
            occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
          },
        });

        console.log(`[Kartra Webhook] Cancellation recorded for: ${email}`);
        break;

      default:
        console.log(`[Kartra Webhook] Unknown transaction type: ${transactionType}`);
    }

    // Recalculate stage
    const updatedCustomer = await prisma.customer.findUnique({
      where: { email },
    });

    if (updatedCustomer) {
      const stage = calculateStage(updatedCustomer);
      const stuckDays = calculateStuckDays(stage, updatedCustomer);

      await prisma.customer.update({
        where: { email },
        data: { currentStage: stage, stuckSinceDays: stuckDays },
      });
    }

    // Log the webhook
    await prisma.syncLog.create({
      data: {
        source: 'kartra',
        jobType: 'webhook',
        status: 'success',
        message: `${transactionType} for ${email}`,
        recordsProcessed: 1,
        recordsUpdated: 1,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({ status: 'success' });
  } catch (error) {
    console.error('[Kartra Webhook] Error:', error);

    // Log the error
    await prisma.syncLog.create({
      data: {
        source: 'kartra',
        jobType: 'webhook',
        status: 'failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        completedAt: new Date(),
      },
    });

    return NextResponse.json(
      { error: 'Webhook processing failed' },
      { status: 500 }
    );
  }
}

// GET for testing/verification
export async function GET() {
  return NextResponse.json({
    status: 'active',
    webhook: 'kartra',
    message: 'Send POST requests from Kartra IPN to this endpoint',
  });
}




