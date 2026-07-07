import { HealthCheck, HealthCheckResult, HealthDependencies } from '../types';

export function getDatabaseChecks(): HealthCheck[] {
  return [
    {
      id: 'db-connection',
      name: 'Database Connection',
      category: 'database',
      severity: 'critical',
      run: async (deps) => checkConnection(deps),
    },
    {
      id: 'db-query-latency',
      name: 'Query Latency',
      category: 'database',
      severity: 'medium',
      run: async (deps) => checkQueryLatency(deps),
    },
    {
      id: 'db-core-tables',
      name: 'Core Table Accessibility',
      category: 'database',
      severity: 'critical',
      run: async (deps) => checkCoreTables(deps),
    },
    {
      id: 'db-orphan-records',
      name: 'Orphan Record Check',
      category: 'database',
      severity: 'medium',
      run: async (deps) => checkOrphanRecords(deps),
    },
    {
      id: 'db-missing-indexes',
      name: 'Index Coverage',
      category: 'database',
      severity: 'low',
      run: async () => checkMissingIndexes(),
    },
  ];
}

async function checkConnection(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.isSupabaseConfigured || !deps.supabase) {
    return {
      id: 'db-connection',
      name: 'Database Connection',
      category: 'database',
      status: 'warning',
      severity: 'critical',
      message: 'Supabase not configured — using localStorage fallback',
      rootCause: 'VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY missing',
      affectedFiles: ['.env', 'src/lib/client.ts'],
      affectedServices: ['Database'],
      affectedApis: [],
      impact: 'All data stored locally, no persistence across devices',
      suggestedFix: 'Set Supabase environment variables',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  try {
    const { error } = await deps.supabase.from('settings').select('id', { count: 'exact', head: true });
    if (error) {
      return {
        id: 'db-connection',
        name: 'Database Connection',
        category: 'database',
        status: 'error',
        severity: 'critical',
        message: error.message,
        rootCause: error.message,
        affectedFiles: ['src/lib/client.ts', '.env'],
        affectedServices: ['Database', 'Supabase'],
        affectedApis: [],
        impact: 'No database access available',
        suggestedFix: 'Verify Supabase credentials and project status',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'db-connection',
      name: 'Database Connection',
      category: 'database',
      status: 'pass',
      severity: 'critical',
      message: `Connected in ${Date.now() - start}ms`,
      rootCause: '',
      affectedFiles: [],
      affectedServices: ['Database', 'Supabase'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return {
      id: 'db-connection',
      name: 'Database Connection',
      category: 'database',
      status: 'error',
      severity: 'critical',
      message: 'Connection threw exception',
      rootCause: err?.message || 'Unknown error',
      affectedFiles: ['src/lib/client.ts', '.env'],
      affectedServices: ['Database', 'Supabase'],
      affectedApis: [],
      impact: 'No database access',
      suggestedFix: 'Check network and Supabase availability',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
}

async function checkQueryLatency(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return {
      id: 'db-query-latency',
      name: 'Query Latency',
      category: 'database',
      status: 'warning',
      severity: 'medium',
      message: 'Cannot measure — Supabase not configured',
      rootCause: 'Missing Supabase configuration',
      affectedFiles: ['.env'],
      affectedServices: ['Database'],
      affectedApis: [],
      impact: 'Cannot evaluate performance',
      suggestedFix: 'Configure Supabase',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  const { error } = await deps.supabase.from('settings').select('id').limit(1);
  const elapsed = Date.now() - start;
  if (error) {
    return {
      id: 'db-query-latency',
      name: 'Query Latency',
      category: 'database',
      status: 'error',
      severity: 'medium',
      message: `Query failed: ${error.message}`,
      rootCause: error.message,
      affectedFiles: [],
      affectedServices: ['Database'],
      affectedApis: [],
      impact: 'All queries may be affected',
      suggestedFix: 'Investigate Supabase error',
      timestamp: new Date().toISOString(),
      duration: elapsed,
    };
  }
  return {
    id: 'db-query-latency',
    name: 'Query Latency',
    category: 'database',
    status: elapsed > 1000 ? 'warning' : 'pass',
    severity: 'medium',
    message: `Simple query completed in ${elapsed}ms`,
    rootCause: elapsed > 1000 ? `Query took ${elapsed}ms (threshold: 1000ms)` : '',
    affectedFiles: [],
    affectedServices: ['Database'],
    affectedApis: [],
    impact: elapsed > 1000 ? 'Slow queries may degrade user experience' : '',
    suggestedFix: elapsed > 1000
      ? 'Check network latency and consider query optimization'
      : '',
    timestamp: new Date().toISOString(),
    duration: elapsed,
  };
}

async function checkCoreTables(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return {
      id: 'db-core-tables',
      name: 'Core Table Accessibility',
      category: 'database',
      status: 'warning',
      severity: 'critical',
      message: 'Cannot verify tables — Supabase not configured',
      rootCause: 'Supabase not configured',
      affectedFiles: ['.env'],
      affectedServices: ['Database'],
      affectedApis: [],
      impact: 'Cannot verify if core tables exist',
      suggestedFix: 'Configure Supabase',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  const coreTables = ['users', 'teams', 'tournaments', 'wallets', 'settings', 'roles', 'notifications'];
  const inaccessible: string[] = [];
  for (const table of coreTables) {
    const { error } = await deps.supabase.from(table).select('id', { count: 'exact', head: true });
    if (error) inaccessible.push(`${table} (${error.message})`);
  }
  if (inaccessible.length > 0) {
    return {
      id: 'db-core-tables',
      name: 'Core Table Accessibility',
      category: 'database',
      status: inaccessible.length === coreTables.length ? 'error' : 'warning',
      severity: 'critical',
      message: `${coreTables.length - inaccessible.length}/${coreTables.length} tables accessible`,
      rootCause: inaccessible.join('; '),
      affectedFiles: [],
      affectedServices: ['Database', 'Supabase'],
      affectedApis: [],
      impact: `Missing tables: ${inaccessible.map(i => i.split(' ')[0]).join(', ')}`,
      suggestedFix: 'Run database migrations or restore missing tables',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  return {
    id: 'db-core-tables',
    name: 'Core Table Accessibility',
    category: 'database',
    status: 'pass',
    severity: 'critical',
    message: `All ${coreTables.length} core tables accessible`,
    rootCause: '',
    affectedFiles: [],
    affectedServices: ['Database'],
    affectedApis: [],
    impact: '',
    suggestedFix: '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}

async function checkOrphanRecords(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return {
      id: 'db-orphan-records',
      name: 'Orphan Record Check',
      category: 'database',
      status: 'warning',
      severity: 'medium',
      message: 'Cannot check — Supabase not configured',
      rootCause: 'Supabase not configured',
      affectedFiles: ['.env'],
      affectedServices: ['Database'],
      affectedApis: [],
      impact: 'Cannot detect orphan records',
      suggestedFix: 'Configure Supabase',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  try {
    const { data: users } = await deps.supabase.from('users').select('id');
    const userIds = new Set((users || []).map((u: any) => u.id));
    const orphanSources = [
      { table: 'payment_requests', column: 'userUid' },
      { table: 'withdrawal_requests', column: 'userUid' },
      { table: 'notifications', column: 'userUid' },
    ];
    let orphanCount = 0;
    const details: string[] = [];
    for (const src of orphanSources) {
      const { data: records } = await deps.supabase
        .from(src.table)
        .select(src.column);
      if (records) {
        const orphans = records.filter((r: any) => r[src.column] && !userIds.has(r[src.column]));
        if (orphans.length > 0) {
          orphanCount += orphans.length;
          details.push(`${orphans.length} in ${src.table}`);
        }
      }
    }
    if (orphanCount > 0) {
      return {
        id: 'db-orphan-records',
        name: 'Orphan Record Check',
        category: 'database',
        status: 'warning',
        severity: 'medium',
        message: `${orphanCount} orphan record(s) found`,
        rootCause: details.join('; '),
        affectedFiles: [],
        affectedServices: ['Database'],
        affectedApis: [],
        impact: 'Orphan records may cause errors in related features',
        suggestedFix: 'Clean up orphan records or add missing parent records',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'db-orphan-records',
      name: 'Orphan Record Check',
      category: 'database',
      status: 'pass',
      severity: 'medium',
      message: 'No orphan records detected',
      rootCause: '',
      affectedFiles: [],
      affectedServices: ['Database'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return {
      id: 'db-orphan-records',
      name: 'Orphan Record Check',
      category: 'database',
      status: 'warning',
      severity: 'medium',
      message: 'Orphan check could not complete',
      rootCause: err?.message || 'Unknown error',
      affectedFiles: [],
      affectedServices: ['Database'],
      affectedApis: [],
      impact: 'Cannot detect orphan records',
      suggestedFix: 'Check Supabase permissions and table structure',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
}

async function checkMissingIndexes(): Promise<HealthCheckResult> {
  const start = Date.now();
  return {
    id: 'db-missing-indexes',
    name: 'Index Coverage',
    category: 'database',
    status: 'pass',
    severity: 'low',
    message: 'Indexes managed by Supabase; review periodically',
    rootCause: '',
    affectedFiles: [],
    affectedServices: ['Database'],
    affectedApis: [],
    impact: '',
    suggestedFix: 'Periodically review query performance in Supabase dashboard',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}
