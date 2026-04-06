'use client';

import { useState, useEffect } from 'react';

interface SyncLog {
  id: string;
  source: string;
  jobType: string;
  status: string;
  message: string | null;
  recordsProcessed: number;
  recordsCreated: number;
  recordsUpdated: number;
  recordsNotFound: number;
  recordsRemaining: number;
  durationMs: number | null;
  errorDetails: string | null;
  startedAt: string;
  completedAt: string | null;
}

interface Snapshot {
  id: string;
  customerId: string;
  email: string;
  name: string | null;
  currentStage: string | null;
  totalLogins: number;
  cratesCreated: number;
  reason: string;
  syncLogId: string | null;
  createdAt: string;
}

interface HistoryData {
  logs: SyncLog[];
  summary: {
    totalRuns: number;
    successfulRuns: number;
    failedRuns: number;
    lastSuccessfulSync: string | null;
  };
}

export default function SyncHistoryClient() {
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [selectedLog, setSelectedLog] = useState<SyncLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [reverting, setReverting] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = async () => {
    try {
      const res = await fetch('/api/sync/history?limit=100');
      if (res.ok) {
        const data = await res.json();
        setHistory(data);
      }
    } catch (error) {
      console.error('Failed to fetch history:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchSnapshots = async (syncLogId: string) => {
    try {
      const res = await fetch(`/api/sync/snapshots?syncLogId=${syncLogId}`);
      if (res.ok) {
        const data = await res.json();
        setSnapshots(data.snapshots);
      }
    } catch (error) {
      console.error('Failed to fetch snapshots:', error);
    }
  };

  const handleViewSnapshots = (log: SyncLog) => {
    setSelectedLog(log);
    fetchSnapshots(log.id);
  };

  const handleRevertSyncRun = async (syncLogId: string) => {
    if (!confirm('Are you sure you want to revert all changes from this sync run? This will restore all affected customers to their previous state.')) {
      return;
    }

    setReverting(syncLogId);
    try {
      const res = await fetch('/api/sync/revert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ syncLogId }),
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ type: 'success', text: `Successfully reverted ${data.reverted} customers` });
        fetchHistory();
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to revert' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to revert sync run' });
    } finally {
      setReverting(null);
    }
  };

  const handleRevertSnapshot = async (snapshotId: string, email: string) => {
    if (!confirm(`Revert ${email} to this snapshot?`)) {
      return;
    }

    setReverting(snapshotId);
    try {
      const res = await fetch('/api/sync/revert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshotId }),
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ type: 'success', text: `Reverted ${email}` });
        if (selectedLog) fetchSnapshots(selectedLog.id);
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to revert' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to revert' });
    } finally {
      setReverting(null);
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const formatDuration = (ms: number | null) => {
    if (!ms) return '-';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'success': return 'bg-green-500/20 text-green-400 border-green-500/30';
      case 'failed': return 'bg-red-500/20 text-red-400 border-red-500/30';
      case 'running': return 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30';
      case 'completed_with_errors': return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
      default: return 'bg-slate-700 text-slate-400 border-slate-600';
    }
  };

  const getJobTypeIcon = (jobType: string) => {
    switch (jobType) {
      case 'sync': return '🔄';
      case 'refresh': return '♻️';
      case 'import': return '📥';
      case 'revert': return '⏪';
      default: return '📋';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-slate-500">Loading sync history...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950">
      {/* Header */}
      <nav className="bg-slate-900 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold text-white tracking-tight">
              <span className="text-cyan-400">Sync</span> History
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/journeys"
              className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg font-medium transition-colors"
            >
              View Journeys
            </a>
            <a
              href="/dashboard"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
            >
              Dashboard
            </a>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Message */}
        {message && (
          <div className={`mb-6 p-4 rounded-lg border ${
            message.type === 'success' 
              ? 'bg-green-900/50 border-green-700 text-green-300' 
              : 'bg-red-900/50 border-red-700 text-red-300'
          }`}>
            {message.text}
            <button onClick={() => setMessage(null)} className="ml-4 underline hover:no-underline">Dismiss</button>
          </div>
        )}

        {/* Summary Cards */}
        {history && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <p className="text-slate-400 text-sm font-medium">Total Sync Runs</p>
              <p className="text-3xl font-bold text-white mt-2">{history.summary.totalRuns}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <p className="text-slate-400 text-sm font-medium">Successful</p>
              <p className="text-3xl font-bold text-green-400 mt-2">{history.summary.successfulRuns}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <p className="text-slate-400 text-sm font-medium">Failed</p>
              <p className="text-3xl font-bold text-red-400 mt-2">{history.summary.failedRuns}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <p className="text-slate-400 text-sm font-medium">Last Successful Sync</p>
              <p className="text-lg font-semibold text-cyan-400 mt-2">
                {history.summary.lastSuccessfulSync 
                  ? formatDate(history.summary.lastSuccessfulSync)
                  : 'Never'}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Sync Logs */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-lg font-semibold text-white">Sync Runs</h2>
              <p className="text-sm text-slate-500">Click a run to view snapshots</p>
            </div>
            <div className="divide-y divide-slate-800 max-h-[600px] overflow-y-auto">
              {history?.logs.map((log) => (
                <div
                  key={log.id}
                  className={`p-4 hover:bg-slate-800/50 cursor-pointer transition-colors ${
                    selectedLog?.id === log.id ? 'bg-cyan-900/20 border-l-2 border-l-cyan-500' : ''
                  }`}
                  onClick={() => handleViewSnapshots(log)}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span>{getJobTypeIcon(log.jobType)}</span>
                        <span className="font-medium text-white capitalize">
                          {log.source} {log.jobType}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(log.status)}`}>
                          {log.status}
                        </span>
                      </div>
                      <div className="text-sm text-slate-500">
                        {formatDate(log.startedAt)}
                      </div>
                      <div className="text-sm text-slate-400 mt-1">
                        <span className="text-green-400">{log.recordsUpdated} updated</span>
                        {log.recordsNotFound > 0 && (
                          <span className="text-slate-500"> • {log.recordsNotFound} not found</span>
                        )}
                        {log.recordsRemaining > 0 && (
                          <span className="text-yellow-400"> • {log.recordsRemaining} remaining</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm text-slate-500">
                        {formatDuration(log.durationMs)}
                      </div>
                      {log.status === 'success' && log.recordsUpdated > 0 && log.jobType !== 'revert' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRevertSyncRun(log.id);
                          }}
                          disabled={reverting === log.id}
                          className="mt-2 text-xs px-3 py-1 bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded-lg hover:bg-orange-500/30 disabled:opacity-50 transition-colors"
                        >
                          {reverting === log.id ? 'Reverting...' : '⏪ Revert All'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {history?.logs.length === 0 && (
                <div className="p-8 text-center text-slate-500">
                  No sync runs yet. Import some data or run a sync!
                </div>
              )}
            </div>
          </div>

          {/* Snapshots */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-lg font-semibold text-white">
                {selectedLog 
                  ? `Snapshots from ${formatDate(selectedLog.startedAt)}`
                  : 'Customer Snapshots'}
              </h2>
              <p className="text-sm text-slate-500">
                {selectedLog ? `${snapshots.length} customers affected` : 'Select a sync run to view'}
              </p>
            </div>
            <div className="divide-y divide-slate-800 max-h-[600px] overflow-y-auto">
              {selectedLog && snapshots.length > 0 ? (
                snapshots.map((snapshot) => (
                  <div key={snapshot.id} className="p-4 hover:bg-slate-800/50 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-white truncate">
                          {snapshot.email}
                        </div>
                        <div className="text-sm text-slate-500">
                          {snapshot.name || 'No name'}
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
                          <span className="px-2 py-0.5 bg-slate-800 rounded">{snapshot.currentStage}</span>
                          <span>{snapshot.totalLogins} logins</span>
                          <span>{snapshot.cratesCreated} crates</span>
                        </div>
                      </div>
                      <button
                        onClick={() => handleRevertSnapshot(snapshot.id, snapshot.email)}
                        disabled={reverting === snapshot.id}
                        className="text-xs px-3 py-1.5 bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded-lg hover:bg-orange-500/30 disabled:opacity-50 transition-colors"
                      >
                        {reverting === snapshot.id ? '...' : '⏪ Revert'}
                      </button>
                    </div>
                  </div>
                ))
              ) : selectedLog ? (
                <div className="p-8 text-center text-slate-500">
                  No snapshots for this sync run
                  <p className="text-xs mt-2 text-slate-600">Snapshots are only created when data changes</p>
                </div>
              ) : (
                <div className="p-8 text-center text-slate-500">
                  <p>👈 Click a sync run to view its snapshots</p>
                  <p className="text-xs mt-2 text-slate-600">You can revert individual customers or entire sync runs</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
