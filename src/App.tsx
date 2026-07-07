import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import { SettingsProvider } from './SettingsContext';
import Layout from './components/Layout';
import Home from './pages/Home';
import Tournaments from './pages/Tournaments';
import TournamentDetail from './pages/TournamentDetail';
import Profile from './pages/Profile';
import CreateTournament from './pages/CreateTournament';
import EditTournament from './pages/EditTournament';
import AdminDashboard from './pages/AdminDashboard';
import Leaderboard from './pages/Leaderboard';
import Organizations from './pages/Organizations';
import OrganizationDetail from './pages/OrganizationDetail';
import Games from './pages/Games';
import GameDetail from './pages/GameDetail';
import Wallet from './pages/Wallet';
import Settings from './pages/Settings';
import Messages from './pages/Messages';
import Teams from './pages/Teams';
import TeamDetail from './pages/TeamDetail';
import Notifications from './pages/Notifications';
import InviteConfirmation from './pages/InviteConfirmation';
import RegisterOrganization from './pages/RegisterOrganization';
import StaticPage from './pages/StaticPage';
import PageBuilder from './pages/PageBuilder';
import Login from './pages/Login';
import ErrorBoundary from './components/ErrorBoundary';
import MaintenancePage from './components/MaintenancePage';
import QuotaBanner from './components/QuotaBanner';
import { Toaster } from 'react-hot-toast';
import { useSettings } from './SettingsContext';
import { useAnalytics } from './hooks/useAnalytics';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return null;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return <>{children}</>;
};

const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { loading } = useAuth();
  if (loading) return null;
  return <>{children}</>;
};

const AppContent: React.FC = () => {
  const { siteSettings, loading: settingsLoading } = useSettings();
  const { user, isSuperAdmin, loading: authLoading } = useAuth();
  useAnalytics();

  if (settingsLoading || authLoading) return null;

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/p/:slug" element={<StaticPage />} />

      {/* Public routes - accessible without login */}
      <Route path="/*" element={
        <PublicRoute>
          {siteSettings.maintenanceMode && !isSuperAdmin ? (
            <MaintenancePage />
          ) : (
            <Layout>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/tournaments" element={<Tournaments />} />
                <Route path="/games" element={<Games />} />
                <Route path="/game/:id" element={<GameDetail />} />
                <Route path="/organizations" element={<Organizations />} />
                <Route path="/organization/:id" element={<OrganizationDetail />} />
                <Route path="/leaderboard" element={<Leaderboard />} />
                <Route path="/tournament/:id" element={<TournamentDetail />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </Layout>
          )}
        </PublicRoute>
      } />

      {/* Protected routes - require login */}
      <Route path="/invite/:teamId" element={
        <ProtectedRoute>
          <Layout>
            <InviteConfirmation />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/register-organization" element={
        <ProtectedRoute>
          <Layout>
            <RegisterOrganization />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/profile/:uid" element={
        <ProtectedRoute>
          <Layout>
            <Profile />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/wallet" element={
        <ProtectedRoute>
          <Layout>
            <Wallet />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/settings/:tab?" element={
        <ProtectedRoute>
          <Layout>
            <Settings />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/messages" element={
        <ProtectedRoute>
          <Layout>
            <Messages />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/teams" element={
        <ProtectedRoute>
          <Layout>
            <Teams />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/team/:id" element={
        <ProtectedRoute>
          <Layout>
            <TeamDetail />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/teams/:id/:teamname/:tab" element={
        <ProtectedRoute>
          <Layout>
            <TeamDetail />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/notifications" element={
        <ProtectedRoute>
          <Layout>
            <Notifications />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/create-tournament" element={
        <ProtectedRoute>
          <Layout>
            <CreateTournament />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/edit-tournament/:id" element={
        <ProtectedRoute>
          <Layout>
            <EditTournament />
          </Layout>
        </ProtectedRoute>
      } />
      <Route path="/admin/page-builder/:pageId?" element={
        <ProtectedRoute>
          <PageBuilder />
        </ProtectedRoute>
      } />
      <Route path="/admin/:tab?" element={
        <ProtectedRoute>
          <Layout>
            <AdminDashboard />
          </Layout>
        </ProtectedRoute>
      } />
    </Routes>
  );
};

const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <SettingsProvider>
        <AuthProvider>
          <Router>
            <QuotaBanner />
            <Toaster position="top-right" toastOptions={{
              style: {
                background: '#1a1a1a',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '12px',
                fontSize: '14px',
                fontWeight: '600',
              },
            }} />
            <AppContent />
          </Router>
        </AuthProvider>
      </SettingsProvider>
    </ErrorBoundary>
  );
};

export default App;
