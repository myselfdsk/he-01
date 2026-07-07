import { HealthCheck, HealthCheckResult, HealthDependencies, HealthReport } from './types';
import { calculateScore, sortResults, addScanHistory } from './utils';
import { getFrontendChecks } from './checks/frontendHealth';
import { getApiChecks } from './checks/apiHealth';
import { getDatabaseChecks } from './checks/databaseHealth';
import { getAuthChecks } from './checks/authHealth';
import { getConfigChecks } from './checks/configHealth';
import { getFeatureChecks } from './checks/featureHealth';

let _checks: HealthCheck[] | null = null;

function getChecks(): HealthCheck[] {
  if (!_checks) {
    _checks = [
      ...getFrontendChecks(),
      ...getApiChecks(),
      ...getDatabaseChecks(),
      ...getAuthChecks(),
      ...getConfigChecks(),
      ...getFeatureChecks(),
    ];
  }
  return _checks;
}

export function registerCustomCheck(check: HealthCheck): void {
  if (_checks) _checks.push(check);
}

export function getRegisteredChecks(): HealthCheck[] {
  return [...getChecks()];
}

export function getChecksByCategory(category: string): HealthCheck[] {
  return getChecks().filter(c => c.category === category);
}

export async function runSelectedChecks(
  deps: HealthDependencies,
  checkIds: string[],
  trigger: 'manual' | 'auto' | 'initial' = 'manual'
): Promise<HealthReport> {
  const startedAt = Date.now();
  const allChecks = getChecks();
  const checks = allChecks.filter(c => checkIds.includes(c.id));
  if (checks.length === 0) {
    return emptyReport('No checks selected', startedAt, trigger);
  }
  return executeChecks(checks, deps, startedAt, trigger);
}

export async function runAllChecks(
  deps: HealthDependencies,
  trigger: 'manual' | 'auto' | 'initial' = 'manual'
): Promise<HealthReport> {
  const startedAt = Date.now();
  const checks = getChecks();
  return executeChecks(checks, deps, startedAt, trigger);
}

async function executeChecks(
  checks: HealthCheck[],
  deps: HealthDependencies,
  startedAt: number,
  trigger: 'manual' | 'auto' | 'initial'
): Promise<HealthReport> {
  const results: HealthCheckResult[] = [];
  for (const check of checks) {
    try {
      const result = await check.run(deps);
      results.push(result);
    } catch (err: any) {
      results.push({
        id: check.id,
        name: check.name,
        category: check.category,
        status: 'error',
        severity: check.severity,
        message: `Check threw an exception`,
        rootCause: err?.message || 'Unknown error',
        affectedFiles: [],
        affectedServices: [],
        affectedApis: [],
        impact: 'Health check could not complete',
        suggestedFix: 'Investigate the exception and fix the check logic',
        timestamp: new Date().toISOString(),
        duration: 0,
      });
    }
  }

  const passed = results.filter(r => r.status === 'pass').length;
  const warnings = results.filter(r => r.status === 'warning').length;
  const errors = results.filter(r => r.status === 'error').length;
  const duration = Date.now() - startedAt;
  const overallScore = calculateScore(results);

  const report: HealthReport = {
    id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2),
    overallScore,
    totalChecks: results.length,
    passed,
    warnings,
    errors,
    results: sortResults(results),
    timestamp: new Date().toISOString(),
    duration,
    trigger,
  };

  addScanHistory({
    id: report.id,
    score: overallScore,
    passed,
    warnings,
    errors,
    timestamp: report.timestamp,
    duration,
    trigger,
  });

  return report;
}

function emptyReport(reason: string, startedAt: number, trigger: 'manual' | 'auto' | 'initial'): HealthReport {
  const report: HealthReport = {
    id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2),
    overallScore: 100,
    totalChecks: 0,
    passed: 0,
    warnings: 0,
    errors: 0,
    results: [],
    timestamp: new Date().toISOString(),
    duration: Date.now() - startedAt,
    trigger,
  };
  return report;
}
