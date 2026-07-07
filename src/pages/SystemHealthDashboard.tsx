import React, { useState, useEffect, useCallback, useRef } from 'react';
import { RotateCcw, Search, RefreshCw, AlertTriangle, CheckCircle2, XCircle, Clock, Activity, CheckSquare, Square } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { db } from '../firebase';
import { supabase, isSupabaseConfigured } from '../lib/client';
import { runAllChecks, runSelectedChecks, getRegisteredChecks } from '../lib/health/HealthScanner';
import { HealthReport, HealthCategory, ScanHistoryEntry } from '../lib/health/types';
import { getScanHistory } from '../lib/health/utils';
import HealthScoreGauge from '../components/admin/health/HealthScoreGauge';
import HealthCheckCard from '../components/admin/health/HealthCheckCard';
import HealthScanHistory from '../components/admin/health/HealthScanHistory';

type SortMode = 'severity' | 'category' | 'status';

const categories: { value: HealthCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All Categories' },
  { value: 'frontend', label: 'Frontend' },
  { value: 'api', label: 'API' },
  { value: 'database', label: 'Database' },
  { value: 'auth', label: 'Auth' },
  { value: 'config', label: 'Config' },
  { value: 'feature', label: 'Features' },
];

const SystemHealthDashboard: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const [report, setReport] = useState<HealthReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<HealthCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pass' | 'warning' | 'error'>('all');
  const [sortMode, setSortMode] = useState<SortMode>('severity');
  const [history, setHistory] = useState<ScanHistoryEntry[]>(getScanHistory());
  const [selectedCheckIds, setSelectedCheckIds] = useState<Set<string>>(new Set());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const deps = { supabase, db, isSupabaseConfigured };

  const runScan = useCallback(async (trigger: 'manual' | 'auto' | 'initial' = 'manual') => {
    setLoading(true);
    try {
      const result = await runAllChecks(deps, trigger);
      setReport(result);
      setHistory(getScanHistory());
    } catch (err: any) {
      console.error('Health scan failed:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const runSelectedScan = useCallback(async () => {
    if (selectedCheckIds.size === 0) {
      runScan('manual');
      return;
    }
    setLoading(true);
    try {
      const result = await runSelectedChecks(deps, Array.from(selectedCheckIds), 'manual');
      setReport(result);
      setHistory(getScanHistory());
    } catch (err: any) {
      console.error('Health scan failed:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedCheckIds, runScan]);

  useEffect(() => {
    runScan('initial');
  }, []);

  useEffect(() => {
    if (autoRefresh) {
      intervalRef.current = setInterval(() => runScan('auto'), 60000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [autoRefresh, runScan]);

  const filteredResults = (report?.results || []).filter(r => {
    if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (searchQuery && !r.name.toLowerCase().includes(searchQuery.toLowerCase()) && !r.message.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  const sortedResults = [...filteredResults].sort((a, b) => {
    if (sortMode === 'severity') {
      const order = { error: 0, warning: 1, pass: 2 };
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      const sevOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      return sevOrder[a.severity] - sevOrder[b.severity];
    }
    if (sortMode === 'category') return a.category.localeCompare(b.category);
    return a.name.localeCompare(b.name);
  });

  const toggleCheck = (id: string) => {
    setSelectedCheckIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedCheckIds(prev => {
      const next = new Set(prev);
      sortedResults.forEach(r => next.add(r.id));
      return next;
    });
  };

  const deselectAllVisible = () => {
    setSelectedCheckIds(prev => {
      const next = new Set(prev);
      sortedResults.forEach(r => next.delete(r.id));
      return next;
    });
  };

  const handleRestore = (entry: ScanHistoryEntry) => {
    const fullHistory = getScanHistory();
    const found = fullHistory.find(h => h.id === entry.id);
    if (found) {
      setHistory(fullHistory);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-white">System Health</h2>
          <p className="text-sm text-white/40 mt-1">
            {report
              ? `Last scan: ${new Date(report.timestamp).toLocaleString()} (${(report.duration / 1000).toFixed(1)}s)`
              : 'Run a scan to check system health'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <div
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`w-10 h-5 rounded-full transition-colors relative ${autoRefresh ? 'bg-emerald-500' : 'bg-white/10'}`}
            >
              <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${autoRefresh ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </div>
            <span className="text-xs text-white/50">Auto (60s)</span>
          </label>
          <button
            onClick={selectedCheckIds.size > 0 ? runSelectedScan : () => runScan('manual')}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-black font-bold text-sm rounded-xl transition-colors"
          >
            {loading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <RotateCcw className="w-4 h-4" />
            )}
            {loading
              ? 'Scanning...'
              : selectedCheckIds.size > 0
                ? `Run Selected (${selectedCheckIds.size})`
                : 'Run Full Scan'}
          </button>
        </div>
      </div>

      {/* Score + Counters */}
      {report && (
        <div className="grid grid-cols-5 gap-4">
          <div className="col-span-1 bg-white/[0.03] border border-white/10 rounded-2xl p-4 flex items-center justify-center">
            <HealthScoreGauge score={report.overallScore} />
          </div>
          <div className="col-span-4 grid grid-cols-4 gap-4">
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-1">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span className="text-[11px] font-bold text-emerald-400 uppercase">Passed</span>
              </div>
              <span className="text-3xl font-black text-emerald-400">{report.passed}</span>
            </div>
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-1">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span className="text-[11px] font-bold text-amber-400 uppercase">Warnings</span>
              </div>
              <span className="text-3xl font-black text-amber-400">{report.warnings}</span>
            </div>
            <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-1">
                <XCircle className="w-4 h-4 text-red-400" />
                <span className="text-[11px] font-bold text-red-400 uppercase">Errors</span>
              </div>
              <span className="text-3xl font-black text-red-400">{report.errors}</span>
            </div>
            <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-1">
                <Activity className="w-4 h-4 text-white/40" />
                <span className="text-[11px] font-bold text-white/40 uppercase">Total Checks</span>
              </div>
              <span className="text-3xl font-black text-white">{report.totalChecks}</span>
            </div>
          </div>
        </div>
      )}

      {/* Loading state */}
      {loading && !report && (
        <div className="flex items-center justify-center py-20">
          <RefreshCw className="w-8 h-8 text-emerald-400 animate-spin" />
        </div>
      )}

      {/* No data state */}
      {!loading && !report && (
        <div className="text-center py-20 text-white/30">
          <Activity className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p className="text-lg font-bold">No scan data</p>
          <p className="text-sm mt-1">Click "Run Full Scan" to begin</p>
        </div>
      )}

      {/* Filters */}
      {report && (
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type="text"
              placeholder="Search checks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-64 pl-9 pr-3 py-2 bg-white/[0.05] border border-white/10 rounded-xl text-sm text-white placeholder-white/30 focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as HealthCategory | 'all')}
            className="px-3 py-2 bg-white/[0.05] border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500/50"
          >
            {categories.map(c => (
              <option key={c.value} value={c.value} className="bg-gray-900">{c.label}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 bg-white/[0.05] border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="all" className="bg-gray-900">All Status</option>
            <option value="pass" className="bg-gray-900">Pass</option>
            <option value="warning" className="bg-gray-900">Warning</option>
            <option value="error" className="bg-gray-900">Error</option>
          </select>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="px-3 py-2 bg-white/[0.05] border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="severity" className="bg-gray-900">Sort: Severity</option>
            <option value="category" className="bg-gray-900">Sort: Category</option>
            <option value="status" className="bg-gray-900">Sort: Name</option>
          </select>
          <button
            onClick={selectAllVisible}
            className="flex items-center gap-1.5 px-3 py-2 bg-white/[0.05] hover:bg-white/[0.08] border border-white/10 rounded-xl text-xs text-white/60 hover:text-white transition-colors"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            Select All
          </button>
          <button
            onClick={deselectAllVisible}
            className="flex items-center gap-1.5 px-3 py-2 bg-white/[0.05] hover:bg-white/[0.08] border border-white/10 rounded-xl text-xs text-white/60 hover:text-white transition-colors"
          >
            <Square className="w-3.5 h-3.5" />
            Deselect All
          </button>
          <span className="text-xs text-white/30 ml-auto">
            {sortedResults.length} of {report.results.length} results
            {selectedCheckIds.size > 0 && (
              <span className="ml-2 text-emerald-400">({selectedCheckIds.size} selected)</span>
            )}
          </span>
        </div>
      )}

      {/* Results */}
      {report && (
        <div className="space-y-3">
          {sortedResults.map((result) => (
            <HealthCheckCard
              key={result.id}
              result={result}
              selected={selectedCheckIds.has(result.id)}
              onToggle={toggleCheck}
            />
          ))}
        </div>
      )}

      {/* Scan History */}
      <div className="border-t border-white/5 pt-6 mt-8">
        <div className="flex items-center gap-2 mb-4">
          <Clock className="w-4 h-4 text-white/40" />
          <h3 className="text-sm font-bold text-white/60 uppercase tracking-wider">Scan History</h3>
        </div>
        <HealthScanHistory history={history} onRestore={handleRestore} />
      </div>
    </div>
  );
};

export default SystemHealthDashboard;
