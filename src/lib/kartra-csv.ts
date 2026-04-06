export interface KartraCSVRow {
  ID: string;
  Transaction_Type: string;
  Date: string;
  Product: string;
  Price_point: string;
  Quantity: string;
  Buyer_Username: string;
  Buyer_Name: string;
  Buyer_Company: string;
  Buyer_Email: string;
  Buyer_Country: string;
  Buyer_State: string;
  Buyer_City: string;
  Buyer_ZIP: string;
  Buyer_Address: string;
  Buyer_Phone: string;
  'Amount (USD)': string;
  'Base_Price (USD)': string;
  Coupon_code: string;
  'Coupon_discount (USD)': string;
  'Revenue (USD)': string;
  Processor: string;
  Processor_transaction_id: string;
  subscription_id: string;
  lead_id: string;
  Trial: string;
  Automatic_Cancellation: string;
  Subscription_payment_number: string;
}

export interface ParsedKartraCustomer {
  email: string;
  kartraLeadId: string;
  name: string;
  company: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  pricePoint: number;
  amountPaid: number;
  planType: string;
  purchasedAt: Date;
  processor: string;
  isTrial: boolean;
  subscriptionId: string;
  rawData: KartraCSVRow;
}

function parsePlanType(pricePoint: number, amount: number): string {
  // Based on the CSV data:
  // 7 = $15 (Monthly Standard)
  // 13 = Free trial
  // 25 = Free order (upgrade path)
  // 39 = $147 (Annual)
  if (pricePoint === 7) return 'Standard';
  if (pricePoint === 39) return 'Annual';
  if (pricePoint === 13 || pricePoint === 25) return 'Trial';
  if (amount >= 100) return 'Annual';
  if (amount > 0) return 'Standard';
  return 'Trial';
}

function parseKartraDate(dateStr: string): Date {
  // Format: "12/4/25 12:27" or "12/4/25 9:26"
  const match = dateStr.match(/(\d{1,2})\/(\d{1,2})\/(\d{2})\s+(\d{1,2}):(\d{2})/);
  if (!match) {
    return new Date();
  }

  const [, month, day, year, hour, minute] = match;
  const fullYear = 2000 + parseInt(year, 10);

  return new Date(fullYear, parseInt(month, 10) - 1, parseInt(day, 10), parseInt(hour, 10), parseInt(minute, 10));
}

export function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());

  return result;
}

export function parseKartraCSV(csvContent: string): ParsedKartraCustomer[] {
  const lines = csvContent.split('\n').filter(line => line.trim());

  if (lines.length < 2) {
    return [];
  }

  const headers = parseCSVLine(lines[0]);
  const customers: ParsedKartraCustomer[] = [];
  const seenEmails = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);

    if (values.length < headers.length) continue;

    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = values[index] || '';
    });

    const kartraRow = row as unknown as KartraCSVRow;
    const email = kartraRow.Buyer_Email?.toLowerCase().trim();

    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);

    const pricePoint = parseInt(kartraRow.Price_point, 10) || 0;
    const amount = parseFloat(kartraRow['Amount (USD)']) || 0;

    customers.push({
      email,
      kartraLeadId: kartraRow.lead_id,
      name: kartraRow.Buyer_Name,
      company: kartraRow.Buyer_Company || null,
      country: kartraRow.Buyer_Country || null,
      state: kartraRow.Buyer_State || null,
      city: kartraRow.Buyer_City || null,
      pricePoint,
      amountPaid: amount,
      planType: parsePlanType(pricePoint, amount),
      purchasedAt: parseKartraDate(kartraRow.Date),
      processor: kartraRow.Processor,
      isTrial: kartraRow.Trial === 'Yes',
      subscriptionId: kartraRow.subscription_id,
      rawData: kartraRow,
    });
  }

  return customers;
}

export function getImportSummary(customers: ParsedKartraCustomer[]): {
  total: number;
  byPlan: Record<string, number>;
  byCountry: Record<string, number>;
  dateRange: { earliest: Date; latest: Date } | null;
} {
  if (customers.length === 0) {
    return {
      total: 0,
      byPlan: {},
      byCountry: {},
      dateRange: null,
    };
  }

  const byPlan: Record<string, number> = {};
  const byCountry: Record<string, number> = {};
  let earliest = customers[0].purchasedAt;
  let latest = customers[0].purchasedAt;

  for (const customer of customers) {
    byPlan[customer.planType] = (byPlan[customer.planType] || 0) + 1;

    const country = customer.country || 'Unknown';
    byCountry[country] = (byCountry[country] || 0) + 1;

    if (customer.purchasedAt < earliest) earliest = customer.purchasedAt;
    if (customer.purchasedAt > latest) latest = customer.purchasedAt;
  }

  return {
    total: customers.length,
    byPlan,
    byCountry,
    dateRange: { earliest, latest },
  };
}




