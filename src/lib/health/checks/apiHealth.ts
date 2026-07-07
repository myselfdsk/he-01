import { HealthCheck, HealthCheckResult, HealthDependencies } from '../types';

export function getApiChecks(): HealthCheck[] {
  return [
    {
      id: 'api-health-endpoint',
      name: 'Health Endpoint',
      category: 'api',
      severity: 'high',
      run: async () => checkHealthEndpoint(),
    },
    {
      id: 'api-supabase',
      name: 'Supabase API',
      category: 'api',
      severity: 'critical',
      run: async (deps) => checkSupabaseApi(deps),
    },
  ];
}

async function checkHealthEndpoint(): Promise<HealthCheckResult> {
  const start = Date.now();
  try {
    const res = await fetch('/api/health');
    const body = await res.json();
    if (res.ok && body.status === 'ok') {
      return {
        id: 'api-health-endpoint',
        name: 'Health Endpoint',
        category: 'api',
        status: 'pass',
        severity: 'high',
        message: `GET /api/health responded in ${Date.now() - start}ms`,
        rootCause: '',
        affectedFiles: ['server.ts'],
        affectedServices: ['Dev Server'],
        affectedApis: ['GET /api/health'],
        impact: '',
        suggestedFix: '',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'api-health-endpoint',
      name: 'Health Endpoint',
      category: 'api',
      status: 'warning',
      severity: 'high',
      message: `Health endpoint returned unexpected response`,
      rootCause: `Status ${res.status}, body: ${JSON.stringify(body)}`,
      affectedFiles: ['server.ts'],
      affectedServices: ['Dev Server'],
      affectedApis: ['GET /api/health'],
      impact: 'Health monitoring may be inaccurate',
      suggestedFix: 'Verify server.ts returns { status: "ok" } on /api/health',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return {
      id: 'api-health-endpoint',
      name: 'Health Endpoint',
      category: 'api',
      status: 'error',
      severity: 'high',
      message: 'Cannot reach health endpoint',
      rootCause: err?.message || 'Network error',
      affectedFiles: ['server.ts'],
      affectedServices: ['Dev Server'],
      affectedApis: ['GET /api/health'],
      impact: 'Server may be down or misconfigured',
      suggestedFix: 'Ensure server.ts is running on port 3000',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
}

async function checkSupabaseApi(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.isSupabaseConfigured || !deps.supabase) {
    return {
      id: 'api-supabase',
      name: 'Supabase API',
      category: 'api',
      status: 'warning',
      severity: 'critical',
      message: 'Supabase is not configured — using localStorage fallback',
      rootCause: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY',
      affectedFiles: ['.env', 'src/lib/client.ts'],
      affectedServices: ['Supabase'],
      affectedApis: ['Supabase REST API'],
      impact: 'All database operations use local storage instead of Supabase',
      suggestedFix: 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  try {
    const { error } = await deps.supabase.from('settings').select('id').limit(1);
    if (error) {
      return {
        id: 'api-supabase',
        name: 'Supabase API',
        category: 'api',
        status: 'error',
        severity: 'critical',
        message: `Supabase query failed: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['.env', 'src/lib/client.ts'],
        affectedServices: ['Supabase'],
        affectedApis: ['Supabase REST API'],
        impact: 'All database operations will fail',
        suggestedFix: [
          'Verify VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are correct',
          'Check if Supabase project is active',
          'Verify network connectivity to Supabase',
        ].join('; '),
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'api-supabase',
      name: 'Supabase API',
      category: 'api',
      status: 'pass',
      severity: 'critical',
      message: `Supabase accessible in ${Date.now() - start}ms`,
      rootCause: '',
      affectedFiles: ['src/lib/client.ts'],
      affectedServices: ['Supabase'],
      affectedApis: ['Supabase REST API'],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return {
      id: 'api-supabase',
      name: 'Supabase API',
      category: 'api',
      status: 'error',
      severity: 'critical',
      message: 'Supabase request threw exception',
      rootCause: err?.message || 'Unknown error',
      affectedFiles: ['src/lib/client.ts', '.env'],
      affectedServices: ['Supabase'],
      affectedApis: ['Supabase REST API'],
      impact: 'Complete database outage',
      suggestedFix: 'Check network connectivity and Supabase status',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
}
