"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

interface Milestone {
  type: string;
  date: string;
  label: string;
}

interface TimelineEvent {
  id: string;
  type: string;
  source: string | null;
  date: string;
  data: Record<string, unknown> | null;
}

interface Ticket {
  id: string;
  externalId: string | null;
  subject: string | null;
  status: string | null;
  priority: string | null;
  category: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CustomerError {
  id: string;
  message: string | null;
  level: string | null;
  platform: string | null;
  occurredAt: string;
}

interface CustomerDevice {
  platform: string;
  os?: string | null;
  osVersion?: string | null;
  browser?: string | null;
  browserVersion?: string | null;
  deviceModel?: string | null;
  deviceBrand?: string | null;
  deviceType?: string | null;
  deviceFamily?: string | null;
  appVersion?: string | null;
  lastSeen: string;
  eventCount?: number;
}

interface SentryData {
  found: boolean;
  email: string;
  summary?: {
    totalEvents: number;
    firstSeen: string | null;
    lastSeen: string | null;
    uniqueDevices: number;
    errorCount: number;
  };
  location?: {
    country: string;
    city: string;
    region: string;
  } | null;
  devices?: CustomerDevice[];
  osDistribution?: Record<string, number>;
  appVersions?: Record<string, number>;
  recentErrors?: Array<{
    id: string;
    title: string;
    date: string;
    platform: string | null;
  }>;
}

interface SentryIssue {
  id: string;
  shortId: string;
  title: string;
  culprit: string;
  level: string;
  status: string;
  count: string;
  userCount: number;
  firstSeen: string;
  lastSeen: string;
  metadata?: {
    type?: string;
    value?: string;
  };
}

interface SentryIssuesData {
  found: boolean;
  email: string;
  issues: SentryIssue[];
  summary: {
    total: number;
    unresolved: number;
    byLevel: Record<string, number>;
  };
}

interface FreshdeskTicket {
  id: number;
  subject: string;
  description_text: string;
  status: number;
  priority: number;
  created_at: string;
  updated_at: string;
  tags: string[];
}

interface FreshdeskData {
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

interface PostHogData {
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

interface BubbleActivityData {
  found: boolean;
  email: string;
  bubbleUserId?: string;
  activities: Array<{
    id: string;
    timestamp: string;
    url: string;
    path: string;
    category: string;
  }>;
  summary: {
    total: number;
    uniquePages: number;
    pageCounts: Record<string, number>;
    firstSeen: string | null;
    lastSeen: string | null;
  };
}

interface BubbleCrateData {
  found: boolean;
  email: string;
  bubbleUserId?: string;
  crates: Array<{
    id: string;
    title: string;
    description: string | null;
    createdAt: string;
    updatedAt: string;
    type: string | null;
    category: string | null;
    status: string | null;
    published: boolean;
    live: boolean;
    image: string | null;
    trackCount: number;
    bookmarks: number;
  }>;
  summary: {
    total: number;
    published: number;
    live: number;
    totalTracks: number;
    categoryBreakdown: Record<string, number>;
  };
}

interface BubbleLoginData {
  found: boolean;
  email: string;
  logins: Array<{
    id: string;
    timestamp: string;
    device: string | null;
    ipAddress: string | null;
    location: string | null;
  }>;
  summary: {
    total: number;
    firstLogin: string | null;
    lastLogin: string | null;
    avgDaysBetweenLogins: number;
    activeDays: number;
  };
  last7Days: Array<{ date: string; count: number }>;
}

interface BubbleTrackData {
  found: boolean;
  email: string;
  tracks: Array<{
    id: string;
    title: string;
    artist: string;
    album: string | null;
    bpm: number | null;
    key: string | null;
    genre: string | null;
    artwork: string | null;
    createdAt: string;
  }>;
  summary: {
    total: number;
    avgBpm: number | null;
    genreBreakdown: Record<string, number>;
  };
}

interface DesktopAppData {
  found: boolean;
  bubbleUserId: string;
  summary: {
    totalFetches: number;
    firstUse: string | null;
    lastUse: string | null;
    daysSinceLastUse: number | null;
    usedDesktopApp: boolean;
    last7DaysFetches?: number;
    last30DaysFetches?: number;
    avgDailyLast7?: number;
    avgDailyLast30?: number;
  };
}

interface UnifiedActivity {
  id: string;
  type: "desktop" | "web" | "login";
  timestamp: string;
  label: string;
  detail?: string;
  icon: string;
}

interface UnifiedActivityData {
  found: boolean;
  email: string;
  bubbleUserId: string | null;
  activities: UnifiedActivity[];
  summary: {
    total: number;
    last7Days: number;
    last30Days: number;
    typeBreakdown: {
      desktop: number;
      web: number;
      login: number;
    };
    firstActivity: string | null;
    lastActivity: string | null;
  };
}

interface CustomerDetail {
  id: string;
  email: string;
  name: string | null;
  company: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  planType: string | null;
  amountPaid: number | null;
  currentStage: string;
  stuckSinceDays: number;
  totalLogins: number;
  cratesCreated: number;
  tracksAdded: number;
  lastLoginAt: string | null;
  createdAt: string;
}

interface JourneyData {
  customer: CustomerDetail;
  milestones: Milestone[];
  timeline: TimelineEvent[];
  tickets: Ticket[];
  errors: CustomerError[];
  devices: CustomerDevice[];
}

const STAGE_COLORS: Record<string, string> = {
  purchased: "bg-blue-500",
  email_sent: "bg-indigo-500",
  email_opened: "bg-violet-500",
  logged_in: "bg-purple-500",
  engaged: "bg-fuchsia-500",
  app_downloaded: "bg-pink-500",
  active: "bg-green-500",
  churned: "bg-red-500",
};

const MILESTONE_ORDER = [
  "purchase",
  "email_sent",
  "email_opened",
  "first_login",
  "first_activity",
  "app_download",
  "canceled",
];

type TabType = "overview" | "journey" | "analytics" | "support" | "devices";

interface JourneyDetailClientProps {
  id: string;
}

export default function JourneyDetailClient({ id }: JourneyDetailClientProps) {
  const router = useRouter();
  const [data, setData] = useState<JourneyData | null>(null);
  const [sentryData, setSentryData] = useState<SentryData | null>(null);
  const [sentryIssues, setSentryIssues] = useState<SentryIssuesData | null>(null);
  const [freshdeskData, setFreshdeskData] = useState<FreshdeskData | null>(null);
  const [posthogData, setPosthogData] = useState<PostHogData | null>(null);
  const [bubbleActivity, setBubbleActivity] = useState<BubbleActivityData | null>(null);
  const [bubbleCrates, setBubbleCrates] = useState<BubbleCrateData | null>(null);
  const [bubbleLogins, setBubbleLogins] = useState<BubbleLoginData | null>(null);
  const [bubbleTracks, setBubbleTracks] = useState<BubbleTrackData | null>(null);
  const [desktopApp, setDesktopApp] = useState<DesktopAppData | null>(null);
  const [unifiedActivity, setUnifiedActivity] = useState<UnifiedActivityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sentryLoading, setSentryLoading] = useState(false);
  const [posthogLoading, setPosthogLoading] = useState(false);
  const [bubbleLoading, setBubbleLoading] = useState(false);
  const [cratesLoading, setCratesLoading] = useState(false);
  const [loginsLoading, setLoginsLoading] = useState(false);
  const [tracksLoading, setTracksLoading] = useState(false);
  const [desktopLoading, setDesktopLoading] = useState(false);
  const [unifiedLoading, setUnifiedLoading] = useState(false);
  const [supportLoading, setSupportLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  useEffect(() => {
    async function fetchJourney() {
      try {
        const res = await fetch(`/api/journeys/${id}`);
        if (!res.ok) {
          if (res.status === 404) {
            setError("Customer not found");
          } else {
            setError("Failed to load journey");
          }
          return;
        }
        const journeyData = await res.json();
        setData(journeyData);

        if (journeyData.customer?.email) {
          const email = encodeURIComponent(journeyData.customer.email);

          setSentryLoading(true);
          fetch(`/api/sentry/customer?email=${email}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((sentry) => {
              if (sentry) setSentryData(sentry);
            })
            .catch((e) => console.error("Failed to fetch Sentry data:", e))
            .finally(() => setSentryLoading(false));

          setPosthogLoading(true);
          fetch(`/api/posthog/customer?email=${email}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((posthog) => {
              if (posthog) setPosthogData(posthog);
            })
            .catch((e) => console.error("Failed to fetch PostHog data:", e))
            .finally(() => setPosthogLoading(false));

          setBubbleLoading(true);
          fetch(`/api/bubble/activity?email=${email}&limit=100`)
            .then((res) => (res.ok ? res.json() : null))
            .then((activity) => {
              if (activity) {
                setBubbleActivity(activity);
                // If we have a bubbleUserId, fetch desktop app usage
                if (activity.bubbleUserId) {
                  setDesktopLoading(true);
                  fetch(`/api/bubble/logs?bubbleUserId=${activity.bubbleUserId}`)
                    .then((res) => (res.ok ? res.json() : null))
                    .then((logs) => {
                      if (logs) setDesktopApp(logs);
                    })
                    .catch((e) => console.error("Failed to fetch desktop app logs:", e))
                    .finally(() => setDesktopLoading(false));
                }
              }
            })
            .catch((e) => console.error("Failed to fetch Bubble activity:", e))
            .finally(() => setBubbleLoading(false));

          setCratesLoading(true);
          fetch(`/api/bubble/crates?email=${email}&limit=50`)
            .then((res) => (res.ok ? res.json() : null))
            .then((crates) => {
              if (crates) setBubbleCrates(crates);
            })
            .catch((e) => console.error("Failed to fetch crates:", e))
            .finally(() => setCratesLoading(false));

          // Fetch login history
          setLoginsLoading(true);
          fetch(`/api/bubble/logins?email=${email}&limit=100`)
            .then((res) => (res.ok ? res.json() : null))
            .then((logins) => {
              if (logins) setBubbleLogins(logins);
            })
            .catch((e) => console.error("Failed to fetch logins:", e))
            .finally(() => setLoginsLoading(false));

          // Fetch tracks
          setTracksLoading(true);
          fetch(`/api/bubble/tracks?email=${email}&limit=50`)
            .then((res) => (res.ok ? res.json() : null))
            .then((tracks) => {
              if (tracks) setBubbleTracks(tracks);
            })
            .catch((e) => console.error("Failed to fetch tracks:", e))
            .finally(() => setTracksLoading(false));

          // Fetch unified activity for the timeline
          setUnifiedLoading(true);
          fetch(`/api/bubble/unified-activity?email=${email}&limit=100`)
            .then((res) => (res.ok ? res.json() : null))
            .then((unified) => {
              if (unified) setUnifiedActivity(unified);
            })
            .catch((e) => console.error("Failed to fetch unified activity:", e))
            .finally(() => setUnifiedLoading(false));

          // Fetch Freshdesk tickets and Sentry issues for Support tab
          setSupportLoading(true);
          Promise.all([
            fetch(`/api/freshdesk/customer?email=${email}`)
              .then((res) => (res.ok ? res.json() : null))
              .catch((e) => {
                console.error("Failed to fetch Freshdesk data:", e);
                return null;
              }),
            fetch(`/api/sentry/issues?email=${email}`)
              .then((res) => (res.ok ? res.json() : null))
              .catch((e) => {
                console.error("Failed to fetch Sentry issues:", e);
                return null;
              }),
          ])
            .then(([freshdesk, issues]) => {
              if (freshdesk) setFreshdeskData(freshdesk);
              if (issues) setSentryIssues(issues);
            })
            .finally(() => setSupportLoading(false));
        }
      } catch {
        setError("Failed to load journey");
      } finally {
        setLoading(false);
      }
    }

    fetchJourney();
  }, [id]);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const formatShortDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-slate-400">Loading...</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-400 mb-4">{error || "Something went wrong"}</p>
          <button
            onClick={() => router.push("/journeys")}
            className="text-cyan-400 hover:underline"
          >
            Back to Journeys
          </button>
        </div>
      </div>
    );
  }

  const { customer, milestones, timeline, tickets, errors } = data;

  const sortedMilestones = [...milestones].sort((a, b) => {
    return MILESTONE_ORDER.indexOf(a.type) - MILESTONE_ORDER.indexOf(b.type);
  });

  const sentryIssueCount = sentryIssues?.summary?.total || 0;
  const supportBadge = tickets.length + sentryIssueCount + errors.length;

  const tabs: { id: TabType; label: string; icon: string; badge?: number }[] = [
    { id: "overview", label: "Overview", icon: "👤" },
    { id: "journey", label: "Journey", icon: "🎯" },
    { id: "analytics", label: "Analytics", icon: "📊" },
    {
      id: "support",
      label: "Support",
      icon: "🎫",
      badge: supportBadge,
    },
    { id: "devices", label: "Devices", icon: "💻" },
  ];

  return (
    <div className="min-h-screen bg-slate-950">
      {/* Header */}
      <nav className="bg-slate-900 border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push("/journeys")}
              className="text-slate-400 hover:text-white transition-colors"
            >
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>
            <div className="flex-1">
              <h1 className="text-xl font-bold text-white">{customer.email}</h1>
              {customer.name && (
                <p className="text-slate-400 text-sm">{customer.name}</p>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span
                className={`inline-flex px-3 py-1 rounded-full text-sm font-medium ${
                  customer.planType === "Annual"
                    ? "bg-purple-900/50 text-purple-300 border border-purple-700"
                    : customer.planType === "Trial"
                    ? "bg-slate-700 text-slate-300 border border-slate-600"
                    : "bg-cyan-900/50 text-cyan-300 border border-cyan-700"
                }`}
              >
                {customer.planType || "Unknown"}
              </span>
              <span
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${
                  STAGE_COLORS[customer.currentStage]
                } bg-opacity-20 border border-current`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    STAGE_COLORS[customer.currentStage]
                  }`}
                />
                {customer.currentStage
                  .replace(/_/g, " ")
                  .replace(/\b\w/g, (l) => l.toUpperCase())}
              </span>
            </div>
          </div>
        </div>
      </nav>

      {/* Tabs */}
      <div className="bg-slate-900/50 border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex gap-1 overflow-x-auto py-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
                  activeTab === tab.id
                    ? "bg-cyan-600 text-white"
                    : "text-slate-400 hover:text-white hover:bg-slate-800"
                }`}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.badge && tab.badge > 0 && (
                  <span className="bg-slate-700 text-slate-300 text-xs px-1.5 py-0.5 rounded-full">
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Overview Tab */}
        {activeTab === "overview" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Customer Details */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <h2 className="text-lg font-bold text-white mb-4">
                Customer Details
              </h2>
              <dl className="grid grid-cols-2 gap-4">
                {customer.company && (
                  <div>
                    <dt className="text-slate-500 text-sm">Company</dt>
                    <dd className="text-white">{customer.company}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-slate-500 text-sm">Location</dt>
                  <dd className="text-white">
                    {[customer.city, customer.state, customer.country]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </dd>
                </div>
                {customer.amountPaid !== null && customer.amountPaid > 0 && (
                  <div>
                    <dt className="text-slate-500 text-sm">Amount Paid</dt>
                    <dd className="text-white">${customer.amountPaid}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-slate-500 text-sm">Customer Since</dt>
                  <dd className="text-white">
                    {formatDate(customer.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 text-sm">Last Seen</dt>
                  <dd className="text-white">
                    {formatDate(customer.lastLoginAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 text-sm">Days at Stage</dt>
                  <dd className="text-white">{customer.stuckSinceDays} days</dd>
                </div>
              </dl>
            </div>

            {/* Activity Stats */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <h2 className="text-lg font-bold text-white mb-4">
                Activity Stats
              </h2>
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-slate-800/50 rounded-lg p-4 text-center">
                  <p className="text-3xl font-bold text-cyan-400">
                    {customer.totalLogins}
                  </p>
                  <p className="text-slate-400 text-sm">Logins</p>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-4 text-center">
                  <p className="text-3xl font-bold text-purple-400">
                    {bubbleCrates?.summary?.total || customer.cratesCreated}
                  </p>
                  <p className="text-slate-400 text-sm">Crates</p>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-4 text-center">
                  <p className="text-3xl font-bold text-pink-400">
                    {bubbleCrates?.summary?.totalTracks || customer.tracksAdded}
                  </p>
                  <p className="text-slate-400 text-sm">Tracks</p>
                </div>
              </div>
            </div>

            {/* User's Crates */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 lg:col-span-2">
              <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <span>📦</span> Crates Created
                {bubbleCrates?.summary?.total ? (
                  <span className="text-sm font-normal text-slate-400">
                    ({bubbleCrates.summary.total} total)
                  </span>
                ) : null}
              </h2>
              {cratesLoading ? (
                <div className="text-center py-8">
                  <div className="text-2xl mb-2 animate-pulse">⏳</div>
                  <p className="text-slate-400">Loading crates...</p>
                </div>
              ) : bubbleCrates?.found && bubbleCrates.crates.length > 0 ? (
                <div className="space-y-3 max-h-[400px] overflow-y-auto">
                  {bubbleCrates.crates.map((crate) => (
                    <div
                      key={crate.id}
                      className="flex items-start gap-4 p-4 bg-slate-800/50 rounded-lg hover:bg-slate-800 transition-colors"
                    >
                      {crate.image ? (
                        <img
                          src={crate.image}
                          alt={crate.title}
                          className="w-16 h-16 rounded-lg object-cover flex-shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-lg bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center flex-shrink-0">
                          <span className="text-2xl">📦</span>
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-white font-medium truncate">
                            {crate.title}
                          </h3>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {crate.published && (
                              <span className="px-2 py-0.5 bg-green-900/50 text-green-300 text-xs rounded">
                                Published
                              </span>
                            )}
                            {crate.live && (
                              <span className="px-2 py-0.5 bg-red-900/50 text-red-300 text-xs rounded">
                                Live
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-sm text-slate-400">
                          <span>🎵 {crate.trackCount} tracks</span>
                          {crate.category && (
                            <span className="text-purple-400">{crate.category}</span>
                          )}
                          <span>{formatShortDate(crate.createdAt)}</span>
                        </div>
                        {crate.description && (
                          <p className="text-slate-500 text-sm mt-1 line-clamp-1">
                            {crate.description}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-slate-500">
                  <div className="text-4xl mb-2">📦</div>
                  <p>No crates created yet</p>
                </div>
              )}
            </div>

            {/* Quick Stats from PostHog */}
            {posthogData?.found && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                <h2 className="text-lg font-bold text-white mb-4">
                  PostHog Quick View
                </h2>
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div className="bg-emerald-900/20 rounded-lg p-4 text-center">
                    <p className="text-2xl font-bold text-emerald-400">
                      {posthogData.summary.totalEvents}
                    </p>
                    <p className="text-slate-400 text-sm">Events</p>
                  </div>
                  <div className="bg-violet-900/20 rounded-lg p-4 text-center">
                    <p className="text-2xl font-bold text-violet-400">
                      {posthogData.summary.totalPageviews}
                    </p>
                    <p className="text-slate-400 text-sm">Pageviews</p>
                  </div>
                </div>
                {posthogData.location &&
                  (posthogData.location.city ||
                    posthogData.location.country) && (
                    <div className="p-3 bg-slate-800/30 rounded-lg">
                      <p className="text-white text-sm">
                        📍{" "}
                        {[
                          posthogData.location.city,
                          posthogData.location.region,
                          posthogData.location.country,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                  )}
                {posthogData.device &&
                  (posthogData.device.os || posthogData.device.browser) && (
                    <div className="mt-3 p-3 bg-slate-800/30 rounded-lg">
                      <p className="text-white text-sm">
                        💻 {posthogData.device.os} •{" "}
                        {posthogData.device.browser}{" "}
                        {posthogData.device.browserVersion}
                      </p>
                    </div>
                  )}
              </div>
            )}

            {/* Risk Indicator */}
            {customer.stuckSinceDays >= 3 &&
              customer.currentStage !== "active" &&
              customer.currentStage !== "churned" && (
                <div className="bg-amber-900/20 border border-amber-700 rounded-xl p-6">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-2xl">⚠️</span>
                    <h3 className="text-amber-400 font-bold text-lg">
                      At Risk Customer
                    </h3>
                  </div>
                  <p className="text-amber-300/80">
                    This customer has been stuck at &quot;
                    {customer.currentStage.replace(/_/g, " ")}&quot; for{" "}
                    <strong>{customer.stuckSinceDays} days</strong>. Consider
                    reaching out to help them progress.
                  </p>
                </div>
              )}
          </div>
        )}

        {/* Journey Tab */}
        {activeTab === "journey" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Journey Progress */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <h2 className="text-lg font-bold text-white mb-6">
                Journey Progress
              </h2>
              <div className="relative">
                <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-slate-700" />
                <div className="space-y-6">
                  {sortedMilestones.map((milestone) => (
                    <div
                      key={milestone.type}
                      className="relative flex items-start gap-4 pl-12"
                    >
                      <div
                        className={`absolute left-2 w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          milestone.type === "canceled"
                            ? "bg-red-500 border-red-400"
                            : "bg-green-500 border-green-400"
                        }`}
                      >
                        <span className="text-white text-xs">
                          {milestone.type === "canceled" ? "✕" : "✓"}
                        </span>
                      </div>
                      <div className="flex-1">
                        <p className="text-white font-medium">
                          {milestone.label}
                        </p>
                        <p className="text-slate-400 text-sm">
                          {formatDate(milestone.date)}
                        </p>
                      </div>
                    </div>
                  ))}
                  {!milestones.find((m) => m.type === "app_download") && (
                    <div className="relative flex items-start gap-4 pl-12 opacity-50">
                      <div className="absolute left-2 w-5 h-5 rounded-full border-2 border-slate-600 bg-slate-800" />
                      <div className="flex-1">
                        <p className="text-slate-400 font-medium">
                          App Download
                        </p>
                        <p className="text-slate-500 text-sm">Not yet</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Unified Activity Timeline */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                Unified Activity Timeline
                {unifiedActivity?.summary?.total ? (
                  <span className="text-sm font-normal text-slate-400">
                    ({unifiedActivity.summary.total} events)
                  </span>
                ) : null}
              </h2>

              {/* Activity Type Filter Pills */}
              {unifiedActivity?.found && (
                <div className="flex gap-2 mb-4 flex-wrap">
                  <span className="px-3 py-1 bg-slate-800 rounded-full text-xs text-slate-300 flex items-center gap-1">
                    🖥️ Desktop: {unifiedActivity.summary.typeBreakdown.desktop}
                  </span>
                  <span className="px-3 py-1 bg-slate-800 rounded-full text-xs text-slate-300 flex items-center gap-1">
                    📱 Web: {unifiedActivity.summary.typeBreakdown.web}
                  </span>
                  <span className="px-3 py-1 bg-slate-800 rounded-full text-xs text-slate-300 flex items-center gap-1">
                    🔐 Logins: {unifiedActivity.summary.typeBreakdown.login}
                  </span>
                </div>
              )}

              {unifiedLoading ? (
                <div className="text-center py-12">
                  <div className="text-2xl mb-2 animate-pulse">⏳</div>
                  <p className="text-slate-400">Loading activity timeline...</p>
                </div>
              ) : unifiedActivity?.found ? (
                <div className="space-y-2 max-h-[500px] overflow-y-auto">
                  {unifiedActivity.activities.map((activity) => (
                    <div
                      key={activity.id}
                      className={`flex items-center gap-3 p-3 rounded-lg ${
                        activity.type === "desktop"
                          ? "bg-emerald-900/20 border border-emerald-900/30"
                          : activity.type === "login"
                          ? "bg-cyan-900/20 border border-cyan-900/30"
                          : "bg-slate-800/50"
                      }`}
                    >
                      <div className="text-xl flex-shrink-0">{activity.icon}</div>
                      <div className="flex-1 min-w-0">
                        <span className="text-white text-sm">
                          {activity.label}
                        </span>
                        {activity.detail && activity.type === "web" && (
                          <p className="text-slate-500 text-xs truncate">
                            {activity.detail}
                          </p>
                        )}
                      </div>
                      <div className="text-slate-500 text-xs flex-shrink-0 text-right">
                        <div>
                          {new Date(activity.timestamp).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}
                        </div>
                        <div>
                          {new Date(activity.timestamp).toLocaleTimeString("en-US", {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : timeline.length > 0 ? (
                <div className="space-y-2 max-h-[500px] overflow-y-auto">
                  {timeline.map((event) => (
                    <div
                      key={event.id}
                      className="flex items-center gap-3 p-3 bg-slate-800/50 rounded-lg"
                    >
                      <div className="text-slate-500 text-sm w-20 flex-shrink-0">
                        {formatShortDate(event.date)}
                      </div>
                      <div className="flex-1">
                        <span className="text-white capitalize">
                          {event.type.replace(/_/g, " ")}
                        </span>
                        {event.source && (
                          <span className="text-slate-500 text-sm ml-2">
                            via {event.source}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 text-slate-500">
                  No activity events recorded
                </div>
              )}
            </div>

            {/* Login History */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 lg:col-span-2">
              <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <span>🔐</span> Login History
                {bubbleLogins?.summary?.total ? (
                  <span className="text-sm font-normal text-slate-400">
                    ({bubbleLogins.summary.total} total logins)
                  </span>
                ) : null}
              </h2>
              {loginsLoading ? (
                <div className="text-center py-8">
                  <div className="text-2xl mb-2 animate-pulse">⏳</div>
                  <p className="text-slate-400">Loading login history...</p>
                </div>
              ) : bubbleLogins?.found ? (
                <div className="space-y-4">
                  {/* Login Stats */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                      <p className="text-2xl font-bold text-cyan-400">
                        {bubbleLogins.summary.total}
                      </p>
                      <p className="text-slate-400 text-xs">Total Logins</p>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                      <p className="text-2xl font-bold text-purple-400">
                        {bubbleLogins.summary.activeDays}
                      </p>
                      <p className="text-slate-400 text-xs">Active Days</p>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                      <p className="text-2xl font-bold text-emerald-400">
                        {bubbleLogins.summary.avgDaysBetweenLogins}
                      </p>
                      <p className="text-slate-400 text-xs">Avg Days Between</p>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                      <p className="text-2xl font-bold text-amber-400">
                        {bubbleLogins.last7Days?.filter((d) => d.count > 0).length || 0}
                      </p>
                      <p className="text-slate-400 text-xs">Last 7 Days Active</p>
                    </div>
                  </div>

                  {/* Last 7 Days Chart */}
                  {bubbleLogins.last7Days && (
                    <div className="bg-slate-800/30 rounded-lg p-4">
                      <p className="text-slate-400 text-sm mb-3">Last 7 Days</p>
                      <div className="flex items-end gap-1 h-16">
                        {bubbleLogins.last7Days.slice().reverse().map((day) => {
                          const maxCount = Math.max(...bubbleLogins.last7Days.map((d) => d.count), 1);
                          const height = day.count > 0 ? Math.max((day.count / maxCount) * 100, 10) : 5;
                          return (
                            <div
                              key={day.date}
                              className="flex-1 flex flex-col items-center gap-1"
                              title={`${day.date}: ${day.count} logins`}
                            >
                              <div
                                className={`w-full rounded-t ${day.count > 0 ? 'bg-cyan-500' : 'bg-slate-700'}`}
                                style={{ height: `${height}%` }}
                              />
                              <span className="text-slate-500 text-xs">
                                {new Date(day.date).toLocaleDateString('en-US', { weekday: 'short' }).charAt(0)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Recent Logins */}
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {bubbleLogins.logins.slice(0, 20).map((login) => (
                      <div
                        key={login.id}
                        className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg"
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-cyan-400">🔐</span>
                          <div>
                            <p className="text-white text-sm">
                              {new Date(login.timestamp).toLocaleDateString('en-US', {
                                weekday: 'short',
                                month: 'short',
                                day: 'numeric',
                              })}
                            </p>
                            <p className="text-slate-500 text-xs">
                              {new Date(login.timestamp).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                        </div>
                        {login.device && (
                          <span className="text-slate-400 text-sm">{login.device}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 text-slate-500">
                  <div className="text-4xl mb-2">🔐</div>
                  <p>No login history found</p>
                </div>
              )}
            </div>

            {/* Tracks Added */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 lg:col-span-2">
              <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <span>🎵</span> Tracks Added
                {bubbleTracks?.summary?.total ? (
                  <span className="text-sm font-normal text-slate-400">
                    ({bubbleTracks.summary.total} total)
                  </span>
                ) : null}
              </h2>
              {tracksLoading ? (
                <div className="text-center py-8">
                  <div className="text-2xl mb-2 animate-pulse">⏳</div>
                  <p className="text-slate-400">Loading tracks...</p>
                </div>
              ) : bubbleTracks?.found ? (
                <div className="space-y-4">
                  {/* Track Stats */}
                  {bubbleTracks.summary.avgBpm && (
                    <div className="flex items-center gap-4 p-3 bg-slate-800/30 rounded-lg">
                      <span className="text-pink-400 font-bold">
                        Avg BPM: {bubbleTracks.summary.avgBpm}
                      </span>
                      {Object.keys(bubbleTracks.summary.genreBreakdown).length > 0 && (
                        <span className="text-slate-400">
                          Top genres:{' '}
                          {Object.entries(bubbleTracks.summary.genreBreakdown)
                            .sort(([, a], [, b]) => b - a)
                            .slice(0, 3)
                            .map(([g]) => g)
                            .join(', ')}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Recent Tracks */}
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {bubbleTracks.tracks.slice(0, 15).map((track) => (
                      <div
                        key={track.id}
                        className="flex items-center gap-3 p-3 bg-slate-800/50 rounded-lg"
                      >
                        {track.artwork ? (
                          <img
                            src={track.artwork}
                            alt={track.title}
                            className="w-10 h-10 rounded object-cover"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-gradient-to-br from-pink-600 to-purple-600 flex items-center justify-center">
                            <span className="text-sm">🎵</span>
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-sm truncate">{track.title}</p>
                          <p className="text-slate-400 text-xs truncate">{track.artist}</p>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          {track.bpm && <span>{track.bpm} BPM</span>}
                          {track.key && <span className="text-purple-400">{track.key}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 text-slate-500">
                  <div className="text-4xl mb-2">🎵</div>
                  <p>No tracks added yet</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Analytics Tab (PostHog) */}
        {activeTab === "analytics" && (
          <div className="space-y-6">
            {posthogLoading ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center">
                <div className="text-4xl mb-4 animate-pulse">⏳</div>
                <p className="text-slate-400">Loading PostHog analytics...</p>
              </div>
            ) : posthogData?.found ? (
              <>
                {/* Summary Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-emerald-400">
                      {posthogData.summary.totalEvents}
                    </p>
                    <p className="text-slate-400">Total Events</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-violet-400">
                      {posthogData.summary.totalPageviews}
                    </p>
                    <p className="text-slate-400">Pageviews</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-amber-400">
                      {posthogData.summary.totalSessions}
                    </p>
                    <p className="text-slate-400">Sessions</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-pink-400">
                      {posthogData.recordings.length}
                    </p>
                    <p className="text-slate-400">Recordings</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Location & Device */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      User Info
                    </h3>
                    {posthogData.location &&
                      (posthogData.location.city ||
                        posthogData.location.country) && (
                        <div className="mb-4 p-4 bg-slate-800/50 rounded-lg">
                          <p className="text-slate-500 text-sm mb-1">
                            Location
                          </p>
                          <p className="text-white text-lg">
                            📍{" "}
                            {[
                              posthogData.location.city,
                              posthogData.location.region,
                              posthogData.location.country,
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                        </div>
                      )}
                    {posthogData.device &&
                      (posthogData.device.browser || posthogData.device.os) && (
                        <div className="p-4 bg-slate-800/50 rounded-lg">
                          <p className="text-slate-500 text-sm mb-1">Device</p>
                          <div className="text-white space-y-1">
                            {posthogData.device.os && (
                              <p>💻 {posthogData.device.os}</p>
                            )}
                            {posthogData.device.browser && (
                              <p>
                                🌐 {posthogData.device.browser}{" "}
                                {posthogData.device.browserVersion}
                              </p>
                            )}
                            {posthogData.device.deviceType && (
                              <p className="text-slate-400 text-sm">
                                Type: {posthogData.device.deviceType}
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    {posthogData.summary.firstSeen && (
                      <div className="mt-4 pt-4 border-t border-slate-700 text-sm text-slate-400">
                        First seen: {formatDate(posthogData.summary.firstSeen)}
                      </div>
                    )}
                  </div>

                  {/* Top Events */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      Top Events
                    </h3>
                    {Object.keys(posthogData.eventCounts).length > 0 ? (
                      <div className="space-y-2">
                        {Object.entries(posthogData.eventCounts)
                          .sort(([, a], [, b]) => b - a)
                          .slice(0, 10)
                          .map(([event, count]) => (
                            <div
                              key={event}
                              className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg"
                            >
                              <span className="text-white truncate">
                                {event.replace("$", "")}
                              </span>
                              <span className="text-emerald-400 font-bold ml-4">
                                {count}
                              </span>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        No event data available
                      </div>
                    )}
                  </div>

                  {/* Recent Events */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      Recent Activity
                    </h3>
                    {posthogData.recentEvents.length > 0 ? (
                      <div className="space-y-2 max-h-80 overflow-y-auto">
                        {posthogData.recentEvents.map((event) => (
                          <div
                            key={event.id}
                            className="p-3 bg-slate-800/50 rounded-lg"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-white font-medium">
                                {event.event.replace("$", "")}
                              </span>
                              <span className="text-slate-500 text-sm">
                                {formatShortDate(event.timestamp)}
                              </span>
                            </div>
                            {event.properties?.$current_url ? (
                              <p className="text-slate-400 text-sm truncate mt-1">
                                {String(event.properties.$current_url).replace(
                                  /^https?:\/\/[^/]+/,
                                  ""
                                )}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        No recent events
                      </div>
                    )}
                  </div>

                  {/* Session Recordings */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      Session Recordings
                    </h3>
                    {posthogData.recordings.length > 0 ? (
                      <div className="space-y-2">
                        {posthogData.recordings.map((recording) => (
                          <div
                            key={recording.id}
                            className="p-3 bg-violet-900/20 border border-violet-900/30 rounded-lg"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-violet-300">
                                🎬 {Math.round(recording.duration / 60)}m
                                recording
                              </span>
                              <span className="text-slate-500 text-sm">
                                {formatShortDate(recording.startTime)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 mt-2 text-sm text-slate-400">
                              <span>{recording.clickCount} clicks</span>
                              {recording.viewed && (
                                <span className="text-emerald-400">
                                  ✓ viewed
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        No session recordings
                      </div>
                    )}
                  </div>

                  {/* Feature Flags */}
                  {posthogData.featureFlags &&
                    Object.keys(posthogData.featureFlags).length > 0 && (
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 lg:col-span-2">
                        <h3 className="text-lg font-bold text-white mb-4">
                          Feature Flags
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(posthogData.featureFlags).map(
                            ([flag, value]) => (
                              <span
                                key={flag}
                                className={`px-3 py-1.5 rounded-lg text-sm ${
                                  value === true || value === "true"
                                    ? "bg-emerald-900/50 text-emerald-300 border border-emerald-700"
                                    : "bg-slate-700 text-slate-400"
                                }`}
                              >
                                {flag}: {String(value)}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}
                </div>
              </>
            ) : null}

            {/* Desktop App Usage */}
            <div className="mt-6 space-y-4">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <span>🖥️</span> Desktop App Usage
                <span className="text-sm font-normal text-slate-400">
                  (from Bubble Log table)
                </span>
              </h2>

              {desktopLoading ? (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center">
                  <div className="text-2xl mb-2 animate-pulse">⏳</div>
                  <p className="text-slate-400">Loading desktop app usage...</p>
                </div>
              ) : desktopApp?.found ? (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-emerald-400">
                      {desktopApp.summary.totalFetches}
                    </p>
                    <p className="text-slate-400 text-sm">Total Fetches</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-cyan-400">
                      {desktopApp.summary.last7DaysFetches || 0}
                    </p>
                    <p className="text-slate-400 text-sm">Last 7 Days</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-purple-400">
                      {desktopApp.summary.last30DaysFetches || 0}
                    </p>
                    <p className="text-slate-400 text-sm">Last 30 Days</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-amber-400">
                      {desktopApp.summary.avgDailyLast7 || 0}
                    </p>
                    <p className="text-slate-400 text-sm">Avg/Day (7d)</p>
                  </div>
                  <div className={`bg-slate-900 border rounded-xl p-4 text-center ${
                    desktopApp.summary.daysSinceLastUse !== null && desktopApp.summary.daysSinceLastUse > 7
                      ? 'border-amber-700'
                      : 'border-slate-800'
                  }`}>
                    <p className={`text-2xl font-bold ${
                      desktopApp.summary.daysSinceLastUse !== null && desktopApp.summary.daysSinceLastUse > 7
                        ? 'text-amber-400'
                        : desktopApp.summary.daysSinceLastUse !== null && desktopApp.summary.daysSinceLastUse > 30
                        ? 'text-red-400'
                        : 'text-green-400'
                    }`}>
                      {desktopApp.summary.daysSinceLastUse ?? '—'}
                    </p>
                    <p className="text-slate-400 text-sm">Days Since Use</p>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-900 border border-amber-900/50 rounded-xl p-6 text-center">
                  <div className="text-4xl mb-2">⚠️</div>
                  <p className="text-amber-300 font-medium">No Desktop App Usage</p>
                  <p className="text-slate-500 text-sm mt-1">
                    This customer has not used the desktop app to fetch crates yet
                  </p>
                </div>
              )}

              {/* First/Last Use Details */}
              {desktopApp?.found && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <p className="text-slate-500 text-sm mb-1">First Desktop Use</p>
                    <p className="text-white">
                      {desktopApp.summary.firstUse
                        ? formatDate(desktopApp.summary.firstUse)
                        : '—'}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <p className="text-slate-500 text-sm mb-1">Last Desktop Use</p>
                    <p className="text-white">
                      {desktopApp.summary.lastUse
                        ? formatDate(desktopApp.summary.lastUse)
                        : '—'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Bubble App Activity */}
            {bubbleLoading ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center mt-6">
                <div className="text-2xl mb-2 animate-pulse">⏳</div>
                <p className="text-slate-400">Loading app activity...</p>
              </div>
            ) : bubbleActivity?.found ? (
              <div className="mt-6 space-y-4">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <span>📱</span> In-App Activity
                  <span className="text-sm font-normal text-slate-400">
                    (from Bubble)
                  </span>
                </h2>

                {/* Activity Summary */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-orange-400">
                      {bubbleActivity.summary.total}
                    </p>
                    <p className="text-slate-400 text-sm">Page Views</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-teal-400">
                      {bubbleActivity.summary.uniquePages}
                    </p>
                    <p className="text-slate-400 text-sm">Unique Pages</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-indigo-400">
                      {bubbleActivity.summary.pageCounts?.crate || 0}
                    </p>
                    <p className="text-slate-400 text-sm">Crate Views</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-bold text-rose-400">
                      {bubbleActivity.summary.pageCounts?.dashboard || 0}
                    </p>
                    <p className="text-slate-400 text-sm">Dashboard Visits</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Page Breakdown */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      Pages Visited
                    </h3>
                    {Object.keys(bubbleActivity.summary.pageCounts || {}).length > 0 ? (
                      <div className="space-y-2">
                        {Object.entries(bubbleActivity.summary.pageCounts)
                          .sort(([, a], [, b]) => b - a)
                          .map(([page, count]) => (
                            <div
                              key={page}
                              className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg"
                            >
                              <span className="text-white capitalize">{page}</span>
                              <span className="text-orange-400 font-bold">{count}</span>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        No page data
                      </div>
                    )}
                  </div>

                  {/* Recent Activity */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      Recent Pages
                    </h3>
                    {bubbleActivity.activities.length > 0 ? (
                      <div className="space-y-2 max-h-80 overflow-y-auto">
                        {bubbleActivity.activities.slice(0, 20).map((activity) => (
                          <div
                            key={activity.id}
                            className="p-3 bg-slate-800/50 rounded-lg"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-white text-sm truncate max-w-[200px]">
                                {activity.path || "/"}
                              </span>
                              <span className="text-slate-500 text-xs">
                                {formatShortDate(activity.timestamp)}
                              </span>
                            </div>
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded text-xs ${
                                activity.category === "crate"
                                  ? "bg-indigo-900/50 text-indigo-300"
                                  : activity.category === "dashboard"
                                  ? "bg-rose-900/50 text-rose-300"
                                  : activity.category === "settings"
                                  ? "bg-slate-700 text-slate-300"
                                  : "bg-slate-700 text-slate-400"
                              }`}
                            >
                              {activity.category}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        No recent activity
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : !posthogData?.found ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center">
                <div className="text-4xl mb-4">📊</div>
                <p className="text-slate-400 text-lg">No PostHog data found</p>
                <p className="text-slate-500 mt-2">
                  Analytics will appear once the customer uses the app
                </p>
              </div>
            ) : null}
          </div>
        )}

        {/* Support Tab */}
        {activeTab === "support" && (
          <div className="space-y-6">
            {supportLoading ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center">
                <div className="text-4xl mb-4 animate-pulse">⏳</div>
                <p className="text-slate-400">Loading support data...</p>
              </div>
            ) : (
              <>
                {/* Summary Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-amber-400">
                      {tickets.filter(t => t.status?.toLowerCase() === 'open').length}
                    </p>
                    <p className="text-slate-400">Open Tickets</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-cyan-400">
                      {tickets.length}
                    </p>
                    <p className="text-slate-400">Total Tickets</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-red-400">
                      {sentryIssues?.summary?.unresolved || 0}
                    </p>
                    <p className="text-slate-400">Unresolved Issues</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-purple-400">
                      {sentryIssues?.summary?.total || 0}
                    </p>
                    <p className="text-slate-400">Total Sentry Issues</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Support Tickets */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                      <span className="text-xl">🎫</span>
                      Support Tickets ({tickets.length})
                    </h2>
                    {tickets.length > 0 ? (
                      <div className="space-y-3 max-h-[500px] overflow-y-auto">
                        {tickets.map((ticket) => {
                          const isSelected = selectedTicketId === ticket.id;
                          const statusLower = ticket.status?.toLowerCase() || '';
                          return (
                            <div
                              key={ticket.id}
                              className={`rounded-lg transition-all cursor-pointer ${
                                isSelected
                                  ? "bg-cyan-900/30 border border-cyan-700"
                                  : "bg-slate-800/50 hover:bg-slate-800 border border-transparent"
                              }`}
                              onClick={() => setSelectedTicketId(isSelected ? null : ticket.id)}
                            >
                              <div className="p-4">
                                <div className="flex items-start justify-between">
                                  <div className="flex-1">
                                    <p className="text-white font-medium flex items-center gap-2">
                                      <span className={`transition-transform ${isSelected ? 'rotate-90' : ''}`}>▶</span>
                                      {ticket.subject || "No subject"}
                                    </p>
                                    <p className="text-slate-400 text-sm mt-1 ml-5">
                                      {formatDate(ticket.createdAt)}
                                    </p>
                                  </div>
                                  <span
                                    className={`px-2 py-1 rounded text-xs font-medium flex-shrink-0 ${
                                      statusLower === 'open'
                                        ? "bg-amber-900/50 text-amber-300"
                                        : statusLower === 'pending'
                                        ? "bg-blue-900/50 text-blue-300"
                                        : statusLower === 'resolved'
                                        ? "bg-green-900/50 text-green-300"
                                        : statusLower === 'closed'
                                        ? "bg-slate-700 text-slate-300"
                                        : "bg-slate-700 text-slate-300"
                                    }`}
                                  >
                                    {ticket.status || "Unknown"}
                                  </span>
                                </div>
                              </div>

                              {/* Expanded Details */}
                              {isSelected && (
                                <div className="px-4 pb-4 pt-0 border-t border-slate-700/50 mt-2">
                                  <div className="pt-4 space-y-3">
                                    {/* Ticket Info */}
                                    <div className="grid grid-cols-2 gap-3 text-sm">
                                      <div>
                                        <span className="text-slate-500">Ticket ID:</span>
                                        <span className="text-white ml-2">#{ticket.externalId}</span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500">Priority:</span>
                                        <span className={`ml-2 ${
                                          ticket.priority === 'Urgent' ? 'text-red-400' :
                                          ticket.priority === 'High' ? 'text-amber-400' :
                                          ticket.priority === 'Medium' ? 'text-blue-400' :
                                          'text-slate-400'
                                        }`}>
                                          {ticket.priority || 'Normal'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500">Created:</span>
                                        <span className="text-white ml-2">{formatDate(ticket.createdAt)}</span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500">Updated:</span>
                                        <span className="text-white ml-2">{formatDate(ticket.updatedAt)}</span>
                                      </div>
                                    </div>

                                    {/* Category if present */}
                                    {ticket.category && (
                                      <div className="text-sm">
                                        <span className="text-slate-500">Category:</span>
                                        <span className="text-white ml-2">{ticket.category}</span>
                                      </div>
                                    )}

                                    {/* Open in Freshdesk Button */}
                                    <a
                                      href={`https://cratehackers.freshdesk.com/a/tickets/${ticket.externalId}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
                                    >
                                      <span>🔗</span>
                                      Open in Freshdesk
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                      </svg>
                                    </a>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-12 text-slate-500">
                        No support tickets found
                      </div>
                    )}
                  </div>

                  {/* Sentry Issues */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                      <span className="text-xl">🐛</span>
                      Sentry Issues ({sentryIssues?.summary?.total || 0})
                    </h2>
                    {sentryIssues?.issues && sentryIssues.issues.length > 0 ? (
                      <div className="space-y-3 max-h-[500px] overflow-y-auto">
                        {sentryIssues.issues.map((issue) => (
                          <div
                            key={issue.id}
                            className={`p-4 rounded-lg border ${
                              issue.level === "error" || issue.level === "fatal"
                                ? "bg-red-900/20 border-red-900/50"
                                : issue.level === "warning"
                                ? "bg-amber-900/20 border-amber-900/50"
                                : "bg-slate-800/50 border-slate-700"
                            }`}
                          >
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <p className="text-white font-medium text-sm">
                                  {issue.title}
                                </p>
                                <p className="text-slate-400 text-xs mt-1 font-mono">
                                  {issue.culprit}
                                </p>
                                <div className="flex items-center gap-3 mt-2 text-xs text-slate-500">
                                  <span>{issue.count} events</span>
                                  <span>{issue.userCount} users</span>
                                  <span>Last: {formatShortDate(issue.lastSeen)}</span>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1">
                                <span
                                  className={`px-2 py-1 rounded text-xs font-medium ${
                                    issue.level === "error" || issue.level === "fatal"
                                      ? "bg-red-900/50 text-red-300"
                                      : issue.level === "warning"
                                      ? "bg-amber-900/50 text-amber-300"
                                      : "bg-slate-700 text-slate-300"
                                  }`}
                                >
                                  {issue.level}
                                </span>
                                <span className="text-xs text-slate-500">
                                  {issue.shortId}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-12 text-slate-500">
                        No Sentry issues found 🎉
                      </div>
                    )}
                  </div>

                </div>
              </>
            )}
          </div>
        )}

        {/* Devices Tab (Sentry) */}
        {activeTab === "devices" && (
          <div className="space-y-6">
            {sentryLoading ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center">
                <div className="text-4xl mb-4 animate-pulse">⏳</div>
                <p className="text-slate-400">Loading Sentry device data...</p>
              </div>
            ) : sentryData?.found ? (
              <>
                {/* Summary Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-cyan-400">
                      {sentryData.summary?.totalEvents || 0}
                    </p>
                    <p className="text-slate-400">Total Events</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-purple-400">
                      {sentryData.summary?.uniqueDevices || 0}
                    </p>
                    <p className="text-slate-400">Unique Devices</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-red-400">
                      {sentryData.summary?.errorCount || 0}
                    </p>
                    <p className="text-slate-400">Errors</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center">
                    <p className="text-3xl font-bold text-emerald-400">
                      {Object.keys(sentryData.appVersions || {}).length}
                    </p>
                    <p className="text-slate-400">App Versions</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Devices */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      Devices
                    </h3>
                    {sentryData.devices && sentryData.devices.length > 0 ? (
                      <div className="space-y-3 max-h-96 overflow-y-auto">
                        {sentryData.devices.map((device, index) => (
                          <div
                            key={`${device.platform}-${device.os}-${index}`}
                            className="bg-slate-800/50 rounded-lg p-4"
                          >
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xl">
                                  {device.os?.toLowerCase().includes("mac") ||
                                  device.os?.toLowerCase().includes("windows")
                                    ? "🖥️"
                                    : device.os?.toLowerCase().includes("ios")
                                    ? "📱"
                                    : device.os
                                        ?.toLowerCase()
                                        .includes("android")
                                    ? "🤖"
                                    : "💻"}
                                </span>
                                <span className="font-medium text-white">
                                  {device.os || device.platform || "Unknown"}
                                </span>
                              </div>
                              {device.eventCount && device.eventCount > 1 && (
                                <span className="text-xs text-slate-500">
                                  {device.eventCount} events
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-slate-400 space-y-1">
                              {device.osVersion && (
                                <p>Version: {device.osVersion}</p>
                              )}
                              {device.deviceFamily && (
                                <p>Device: {device.deviceFamily}</p>
                              )}
                              {device.appVersion && (
                                <p>App: v{device.appVersion}</p>
                              )}
                              <p className="text-slate-500 pt-1">
                                Last seen: {formatDate(device.lastSeen)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        No device data
                      </div>
                    )}
                  </div>

                  {/* App Versions */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      App Versions
                    </h3>
                    {sentryData.appVersions &&
                    Object.keys(sentryData.appVersions).length > 0 ? (
                      <div className="space-y-2">
                        {Object.entries(sentryData.appVersions)
                          .sort(([, a], [, b]) => b - a)
                          .map(([version, count]) => (
                            <div
                              key={version}
                              className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg"
                            >
                              <span className="text-white">v{version}</span>
                              <span className="text-cyan-400 font-bold">
                                {count} events
                              </span>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        No app version data
                      </div>
                    )}
                  </div>

                  {/* Recent Errors */}
                  {sentryData.recentErrors &&
                    sentryData.recentErrors.length > 0 && (
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 lg:col-span-2">
                        <h3 className="text-lg font-bold text-white mb-4">
                          Recent Errors
                        </h3>
                        <div className="space-y-2">
                          {sentryData.recentErrors.map((err) => (
                            <div
                              key={err.id}
                              className="p-3 bg-red-900/20 border border-red-900/30 rounded-lg"
                            >
                              <p className="text-red-300">{err.title}</p>
                              <p className="text-slate-500 text-sm mt-1">
                                {err.platform && `${err.platform} • `}
                                {formatShortDate(err.date)}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Location */}
                  {sentryData.location && (
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                      <h3 className="text-lg font-bold text-white mb-4">
                        Location
                      </h3>
                      <div className="p-4 bg-slate-800/50 rounded-lg">
                        <p className="text-white text-lg">
                          📍{" "}
                          {[
                            sentryData.location.city,
                            sentryData.location.region,
                            sentryData.location.country,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center">
                <div className="text-4xl mb-4">💻</div>
                <p className="text-slate-400 text-lg">
                  No Sentry device data found
                </p>
                <p className="text-slate-500 mt-2">
                  Device info will appear once the customer uses the app
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
