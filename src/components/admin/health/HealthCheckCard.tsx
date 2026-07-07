import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, ChevronUp, AlertTriangle, CheckCircle2, Info, XCircle, FileText, Wrench, Activity, Users, Bug, Square, CheckSquare } from 'lucide-react';
import { HealthCheckResult } from '../../../lib/health/types';

interface Props {
  result: HealthCheckResult;
  selected?: boolean;
  onToggle?: (id: string) => void;
}

const categoryIcons: Record<string, React.ElementType> = {
  frontend: Activity,
  api: Activity,
  database: Activity,
  auth: Users,
  storage: Activity,
  config: Bug,
  feature: Bug,
};

const statusConfig: Record<string, { icon: React.ElementType; bg: string; border: string; text: string }> = {
  pass: { icon: CheckCircle2, bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', text: 'text-emerald-400' },
  warning: { icon: AlertTriangle, bg: 'bg-amber-500/10', border: 'border-amber-500/30', text: 'text-amber-400' },
  error: { icon: XCircle, bg: 'bg-red-500/10', border: 'border-red-500/30', text: 'text-red-400' },
};

const severityBadge: Record<string, string> = {
  low: 'bg-slate-500/20 text-slate-300',
  medium: 'bg-amber-500/20 text-amber-300',
  high: 'bg-orange-500/20 text-orange-300',
  critical: 'bg-red-500/20 text-red-300',
};

const HealthCheckCard: React.FC<Props> = ({ result, selected, onToggle }) => {
  const [expanded, setExpanded] = useState(result.status !== 'pass');
  const config = statusConfig[result.status];
  const Icon = config.icon;
  const CatIcon = categoryIcons[result.category] || Activity;

  return (
    <div className={`border rounded-2xl overflow-hidden transition-colors ${config.border} ${config.bg}`}>
      <div className="flex items-stretch">
        <div
          onClick={() => onToggle?.(result.id)}
          className="flex items-center justify-center w-10 shrink-0 cursor-pointer hover:bg-white/[0.03] transition-colors border-r border-white/5"
        >
          {selected ? (
            <CheckSquare className="w-4 h-4 text-emerald-400" />
          ) : (
            <Square className="w-4 h-4 text-white/30" />
          )}
        </div>
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-4 text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <CatIcon className="w-4 h-4 text-white/30 shrink-0" />
          <Icon className={`w-5 h-5 shrink-0 ${config.text}`} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white truncate">{result.name}</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${severityBadge[result.severity]}`}>
                {result.severity}
              </span>
            </div>
            <p className={`text-xs mt-0.5 truncate ${config.text}`}>{result.message}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[10px] text-white/30 font-mono">{(result.duration)}ms</span>
          {expanded ? <ChevronUp className="w-4 h-4 text-white/40" /> : <ChevronDown className="w-4 h-4 text-white/40" />}
        </div>
      </button>
      </div>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">
              {result.status !== 'pass' && result.rootCause && (
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Info className="w-3.5 h-3.5 text-red-400" />
                    <span className="text-[11px] font-bold text-red-400 uppercase tracking-wider">Root Cause</span>
                  </div>
                  <p className="text-xs text-white/60 ml-5.5">{result.rootCause}</p>
                </div>
              )}

              {(result.affectedFiles.length > 0 || result.affectedServices.length > 0 || result.affectedApis.length > 0) && (
                <div className="grid grid-cols-3 gap-3">
                  {result.affectedFiles.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 mb-1">
                        <FileText className="w-3 h-3 text-white/40" />
                        <span className="text-[10px] font-bold text-white/40 uppercase">Files</span>
                      </div>
                      <ul className="space-y-0.5">
                        {result.affectedFiles.map((f, i) => (
                          <li key={i} className="text-[11px] text-white/50 truncate">{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.affectedServices.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 mb-1">
                        <Activity className="w-3 h-3 text-white/40" />
                        <span className="text-[10px] font-bold text-white/40 uppercase">Services</span>
                      </div>
                      <ul className="space-y-0.5">
                        {result.affectedServices.map((s, i) => (
                          <li key={i} className="text-[11px] text-white/50 truncate">{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.affectedApis.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 mb-1">
                        <Activity className="w-3 h-3 text-white/40" />
                        <span className="text-[10px] font-bold text-white/40 uppercase">APIs</span>
                      </div>
                      <ul className="space-y-0.5">
                        {result.affectedApis.map((a, i) => (
                          <li key={i} className="text-[11px] text-white/50 truncate font-mono">{a}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {result.status !== 'pass' && result.impact && (
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">Impact</span>
                  </div>
                  <p className="text-xs text-white/60 ml-5.5">{result.impact}</p>
                </div>
              )}

              {result.status !== 'pass' && result.suggestedFix && (
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Wrench className="w-3.5 h-3.5 text-blue-400" />
                    <span className="text-[11px] font-bold text-blue-400 uppercase tracking-wider">Suggested Fix</span>
                  </div>
                  <p className="text-xs text-white/60 ml-5.5">{result.suggestedFix}</p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default HealthCheckCard;
