import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { analyticsService } from '../services/analyticsService';

export const useAnalytics = () => {
  const location = useLocation();
  const { user, profile } = useAuth();

  useEffect(() => {
    // Initialize session on mount or when user changes
    const userInfo = user ? { 
      uid: user.uid, 
      username: profile?.username || user.displayName || 'Player' 
    } : null;
    analyticsService.initSession(userInfo);

    return () => {
      analyticsService.stopHeartbeat();
    };
  }, [user, profile]);

  useEffect(() => {
    // Track page view on route change
    analyticsService.trackPage(location.pathname);
  }, [location.pathname]);
};
