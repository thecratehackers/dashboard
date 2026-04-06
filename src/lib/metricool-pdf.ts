import { execSync } from "child_process";
import { writeFileSync, unlinkSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

// =============================================
// Types
// =============================================

export interface MetricoolPlatformData {
  platform: "instagram" | "youtube" | "facebook" | "twitch";
  accountName: string;
  metrics: Record<string, number>;
  metadata?: Record<string, unknown>;
}

export interface MetricoolReport {
  platforms: MetricoolPlatformData[];
  periodStart: Date | null;
  periodEnd: Date | null;
  rawText: string;
}

// =============================================
// Helpers
// =============================================

/**
 * Parse strings like "2.08M" -> 2080000, "95.8K" -> 95800, "12,345" -> 12345, "$669.87" -> 669.87
 */
function parseValue(raw: string): number | null {
  if (!raw) return null;
  let cleaned = raw.replace(/[$,]/g, "").trim();

  const match = cleaned.match(/^([0-9.]+)\s*([KkMm]?)$/);
  if (!match) return null;

  let num = parseFloat(match[1]);
  if (isNaN(num)) return null;

  const suffix = match[2].toUpperCase();
  if (suffix === "K") num *= 1000;
  if (suffix === "M") num *= 1000000;

  return Math.round(num * 100) / 100;
}

/**
 * Parse date strings like "01 Apr 25" or "31 Mar 26"
 */
function parseMetricoolDate(raw: string): Date | null {
  const match = raw.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{2})/i);
  if (!match) return null;
  const months: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const day = parseInt(match[1]);
  const month = months[match[2].toLowerCase()];
  const year = 2000 + parseInt(match[3]);
  return new Date(year, month, day);
}

/**
 * Find a number near a label in text. Looks for patterns like:
 * "24.75K\nFollowers" or "Followers\n24.75K"
 */
function findMetric(text: string, labels: string[]): number | null {
  for (const label of labels) {
    // Pattern: number before label (e.g., "24.75K\nFollowers")
    const beforePattern = new RegExp(
      `([0-9.,]+[KkMm]?)\\s*(?:\\n|\\s)+${label}`,
      "i"
    );
    const beforeMatch = text.match(beforePattern);
    if (beforeMatch) {
      const val = parseValue(beforeMatch[1]);
      if (val !== null) return val;
    }

    // Pattern: label before number (e.g., "Followers\n24.75K")
    const afterPattern = new RegExp(
      `${label}\\s*(?:\\n|\\s)+([0-9.,]+[KkMm]?)`,
      "i"
    );
    const afterMatch = text.match(afterPattern);
    if (afterMatch) {
      const val = parseValue(afterMatch[1]);
      if (val !== null) return val;
    }
  }
  return null;
}

// =============================================
// Platform-specific extractors
// =============================================

function extractOverviewMetrics(allText: string): {
  totalFollowers: number | null;
  totalImpressions: number | null;
  totalInteractions: number | null;
  totalPosts: number | null;
} {
  // Pages 2-5 have the overview totals
  return {
    totalFollowers: findMetric(allText, ["Followers"]),
    totalImpressions: findMetric(allText, ["Impressions"]),
    totalInteractions: findMetric(allText, ["Interactions"]),
    totalPosts: findMetric(allText, ["Posts"]),
  };
}

function extractInstagramMetrics(pages: string[]): MetricoolPlatformData | null {
  // Instagram section starts with "aaronthecratehacker" or similar handle
  const igText = pages.join("\n");

  // Look for Instagram-specific sections
  const igSectionStart = igText.indexOf("aaronthecratehacker");
  if (igSectionStart === -1) return null;

  const section = igText.substring(igSectionStart);

  const metrics: Record<string, number> = {};

  // Community growth section
  const followers = findMetric(section, ["Followers"]);
  if (followers !== null) metrics.followers = followers;

  const followersBalance = findMetric(section, ["Followers\\s*balance", "balance"]);
  if (followersBalance !== null) metrics.followers_balance = followersBalance;

  // Content
  const totalContent = findMetric(section, ["Total content"]);
  if (totalContent !== null) metrics.total_content = totalContent;

  // Reach
  const views = findMetric(section, ["Views"]);
  if (views !== null) metrics.views = views;

  // Posts
  const posts = findMetric(section, ["Posts"]);
  if (posts !== null) metrics.posts = posts;

  // Reels
  const reels = findMetric(section, ["Reels"]);
  if (reels !== null) metrics.reels = reels;

  // Interactions
  const likes = findMetric(section, ["Likes"]);
  if (likes !== null) metrics.likes = likes;

  const comments = findMetric(section, ["Comments"]);
  if (comments !== null) metrics.comments = comments;

  const saved = findMetric(section, ["Saved"]);
  if (saved !== null) metrics.saved = saved;

  const shares = findMetric(section, ["Shares"]);
  if (shares !== null) metrics.shares = shares;

  const interactions = findMetric(section, ["Interactions"]);
  if (interactions !== null) metrics.interactions = interactions;

  // Stories
  const stories = findMetric(section, ["Stories"]);
  if (stories !== null) metrics.stories = stories;

  // Avg reach per day
  const avgReach = findMetric(section, ["Average reach\\s*per day"]);
  if (avgReach !== null) metrics.avg_reach_per_day = avgReach;

  return {
    platform: "instagram",
    accountName: "aaronthecratehacker",
    metrics,
  };
}

function extractYouTubeMetrics(pages: string[]): MetricoolPlatformData | null {
  const ytText = pages.join("\n");

  // YouTube section - look for "Crate Hackers" after Instagram sections
  const ytSectionStart = ytText.indexOf("Community growth\nCrate Hackers");
  if (ytSectionStart === -1) {
    // Try alternative
    const alt = ytText.indexOf("Crate Hackers\n12");
    if (alt === -1) return null;
  }

  const section = ytText.substring(ytSectionStart !== -1 ? ytSectionStart : 0);

  const metrics: Record<string, number> = {};

  const subscribers = findMetric(section, ["Subscribers"]);
  if (subscribers !== null) metrics.subscribers = subscribers;

  const revenue = findMetric(section, ["Revenue"]);
  if (revenue !== null) metrics.revenue = revenue;

  const videos = findMetric(section, ["Videos"]);
  if (videos !== null) metrics.videos = videos;

  const videoViews = findMetric(section, ["Video views"]);
  if (videoViews !== null) metrics.video_views = videoViews;

  const gained = findMetric(section, ["Gained"]);
  if (gained !== null) metrics.subscribers_gained = gained;

  const lost = findMetric(section, ["Lost"]);
  if (lost !== null) metrics.subscribers_lost = lost;

  const ytLikes = findMetric(section, ["Likes"]);
  if (ytLikes !== null) metrics.likes = ytLikes;

  const ytComments = findMetric(section, ["Comments"]);
  if (ytComments !== null) metrics.comments = ytComments;

  return {
    platform: "youtube",
    accountName: "Crate Hackers",
    metrics,
  };
}

function extractFacebookMetrics(pages: string[]): MetricoolPlatformData | null {
  const fbText = pages.join("\n");

  // Facebook = "DJ Aaron Traylor" sections (pages 9-20ish)
  const metrics: Record<string, number> = {};

  // From overview page (page 2)
  const overviewMatch = fbText.match(
    /DJ Aaron Traylor\n1\s+(\d+)\s+([0-9.,]+[KkMm]?)\s+(\d+)/
  );
  if (overviewMatch) {
    metrics.followers = 1;
  }

  // Look for Facebook-specific community growth
  const fbSection = fbText.indexOf("Community growth\nDJ Aaron Traylor");
  if (fbSection !== -1) {
    const section = fbText.substring(fbSection, fbSection + 500);
    const followers = findMetric(section, ["Followers"]);
    if (followers !== null) metrics.followers = followers;
    const totalContent = findMetric(section, ["Total content"]);
    if (totalContent !== null) metrics.total_content = totalContent;
  }

  // Page views
  const viewsSection = fbText.indexOf("Content Views on the page\nDJ Aaron Traylor");
  if (viewsSection !== -1) {
    const section = fbText.substring(viewsSection, viewsSection + 300);
    const views = findMetric(section, ["Views"]);
    if (views !== null) metrics.views = views;
  }

  if (Object.keys(metrics).length === 0) return null;

  return {
    platform: "facebook",
    accountName: "DJ Aaron Traylor",
    metrics,
  };
}

function extractTwitchMetrics(pages: string[]): MetricoolPlatformData | null {
  const text = pages.join("\n");

  // Twitch = "thecratehackers"
  const twitchStart = text.indexOf("Community growth\nthecratehackers");
  if (twitchStart === -1) return null;

  const section = text.substring(twitchStart, twitchStart + 500);
  const metrics: Record<string, number> = {};

  const followers = findMetric(section, ["Followers"]);
  if (followers !== null) metrics.followers = followers;

  const subs = findMetric(section, ["Subscribers"]);
  if (subs !== null) metrics.subscribers = subs;

  const videos = findMetric(section, ["Videos"]);
  if (videos !== null) metrics.videos = videos;

  return {
    platform: "twitch",
    accountName: "thecratehackers",
    metrics,
  };
}

// =============================================
// Country extraction (Instagram demographics)
// =============================================

function extractCountryData(pages: string[]): Record<string, number> | null {
  const text = pages.join("\n");
  const countrySection = text.indexOf("Top 10 countries");
  if (countrySection === -1) return null;

  const section = text.substring(countrySection, countrySection + 600);
  const countries: Record<string, number> = {};

  const pattern = /([A-Z][a-zA-Z\s]+)\s+([0-9.]+)%/g;
  let match;
  while ((match = pattern.exec(section)) !== null) {
    countries[match[1].trim()] = parseFloat(match[2]);
  }

  return Object.keys(countries).length > 0 ? countries : null;
}

// =============================================
// Main parser
// =============================================

export async function parseMetricoolPDF(
  filePath: string
): Promise<MetricoolReport> {
  // Use Python pdfplumber to extract text
  const scriptPath = join(process.cwd(), "scripts", "extract-pdf-text.py");
  const result = execSync(
    `python3 "${scriptPath}" "${filePath}"`,
    { maxBuffer: 10 * 1024 * 1024 }
  );

  const parsed = JSON.parse(result.toString());
  if (parsed.error) {
    throw new Error(`PDF extraction failed: ${parsed.error}`);
  }

  const pages: string[] = parsed.pages;
  const rawText = pages.join("\n---PAGE---\n");

  // Extract period dates from page 1
  const dateMatch = rawText.match(
    /(\d{1,2}\s+\w{3}\s+\d{2})\s+(\d{1,2}\s+\w{3}\s+\d{2})/
  );
  const periodStart = dateMatch ? parseMetricoolDate(dateMatch[1]) : null;
  const periodEnd = dateMatch ? parseMetricoolDate(dateMatch[2]) : null;

  const platforms: MetricoolPlatformData[] = [];

  // ---- OVERVIEW PAGE (page 2) has per-platform follower counts ----
  // Format: "24.75K\nFollowers\nDJ Aaron Traylor\n1 8213 12.30K 4236\nFacebook Instagram Youtube Twitch"
  const overviewPage = pages[1] || "";
  const overviewMatch = overviewPage.match(
    /([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s*\n\s*Facebook\s+Instagram\s+Youtube\s+Twitch/i
  );

  const fbFollowers = overviewMatch ? parseValue(overviewMatch[1]) : null;
  const igFollowers = overviewMatch ? parseValue(overviewMatch[2]) : null;
  const ytFollowers = overviewMatch ? parseValue(overviewMatch[3]) : null;
  const twFollowers = overviewMatch ? parseValue(overviewMatch[4]) : null;
  const totalFollowers = findMetric(overviewPage, ["Followers"]);

  // ---- IMPRESSIONS (page 3) ----
  const impPage = pages[2] || "";
  const impMatch = impPage.match(
    /([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s*\n\s*Facebook\s+Instagram\s+Youtube\s+Twitch/i
  );
  const fbImpressions = impMatch ? parseValue(impMatch[1]) : null;
  const igImpressions = impMatch ? parseValue(impMatch[2]) : null;
  const ytImpressions = impMatch ? parseValue(impMatch[3]) : null;
  const totalImpressions = findMetric(impPage, ["Impressions"]);

  // ---- INTERACTIONS (page 4) ----
  const intPage = pages[3] || "";
  const totalInteractions = findMetric(intPage, ["Interactions"]);

  // ---- POSTS (page 5) ----
  const postsPage = pages[4] || "";
  const totalPosts = findMetric(postsPage, ["Posts"]);

  // ---- INSTAGRAM (from pages ~21-41) ----
  // Page 21: "Community growth\naaronthecratehacker\n8213 3118 317"
  const igCommunityPage = pages[20] || "";
  const igCommunityMatch = igCommunityPage.match(
    /aaronthecratehacker\n([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)/
  );

  // Page 27: IG interactions
  const igInterPage = pages[26] || "";
  const igLikes = findMetric(igInterPage, ["Likes"]);
  const igComments = findMetric(igInterPage, ["Comments"]);
  const igSaved = findMetric(igInterPage, ["Saved"]);
  const igShares = findMetric(igInterPage, ["Shares"]);
  const igInteractions = findMetric(igInterPage, ["Interactions"]);

  // Page 34: IG reel interactions
  const igReelPage = pages[33] || "";
  const igReelLikes = findMetric(igReelPage, ["Likes"]);
  const igReelInteractions = findMetric(igReelPage, ["Interactions"]);
  const igReelShares = findMetric(igReelPage, ["Shares"]);

  const igMetrics: Record<string, number> = {};
  if (igFollowers !== null) igMetrics.followers = igFollowers;
  if (igCommunityMatch) {
    const parsed = parseValue(igCommunityMatch[1]);
    if (parsed !== null) igMetrics.followers = parsed; // More accurate from community page
    const balance = parseValue(igCommunityMatch[2]);
    if (balance !== null) igMetrics.followers_balance = balance;
    const content = parseValue(igCommunityMatch[3]);
    if (content !== null) igMetrics.total_content = content;
  }
  if (igImpressions !== null) igMetrics.impressions = igImpressions;
  if (igLikes !== null) igMetrics.post_likes = igLikes;
  if (igComments !== null) igMetrics.post_comments = igComments;
  if (igSaved !== null) igMetrics.post_saved = igSaved;
  if (igShares !== null) igMetrics.post_shares = igShares;
  if (igInteractions !== null) igMetrics.post_interactions = igInteractions;
  if (igReelLikes !== null) igMetrics.reel_likes = igReelLikes;
  if (igReelInteractions !== null) igMetrics.reel_interactions = igReelInteractions;
  if (igReelShares !== null) igMetrics.reel_shares = igReelShares;

  // Country data
  const countries = extractCountryData(pages);

  if (Object.keys(igMetrics).length > 0) {
    platforms.push({
      platform: "instagram",
      accountName: "aaronthecratehacker",
      metrics: igMetrics,
      metadata: countries ? { topCountries: countries } : undefined,
    });
  }

  // ---- YOUTUBE (from pages ~42-57) ----
  // Page 42: "Community growth\nCrate Hackers\n12.30K 669.87 309"
  const ytCommunityPage = pages[41] || "";
  const ytCommunityMatch = ytCommunityPage.match(
    /Crate Hackers\n([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)/
  );

  // Page 45: Video views
  const ytViewsPage = pages[44] || "";
  const ytVideoViews = findMetric(ytViewsPage, ["Video views"]);

  // Page 49: YT interactions
  const ytInterPage = pages[48] || "";
  const ytLikes = findMetric(ytInterPage, ["Likes"]);
  const ytDislikes = findMetric(ytInterPage, ["Dislikes"]);
  const ytComments = findMetric(ytInterPage, ["Comments"]);

  const ytMetrics: Record<string, number> = {};
  if (ytFollowers !== null) ytMetrics.subscribers = ytFollowers;
  if (ytCommunityMatch) {
    const subs = parseValue(ytCommunityMatch[1]);
    if (subs !== null) ytMetrics.subscribers = subs;
    const rev = parseValue(ytCommunityMatch[2]);
    if (rev !== null) ytMetrics.revenue = rev;
    const vids = parseValue(ytCommunityMatch[3]);
    if (vids !== null) ytMetrics.videos = vids;
  }
  if (ytVideoViews !== null) ytMetrics.video_views = ytVideoViews;
  if (ytImpressions !== null) ytMetrics.impressions = ytImpressions;
  if (ytLikes !== null) ytMetrics.likes = ytLikes;
  if (ytDislikes !== null) ytMetrics.dislikes = ytDislikes;
  if (ytComments !== null) ytMetrics.comments = ytComments;

  // YT subscribers gained/lost from community page
  const ytGainedMatch = ytCommunityPage.match(/(\d+)\s+(\d+)\s*\n\s*Gained\s+Lost/);
  if (ytGainedMatch) {
    ytMetrics.subscribers_gained = parseInt(ytGainedMatch[1]);
    ytMetrics.subscribers_lost = parseInt(ytGainedMatch[2]);
  }

  // YT country data (page 44)
  const ytDemoPage = pages[43] || "";
  const ytTrafficMatch = ytDemoPage.match(/Shorts\s+([0-9.]+)%/);
  if (ytTrafficMatch) {
    ytMetrics.shorts_traffic_pct = parseFloat(ytTrafficMatch[1]);
  }

  if (Object.keys(ytMetrics).length > 0) {
    platforms.push({
      platform: "youtube",
      accountName: "Crate Hackers",
      metrics: ytMetrics,
    });
  }

  // ---- FACEBOOK ----
  const fbMetrics: Record<string, number> = {};
  if (fbFollowers !== null) fbMetrics.followers = fbFollowers;
  if (fbImpressions !== null) fbMetrics.impressions = fbImpressions;

  // Page 11: FB content views
  const fbViewsPage = pages[10] || "";
  const fbViews = findMetric(fbViewsPage, ["Views"]);
  if (fbViews !== null) fbMetrics.views = fbViews;

  if (Object.keys(fbMetrics).length > 0) {
    platforms.push({
      platform: "facebook",
      accountName: "DJ Aaron Traylor",
      metrics: fbMetrics,
    });
  }

  // ---- TWITCH ----
  // Page 58: "Community growth\nthecratehackers\n4236 0"
  const twPage = pages[57] || "";
  const twMetrics: Record<string, number> = {};
  if (twFollowers !== null) twMetrics.followers = twFollowers;

  const twCommunityMatch = twPage.match(
    /thecratehackers\n([0-9.,]+[KkMm]?)\s+([0-9.,]+[KkMm]?)/
  );
  if (twCommunityMatch) {
    const f = parseValue(twCommunityMatch[1]);
    if (f !== null) twMetrics.followers = f;
  }

  // Page 59: Twitch subscribers
  const twSubPage = pages[58] || "";
  const twSubs = findMetric(twSubPage, ["Subscribers"]);
  if (twSubs !== null) twMetrics.subscribers = twSubs;

  if (Object.keys(twMetrics).length > 0) {
    platforms.push({
      platform: "twitch",
      accountName: "thecratehackers",
      metrics: twMetrics,
    });
  }

  // ---- COMBINED OVERVIEW ----
  const combinedMetrics: Record<string, number> = {};
  if (totalFollowers !== null) combinedMetrics.total_followers = totalFollowers;
  if (totalImpressions !== null) combinedMetrics.total_impressions = totalImpressions;
  if (totalInteractions !== null) combinedMetrics.total_interactions = totalInteractions;
  if (totalPosts !== null) combinedMetrics.total_posts = totalPosts;

  if (Object.keys(combinedMetrics).length > 0) {
    platforms.push({
      platform: "instagram",
      accountName: "all_platforms",
      metrics: combinedMetrics,
    });
  }

  return { platforms, periodStart, periodEnd, rawText };
}

/**
 * Parse a Metricool PDF from a Buffer (for API route uploads)
 */
export async function parseMetricoolPDFFromBuffer(
  buffer: Buffer,
  fileName?: string
): Promise<MetricoolReport> {
  // Write buffer to temp file, parse, then clean up
  const tmpPath = join(tmpdir(), `metricool-${Date.now()}.pdf`);
  writeFileSync(tmpPath, buffer);
  try {
    return await parseMetricoolPDF(tmpPath);
  } finally {
    try { unlinkSync(tmpPath); } catch {}
  }
}
