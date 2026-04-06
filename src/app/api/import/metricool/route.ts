import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { parseMetricoolPDFFromBuffer } from "@/lib/metricool-pdf";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json(
        { error: "Only PDF files are supported" },
        { status: 400 }
      );
    }

    // Read file into buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Parse the PDF
    const report = await parseMetricoolPDFFromBuffer(buffer, file.name);

    // Create upload batch
    const batch = await prisma.metricUploadBatch.create({
      data: {
        source: "metricool",
        fileName: file.name,
        periodStart: report.periodStart,
        periodEnd: report.periodEnd,
        status: "processing",
      },
    });

    // Build all snapshot records
    const snapshotData = report.platforms.flatMap((platform) =>
      Object.entries(platform.metrics).map(([metricName, metricValue]) => ({
        platform: platform.platform,
        accountName: platform.accountName,
        metricName,
        metricValue,
        periodStart: report.periodStart,
        periodEnd: report.periodEnd,
        source: "metricool",
        uploadBatchId: batch.id,
        metadata: platform.metadata
          ? JSON.stringify(platform.metadata)
          : null,
      }))
    );

    // Insert all snapshots in one batch (avoids connection pool issues)
    await prisma.metricSnapshot.createMany({
      data: snapshotData,
    });

    // Update batch status
    await prisma.metricUploadBatch.update({
      where: { id: batch.id },
      data: {
        status: "success",
        metricsCount: snapshotData.length,
      },
    });

    // Build summary for response
    const summary = report.platforms
      .filter((p) => p.accountName !== "all_platforms")
      .map((p) => ({
        platform: p.platform,
        account: p.accountName,
        metricsCount: Object.keys(p.metrics).length,
        metrics: p.metrics,
      }));

    return NextResponse.json({
      success: true,
      batchId: batch.id,
      period: {
        start: report.periodStart?.toISOString(),
        end: report.periodEnd?.toISOString(),
      },
      platformsFound: summary.length,
      totalMetrics: snapshotData.length,
      summary,
    });
  } catch (error) {
    console.error("[Metricool Import] Error:", error);
    return NextResponse.json(
      {
        error: "Failed to import Metricool PDF",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
