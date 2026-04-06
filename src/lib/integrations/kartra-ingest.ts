import { prisma } from "@/lib/prisma";
import { calculateStage, calculateStuckDays } from "@/lib/journey";
import type { KartraIPN, StandardKartraEvent } from "./kartra-types";

export type KartraIngestResult =
  | { status: "processed" }
  | { status: "ignored"; reason: string }
  | { status: "missing_email" };

const CRATE_FILTER = "crate hackers";

/** Core dashboard ingest: same rules as legacy form webhook. */
export async function ingestKartraIpn(data: KartraIPN): Promise<KartraIngestResult> {
  if (!data.email?.trim()) {
    return { status: "missing_email" };
  }

  const productName = data.product_name?.toLowerCase() || "";
  if (!productName.includes(CRATE_FILTER)) {
    return { status: "ignored", reason: "Not Crate Hackers product" };
  }

  const email = data.email.toLowerCase();
  const transactionType = data.transaction_type;

  let customer = await prisma.customer.findUnique({
    where: { email },
  });

  const customerData = {
    kartraLeadId: data.lead_id || undefined,
    name: [data.first_name, data.last_name].filter(Boolean).join(" ") || undefined,
    company: data.company || undefined,
    country: data.country || undefined,
    state: data.state || undefined,
    city: data.city || undefined,
    planType: data.membership_level || undefined,
    pricePoint: data.product_price_point ? parseInt(data.product_price_point, 10) : undefined,
    source: "kartra_webhook",
  };

  if (!customer) {
    customer = await prisma.customer.create({
      data: {
        email,
        ...customerData,
        purchasedAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
        currentStage: "purchased",
      },
    });
  }

  switch (transactionType) {
    case "Sale":
      await prisma.customer.update({
        where: { email },
        data: {
          ...customerData,
          purchasedAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
          amountPaid: data.transaction_amount ? parseFloat(data.transaction_amount) : undefined,
          canceledAt: null,
        },
      });

      await prisma.customerEvent.create({
        data: {
          customerId: customer.id,
          eventType: "purchase",
          eventData: JSON.stringify({
            product: data.product_name,
            amount: data.transaction_amount,
            transactionId: data.transaction_id,
          }),
          source: "kartra",
          occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
        },
      });
      break;

    case "Rebill": {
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
          eventType: "rebill",
          eventData: JSON.stringify({
            product: data.product_name,
            amount: data.transaction_amount,
            transactionId: data.transaction_id,
          }),
          source: "kartra",
          occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
        },
      });
      break;
    }

    case "Refund":
      await prisma.customerEvent.create({
        data: {
          customerId: customer.id,
          eventType: "refund",
          eventData: JSON.stringify({
            product: data.product_name,
            amount: data.transaction_amount,
            transactionId: data.transaction_id,
          }),
          source: "kartra",
          occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
        },
      });
      break;

    case "Cancellation":
      await prisma.customer.update({
        where: { email },
        data: {
          canceledAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
        },
      });

      await prisma.customerEvent.create({
        data: {
          customerId: customer.id,
          eventType: "cancel",
          eventData: JSON.stringify({
            product: data.product_name,
            transactionId: data.transaction_id,
          }),
          source: "kartra",
          occurredAt: data.transaction_date ? new Date(data.transaction_date) : new Date(),
        },
      });
      break;

    default:
      console.log(`[Kartra Webhook] Unknown transaction type: ${transactionType}`);
      break;
  }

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

  await prisma.syncLog.create({
    data: {
      source: "kartra",
      jobType: "webhook",
      status: "success",
      message: `${transactionType} for ${email}`,
      recordsProcessed: 1,
      recordsUpdated: 1,
      completedAt: new Date(),
    },
  });

  return { status: "processed" };
}

/** Lead events: no product filter; ties into same Customer / CustomerEvent model. */
export async function ingestKartraLeadEvent(standard: StandardKartraEvent): Promise<void> {
  const email = standard.customer.email.toLowerCase().trim();
  if (!email) {
    throw new Error("Lead missing email");
  }

  const name = standard.customer.name?.trim() || undefined;
  const parts = name?.split(/\s+/) ?? [];
  const first_name = parts[0];
  const last_name = parts.length > 1 ? parts.slice(1).join(" ") : undefined;

  const leadId =
    pickString(standard.raw, ["lead_id", "leadId", "id"]) || undefined;

  let customer = await prisma.customer.findUnique({ where: { email } });

  if (!customer) {
    customer = await prisma.customer.create({
      data: {
        email,
        kartraLeadId: leadId,
        name: name || undefined,
        source: "kartra_json_webhook",
      },
    });
  } else if (name || leadId) {
    await prisma.customer.update({
      where: { email },
      data: {
        ...(name ? { name } : {}),
        ...(leadId ? { kartraLeadId: leadId } : {}),
        source: "kartra_json_webhook",
      },
    });
  }

  const refreshed = await prisma.customer.findUniqueOrThrow({ where: { email } });

  await prisma.customerEvent.create({
    data: {
      customerId: refreshed.id,
      eventType: "lead",
      eventData: JSON.stringify({
        product: standard.metrics.product,
        rawSnippet: safeJsonSlice(standard.raw, 4000),
      }),
      source: "kartra",
      occurredAt: new Date(standard.timestamp || Date.now()),
    },
  });

  await prisma.syncLog.create({
    data: {
      source: "kartra",
      jobType: "kartra_json_adapter",
      status: "success",
      message: `lead for ${email}`,
      recordsProcessed: 1,
      recordsUpdated: 1,
      completedAt: new Date(),
    },
  });
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      return String(v).trim();
    }
  }
  return "";
}

function safeJsonSlice(obj: unknown, max: number): string {
  try {
    const s = JSON.stringify(obj);
    return s.length > max ? `${s.slice(0, max)}…` : s;
  } catch {
    return "";
  }
}
