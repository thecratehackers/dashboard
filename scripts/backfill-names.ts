import { prisma } from "../src/lib/prisma";
import { bubbleService } from "../src/lib/bubble";

const BATCH_SIZE = 50;
const API_DELAY_MS = 100;

type CustomerRow = {
  id: string;
  email: string;
  bubbleUserId: string | null;
  name: string | null;
};

async function backfillNames(limit?: number) {
  console.log("═══════════════════════════════════════════════════════════");
  console.log("👤 CUSTOMER NAME BACKFILL");
  console.log("═══════════════════════════════════════════════════════════\n");

  let processedCount = 0;
  let updatedCount = 0;
  let namesFoundCount = 0;
  let cursorId: string | undefined = undefined;
  const startTime = Date.now();

  while (true) {
    // Get customers who have a bubbleUserId but no name
    const customers: CustomerRow[] = await prisma.customer.findMany({
      where: {
        bubbleUserId: { not: null },
        OR: [{ name: null }, { name: "" }],
      },
      orderBy: { createdAt: "desc" },
      take: BATCH_SIZE,
      skip: cursorId ? 1 : 0,
      ...(cursorId && { cursor: { id: cursorId } }),
      select: {
        id: true,
        email: true,
        bubbleUserId: true,
        name: true,
      },
    });

    if (customers.length === 0) {
      break;
    }

    console.log(
      `\n📊 Progress: ${processedCount}/${limit || "all"} (${namesFoundCount} names found)\n`,
    );

    for (const customer of customers) {
      if (limit && processedCount >= limit) {
        break;
      }

      processedCount++;
      cursorId = customer.id;

      try {
        // Look up user in Bubble/Kartra to get their name
        const result = await bubbleService.getUserWithKartraName(
          customer.email,
        );

        if (result.firstName || result.lastName) {
          const fullName = [result.firstName, result.lastName]
            .filter(Boolean)
            .join(" ");

          if (fullName) {
            namesFoundCount++;
            console.log(`✅ ${customer.email}: ${fullName}`);

            await prisma.customer.update({
              where: { id: customer.id },
              data: { name: fullName },
            });
            updatedCount++;
          }
        } else {
          console.log(`⚪ ${customer.email}: No name found`);
        }
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Unknown error";
        console.error(`❌ ${customer.email}: ${message}`);
      }

      await new Promise((resolve) => setTimeout(resolve, API_DELAY_MS));
    }

    if (limit && processedCount >= limit) {
      break;
    }
  }

  // Check remaining
  const remaining = await prisma.customer.count({
    where: {
      bubbleUserId: { not: null },
      OR: [{ name: null }, { name: "" }],
    },
  });

  const duration = Math.round((Date.now() - startTime) / 1000);

  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("✅ BACKFILL COMPLETE");
  console.log(`   Processed: ${processedCount}`);
  console.log(`   Names found: ${namesFoundCount}`);
  console.log(`   Updated: ${updatedCount}`);
  console.log(`   Duration: ${duration}s`);
  console.log("═══════════════════════════════════════════════════════════\n");

  if (remaining > 0) {
    console.log(`📋 ${remaining} customers still without names`);
    console.log(`   Run again without limit to process all`);
  }

  // Also show total stats
  const totalWithNames = await prisma.customer.count({
    where: { name: { not: null } },
  });
  const totalCustomers = await prisma.customer.count();
  console.log(
    `\n📈 Overall: ${totalWithNames}/${totalCustomers} customers have names (${Math.round((totalWithNames / totalCustomers) * 100)}%)`,
  );
}

// Parse command line arguments
const args = process.argv.slice(2);
const limitArg = args.find((arg) => arg.startsWith("--limit="));
const limit = limitArg ? parseInt(limitArg.split("=")[1], 10) : undefined;

backfillNames(limit)
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
