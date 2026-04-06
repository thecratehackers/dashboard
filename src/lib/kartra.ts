const KARTRA_API_URL = 'https://app.kartra.com/api';
const KARTRA_API_KEY = process.env.KARTRA_API_KEY || '';
const KARTRA_API_PASSWORD = process.env.KARTRA_API_PASSWORD || '';

interface KartraLead {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  company?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  zip?: string;
  ip?: string;
  date_joined: string;
  score?: number;
  source?: string;
  transactions?: KartraTransaction[];
  tags?: string[];
  memberships?: KartraMembership[];
}

interface KartraTransaction {
  id: string;
  product_name: string;
  price_point?: string;
  transaction_type: string; // Sale, Rebill, Refund, Cancellation
  amount: string;
  date: string;
}

interface KartraMembership {
  name: string;
  level_name: string;
  active: string; // "0" or "1"
}

interface KartraApiResponse {
  status: string;
  message?: string;
  lead_details?: KartraLead;
  leads?: KartraLead[];
}

class KartraService {
  private async makeRequest(action: string, params: Record<string, string> = {}): Promise<KartraApiResponse | null> {
    if (!KARTRA_API_KEY || !KARTRA_API_PASSWORD) {
      console.error('[Kartra] API credentials not configured');
      return null;
    }

    try {
      const formData = new URLSearchParams();
      formData.append('app_id', KARTRA_API_KEY);
      formData.append('api_key', KARTRA_API_PASSWORD);
      formData.append('api_action', action);
      
      Object.entries(params).forEach(([key, value]) => {
        formData.append(key, value);
      });

      console.log(`[Kartra] API call: ${action}`);

      const response = await fetch(KARTRA_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      });

      if (!response.ok) {
        console.error(`[Kartra] HTTP error: ${response.status}`);
        return null;
      }

      const data = await response.json();
      
      if (data.status === 'Error') {
        console.error(`[Kartra] API error: ${data.message}`);
        return null;
      }

      return data;
    } catch (error) {
      console.error('[Kartra] Request error:', error);
      return null;
    }
  }

  // Get a single lead by email
  async getLeadByEmail(email: string): Promise<KartraLead | null> {
    const result = await this.makeRequest('get_lead', {
      'lead[email]': email,
      'get_tags': '1',
      'get_transactions': '1',
      'get_memberships': '1',
    });

    if (result?.status === 'Success' && result.lead_details) {
      return result.lead_details;
    }

    return null;
  }

  // Search leads by tag or other criteria
  async searchLeads(params: {
    tag?: string;
    list?: string;
    product?: string;
    limit?: number;
    offset?: number;
  }): Promise<KartraLead[]> {
    const searchParams: Record<string, string> = {};
    
    if (params.tag) searchParams['search[tag]'] = params.tag;
    if (params.list) searchParams['search[list]'] = params.list;
    if (params.product) searchParams['search[product]'] = params.product;
    if (params.limit) searchParams['search[limit]'] = params.limit.toString();
    if (params.offset) searchParams['search[offset]'] = params.offset.toString();

    const result = await this.makeRequest('search_lead', searchParams);

    if (result?.status === 'Success' && result.leads) {
      return result.leads;
    }

    return [];
  }

  // Get all CrateHackers members
  async getCrateHackersMembers(limit = 100, offset = 0): Promise<KartraLead[]> {
    return this.searchLeads({
      product: 'Crate Hackers',
      limit,
      offset,
    });
  }

  // Parse lead data into our Customer format
  parseLeadToCustomer(lead: KartraLead): {
    email: string;
    kartraLeadId: string;
    name: string | null;
    company: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    planType: string | null;
    pricePoint: number | null;
    amountPaid: number | null;
    purchasedAt: Date | null;
    canceledAt: Date | null;
    source: string | null;
  } {
    // Find Crate Hackers membership
    const crateHackersMembership = lead.memberships?.find(m => 
      m.name.toLowerCase().includes('crate hackers')
    );

    // Find Crate Hackers transactions
    const transactions = lead.transactions?.filter(t => 
      t.product_name.toLowerCase().includes('crate hackers')
    ) || [];

    // Get first purchase (sale)
    const firstPurchase = transactions.find(t => t.transaction_type === 'Sale');
    
    // Get cancellation if any
    const cancellation = transactions.find(t => t.transaction_type === 'Cancellation');

    // Calculate total paid
    const totalPaid = transactions
      .filter(t => t.transaction_type === 'Sale' || t.transaction_type === 'Rebill')
      .reduce((sum, t) => sum + parseFloat(t.amount || '0'), 0);

    // Determine plan type from membership level or price point
    let planType = crateHackersMembership?.level_name || null;
    if (firstPurchase?.price_point) {
      const priceMap: Record<string, string> = {
        '7': 'Standard',
        '13': 'Standard',
        '25': 'Business Monthly',
        '39': 'Business Annual',
      };
      planType = priceMap[firstPurchase.price_point] || planType;
    }

    return {
      email: lead.email.toLowerCase(),
      kartraLeadId: lead.id,
      name: [lead.first_name, lead.last_name].filter(Boolean).join(' ') || null,
      company: lead.company || null,
      country: lead.country || null,
      state: lead.state || null,
      city: lead.city || null,
      planType,
      pricePoint: firstPurchase?.price_point ? parseInt(firstPurchase.price_point) : null,
      amountPaid: totalPaid || null,
      purchasedAt: firstPurchase?.date ? new Date(firstPurchase.date) : null,
      canceledAt: cancellation?.date ? new Date(cancellation.date) : null,
      source: lead.source || null,
    };
  }

  // Test connection
  async testConnection(): Promise<{ success: boolean; error?: string }> {
    // Try to get a lead (will fail gracefully if no leads)
    const result = await this.makeRequest('get_lead', {
      'lead[email]': 'test@test.com',
    });

    // Even if lead not found, if we got a response the connection works
    if (result !== null) {
      return { success: true };
    }

    return { success: false, error: 'Failed to connect to Kartra API' };
  }
}

export const kartraService = new KartraService();
export type { KartraLead, KartraTransaction, KartraMembership };




