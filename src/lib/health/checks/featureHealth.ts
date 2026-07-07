import { HealthCheck, HealthCheckResult, HealthDependencies } from '../types';

export function getFeatureChecks(): HealthCheck[] {
  return [
    {
      id: 'feature-login',
      name: 'Login Feature',
      category: 'feature',
      severity: 'critical',
      run: async (deps) => checkLogin(deps),
    },
    {
      id: 'feature-wallet',
      name: 'Wallet Feature',
      category: 'feature',
      severity: 'high',
      run: async (deps) => checkWallet(deps),
    },
    {
      id: 'feature-tournament',
      name: 'Tournament Feature',
      category: 'feature',
      severity: 'high',
      run: async (deps) => checkTournament(deps),
    },
    {
      id: 'feature-chat',
      name: 'Chat Feature',
      category: 'feature',
      severity: 'medium',
      run: async (deps) => checkChat(deps),
    },
    {
      id: 'feature-notifications',
      name: 'Notifications Feature',
      category: 'feature',
      severity: 'medium',
      run: async (deps) => checkNotifications(deps),
    },
    {
      id: 'feature-admin',
      name: 'Admin Feature',
      category: 'feature',
      severity: 'high',
      run: async (deps) => checkAdmin(deps),
    },
    {
      id: 'feature-teams',
      name: 'Teams Feature',
      category: 'feature',
      severity: 'high',
      run: async (deps) => checkTeams(deps),
    },
    {
      id: 'feature-profile',
      name: 'User Profile Feature',
      category: 'feature',
      severity: 'medium',
      run: async (deps) => checkProfile(deps),
    },
  ];
}

async function checkLogin(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  const issues: string[] = [];
  if (!deps.isSupabaseConfigured) issues.push('Supabase Auth not configured');
  try {
    const { error } = await deps.supabase.auth.getSession();
    if (error) issues.push(`Session error: ${error.message}`);
  } catch {
    issues.push('Cannot reach auth provider');
  }
  const status = issues.length === 0 ? 'pass' : 'warning';
  return {
    id: 'feature-login',
    name: 'Login Feature',
    category: 'feature',
    status,
    severity: 'critical',
    message: status === 'pass' ? 'Auth provider reachable' : `${issues.length} issue(s) detected`,
    rootCause: issues.join('; '),
    affectedFiles: ['src/lib/auth.ts', 'src/AuthContext.tsx', 'src/pages/Login.tsx'],
    affectedServices: ['Auth', 'Supabase Auth'],
    affectedApis: ['Supabase Auth API'],
    impact: status === 'warning' ? 'Users may have difficulty signing in' : '',
    suggestedFix: issues.length > 0
      ? 'Check Supabase Auth settings and ensure the auth API is accessible'
      : '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}

async function checkWallet(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return skipResult('feature-wallet', 'Wallet Feature', 'Supabase not configured');
  }
  try {
    const { data, error } = await deps.supabase.from('wallets').select('id').limit(1);
    if (error) {
      return {
        id: 'feature-wallet',
        name: 'Wallet Feature',
        category: 'feature',
        status: 'error',
        severity: 'high',
        message: `Wallet table inaccessible: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['src/pages/Wallet.tsx', 'src/lib/firestore.ts'],
        affectedServices: ['Database', 'Wallet'],
        affectedApis: [],
        impact: 'Users cannot view or manage their wallets',
        suggestedFix: 'Ensure wallets table exists in Supabase',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'feature-wallet',
      name: 'Wallet Feature',
      category: 'feature',
      status: 'pass',
      severity: 'high',
      message: `Wallet table accessible (${(data || []).length} records)`,
      rootCause: '',
      affectedFiles: ['src/pages/Wallet.tsx'],
      affectedServices: ['Database', 'Wallet'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return errorResult('feature-wallet', 'Wallet Feature', 'high', err);
  }
}

async function checkTournament(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return skipResult('feature-tournament', 'Tournament Feature', 'Supabase not configured');
  }
  try {
    const { data, error } = await deps.supabase.from('tournaments').select('id').limit(1);
    if (error) {
      return {
        id: 'feature-tournament',
        name: 'Tournament Feature',
        category: 'feature',
        status: 'error',
        severity: 'high',
        message: `Tournament table inaccessible: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['src/pages/Tournaments.tsx', 'src/pages/TournamentDetail.tsx', 'src/pages/CreateTournament.tsx'],
        affectedServices: ['Database', 'Tournament'],
        affectedApis: [],
        impact: 'Users cannot view, create, or join tournaments',
        suggestedFix: 'Ensure tournaments table exists in Supabase',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'feature-tournament',
      name: 'Tournament Feature',
      category: 'feature',
      status: 'pass',
      severity: 'high',
      message: `Tournament table accessible (${(data || []).length} records)`,
      rootCause: '',
      affectedFiles: ['src/pages/Tournaments.tsx', 'src/pages/TournamentDetail.tsx'],
      affectedServices: ['Database', 'Tournament'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return errorResult('feature-tournament', 'Tournament Feature', 'high', err);
  }
}

async function checkChat(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return skipResult('feature-chat', 'Chat Feature', 'Supabase not configured');
  }
  try {
    const tables = ['conversations', 'direct_messages'];
    const inaccessible: string[] = [];
    for (const table of tables) {
      const { error } = await deps.supabase.from(table).select('id').limit(1);
      if (error) inaccessible.push(table);
    }
    if (inaccessible.length > 0) {
      return {
        id: 'feature-chat',
        name: 'Chat Feature',
        category: 'feature',
        status: 'warning',
        severity: 'medium',
        message: `${tables.length - inaccessible.length}/${tables.length} chat tables accessible`,
        rootCause: `Inaccessible: ${inaccessible.join(', ')}`,
        affectedFiles: ['src/pages/Messages.tsx', 'src/pages/Chat.tsx'],
        affectedServices: ['Database', 'Chat'],
        affectedApis: [],
        impact: 'Direct messaging may not work correctly',
        suggestedFix: 'Ensure conversations and direct_messages tables exist',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'feature-chat',
      name: 'Chat Feature',
      category: 'feature',
      status: 'pass',
      severity: 'medium',
      message: 'All chat tables accessible',
      rootCause: '',
      affectedFiles: ['src/pages/Messages.tsx'],
      affectedServices: ['Database', 'Chat'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return errorResult('feature-chat', 'Chat Feature', 'medium', err);
  }
}

async function checkNotifications(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return skipResult('feature-notifications', 'Notifications Feature', 'Supabase not configured');
  }
  try {
    const { error } = await deps.supabase.from('notifications').select('id').limit(1);
    if (error) {
      return {
        id: 'feature-notifications',
        name: 'Notifications Feature',
        category: 'feature',
        status: 'error',
        severity: 'medium',
        message: `Notifications table inaccessible: ${error.message}`,
        rootCause: error.message,
        affectedFiles: [
          'src/pages/Notifications.tsx',
          'src/services/notificationService.ts',
          'src/lib/firestore.ts',
        ],
        affectedServices: ['Database', 'Notifications'],
        affectedApis: [],
        impact: 'Users cannot receive or view notifications',
        suggestedFix: 'Ensure notifications table exists in Supabase',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'feature-notifications',
      name: 'Notifications Feature',
      category: 'feature',
      status: 'pass',
      severity: 'medium',
      message: 'Notifications table accessible',
      rootCause: '',
      affectedFiles: ['src/pages/Notifications.tsx', 'src/services/notificationService.ts'],
      affectedServices: ['Database', 'Notifications'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return errorResult('feature-notifications', 'Notifications Feature', 'medium', err);
  }
}

async function checkAdmin(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return skipResult('feature-admin', 'Admin Feature', 'Supabase not configured');
  }
  try {
    const { error } = await deps.supabase.from('roles').select('id').limit(1);
    if (error) {
      return {
        id: 'feature-admin',
        name: 'Admin Feature',
        category: 'feature',
        status: 'warning',
        severity: 'high',
        message: `Roles table check failed: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['src/pages/AdminDashboard.tsx', 'src/AuthContext.tsx'],
        affectedServices: ['Database', 'Admin'],
        affectedApis: [],
        impact: 'Admin dashboard may not load correctly',
        suggestedFix: 'Ensure roles table exists and is accessible',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'feature-admin',
      name: 'Admin Feature',
      category: 'feature',
      status: 'pass',
      severity: 'high',
      message: 'Admin infrastructure operational',
      rootCause: '',
      affectedFiles: ['src/pages/AdminDashboard.tsx'],
      affectedServices: ['Admin', 'Database', 'Auth'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return errorResult('feature-admin', 'Admin Feature', 'high', err);
  }
}

async function checkTeams(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return skipResult('feature-teams', 'Teams Feature', 'Supabase not configured');
  }
  try {
    const { error } = await deps.supabase.from('teams').select('id').limit(1);
    if (error) {
      return {
        id: 'feature-teams',
        name: 'Teams Feature',
        category: 'feature',
        status: 'error',
        severity: 'high',
        message: `Teams table inaccessible: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['src/pages/Teams.tsx', 'src/pages/TeamDetail.tsx'],
        affectedServices: ['Database', 'Teams'],
        affectedApis: [],
        impact: 'Users cannot create or manage teams',
        suggestedFix: 'Ensure teams table exists in Supabase',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'feature-teams',
      name: 'Teams Feature',
      category: 'feature',
      status: 'pass',
      severity: 'high',
      message: 'Teams table accessible',
      rootCause: '',
      affectedFiles: ['src/pages/Teams.tsx', 'src/pages/TeamDetail.tsx'],
      affectedServices: ['Database', 'Teams'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return errorResult('feature-teams', 'Teams Feature', 'high', err);
  }
}

async function checkProfile(deps: HealthDependencies): Promise<HealthCheckResult> {
  const start = Date.now();
  if (!deps.supabase) {
    return skipResult('feature-profile', 'User Profile Feature', 'Supabase not configured');
  }
  try {
    const { error } = await deps.supabase.from('users').select('id').limit(1);
    if (error) {
      return {
        id: 'feature-profile',
        name: 'User Profile Feature',
        category: 'feature',
        status: 'error',
        severity: 'medium',
        message: `Users table inaccessible: ${error.message}`,
        rootCause: error.message,
        affectedFiles: ['src/pages/Profile.tsx', 'src/AuthContext.tsx'],
        affectedServices: ['Database', 'Users'],
        affectedApis: [],
        impact: 'User profiles cannot be loaded or edited',
        suggestedFix: 'Ensure users table exists in Supabase',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'feature-profile',
      name: 'User Profile Feature',
      category: 'feature',
      status: 'pass',
      severity: 'medium',
      message: 'Users table accessible',
      rootCause: '',
      affectedFiles: ['src/pages/Profile.tsx', 'src/AuthContext.tsx'],
      affectedServices: ['Database', 'Users'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return errorResult('feature-profile', 'User Profile Feature', 'medium', err);
  }
}

function skipResult(id: string, name: string, reason: string): HealthCheckResult {
  return {
    id,
    name,
    category: 'feature',
    status: 'warning',
    severity: 'high',
    message: `Cannot check — ${reason}`,
    rootCause: reason,
    affectedFiles: [],
    affectedServices: ['Supabase'],
    affectedApis: [],
    impact: 'Feature status unknown',
    suggestedFix: 'Configure Supabase to enable this check',
    timestamp: new Date().toISOString(),
    duration: 0,
  };
}

function errorResult(id: string, name: string, severity: any, err: any): HealthCheckResult {
  return {
    id,
    name,
    category: 'feature',
    status: 'error',
    severity,
    message: 'Check threw an exception',
    rootCause: err?.message || 'Unknown error',
    affectedFiles: [],
    affectedServices: [],
    affectedApis: [],
    impact: 'Could not determine feature health',
    suggestedFix: 'Investigate the exception',
    timestamp: new Date().toISOString(),
    duration: 0,
  };
}
