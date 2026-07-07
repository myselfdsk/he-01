import { db } from '../firebase';
import { collection, doc, setDoc, updateDoc, serverTimestamp, addDoc, getDoc, query, where, getDocs, limit, orderBy } from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';

const SESSION_KEY = 'playzone_session_id';
const HEARTBEAT_INTERVAL = 15000; // 15 seconds

export interface AnalyticsSession {
  sessionId: string;
  startTime: any;
  lastActive: any;
  currentPage: string;
  location: {
    country: string;
    city: string;
  };
  device: 'mobile' | 'desktop';
  userAgent: string;
  uid?: string;
  username?: string;
}

export interface PageView {
  sessionId: string;
  page: string;
  timestamp: any;
  duration?: number;
}

class AnalyticsService {
  private sessionId: string | null = null;
  private heartbeatInterval: any = null;
  private lastPage: string | null = null;
  private lastPageStartTime: number | null = null;
  private isInitialized: boolean = false;
  private initPromise: Promise<void> | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.sessionId = localStorage.getItem(SESSION_KEY);
      if (!this.sessionId) {
        this.sessionId = uuidv4();
        localStorage.setItem(SESSION_KEY, this.sessionId);
      }
    }
  }

  async initSession(user?: { uid: string; username: string } | null) {
    if (!this.sessionId) return;

    // If already initializing, wait for it and then update user if needed
    if (this.initPromise) {
      await this.initPromise;
      if (user) await this.updateUser(user);
      return;
    }

    // If already initialized, just update user if needed
    if (this.isInitialized) {
      if (user) await this.updateUser(user);
      return;
    }

    // Start initialization
    this.initPromise = (async () => {
      try {
        const sessionRef = doc(db, 'sessions', this.sessionId!);
        const sessionSnap = await getDoc(sessionRef);

        if (!sessionSnap.exists()) {
          const device = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
          
          let location = { country: 'Unknown', city: 'Unknown' };
          try {
            // Using a free IP geolocation API
            const response = await fetch('https://ipapi.co/json/');
            if (response.ok) {
              const data = await response.json();
              location = {
                country: data.country_name || 'Unknown',
                city: data.city || 'Unknown'
              };
            }
          } catch (error) {
            console.error('Failed to detect location:', error);
          }

          const sessionData: AnalyticsSession = {
            sessionId: this.sessionId!,
            startTime: serverTimestamp(),
            lastActive: serverTimestamp(),
            currentPage: window.location.pathname,
            location,
            device,
            userAgent: navigator.userAgent,
            uid: user?.uid || undefined,
            username: user?.username || undefined
          };

          await setDoc(sessionRef, sessionData, { merge: true });
        } else {
          const updateData: any = {
            lastActive: serverTimestamp(),
            currentPage: window.location.pathname
          };
          if (user) {
            updateData.uid = user.uid;
            updateData.username = user.username;
          }
          await setDoc(sessionRef, updateData, { merge: true });
        }

        this.isInitialized = true;
        this.startHeartbeat();
      } catch (error) {
        console.error('Failed to initialize analytics session:', error);
      } finally {
        this.initPromise = null;
      }
    })();

    await this.initPromise;
  }

  async updateUser(user: { uid: string; username: string } | null) {
    if (!this.sessionId || !user) return;
    try {
      const sessionRef = doc(db, 'sessions', this.sessionId);
      await setDoc(sessionRef, {
        uid: user.uid,
        username: user.username,
        lastActive: serverTimestamp()
      }, { merge: true });
    } catch (error) {
      console.error('Failed to update user in session:', error);
    }
  }

  private startHeartbeat() {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.heartbeatInterval = setInterval(async () => {
      if (!this.sessionId) return;
      try {
        const sessionRef = doc(db, 'sessions', this.sessionId);
        await setDoc(sessionRef, {
          lastActive: serverTimestamp()
        }, { merge: true });
      } catch (error) {
        console.error('Heartbeat failed:', error);
      }
    }, HEARTBEAT_INTERVAL);
  }

  async trackPage(page: string) {
    if (!this.sessionId) return;

    // Ensure session is initialized before tracking page
    if (!this.isInitialized) {
      await this.initSession();
    }

    const now = Date.now();
    this.lastPage = page;
    this.lastPageStartTime = now;

    try {
      const sessionRef = doc(db, 'sessions', this.sessionId);
      await setDoc(sessionRef, {
        currentPage: page,
        lastActive: serverTimestamp()
      }, { merge: true });

      await addDoc(collection(db, 'page_views'), {
        sessionId: this.sessionId,
        page,
        timestamp: serverTimestamp()
      });
    } catch (error) {
      console.error('Failed to track page view:', error);
    }
  }

  stopHeartbeat() {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
  }
}

export const analyticsService = new AnalyticsService();
