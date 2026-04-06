const POSTHOG_API_BASE = process.env.POSTHOG_HOST || 'https://us.posthog.com';
const POSTHOG_API_KEY = process.env.POSTHOG_KEY || '';
const POSTHOG_PROJECT_ID = process.env.POSTHOG_PROJECT_ID || '';

interface PostHogPerson {
  id: string;
  uuid: string;
  distinct_ids: string[];
  properties: Record<string, unknown>;
  created_at: string;
}

interface PostHogEvent {
  id: string;
  uuid: string;
  distinct_id: string;
  event: string;
  timestamp: string;
  properties: Record<string, unknown>;
  elements?: Array<{
    tag_name: string;
    text?: string;
    href?: string;
  }>;
}

interface PostHogSession {
  id: string;
  distinct_id: string;
  start_time: string;
  end_time: string;
  duration: number;
  entry_url?: string;
  exit_url?: string;
  pageview_count: number;
  event_count: number;
  recording_duration?: number;
  active_seconds?: number;
  inactive_seconds?: number;
  click_count?: number;
  keypress_count?: number;
  mouse_activity_count?: number;
  console_log_count?: number;
  console_warn_count?: number;
  console_error_count?: number;
}

interface PostHogRecording {
  id: string;
  session_id: string;
  distinct_id: string;
  start_time: string;
  end_time: string;
  recording_duration: number;
  click_count: number;
  keypress_count: number;
  console_error_count: number;
  person?: {
    id: string;
    uuid: string;
    distinct_ids: string[];
    properties?: Record<string, unknown>;
  };
  viewed: boolean;
}

interface PostHogUserData {
  found: boolean;
  email: string;
  person?: {
    id: string;
    uuid: string;
    createdAt: string;
    properties: Record<string, unknown>;
  };
  summary: {
    totalEvents: number;
    totalSessions: number;
    totalPageviews: number;
    firstSeen: string | null;
    lastSeen: string | null;
  };
  recentEvents: Array<{
    id: string;
    event: string;
    timestamp: string;
    properties: Record<string, unknown>;
  }>;
  sessions: Array<{
    id: string;
    startTime: string;
    endTime: string;
    duration: number;
    pageviewCount: number;
    eventCount: number;
    entryUrl?: string;
    hasRecording: boolean;
  }>;
  recordings: Array<{
    id: string;
    startTime: string;
    duration: number;
    clickCount: number;
    viewed: boolean;
  }>;
  eventCounts: Record<string, number>;
  featureFlags?: Record<string, boolean | string>;
  location?: {
    country: string | null;
    city: string | null;
    region: string | null;
  };
  device?: {
    browser: string | null;
    browserVersion: string | null;
    os: string | null;
    deviceType: string | null;
  };
}

class PostHogService {
  private headers: HeadersInit;

  constructor() {
    this.headers = {
      Authorization: `Bearer ${POSTHOG_API_KEY}`,
      'Content-Type': 'application/json',
    };
  }

  private async makeRequest<T>(
    endpoint: string,
    params?: Record<string, string>,
    method: 'GET' | 'POST' = 'GET',
    body?: Record<string, unknown>
  ): Promise<T | null> {
    if (!POSTHOG_API_KEY) {
      console.error('[PostHog] API key not configured');
      return null;
    }

    try {
      const url = new URL(`${POSTHOG_API_BASE}${endpoint}`);
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          url.searchParams.append(key, value);
        });
      }

      console.log(`[PostHog] ${method}: ${url.toString()}`);

      const options: RequestInit = {
        method,
        headers: this.headers,
      };

      if (body && method === 'POST') {
        options.body = JSON.stringify(body);
      }

      const response = await fetch(url.toString(), options);

      if (!response.ok) {
        const text = await response.text();
        console.error(
          `[PostHog] API error: ${response.status} ${response.statusText} - ${text}`
        );
        return null;
      }

      return await response.json();
    } catch (error) {
      console.error('[PostHog] Request error:', error);
      return null;
    }
  }

  async testConnection(): Promise<{
    success: boolean;
    project?: string;
    error?: string;
  }> {
    try {
      if (!POSTHOG_PROJECT_ID) {
        return { success: false, error: 'Project ID not configured' };
      }

      const result = await this.makeRequest<{ id: number; name: string }>(
        `/api/projects/${POSTHOG_PROJECT_ID}/`
      );

      if (result) {
        return { success: true, project: result.name };
      }

      return { success: false, error: 'Failed to connect to PostHog' };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  // Get person by email (searches distinct_ids and properties)
  async getPersonByEmail(email: string): Promise<PostHogPerson | null> {
    if (!POSTHOG_PROJECT_ID) {
      console.error('[PostHog] Project ID not configured');
      return null;
    }

    // Search for person by email in properties or distinct_id
    const result = await this.makeRequest<{ results: PostHogPerson[] }>(
      `/api/projects/${POSTHOG_PROJECT_ID}/persons/`,
      {
        search: email,
      }
    );

    console.log('[PostHog] Person search result:', JSON.stringify(result, null, 2));

    if (result?.results?.length) {
      // Find exact match by email in properties or distinct_ids
      const exactMatch = result.results.find(
        (p) =>
          p.properties?.email === email ||
          (p.distinct_ids && p.distinct_ids.includes(email))
      );
      const person = exactMatch || result.results[0];
      
      // If distinct_ids is missing or empty, fetch full person details
      if (!person.distinct_ids || person.distinct_ids.length === 0) {
        console.log('[PostHog] Fetching full person details for:', person.id);
        const fullPerson = await this.makeRequest<PostHogPerson>(
          `/api/projects/${POSTHOG_PROJECT_ID}/persons/${person.id}/`
        );
        if (fullPerson) {
          console.log('[PostHog] Full person:', JSON.stringify(fullPerson, null, 2));
          return fullPerson;
        }
      }
      
      return person;
    }

    return null;
  }

  // Get events for a specific person by distinct_id or person_id
  async getPersonEvents(
    identifier: string,
    limit = 100,
    usePersonId = false
  ): Promise<PostHogEvent[]> {
    if (!POSTHOG_PROJECT_ID) {
      console.error('[PostHog] Project ID not configured');
      return [];
    }

    const params: Record<string, string> = {
      limit: limit.toString(),
      orderBy: '-timestamp',
    };
    
    if (usePersonId) {
      params.person_id = identifier;
    } else {
      params.distinct_id = identifier;
    }

    console.log('[PostHog] Fetching events with params:', params);

    const result = await this.makeRequest<{ results: PostHogEvent[] }>(
      `/api/projects/${POSTHOG_PROJECT_ID}/events/`,
      params
    );

    console.log('[PostHog] Events API response:', result ? `${result.results?.length || 0} events` : 'null');

    return result?.results || [];
  }

  // Get events for a person by email
  async getEventsByEmail(email: string, limit = 100): Promise<PostHogEvent[]> {
    const person = await this.getPersonByEmail(email);
    if (!person || !person.distinct_ids.length) {
      return [];
    }

    // Get events for primary distinct_id
    return this.getPersonEvents(person.distinct_ids[0], limit);
  }

  // Get session recordings for a person
  async getPersonRecordings(
    distinctId: string,
    limit = 20
  ): Promise<PostHogRecording[]> {
    if (!POSTHOG_PROJECT_ID) {
      console.error('[PostHog] Project ID not configured');
      return [];
    }

    const result = await this.makeRequest<{ results: PostHogRecording[] }>(
      `/api/projects/${POSTHOG_PROJECT_ID}/session_recordings/`,
      {
        person_uuid: distinctId,
        limit: limit.toString(),
        order: '-start_time',
      }
    );

    return result?.results || [];
  }

  // Query HogQL for analytics
  async queryHogQL(query: string): Promise<unknown[]> {
    if (!POSTHOG_PROJECT_ID) {
      console.error('[PostHog] Project ID not configured');
      return [];
    }

    const result = await this.makeRequest<{ results: unknown[][] }>(
      `/api/projects/${POSTHOG_PROJECT_ID}/query/`,
      {},
      'POST',
      { query: { kind: 'HogQLQuery', query } }
    );

    return result?.results || [];
  }

  // Get comprehensive user data by email
  async getUserData(email: string): Promise<PostHogUserData> {
    const person = await this.getPersonByEmail(email);

    if (!person) {
      return {
        found: false,
        email,
        summary: {
          totalEvents: 0,
          totalSessions: 0,
          totalPageviews: 0,
          firstSeen: null,
          lastSeen: null,
        },
        recentEvents: [],
        sessions: [],
        recordings: [],
        eventCounts: {},
      };
    }

    // Determine the distinct_id to use for fetching events
    const distinctId = (person.distinct_ids && person.distinct_ids.length > 0)
      ? person.distinct_ids[0]
      : (person.properties?.email as string) || email;
    
    console.log('[PostHog] Person ID:', person.id);
    console.log('[PostHog] Distinct IDs:', person.distinct_ids);
    console.log('[PostHog] Using distinct_id:', distinctId);

    // Try to get events by distinct_id first
    let events = await this.getPersonEvents(distinctId, 200, false);
    
    // If no events found by distinct_id, try by person_id
    if (events.length === 0 && person.id) {
      console.log('[PostHog] No events by distinct_id, trying person_id:', person.id);
      events = await this.getPersonEvents(person.id, 200, true);
    }
    
    console.log('[PostHog] Total events found:', events.length);

    // Get recordings using person UUID
    const recordings = await this.getPersonRecordings(person.uuid, 10);
    console.log('[PostHog] Found', recordings.length, 'recordings');

    // Process events
    const eventCounts: Record<string, number> = {};
    let pageviewCount = 0;
    let firstSeen: string | null = null;
    let lastSeen: string | null = null;
    let lastLocation: PostHogUserData['location'] = undefined;
    let lastDevice: PostHogUserData['device'] = undefined;

    const recentEvents: PostHogUserData['recentEvents'] = [];

    for (const event of events) {
      // Count events by type
      eventCounts[event.event] = (eventCounts[event.event] || 0) + 1;

      // Count pageviews
      if (event.event === '$pageview') {
        pageviewCount++;
      }

      // Track first/last seen
      const timestamp = event.timestamp;
      if (!firstSeen || timestamp < firstSeen) {
        firstSeen = timestamp;
      }
      if (!lastSeen || timestamp > lastSeen) {
        lastSeen = timestamp;
      }

      // Extract location from most recent event
      if (!lastLocation && event.properties) {
        const props = event.properties;
        if (props.$geoip_country_name || props.$geoip_city_name) {
          lastLocation = {
            country: (props.$geoip_country_name as string) || null,
            city: (props.$geoip_city_name as string) || null,
            region: (props.$geoip_subdivision_1_name as string) || null,
          };
        }
      }

      // Extract device info from most recent event
      if (!lastDevice && event.properties) {
        const props = event.properties;
        lastDevice = {
          browser: (props.$browser as string) || null,
          browserVersion: (props.$browser_version as string) || null,
          os: (props.$os as string) || null,
          deviceType: (props.$device_type as string) || null,
        };
      }

      // Add to recent events (top 20)
      if (recentEvents.length < 20) {
        recentEvents.push({
          id: event.id || event.uuid,
          event: event.event,
          timestamp: event.timestamp,
          properties: event.properties,
        });
      }
    }

    // Process recordings into sessions
    const sessions: PostHogUserData['sessions'] = recordings.map((rec) => ({
      id: rec.session_id || rec.id,
      startTime: rec.start_time,
      endTime: rec.end_time,
      duration: rec.recording_duration || 0,
      pageviewCount: 0,
      eventCount: rec.click_count + rec.keypress_count,
      entryUrl: undefined,
      hasRecording: true,
    }));

    // Process recordings for display
    const recordingsData: PostHogUserData['recordings'] = recordings.map(
      (rec) => ({
        id: rec.id,
        startTime: rec.start_time,
        duration: rec.recording_duration || 0,
        clickCount: rec.click_count || 0,
        viewed: rec.viewed || false,
      })
    );

    // Extract feature flags from person properties
    const featureFlags: Record<string, boolean | string> = {};
    if (person.properties) {
      for (const [key, value] of Object.entries(person.properties)) {
        if (key.startsWith('$feature/')) {
          const flagName = key.replace('$feature/', '');
          featureFlags[flagName] = value as boolean | string;
        }
      }
    }

    // Fall back to person properties for location/device if no events found
    if (!lastLocation && person.properties) {
      const props = person.properties;
      if (props.$geoip_country_name || props.$geoip_city_name) {
        lastLocation = {
          country: (props.$geoip_country_name as string) || null,
          city: (props.$geoip_city_name as string) || null,
          region: (props.$geoip_subdivision_1_name as string) || null,
        };
      }
    }

    if (!lastDevice && person.properties) {
      const props = person.properties;
      lastDevice = {
        browser: (props.$browser as string) || null,
        browserVersion: String(props.$browser_version || '') || null,
        os: (props.$os as string) || null,
        deviceType: (props.$device_type as string) || null,
      };
    }

    // Use person created_at as firstSeen if no events
    if (!firstSeen && person.created_at) {
      firstSeen = person.created_at;
    }

    return {
      found: true,
      email,
      person: {
        id: person.id,
        uuid: person.uuid,
        createdAt: person.created_at,
        properties: person.properties,
      },
      summary: {
        totalEvents: events.length,
        totalSessions: sessions.length,
        totalPageviews: pageviewCount,
        firstSeen,
        lastSeen,
      },
      recentEvents,
      sessions,
      recordings: recordingsData,
      eventCounts,
      featureFlags: Object.keys(featureFlags).length > 0 ? featureFlags : undefined,
      location: lastLocation,
      device: lastDevice,
    };
  }

  // Batch get user data for multiple emails
  async batchGetUserData(
    emails: string[]
  ): Promise<Map<string, PostHogUserData>> {
    const results = new Map<string, PostHogUserData>();

    for (const email of emails) {
      const userData = await this.getUserData(email);
      results.set(email, userData);
      // Rate limiting - 100ms between requests
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    return results;
  }
}

export const posthogService = new PostHogService();
export type {
  PostHogPerson,
  PostHogEvent,
  PostHogSession,
  PostHogRecording,
  PostHogUserData,
};

// force rebuild Tue Dec 16 13:41:41 EST 2025
