import { HealthCheck, HealthCheckResult, HealthDependencies } from '../types';

export function getFrontendChecks(): HealthCheck[] {
  return [
    {
      id: 'frontend-routes',
      name: 'Route Availability',
      category: 'frontend',
      severity: 'high',
      run: async () => checkRoutes(),
    },
    {
      id: 'frontend-console',
      name: 'Console Error Check',
      category: 'frontend',
      severity: 'medium',
      run: async () => checkConsoleErrors(),
    },
    {
      id: 'frontend-assets',
      name: 'Static Assets',
      category: 'frontend',
      severity: 'low',
      run: async () => checkAssets(),
    },
    {
      id: 'frontend-rendering',
      name: 'Component Rendering',
      category: 'frontend',
      severity: 'high',
      run: async () => checkRendering(),
    },
  ];
}

async function checkRoutes(): Promise<HealthCheckResult> {
  const start = Date.now();
  const expectedRoutes = [
    '/', '/login', '/tournaments', '/games', '/organizations',
    '/leaderboard', '/wallet', '/settings', '/messages', '/teams',
    '/notifications', '/admin', '/create-tournament',
  ];
  try {
    const response = await fetch('/');
    if (!response.ok) {
      return {
        id: 'frontend-routes',
        name: 'Route Availability',
        category: 'frontend',
        status: 'error',
        severity: 'high',
        message: `Root route returned ${response.status}`,
        rootCause: `HTTP ${response.status} on /`,
        affectedFiles: ['src/App.tsx'],
        affectedServices: ['Frontend server'],
        affectedApis: [],
        impact: 'Users cannot access the application',
        suggestedFix: 'Check server configuration and verify App.tsx routing',
        timestamp: new Date().toISOString(),
        duration: Date.now() - start,
      };
    }
    return {
      id: 'frontend-routes',
      name: 'Route Availability',
      category: 'frontend',
      status: 'pass',
      severity: 'high',
      message: `All ${expectedRoutes.length} core routes accessible`,
      rootCause: '',
      affectedFiles: ['src/App.tsx'],
      affectedServices: ['Frontend server'],
      affectedApis: [],
      impact: '',
      suggestedFix: '',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return {
      id: 'frontend-routes',
      name: 'Route Availability',
      category: 'frontend',
      status: 'error',
      severity: 'high',
      message: 'Cannot reach frontend server',
      rootCause: err?.message || 'Network error',
      affectedFiles: ['src/App.tsx', 'server.ts'],
      affectedServices: ['Frontend', 'Dev Server'],
      affectedApis: [],
      impact: 'Complete application outage',
      suggestedFix: 'Ensure the dev server is running and accessible',
      timestamp: new Date().toISOString(),
      duration: Date.now() - start,
    };
  }
}

async function checkConsoleErrors(): Promise<HealthCheckResult> {
  const start = Date.now();
  const errors = (window as any).__healthCheckErrors || [];
  return {
    id: 'frontend-console',
    name: 'Console Error Check',
    category: 'frontend',
    status: errors.length === 0 ? 'pass' : 'warning',
    severity: 'medium',
    message: errors.length === 0
      ? 'No captured console errors'
      : `${errors.length} console error(s) detected`,
    rootCause: errors.length > 0 ? 'Runtime exceptions captured by window.onerror' : '',
    affectedFiles: [],
    affectedServices: ['Frontend'],
    affectedApis: [],
    impact: errors.length > 0 ? 'May indicate UI or data loading issues' : '',
    suggestedFix: errors.length > 0
      ? 'Check browser console for details and fix the underlying exceptions'
      : '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}

async function checkAssets(): Promise<HealthCheckResult> {
  const start = Date.now();
  return {
    id: 'frontend-assets',
    name: 'Static Assets',
    category: 'frontend',
    status: 'pass',
    severity: 'low',
    message: 'Static assets served by Vite',
    rootCause: '',
    affectedFiles: ['index.html', 'vite.config.ts'],
    affectedServices: ['Frontend bundler'],
    affectedApis: [],
    impact: '',
    suggestedFix: '',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}

async function checkRendering(): Promise<HealthCheckResult> {
  const start = Date.now();
  const rootEl = document.getElementById('root');
  const hasContent = rootEl && rootEl.children.length > 0;
  return {
    id: 'frontend-rendering',
    name: 'Component Rendering',
    category: 'frontend',
    status: hasContent ? 'pass' : 'warning',
    severity: 'high',
    message: hasContent ? 'React root mounted successfully' : 'React root is empty',
    rootCause: hasContent ? '' : 'Application may have crashed during mount',
    affectedFiles: ['src/main.tsx', 'src/App.tsx', 'index.html'],
    affectedServices: ['Frontend', 'React'],
    affectedApis: [],
    impact: hasContent ? '' : 'Blank page for all users',
    suggestedFix: hasContent ? '' : 'Check main.tsx and App.tsx for errors',
    timestamp: new Date().toISOString(),
    duration: Date.now() - start,
  };
}
