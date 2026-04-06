const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || "";
const YOUTUBE_CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID || "";
const BASE_URL = "https://www.googleapis.com/youtube/v3";

export interface YouTubeChannelStats {
  subscriberCount: number;
  viewCount: number;
  videoCount: number;
  channelTitle: string;
  channelId: string;
}

export interface YouTubeVideoStats {
  videoId: string;
  title: string;
  publishedAt: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  thumbnail: string;
}

export interface YouTubeData {
  channel: YouTubeChannelStats | null;
  recentVideos: YouTubeVideoStats[];
  topVideos: YouTubeVideoStats[];
}

async function ytFetch(endpoint: string, params: Record<string, string>) {
  if (!YOUTUBE_API_KEY) return null;

  const url = new URL(`${BASE_URL}/${endpoint}`);
  url.searchParams.set("key", YOUTUBE_API_KEY);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), { next: { revalidate: 300 } }); // Cache 5 min
  if (!res.ok) {
    console.error(`[YouTube] ${endpoint} failed:`, res.status);
    return null;
  }
  return res.json();
}

export async function getChannelStats(): Promise<YouTubeChannelStats | null> {
  if (!YOUTUBE_CHANNEL_ID) return null;

  const data = await ytFetch("channels", {
    part: "statistics,snippet",
    id: YOUTUBE_CHANNEL_ID,
  });

  const ch = data?.items?.[0];
  if (!ch) return null;

  return {
    subscriberCount: parseInt(ch.statistics.subscriberCount) || 0,
    viewCount: parseInt(ch.statistics.viewCount) || 0,
    videoCount: parseInt(ch.statistics.videoCount) || 0,
    channelTitle: ch.snippet.title,
    channelId: ch.id,
  };
}

export async function getRecentVideos(maxResults = 5): Promise<YouTubeVideoStats[]> {
  if (!YOUTUBE_CHANNEL_ID) return [];

  // Get recent video IDs
  const searchData = await ytFetch("search", {
    part: "snippet",
    channelId: YOUTUBE_CHANNEL_ID,
    order: "date",
    type: "video",
    maxResults: maxResults.toString(),
  });

  if (!searchData?.items?.length) return [];

  // Get full stats for each video
  const videoIds = searchData.items.map((i: any) => i.id.videoId).join(",");
  const statsData = await ytFetch("videos", {
    part: "statistics,snippet",
    id: videoIds,
  });

  if (!statsData?.items) return [];

  return statsData.items.map((v: any) => ({
    videoId: v.id,
    title: v.snippet.title,
    publishedAt: v.snippet.publishedAt,
    viewCount: parseInt(v.statistics.viewCount) || 0,
    likeCount: parseInt(v.statistics.likeCount) || 0,
    commentCount: parseInt(v.statistics.commentCount) || 0,
    thumbnail: v.snippet.thumbnails?.medium?.url || v.snippet.thumbnails?.default?.url || "",
  }));
}

export async function getTopVideos(maxResults = 5): Promise<YouTubeVideoStats[]> {
  if (!YOUTUBE_CHANNEL_ID) return [];

  // Get most viewed videos
  const searchData = await ytFetch("search", {
    part: "snippet",
    channelId: YOUTUBE_CHANNEL_ID,
    order: "viewCount",
    type: "video",
    maxResults: maxResults.toString(),
  });

  if (!searchData?.items?.length) return [];

  const videoIds = searchData.items.map((i: any) => i.id.videoId).join(",");
  const statsData = await ytFetch("videos", {
    part: "statistics,snippet",
    id: videoIds,
  });

  if (!statsData?.items) return [];

  return statsData.items.map((v: any) => ({
    videoId: v.id,
    title: v.snippet.title,
    publishedAt: v.snippet.publishedAt,
    viewCount: parseInt(v.statistics.viewCount) || 0,
    likeCount: parseInt(v.statistics.likeCount) || 0,
    commentCount: parseInt(v.statistics.commentCount) || 0,
    thumbnail: v.snippet.thumbnails?.medium?.url || v.snippet.thumbnails?.default?.url || "",
  }));
}

export async function getYouTubeData(): Promise<YouTubeData> {
  const [channel, recentVideos, topVideos] = await Promise.all([
    getChannelStats().catch(() => null),
    getRecentVideos(5).catch(() => []),
    getTopVideos(5).catch(() => []),
  ]);

  return { channel, recentVideos, topVideos };
}
