import { HealthCheckResult, HealthSeverity, HealthStatus, ScanHistoryEntry } from './types';

export function calculateScore(results: HealthCheckResult[]): number {
  if (results.length === 0) return 100;
  const passWeight = 1;
  const warnWeight = 0.5;
  const totalWeight = results.reduce((sum, r) => {
    if (r.status === 'pass') return sum + passWeight;
    if (r.status === 'warning') return sum + warnWeight;
    return sum;
  }, 0);
  return Math.round((totalWeight / results.length) * 100);
}

export function severityOrder(s: HealthSeverity): number {
  return { low: 0, medium: 1, high: 2, critical: 3 }[s];
}

export function compareSeverity(a: HealthSeverity, b: HealthSeverity): number {
  return severityOrder(b) - severityOrder(a);
}

export function sortResults(results: HealthCheckResult[]): HealthCheckResult[] {
  return [...results].sort((a, b) => {
    if (a.status === 'error' && b.status !== 'error') return -1;
    if (a.status !== 'error' && b.status === 'error') return 1;
    if (a.status === 'warning' && b.status === 'pass') return -1;
    if (a.status === 'pass' && b.status === 'warning') return 1;
    return compareSeverity(a.severity, b.severity);
  });
}

const HISTORY_KEY = 'health_scan_history';
const MAX_HISTORY = 50;

export function getScanHistory(): ScanHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function addScanHistory(entry: ScanHistoryEntry): void {
  const history = getScanHistory();
  history.unshift(entry);
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

export function statusColor(status: HealthStatus): string {
  return { pass: 'emerald', warning: 'amber', error: 'red' }[status];
}

export function severityColor(severity: HealthSeverity): string {
  return { low: 'slate', medium: 'amber', high: 'orange', critical: 'red' }[severity];
}
