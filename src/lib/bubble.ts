const BUBBLE_API_BASE = "https://app.cratehackers.com/api/1.1";
const BUBBLE_DATA_API = `${BUBBLE_API_BASE}/obj`;
const BUBBLE_WORKFLOW_API = `${BUBBLE_API_BASE}/wf`;
const BUBBLE_API_KEY = process.env.BUBBLE_API_KEY || "";

interface BubbleUser {
  _id: string;
  Created_Date?: string;
  Modified_Date?: string;
  email?: string;
  authentication?: {
    email?: {
      email?: string;
    };
  };
  "First Name"?: string;
  "Last Name"?: string;
}

interface BubbleWorkflowResponse {
  status: string;
  response?:
    | BubbleUser
    | BubbleUser[]
    | {
        user?: BubbleUser;
        logins?: number;
        firstLogin?: string;
        lastLogin?: string;
        crates?: number;
        tracks?: number;
      };
}

interface BubbleDataResponse<T> {
  response: {
    results: T[];
    count: number;
    remaining: number;
  };
}

interface BubbleAppLogin {
  _id: string;
  "Created Date": string;
  email?: string;
}

interface BubbleCrate {
  _id: string;
  Created_Date: string;
  Creator?: string;
  user?: string;
}

class BubbleService {
  private headers: HeadersInit;

  constructor() {
    this.headers = {
      Authorization: `Bearer ${BUBBLE_API_KEY}`,
      "Content-Type": "application/json",
    };
  }

  // Call a Bubble workflow endpoint
  private async callWorkflow<T>(
    workflowName: string,
    params?: Record<string, string>
  ): Promise<T | null> {
    if (!BUBBLE_API_KEY) {
      console.error("[Bubble] API key not configured");
      return null;
    }

    try {
      const url = `${BUBBLE_WORKFLOW_API}/${workflowName}`;
      console.log(`[Bubble] Calling workflow: ${url} with params:`, params);

      const response = await fetch(url, {
        method: "POST",
        headers: this.headers,
        body: params ? JSON.stringify(params) : undefined,
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(`[Bubble] Workflow error: ${response.status} - ${text}`);
        return null;
      }

      const result = await response.json();
      console.log(
        `[Bubble] Workflow response:`,
        JSON.stringify(result).substring(0, 500)
      );
      return result;
    } catch (error) {
      console.error("[Bubble] Workflow error:", error);
      return null;
    }
  }

  // Query the Data API
  private async fetchData<T>(
    endpoint: string,
    params?: Record<string, string>
  ): Promise<BubbleDataResponse<T> | null> {
    if (!BUBBLE_API_KEY) {
      console.error("[Bubble] API key not configured");
      return null;
    }

    try {
      const url = new URL(`${BUBBLE_DATA_API}/${endpoint}`);
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          url.searchParams.append(key, value);
        });
      }

      console.log(`[Bubble] Data API GET: ${url.toString()}`);

      const response = await fetch(url.toString(), {
        method: "GET",
        headers: this.headers,
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(
          `[Bubble] Data API error: ${response.status} ${response.statusText} - ${text}`
        );
        return null;
      }

      return await response.json();
    } catch (error) {
      console.error("[Bubble] Fetch error:", error);
      return null;
    }
  }

  // Get user by email using the getUser workflow
  async getUserByEmail(email: string): Promise<BubbleUser | null> {
    const result = await this.callWorkflow<BubbleWorkflowResponse>("getUser", {
      email: email,
    });

    if (result?.status === "success" && result.response) {
      // The workflow returns { kartra: {...}, user: {...} }
      const response = result.response as {
        user?: BubbleUser;
        kartra?: unknown;
      };
      if (response.user && response.user._id) {
        console.log(`[Bubble] Found user: ${response.user._id}`);
        return response.user;
      }
    }

    console.log(`[Bubble] User not found via workflow for: ${email}`);
    return null;
  }

  // Get user with name from Kartra data
  async getUserWithKartraName(email: string): Promise<{
    user: BubbleUser | null;
    firstName: string | null;
    lastName: string | null;
  }> {
    const result = await this.callWorkflow<BubbleWorkflowResponse>("getUser", {
      email: email,
    });

    if (result?.status === "success" && result.response) {
      const response = result.response as {
        user?: BubbleUser;
        kartra?: Record<string, string | null>;
      };
      
      // Extract name from Kartra response (fields like "_api_c2_lead_details.first_name")
      const kartra = response.kartra || {};
      const firstName = kartra["_api_c2_lead_details.first_name"] || null;
      const lastName = kartra["_api_c2_lead_details.last_name"] || null;
      
      return {
        user: response.user || null,
        firstName,
        lastName,
      };
    }

    return { user: null, firstName: null, lastName: null };
  }

  // Get logins from App table - queries by EMAIL not user ID
  async getUserLoginsByEmail(
    email: string
  ): Promise<{
    count: number;
    firstLogin: Date | null;
    lastLogin: Date | null;
  }> {
    const constraints = JSON.stringify([
      { key: "email", constraint_type: "equals", value: email },
    ]);

    console.log(`[Bubble] Querying App table for email: ${email}`);

    // Get most recent login (note: "Created Date" with space)
    const lastResult = await this.fetchData<BubbleAppLogin>("App", {
      constraints,
      limit: "1",
      sort_field: "Created Date",
      descending: "true",
    });

    if (!lastResult?.response || lastResult.response.count === 0) {
      console.log(`[Bubble] No logins found for email: ${email}`);
      return { count: 0, firstLogin: null, lastLogin: null };
    }

    const count = lastResult.response.count + lastResult.response.remaining;
    const lastLogin = lastResult.response.results?.[0]?.["Created Date"]
      ? new Date(lastResult.response.results[0]["Created Date"])
      : null;

    // Get first login
    const firstResult = await this.fetchData<BubbleAppLogin>("App", {
      constraints,
      limit: "1",
      sort_field: "Created Date",
      descending: "false",
    });

    const firstLogin = firstResult?.response?.results?.[0]?.["Created Date"]
      ? new Date(firstResult.response.results[0]["Created Date"])
      : null;

    console.log(`[Bubble] Found ${count} logins for ${email}`);
    return { count, firstLogin, lastLogin };
  }

  // Count crates created by user - uses "Created By" field
  async getUserCratesCount(userId: string): Promise<number> {
    const constraints = JSON.stringify([
      { key: "Created By", constraint_type: "equals", value: userId },
    ]);

    console.log(`[Bubble] Querying Crate table for Created By: ${userId}`);

    const result = await this.fetchData<BubbleCrate>("Crate", {
      constraints,
      limit: "1",
    });

    const count = result?.response
      ? result.response.count + result.response.remaining
      : 0;

    console.log(`[Bubble] Found ${count} crates for user ${userId}`);
    return count;
  }

  // Debug: Get crates for a user to see the data
  async debugUserCrates(userId: string): Promise<unknown> {
    const constraints = JSON.stringify([
      { key: "Created By", constraint_type: "equals", value: userId },
    ]);

    return this.fetchData<BubbleCrate>("Crate", {
      constraints,
      limit: "5",
    });
  }

  // Main sync function for a single user
  async syncUserData(email: string): Promise<{
    user: BubbleUser | null;
    bubbleUserId: string | null;
    firstLogin: Date | null;
    lastLogin: Date | null;
    totalLogins: number;
    cratesCreated: number;
    tracksAdded: number;
    kartraFirstName: string | null;
    kartraLastName: string | null;
  }> {
    // Get logins by email (doesn't require user lookup)
    const loginData = await this.getUserLoginsByEmail(email);

    // Get user for ID (needed for crates query) and Kartra name data
    const userData = await this.getUserWithKartraName(email);

    if (!userData.user) {
      // Return login data even if no Bubble user found
      return {
        user: null,
        bubbleUserId: null,
        firstLogin: loginData.firstLogin,
        lastLogin: loginData.lastLogin,
        totalLogins: loginData.count,
        cratesCreated: 0,
        tracksAdded: 0,
        kartraFirstName: userData.firstName,
        kartraLastName: userData.lastName,
      };
    }

    console.log(`[Bubble] Found user via workflow: ${userData.user._id}`);

    // Get crates count using user ID
    const cratesCount = await this.getUserCratesCount(userData.user._id);

    return {
      user: userData.user,
      bubbleUserId: userData.user._id,
      firstLogin: loginData.firstLogin,
      lastLogin: loginData.lastLogin,
      totalLogins: loginData.count,
      cratesCreated: cratesCount,
      tracksAdded: 0,
      kartraFirstName: userData.firstName,
      kartraLastName: userData.lastName,
    };
  }

  // Get desktop app usage stats for a user by their Bubble user ID
  async getDesktopAppUsage(bubbleUserId: string): Promise<{
    totalFetches: number;
    recentFetches: number;
    lastUsedAt: Date | null;
  }> {
    if (!bubbleUserId) {
      return { totalFetches: 0, recentFetches: 0, lastUsedAt: null };
    }

    try {
      const constraints = JSON.stringify([
        { key: "user", constraint_type: "equals", value: bubbleUserId },
      ]);

      // Get total count and most recent
      const result = await this.fetchData<{ _id: string; "Created Date": string }>("Log", {
        constraints,
        limit: "1",
        sort_field: "Created Date",
        descending: "true",
      });

      if (!result?.response || result.response.count === 0) {
        return { totalFetches: 0, recentFetches: 0, lastUsedAt: null };
      }

      const totalFetches = result.response.count + result.response.remaining;
      const lastUsedAt = result.response.results?.[0]?.["Created Date"]
        ? new Date(result.response.results[0]["Created Date"])
        : null;

      // Get last 7 days count
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const recentConstraints = JSON.stringify([
        { key: "user", constraint_type: "equals", value: bubbleUserId },
        { key: "Created Date", constraint_type: "greater than", value: sevenDaysAgo.toISOString() },
      ]);

      const recentResult = await this.fetchData<{ _id: string }>("Log", {
        constraints: recentConstraints,
        limit: "1",
      });

      const recentFetches = recentResult?.response
        ? recentResult.response.count + recentResult.response.remaining
        : 0;

      return { totalFetches, recentFetches, lastUsedAt };
    } catch (error) {
      console.error(`[Bubble] Failed to get desktop usage for ${bubbleUserId}:`, error);
      return { totalFetches: 0, recentFetches: 0, lastUsedAt: null };
    }
  }

  // Test connection
  async testConnection(): Promise<{
    success: boolean;
    userCount?: number;
    appCount?: number;
    crateCount?: number;
    workflowTest?: string;
    error?: string;
  }> {
    try {
      const [users, apps, crates] = await Promise.all([
        this.fetchData<BubbleUser>("User", { limit: "1" }),
        this.fetchData<BubbleAppLogin>("App", { limit: "1" }),
        this.fetchData<BubbleCrate>("Crate", { limit: "1" }),
      ]);

      return {
        success: true,
        userCount: users?.response
          ? users.response.count + users.response.remaining
          : 0,
        appCount: apps?.response
          ? apps.response.count + apps.response.remaining
          : 0,
        crateCount: crates?.response
          ? crates.response.count + crates.response.remaining
          : 0,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  // Test the getUser workflow with a specific email
  async testGetUserWorkflow(email: string): Promise<unknown> {
    return this.callWorkflow("getUser", { email });
  }

  // Get sample records from tables to see field structure
  async getSampleRecords(): Promise<{
    app: unknown;
    crate: unknown;
  }> {
    const [app, crate] = await Promise.all([
      this.fetchData<Record<string, unknown>>("App", { limit: "1" }),
      this.fetchData<Record<string, unknown>>("Crate", { limit: "1" }),
    ]);

    return {
      app: app?.response?.results?.[0] || null,
      crate: crate?.response?.results?.[0] || null,
    };
  }

  // Get Kartra events for a user (purchases, cancellations)
  async getKartraEvents(email: string): Promise<{
    events: KartraEvent[];
    latestGrant: KartraEvent | null;
    latestRevoke: KartraEvent | null;
    currentPlan: string | null;
    isActive: boolean;
  }> {
    const constraints = JSON.stringify([
      { key: "Email", constraint_type: "equals", value: email },
    ]);

    const result = await this.fetchData<KartraEvent>("Kartra", {
      constraints,
      limit: "100",
      sort_field: "Created Date",
      descending: "true",
    });

    const events = result?.response?.results || [];

    // Find latest grant and revoke
    const latestGrant =
      events.find((e) => e.Activity?.includes("membership_granted")) || null;
    const latestRevoke =
      events.find((e) => e.Activity?.includes("membership_revoked")) || null;

    // Determine if currently active
    let isActive = false;
    let currentPlan: string | null = null;

    if (latestGrant) {
      // If there's a grant and either no revoke or grant is more recent
      if (!latestRevoke) {
        isActive = true;
        currentPlan = latestGrant["Access Level"] || null;
      } else {
        const grantDate = new Date(latestGrant["Created Date"]);
        const revokeDate = new Date(latestRevoke["Created Date"]);
        isActive = grantDate > revokeDate;
        currentPlan = isActive ? latestGrant["Access Level"] : null;
      }
    }

    return {
      events,
      latestGrant,
      latestRevoke,
      currentPlan,
      isActive,
    };
  }

  // Get recent Kartra events (for syncing new purchases/cancels)
  async getRecentKartraEvents(
    since: Date,
    limit = 100
  ): Promise<KartraEvent[]> {
    const constraints = JSON.stringify([
      {
        key: "Created Date",
        constraint_type: "greater than",
        value: since.toISOString(),
      },
    ]);

    const result = await this.fetchData<KartraEvent>("Kartra", {
      constraints,
      limit: limit.toString(),
      sort_field: "Created Date",
      descending: "true",
    });

    return result?.response?.results || [];
  }

  // Get all membership_granted events (for initial import)
  // Optional since parameter to filter by date range
  async getAllKartraGrants(
    limit = 100,
    cursor = 0,
    since?: Date
  ): Promise<{
    events: KartraEvent[];
    remaining: number;
  }> {
    const constraintsList: Array<{
      key: string;
      constraint_type: string;
      value: string;
    }> = [
      {
        key: "Activity",
        constraint_type: "text contains",
        value: "membership_granted",
      },
    ];

    if (since) {
      constraintsList.push({
        key: "Created Date",
        constraint_type: "greater than",
        value: since.toISOString(),
      });
    }

    const constraints = JSON.stringify(constraintsList);

    const result = await this.fetchData<KartraEvent>("Kartra", {
      constraints,
      limit: limit.toString(),
      cursor: cursor.toString(),
      sort_field: "Created Date",
      descending: "true",
    });

    return {
      events: result?.response?.results || [],
      remaining: result?.response?.remaining || 0,
    };
  }

  // Get all membership_revoked events for checking cancellations
  async getAllKartraRevokes(
    limit = 100,
    cursor = 0,
    since?: Date
  ): Promise<{
    events: KartraEvent[];
    remaining: number;
  }> {
    const constraintsList: Array<{
      key: string;
      constraint_type: string;
      value: string;
    }> = [
      {
        key: "Activity",
        constraint_type: "text contains",
        value: "membership_revoked",
      },
    ];

    if (since) {
      constraintsList.push({
        key: "Created Date",
        constraint_type: "greater than",
        value: since.toISOString(),
      });
    }

    const constraints = JSON.stringify(constraintsList);

    const result = await this.fetchData<KartraEvent>("Kartra", {
      constraints,
      limit: limit.toString(),
      cursor: cursor.toString(),
      sort_field: "Created Date",
      descending: "true",
    });

    return {
      events: result?.response?.results || [],
      remaining: result?.response?.remaining || 0,
    };
  }

  // Get Kartra grants for a specific email (to find original purchase date)
  async getKartraGrantsByEmail(email: string): Promise<KartraEvent[]> {
    const constraints = JSON.stringify([
      {
        key: "Activity",
        constraint_type: "text contains",
        value: "membership_granted",
      },
      { key: "Email", constraint_type: "equals", value: email },
    ]);

    const result = await this.fetchData<KartraEvent>("Kartra", {
      constraints,
      limit: "100",
      cursor: "0",
      sort_field: "Created Date",
      descending: "false", // Oldest first
    });

    return result?.response?.results || [];
  }
}

interface KartraEvent {
  _id: string;
  Email: string;
  Activity: string;
  "Access Level": string;
  "Created Date": string;
  "Modified Date"?: string;
}

export const bubbleService = new BubbleService();
export type { BubbleUser, BubbleAppLogin, BubbleCrate, KartraEvent };
