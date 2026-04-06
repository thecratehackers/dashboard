const SENTRY_API_BASE = "https://sentry.io/api/0";
const SENTRY_AUTH_TOKEN = process.env.SENTRY_AUTH_TOKEN || "";
const SENTRY_ORG = process.env.SENTRY_ORG || "";
const SENTRY_PROJECT = process.env.SENTRY_PROJECT || "";

interface SentryUser {
  id?: string;
  email?: string;
  username?: string;
  ip_address?: string;
}

interface SentryDevice {
  name?: string;
  family?: string;
  model?: string;
  brand?: string;
  type?: string;
  simulator?: boolean;
}

interface SentryOS {
  name?: string;
  version?: string;
  build?: string;
  kernel_version?: string;
}

interface SentryBrowser {
  name?: string;
  version?: string;
}

interface SentryContexts {
  device?: SentryDevice;
  os?: SentryOS;
  browser?: SentryBrowser;
}

interface SentryEvent {
  eventID: string;
  id?: string;
  dateCreated?: string;
  dateReceived?: string;
  user?: SentryUser;
  contexts?: SentryContexts;
  platform?: string;
  message?: string;
  title?: string;
  tags?: Array<{ key: string; value: string }>;
  context?: Record<string, unknown>;
}

interface SentryIssue {
  id: string;
  shortId: string;
  title: string;
  culprit?: string;
  level?: string;
  platform?: string;
  count?: string;
  userCount?: number;
  firstSeen?: string;
  lastSeen?: string;
  metadata?: {
    type?: string;
    value?: string;
  };
}

interface SentryUserDevice {
  email: string;
  sentryUserId?: string;
  devices: Array<{
    platform: string;
    os?: string;
    osVersion?: string;
    browser?: string;
    browserVersion?: string;
    deviceModel?: string;
    deviceBrand?: string;
    deviceType?: string;
    lastSeen: Date;
  }>;
  totalEvents: number;
  lastEventAt?: Date;
  errorSummary: {
    total: number;
    byPlatform: Record<string, number>;
  };
}

class SentryService {
  private headers: HeadersInit;

  constructor() {
    this.headers = {
      Authorization: `Bearer ${SENTRY_AUTH_TOKEN}`,
      "Content-Type": "application/json",
    };
  }

  private async makeRequest<T>(
    endpoint: string,
    params?: Record<string, string>
  ): Promise<T | null> {
    if (!SENTRY_AUTH_TOKEN || !SENTRY_ORG) {
      console.error("[Sentry] API token or organization not configured");
      return null;
    }

    try {
      const url = new URL(`${SENTRY_API_BASE}${endpoint}`);
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          url.searchParams.append(key, value);
        });
      }

      console.log(`[Sentry] GET: ${url.toString()}`);

      const response = await fetch(url.toString(), {
        method: "GET",
        headers: this.headers,
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(
          `[Sentry] API error: ${response.status} ${response.statusText} - ${text}`
        );
        return null;
      }

      return await response.json();
    } catch (error) {
      console.error("[Sentry] Request error:", error);
      return null;
    }
  }

  // Test API connection
  async testConnection(): Promise<{
    success: boolean;
    org?: string;
    error?: string;
  }> {
    try {
      const result = await this.makeRequest<{ slug: string; name: string }>(
        `/organizations/${SENTRY_ORG}/`
      );

      if (result) {
        return { success: true, org: result.name };
      }

      return { success: false, error: "Failed to connect to Sentry" };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  // Get recent events for the project
  async getRecentEvents(limit = 100): Promise<SentryEvent[]> {
    if (!SENTRY_PROJECT) {
      console.error("[Sentry] Project not configured");
      return [];
    }

    const result = await this.makeRequest<SentryEvent[]>(
      `/projects/${SENTRY_ORG}/${SENTRY_PROJECT}/events/`,
      { per_page: limit.toString() }
    );

    return result || [];
  }

  // Get events for a specific issue
  async getIssueEvents(issueId: string, limit = 100): Promise<SentryEvent[]> {
    const result = await this.makeRequest<SentryEvent[]>(
      `/organizations/${SENTRY_ORG}/issues/${issueId}/events/`,
      { per_page: limit.toString() }
    );

    return result || [];
  }

  // Get recent issues
  async getRecentIssues(limit = 100): Promise<SentryIssue[]> {
    if (!SENTRY_PROJECT) {
      console.error("[Sentry] Project not configured");
      return [];
    }

    const result = await this.makeRequest<SentryIssue[]>(
      `/projects/${SENTRY_ORG}/${SENTRY_PROJECT}/issues/`,
      { per_page: limit.toString() }
    );

    return result || [];
  }

  // Get issues affecting a specific user by email
  async getIssuesByUser(email: string, limit = 50): Promise<SentryIssue[]> {
    if (!SENTRY_PROJECT) {
      console.error("[Sentry] Project not configured");
      return [];
    }

    try {
      const result = await this.makeRequest<SentryIssue[]>(
        `/projects/${SENTRY_ORG}/${SENTRY_PROJECT}/issues/`,
        {
          query: `user.email:${email}`,
          per_page: limit.toString(),
        }
      );

      return result || [];
    } catch (error) {
      console.error("[Sentry] getIssuesByUser error:", error);
      return [];
    }
  }

  // Get issue details with latest event
  async getIssueDetails(issueId: string): Promise<{
    issue: SentryIssue | null;
    latestEvent: SentryEvent | null;
    events: SentryEvent[];
  }> {
    try {
      const [issue, events] = await Promise.all([
        this.makeRequest<SentryIssue>(`/issues/${issueId}/`),
        this.getIssueEvents(issueId, 10),
      ]);

      return {
        issue,
        latestEvent: events[0] || null,
        events,
      };
    } catch (error) {
      console.error("[Sentry] getIssueDetails error:", error);
      return { issue: null, latestEvent: null, events: [] };
    }
  }

  // Search events by user email using Discover API
  async searchEventsByEmail(
    email: string,
    limit = 100
  ): Promise<SentryEvent[]> {
    if (!SENTRY_PROJECT) {
      console.error("[Sentry] Project not configured");
      return [];
    }

    try {
      // Build URL with multiple field params (required by Sentry Discover API)
      const url = new URL(
        `${SENTRY_API_BASE}/organizations/${SENTRY_ORG}/events/`
      );
      url.searchParams.append("project", "4506148248551424");
      url.searchParams.append("query", `user.email:${email}`);
      url.searchParams.append("per_page", limit.toString());
      // Multiple field params
      [
        "id",
        "timestamp",
        "user",
        "os.name",
        "device.family",
        "release",
        "title",
      ].forEach((f) => {
        url.searchParams.append("field", f);
      });

      console.log(`[Sentry] Discover API: ${url.toString()}`);

      const response = await fetch(url.toString(), {
        method: "GET",
        headers: this.headers,
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(
          `[Sentry] Discover API error: ${response.status} - ${text}`
        );
        return [];
      }

      const result = (await response.json()) as {
        data: Array<Record<string, string | null>>;
      };
      if (!result?.data) return [];

      // Transform Discover results to SentryEvent format
      return result.data.map((row) => ({
        eventID: row.id || "",
        dateCreated: row.timestamp || undefined,
        user: {
          email: row.user?.replace("email:", "") || undefined,
        },
        tags: [
          row["os.name"] ? { key: "os.name", value: row["os.name"] } : null,
          row["device.family"]
            ? { key: "device.family", value: row["device.family"] }
            : null,
          row.release ? { key: "release", value: row.release } : null,
        ].filter(Boolean) as Array<{ key: string; value: string }>,
        title: row.title || undefined,
      }));
    } catch (error) {
      console.error("[Sentry] searchEventsByEmail error:", error);
      return [];
    }
  }

  // Discover events using Sentry's discover query (more powerful search)
  async discoverEvents(
    query: string,
    fields: string[],
    limit = 100
  ): Promise<unknown[]> {
    const result = await this.makeRequest<{ data: unknown[] }>(
      `/organizations/${SENTRY_ORG}/events/`,
      {
        project: SENTRY_PROJECT,
        query,
        field: fields.join(","),
        per_page: limit.toString(),
      }
    );

    return result?.data || [];
  }

  // Extract device info from an event
  private extractDeviceInfo(event: SentryEvent): {
    platform: string;
    os?: string;
    osVersion?: string;
    browser?: string;
    browserVersion?: string;
    deviceModel?: string;
    deviceBrand?: string;
    deviceType?: string;
  } {
    const contexts = event.contexts || {};
    const os = contexts.os;
    const browser = contexts.browser;
    const device = contexts.device;
    const tags = event.tags || [];

    // Get values from tags (used by Discover API results)
    const getTag = (key: string) => tags.find((t) => t.key === key)?.value;
    const osName = getTag("os.name") || os?.name;
    const deviceFamily = getTag("device.family") || device?.family;

    // Determine platform from event data
    let platform = event.platform || "unknown";
    if (osName?.toLowerCase().includes("ios")) {
      platform = "ios";
    } else if (osName?.toLowerCase().includes("android")) {
      platform = "android";
    } else if (
      osName?.toLowerCase().includes("mac") ||
      osName?.toLowerCase().includes("windows") ||
      osName?.toLowerCase().includes("linux")
    ) {
      platform = browser ? "web" : "desktop";
    }

    return {
      platform,
      os: osName,
      osVersion: os?.version,
      browser: browser?.name,
      browserVersion: browser?.version,
      deviceModel: device?.model || deviceFamily,
      deviceBrand: device?.brand,
      deviceType: device?.type,
    };
  }

  // Get user device data by analyzing their events
  async getUserDeviceData(email: string): Promise<SentryUserDevice | null> {
    const events = await this.searchEventsByEmail(email);

    if (events.length === 0) {
      console.log(`[Sentry] No events found for: ${email}`);
      return null;
    }

    const devicesMap = new Map<string, SentryUserDevice["devices"][0]>();
    const platformCounts: Record<string, number> = {};
    let sentryUserId: string | undefined;
    let lastEventAt: Date | undefined;

    for (const event of events) {
      // Extract Sentry user ID
      if (!sentryUserId && event.user?.id) {
        sentryUserId = event.user.id;
      }

      // Track last event time
      const eventDate = event.dateCreated
        ? new Date(event.dateCreated)
        : new Date();
      if (!lastEventAt || eventDate > lastEventAt) {
        lastEventAt = eventDate;
      }

      // Extract device info
      const deviceInfo = this.extractDeviceInfo(event);

      // Create unique key for this device
      const deviceKey = [
        deviceInfo.platform,
        deviceInfo.os || "",
        deviceInfo.osVersion || "",
        deviceInfo.browser || "",
        deviceInfo.deviceModel || "",
      ].join("|");

      // Track platform counts
      platformCounts[deviceInfo.platform] =
        (platformCounts[deviceInfo.platform] || 0) + 1;

      // Update or add device entry (keep most recent)
      const existing = devicesMap.get(deviceKey);
      if (!existing || eventDate > existing.lastSeen) {
        devicesMap.set(deviceKey, {
          ...deviceInfo,
          lastSeen: eventDate,
        });
      }
    }

    return {
      email,
      sentryUserId,
      devices: Array.from(devicesMap.values()).sort(
        (a, b) => b.lastSeen.getTime() - a.lastSeen.getTime()
      ),
      totalEvents: events.length,
      lastEventAt,
      errorSummary: {
        total: events.length,
        byPlatform: platformCounts,
      },
    };
  }

  // Batch process multiple emails
  async batchGetUserDevices(
    emails: string[]
  ): Promise<Map<string, SentryUserDevice>> {
    const results = new Map<string, SentryUserDevice>();

    for (const email of emails) {
      const deviceData = await this.getUserDeviceData(email);
      if (deviceData) {
        results.set(email, deviceData);
      }
      // Rate limiting
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    return results;
  }

  // Get aggregated device stats from recent events
  async getDeviceStats(limit = 1000): Promise<{
    totalEvents: number;
    platforms: Record<string, number>;
    browsers: Record<string, number>;
    osDistribution: Record<string, number>;
    deviceTypes: Record<string, number>;
    uniqueUsers: number;
  }> {
    const events = await this.getRecentEvents(limit);

    const platforms: Record<string, number> = {};
    const browsers: Record<string, number> = {};
    const osDistribution: Record<string, number> = {};
    const deviceTypes: Record<string, number> = {};
    const uniqueEmails = new Set<string>();

    for (const event of events) {
      const deviceInfo = this.extractDeviceInfo(event);

      platforms[deviceInfo.platform] =
        (platforms[deviceInfo.platform] || 0) + 1;

      if (deviceInfo.browser) {
        browsers[deviceInfo.browser] = (browsers[deviceInfo.browser] || 0) + 1;
      }

      if (deviceInfo.os) {
        osDistribution[deviceInfo.os] =
          (osDistribution[deviceInfo.os] || 0) + 1;
      }

      if (deviceInfo.deviceType) {
        deviceTypes[deviceInfo.deviceType] =
          (deviceTypes[deviceInfo.deviceType] || 0) + 1;
      }

      if (event.user?.email) {
        uniqueEmails.add(event.user.email);
      }
    }

    return {
      totalEvents: events.length,
      platforms,
      browsers,
      osDistribution,
      deviceTypes,
      uniqueUsers: uniqueEmails.size,
    };
  }

  // Parse Sentry event to CustomerError format
  parseEventToError(
    event: SentryEvent,
    customerId: string
  ): {
    customerId: string;
    externalId: string;
    message: string | null;
    level: string;
    platform: string;
    occurredAt: Date;
  } {
    const deviceInfo = this.extractDeviceInfo(event);

    return {
      customerId,
      externalId: event.eventID || event.id || "",
      message: event.title || event.message || null,
      level: "error",
      platform: deviceInfo.platform,
      occurredAt: event.dateCreated ? new Date(event.dateCreated) : new Date(),
    };
  }
}

export const sentryService = new SentryService();
export type {
  SentryEvent,
  SentryIssue,
  SentryUser,
  SentryDevice,
  SentryUserDevice,
};
