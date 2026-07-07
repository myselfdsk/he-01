import { supabase, isSupabaseConfigured } from './client';

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified?: boolean;
  isAnonymous?: boolean;
  tenantId?: string | null;
  providerData?: any[];
}

export class GoogleAuthProvider {}

class FirebaseAuthCompat {
  private listeners: ((user: User | null) => void)[] = [];
  currentUser: User | null = null;

  constructor() {
    this.init();
  }

  private async init() {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        this.handleSupabaseUser(session?.user || null);

        supabase.auth.onAuthStateChange((_event, session) => {
          this.handleSupabaseUser(session?.user || null);
        });
      } catch (error) {
        console.warn("Failed to initialize Supabase auth session, falling back to local mock session:", error);
        this.fallbackToMockSession();
      }
    } else {
      this.fallbackToMockSession();
    }
  }

  private fallbackToMockSession() {
    const saved = localStorage.getItem('sb_mock_user');
    if (saved) {
      try {
        this.currentUser = JSON.parse(saved);
        this.notifyListeners();
      } catch (e) {
        console.error("Failed to parse saved mock user:", e);
      }
    }
  }

  private handleSupabaseUser(sbUser: any) {
    if (sbUser) {
      this.currentUser = {
        uid: sbUser.id,
        email: sbUser.email || null,
        displayName: sbUser.user_metadata?.full_name || sbUser.user_metadata?.name || 'Player',
        photoURL: sbUser.user_metadata?.avatar_url || sbUser.user_metadata?.picture || null,
        emailVerified: true,
        isAnonymous: false,
        tenantId: null,
        providerData: [],
      };
    } else {
      this.currentUser = null;
    }
    this.notifyListeners();
  }

  private notifyListeners() {
    this.listeners.forEach(cb => cb(this.currentUser));
  }

  onAuthStateChanged(callback: (user: User | null) => void) {
    this.listeners.push(callback);
    callback(this.currentUser);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  async signInWithOtp(email: string) {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
        },
      });
      if (error) throw error;
    } else {
      const mockOtp = Math.floor(100000 + Math.random() * 900000).toString();
      localStorage.setItem('sb_mock_otp', JSON.stringify({ email, otp: mockOtp }));
      console.warn(`[Mock OTP Mode] Supabase not configured (check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env). Mock OTP for ${email}: ${mockOtp}`);
    }
  }

  async verifyOtp(email: string, token: string) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email',
      });
      if (error) throw error;
      return data;
    } else {
      const stored = localStorage.getItem('sb_mock_otp');
      if (stored) {
        const { email: storedEmail, otp } = JSON.parse(stored);
        if (storedEmail === email && otp === token) {
          localStorage.removeItem('sb_mock_otp');
          const mockUser: User = {
            uid: 'mock-user-id-' + Math.random().toString(36).substring(2, 9),
            email,
            displayName: email.split('@')[0],
            photoURL: null,
            emailVerified: true,
            isAnonymous: false,
            tenantId: null,
            providerData: [],
          };
          this.currentUser = mockUser;
          localStorage.setItem('sb_mock_user', JSON.stringify(mockUser));
          this.notifyListeners();
          return { user: mockUser };
        }
      }
      const fbError = new Error('Invalid or expired OTP.');
      (fbError as any).code = 'auth/invalid-otp';
      throw fbError;
    }
  }

  async signOut() {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    } else {
      this.currentUser = null;
      localStorage.removeItem('sb_mock_user');
      this.notifyListeners();
    }
  }
}

const authInstance = new FirebaseAuthCompat();

export function getAuth(_app?: any) {
  return authInstance;
}

export const auth = authInstance;

export function onAuthStateChanged(authObj: any, callback: (user: User | null) => void) {
  return authObj.onAuthStateChanged(callback);
}

export function signOut(authObj: any) {
  return authObj.signOut();
}

export function signInWithOtp(authObj: any, email: string) {
  return authObj.signInWithOtp(email);
}

export function verifyOtp(authObj: any, email: string, token: string) {
  return authObj.verifyOtp(email, token);
}
