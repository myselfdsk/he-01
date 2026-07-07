export type HealthStatus = 'pass' | 'warning' | 'error';
export type HealthSeverity = 'low' | 'medium' | 'high' | 'critical';
export type HealthCategory =
  | 'frontend' | 'api' | 'database' | 'auth' | 'storage'
  | 'email' | 'notifications' | 'config' | 'codeQuality'
  | 'performance' | 'security' | 'build' | 'feature';

export interface HealthCheckResult {
  id: string;
  name: string;
  category: HealthCategory;
  status: HealthStatus;
  severity: HealthSeverity;
  message: string;
  rootCause: string;
  affectedFiles: string[];
  affectedServices: string[];
  affectedApis: string[];
  impact: string;
  suggestedFix: string;
  timestamp: string;
  duration: number;
}

export interface HealthReport {
  id: string;
  overallScore: number;
  totalChecks: number;
  passed: number;
  warnings: number;
  errors: number;
  results: HealthCheckResult[];
  timestamp: string;
  duration: number;
  trigger: 'manual' | 'auto' | 'initial';
}

export interface HealthCheck {
  id: string;
  name: string;
  category: HealthCategory;
  severity: HealthSeverity;
  run: (deps: HealthDependencies) => Promise<HealthCheckResult>;
}

export interface HealthDependencies {
  supabase: any;
  db: any;
  isSupabaseConfigured: boolean;
}

export interface ScanHistoryEntry {
  id: string;
  score: number;
  passed: number;
  warnings: number;
  errors: number;
  timestamp: string;
  duration: number;
  trigger: 'manual' | 'auto' | 'initial';
}
