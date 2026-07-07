import React from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import { ScanHistoryEntry } from '../../../lib/health/types';

interface Props {
  history: ScanHistoryEntry[];
  onRestore: (entry: ScanHistoryEntry) => void;
}

const scoreColor = (score: number) =>
  score >= 90 ? 'text-emerald-400' : score >= 70 ? 'text-amber-400' : 'text-red-400';

const HealthScanHistory: React.FC<Props> = ({ history, onRestore }) => {
  if (history.length === 0) {
    return (
      <div className="text-center py-8 text-white/30 text-sm">
        No scan history yet
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {history.map((entry) => (
        <button
          key={entry.id}
          onClick={() => onRestore(entry)}
          className="w-full flex items-center justify-between p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] transition-colors border border-white/5"
        >
          <div className="flex items-center gap-4">
            <span className={`text-lg font-black ${scoreColor(entry.score)}`}>{entry.score}%</span>
            <div className="text-left">
              <div className="flex items-center gap-2">
                <span className="text-xs text-white/60">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>
                <span className="text-[10px] text-white/30 capitalize">{entry.trigger}</span>
              </div>
              <div className="flex items-center gap-3 mt-0.5">
                <span className="text-[11px] text-emerald-400">{entry.passed} passed</span>
                {entry.warnings > 0 && (
                  <span className="text-[11px] text-amber-400">{entry.warnings} warnings</span>
                )}
                {entry.errors > 0 && (
                  <span className="text-[11px] text-red-400">{entry.errors} errors</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-white/30 font-mono">
              {(entry.duration / 1000).toFixed(1)}s
            </span>
            <RotateCcw className="w-3.5 h-3.5 text-white/30" />
          </div>
        </button>
      ))}
    </div>
  );
};

export default HealthScanHistory;
