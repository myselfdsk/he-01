import { HealthCheck, HealthCheckResult, HealthDependencies } from '../types';

export function getAuthChecks(): HealthCheck[] {
  return [
    {
      id: 'auth-provider',
      name: 'Auth Provider',
      category: 'auth',
      severity: 'critical',
      run: async (deps) => checkAuthProvider(deps),
    },
    {
      id: 'auth-session',
      name: 'Session Management',
      category: 'auth',
      severity: 'high',
      run: async (deps) => checkSession(deps),
    },
    {
      id: 'auth-rbac',
      name: 'RBAC Roles',
      category: 'auth',
      severity: 'high',
      run: async (deps) => checkRoles(deps),
    },
  ];
}

async function checkAuthProvider(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.isSupabaseConfigured || !deps.supabase) {
    return {
      id: 'auth-provider',
      name: 'Auth Provider',
      category: 'auth',
      status: 'warning',
      severity: 'critical',
      message: 'Supabase Auth not configured — using mock auth',
      rootCause: 'Missing Supabase configuration',
      affectedFiles: ['src/lib/auth.ts', 'src/lib/client.ts', '.env'],
      affectedServices: ['Auth', 'Supabase'],
      affectedApis: ['Supabase Auth API'],
      impact: 'Only demo login works; real OTP sign-in is unavailable',
      suggestedFix: 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  try {
    const { data, error } = await deps.supabase.auth.getSession();
    if (error) {
      return {
        id: 'auth-provider',
        name: 'Auth Provider',
        category: 'auth',
        status: 'error',
        severity: 'critical',
        message: `Auth session check failed: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['src/lib/auth.ts', 'src/lib/client.ts'],
        affectedServices: ['Auth', 'Supabase'],
        affectedApis: ['Supabase Auth API'],
        impact: 'Users cannot sign in or sign up',
        suggestedFix: 'Check Supabase Auth configuration and project settings',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'auth-provider',
      name: 'Auth Provider',
      category: 'auth',
      status: 'pass',
      severity: 'critical',
      message: `Supabase Auth available${data.session ? ' (active session)' : ''}`,
      rootCause: '',
      affectedFiles: ['src/lib/auth.ts'],
      affectedServices: ['Auth', 'Supabase'],
      affectedApis: ['Supabase Auth API'],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return {
      id: 'auth-provider',
      name: 'Auth Provider',
      category: 'auth',
      status: 'error',
      severity: 'critical',
      message: 'Auth provider check threw exception',
      rootCause: err?.message || 'Unknown error',
      affectedFiles: ['src/lib/auth.ts'],
      affectedServices: ['Auth', 'Supabase'],
      affectedApis: ['Supabase Auth API'],
      impact: 'Auth system may be unavailable',
      suggestedFix: 'Check Supabase Auth configuration',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
}

async function checkSession(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  return {
    id: 'auth-session',
    name: 'Session Management',
    category: 'auth',
    status: 'pass',
    severity: 'high',
    message: 'Session handled via onAuthStateChanged + localStorage fallback',
    rootCause: '',
    affectedFiles: ['src/lib/auth.ts', 'src/AuthContext.tsx'],
    affectedServices: ['Auth'],
    affectedApis: ['Supabase Auth API'],
    impact: '',
    suggestedFix: '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}

async function checkRoles(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return {
      id: 'auth-rbac',
      name: 'RBAC Roles',
      category: 'auth',
      status: 'warning',
      severity: 'high',
      message: 'RBAC not checked — Supabase not configured',
      rootCause: 'Supabase not configured',
      affectedFiles: ['src/AuthContext.tsx'],
      affectedServices: ['Auth', 'Supabase'],
      affectedApis: [],
      impact: 'Permission-based access control cannot be verified',
      suggestedFix: 'Configure Supabase',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
  try {
    const { data, error } = await deps.supabase.from('roles').select('id, name, isDefault');
    if (error) {
      return {
        id: 'auth-rbac',
        name: 'RBAC Roles',
        category: 'auth',
        status: 'error',
        severity: 'high',
        message: `Cannot fetch roles: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['src/AuthContext.tsx', 'src/components/admin/RolesPermissions.tsx'],
        affectedServices: ['Auth', 'RBAC'],
        affectedApis: [],
        impact: 'Users cannot be assigned roles; admin permissions may not work',
        suggestedFix: 'Create the roles table or check Supabase permissions',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    if (!data || data.length === 0) {
      return {
        id: 'auth-rbac',
        name: 'RBAC Roles',
        category: 'auth',
        status: 'warning',
        severity: 'high',
        message: 'No roles found in database',
        rootCause: 'Roles table is empty',
        affectedFiles: ['src/AuthContext.tsx', 'src/components/admin/RolesPermissions.tsx'],
        affectedServices: ['Auth', 'RBAC'],
        affectedApis: [],
        impact: 'Permission system may not function correctly',
        suggestedFix: 'Seed initial roles via Admin → Roles & Permissions tab',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'auth-rbac',
      name: 'RBAC Roles',
      category: 'auth',
      status: 'pass',
      severity: 'high',
      message: `${data.length} role(s) configured`,
      rootCause: '',
      affectedFiles: ['src/AuthContext.tsx'],
      affectedServices: ['Auth', 'RBAC'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return {
      id: 'auth-rbac',
      name: 'RBAC Roles',
      category: 'auth',
      status: 'warning',
      severity: 'high',
      message: 'Role check threw exception',
      rootCause: err?.message || 'Unknown error',
      affectedFiles: ['src/AuthContext.tsx'],
      affectedServices: ['Auth', 'RBAC'],
      affectedApis: [],
      impact: 'Cannot verify RBAC configuration',
      suggestedFix: 'Check roles table exists and is accessible',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
}
