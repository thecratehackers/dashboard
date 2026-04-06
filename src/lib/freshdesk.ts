const FRESHDESK_DOMAIN = process.env.FRESHDESK_DOMAIN || '';
const FRESHDESK_API_KEY = process.env.FRESHDESK_API_KEY || '';

export interface FreshdeskTicket {
  id: number;
  subject: string;
  description_text: string;
  status: number;
  priority: number;
  requester_id: number;
  responder_id?: number;
  source: number;
  type?: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  due_by?: string;
  is_escalated: boolean;
  requester?: {
    id: number;
    name: string;
    email: string;
  };
  stats?: {
    agent_responded_at?: string;
    first_responded_at?: string;
    resolved_at?: string;
    closed_at?: string;
  };
}

export interface FreshdeskUserData {
  found: boolean;
  email: string;
  tickets: FreshdeskTicket[];
  summary: {
    total: number;
    open: number;
    pending: number;
    resolved: number;
    closed: number;
  };
}

// Status codes
const STATUS_LABELS: Record<number, string> = {
  2: 'Open',
  3: 'Pending',
  4: 'Resolved',
  5: 'Closed',
};

// Priority codes
const PRIORITY_LABELS: Record<number, string> = {
  1: 'Low',
  2: 'Medium',
  3: 'High',
  4: 'Urgent',
};

export function getStatusLabel(status: number): string {
  return STATUS_LABELS[status] || `Status ${status}`;
}

export function getPriorityLabel(priority: number): string {
  return PRIORITY_LABELS[priority] || `Priority ${priority}`;
}

class FreshdeskService {
  private baseURL: string;
  private headers: HeadersInit;

  constructor() {
    this.baseURL = FRESHDESK_DOMAIN ? `https://${FRESHDESK_DOMAIN}/api/v2` : '';
    this.headers = {
      Authorization: `Basic ${Buffer.from(`${FRESHDESK_API_KEY}:X`).toString('base64')}`,
      'Content-Type': 'application/json',
    };
  }

  private async makeRequest<T>(endpoint: string, params?: Record<string, string>): Promise<T | null> {
    if (!FRESHDESK_DOMAIN || !FRESHDESK_API_KEY) {
      console.error('[Freshdesk] API key or domain not configured');
      return null;
    }

    try {
      const url = new URL(`${this.baseURL}${endpoint}`);
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          url.searchParams.append(key, value);
        });
      }

      console.log(`[Freshdesk] GET: ${url.toString()}`);

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: this.headers,
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(`[Freshdesk] API error: ${response.status} - ${text}`);
        return null;
      }

      return await response.json();
    } catch (error) {
      console.error('[Freshdesk] Request error:', error);
      return null;
    }
  }

  async testConnection(): Promise<{ success: boolean; error?: string }> {
    try {
      const result = await this.makeRequest<FreshdeskTicket[]>('/tickets', { per_page: '1' });
      if (result !== null) {
        return { success: true };
      }
      return { success: false, error: 'Failed to connect to Freshdesk' };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  // Search tickets by requester email
  async getTicketsByEmail(email: string): Promise<FreshdeskTicket[]> {
    if (!FRESHDESK_DOMAIN || !FRESHDESK_API_KEY) {
      return [];
    }

    try {
      // Freshdesk search API uses a query format
      const query = `"requester.email:'${email}'"`;
      const url = new URL(`${this.baseURL}/search/tickets`);
      url.searchParams.append('query', query);

      console.log(`[Freshdesk] Search: ${url.toString()}`);

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: this.headers,
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(`[Freshdesk] Search error: ${response.status} - ${text}`);
        return [];
      }

      const result = await response.json();
      return result.results || [];
    } catch (error) {
      console.error('[Freshdesk] getTicketsByEmail error:', error);
      return [];
    }
  }

  // Get ticket by ID with full details
  async getTicket(id: number): Promise<FreshdeskTicket | null> {
    return this.makeRequest<FreshdeskTicket>(`/tickets/${id}`, { include: 'requester,stats' });
  }

  // Get all tickets (paginated) - for syncing
  async getAllTickets(
    page = 1,
    perPage = 100,
    updatedSince?: Date
  ): Promise<{ tickets: FreshdeskTicket[]; hasMore: boolean }> {
    if (!FRESHDESK_DOMAIN || !FRESHDESK_API_KEY) {
      return { tickets: [], hasMore: false };
    }

    try {
      const url = new URL(`${this.baseURL}/tickets`);
      url.searchParams.append('page', page.toString());
      url.searchParams.append('per_page', perPage.toString());
      url.searchParams.append('include', 'requester,stats');

      if (updatedSince) {
        url.searchParams.append(
          'updated_since',
          updatedSince.toISOString()
        );
      }

      console.log(`[Freshdesk] Fetching tickets page ${page}: ${url.toString()}`);

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: this.headers,
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(`[Freshdesk] Error: ${response.status} - ${text}`);
        return { tickets: [], hasMore: false };
      }

      const tickets: FreshdeskTicket[] = await response.json();

      // Check if there are more pages (Freshdesk returns up to per_page results)
      const hasMore = tickets.length === perPage;

      return { tickets, hasMore };
    } catch (error) {
      console.error('[Freshdesk] getAllTickets error:', error);
      return { tickets: [], hasMore: false };
    }
  }

  // Get user data summary
  async getUserData(email: string): Promise<FreshdeskUserData> {
    const tickets = await this.getTicketsByEmail(email);

    const summary = {
      total: tickets.length,
      open: tickets.filter((t) => t.status === 2).length,
      pending: tickets.filter((t) => t.status === 3).length,
      resolved: tickets.filter((t) => t.status === 4).length,
      closed: tickets.filter((t) => t.status === 5).length,
    };

    return {
      found: tickets.length > 0,
      email,
      tickets: tickets.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ),
      summary,
    };
  }
}

export const freshdeskService = new FreshdeskService();
export type { FreshdeskTicket as Ticket };

