const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN || "";

export interface SlackMessage {
  text: string;
  user: string;
  date: string;
  ts: string;
}

export interface SlackChannelFeed {
  name: string;
  channelId: string;
  messages: SlackMessage[];
  total: number;
}

async function getChannelMessages(
  channelId: string,
  limit = 10
): Promise<SlackMessage[]> {
  if (!SLACK_BOT_TOKEN) return [];

  const r = await fetch(
    `https://slack.com/api/conversations.history?channel=${channelId}&limit=${limit}`,
    {
      headers: { Authorization: `Bearer ${SLACK_BOT_TOKEN}` },
      next: { revalidate: 120 }, // Cache 2 min
    }
  );

  const d = await r.json();
  if (!d.ok) {
    console.error(`[Slack] ${channelId}:`, d.error);
    return [];
  }

  return (d.messages || [])
    .filter((m: any) => !m.subtype || m.subtype === "bot_message") // Skip join/leave
    .map((m: any) => ({
      text: cleanSlackText(m.text || ""),
      user: m.username || m.user || "unknown",
      date: new Date(parseFloat(m.ts) * 1000).toISOString().split("T")[0],
      ts: m.ts,
    }));
}

function cleanSlackText(text: string): string {
  // Remove Slack formatting: <mailto:email|email>, <@USER>, *bold*
  return text
    .replace(/<mailto:[^|]+\|([^>]+)>/g, "$1")
    .replace(/<mailto:([^>]+)>/g, "$1")
    .replace(/<@[^>]+>/g, "")
    .replace(/<#[^|]+\|([^>]+)>/g, "#$1")
    .replace(/<([^>]+)>/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface SlackDashboardData {
  featureRequests: SlackChannelFeed;
  bugReports: SlackChannelFeed;
}

export async function getSlackFeeds(): Promise<SlackDashboardData> {
  const featureId = process.env.SLACK_CHANNEL_FEATURE_REQUESTS || "";
  const bugId = process.env.SLACK_CHANNEL_BUG_REPORTS || "";

  const [featureMessages, bugMessages] = await Promise.all([
    getChannelMessages(featureId, 5),
    getChannelMessages(bugId, 5),
  ]);

  return {
    featureRequests: {
      name: "Feature Requests",
      channelId: featureId,
      messages: featureMessages,
      total: featureMessages.length,
    },
    bugReports: {
      name: "Bug Reports",
      channelId: bugId,
      messages: bugMessages,
      total: bugMessages.length,
    },
  };
}
