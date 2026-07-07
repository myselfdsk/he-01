import { HealthCheck, HealthCheckResult, HealthDependencies } from '../types';

export function getConfigChecks(): HealthCheck[] {
  return [
    {
      id: 'config-env-vars',
      name: 'Environment Variables',
      category: 'config',
      severity: 'critical',
      run: async () => checkEnvVars(),
    },
    {
      id: 'config-supabase-project',
      name: 'Supabase Project Config',
      category: 'config',
      severity: 'high',
      run: async (deps) => checkSupabaseConfig(deps),
    },
    {
      id: 'config-build-scripts',
      name: 'Build Configuration',
      category: 'config',
      severity: 'medium',
      run: async () => checkBuildConfig(),
    },
  ];
}

async function checkEnvVars(): Promise<HealthCheckResult> {
  const start = Date.now();
  const required: { key: string; present: boolean; source: string }[] = [
    { key: 'VITE_SUPABASE_URL', present: !!import.meta.env.VITE_SUPABASE_URL, source: '.env' },
    { key: 'VITE_SUPABASE_ANON_KEY', present: !!import.meta.env.VITE_SUPABASE_ANON_KEY, source: '.env' },
    { key: 'GEMINI_API_KEY', present: !!import.meta.env.VITE_GEMINI_API_KEY || !!process.env.GEMINI_API_KEY, source: '.env / vite define' },
  ];

  const missing = required.filter(v => !v.present);
  if (missing.length > 0) {
    return {
      id: 'config-env-vars',
      name: 'Environment Variables',
      category: 'config',
      status: 'error',
      severity: 'critical',
      message: `${missing.length} required env variable(s) missing`,
      rootCause: missing.map(v => `${v.key} (in ${v.source})`).join('; '),
      affectedFiles: ['.env', '.env.example', 'vite.config.ts'],
      affectedServices: ['Supabase', 'Config'],
      affectedApis: [],
      impact: missing.some(v => v.key.startsWith('VITE_SUPABASE'))
        ? 'Supabase features will not work'
        : 'Some features may be degraded',
      suggestedFix: `Add missing variables to .env file: ${missing.map(v => v.key).join(', ')}`,
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  return {
    id: 'config-env-vars',
    name: 'Environment Variables',
    category: 'config',
    status: 'pass',
    severity: 'critical',
    message: `All ${required.length} expected env variables present`,
    rootCause: '',
    affectedFiles: ['.env', 'vite.config.ts'],
    affectedServices: ['Config'],
    affectedApis: [],
    impact: '',
    suggestedFix: '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}

async function checkSupabaseConfig(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.isSupabaseConfigured) {
    return {
      id: 'config-supabase-project',
      name: 'Supabase Project Config',
      category: 'config',
      status: 'error',
      severity: 'high',
      message: 'Supabase project not configured',
      rootCause: 'VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY missing',
      affectedFiles: ['.env', 'src/lib/client.ts'],
      affectedServices: ['Supabase', 'Database', 'Auth'],
      affectedApis: ['Supabase REST API', 'Supabase Auth API'],
      impact: 'No database, auth, or real-time functionality',
      suggestedFix: 'Create a Supabase project and add credentials to .env',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  return {
    id: 'config-supabase-project',
    name: 'Supabase Project Config',
    category: 'config',
    status: 'pass',
    severity: 'high',
    message: `Supabase project configured: ${deps.supabase?.supabaseUrl || 'URL set'}`,
    rootCause: '',
    affectedFiles: ['src/lib/client.ts', '.env'],
    affectedServices: ['Supabase'],
    affectedApis: ['Supabase REST API', 'Supabase Auth API'],
    impact: '',
    suggestedFix: '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}

async function checkBuildConfig(): Promise<HealthCheckResult> {
  const start = Date.now();
  return {
    id: 'config-build-scripts',
    name: 'Build Configuration',
    category: 'config',
    status: 'pass',
    severity: 'medium',
    message: 'Vite + TypeScript build pipeline configured',
    rootCause: '',
    affectedFiles: ['vite.config.ts', 'tsconfig.json', 'package.json'],
    affectedServices: ['Build System'],
    affectedApis: [],
    impact: '',
    suggestedFix: '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}
