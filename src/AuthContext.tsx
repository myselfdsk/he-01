import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, onSnapshot, setDoc, collection, getDocs, query, where, getDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { UserProfile, Role, PermissionAction, Wallet } from './types';
import { handleFirestoreError, OperationType } from './utils/firestoreError';
import { logActivity } from './services/auditService';
import { getCurrentQuarter } from './utils/date';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  wallet: Wallet | null;
  loading: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  roles: Role[];
  hasPermission: (collectionName: string, action: PermissionAction) => boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  wallet: null,
  loading: true,
  isAdmin: false,
  isSuperAdmin: false,
  roles: [],
  hasPermission: () => false,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<Role[]>([]);

  // Fetch roles when user is authenticated
  useEffect(() => {
    if (!user) {
      setRoles([]);
      return;
    }

    // Only fetch if roles are empty to avoid redundant reads
    if (roles.length > 0) return;

    const fetchRoles = async () => {
      try {
        const rolesSnap = await getDocs(collection(db, 'roles'));
        const rolesData = rolesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Role));
        setRoles(rolesData);
      } catch (error) {
        console.error("Error fetching roles:", error);
      }
    };
    fetchRoles();
  }, [user, roles.length]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setWallet(null);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    setLoading(true);
    const userDocRef = doc(db, 'users', user.uid);
    const userPrivateDocRef = doc(db, 'users_private', user.uid);

    const unsubProfile = onSnapshot(userDocRef, async (docSnap) => {
      try {
        if (docSnap.exists()) {
          const data = docSnap.data() as UserProfile;
          const demoType = localStorage.getItem('demo_login_type');
          const isHardcodedSuperAdmin = user.email === 'dhirajsinghkarki@gmail.com' || demoType === 'super_admin';
          const isHardcodedAdmin = demoType === 'admin';
          
          // Ensure roles array exists for legacy users
          let needsUpdate = false;
          const updatedRoles = [...(data.roles || [])];
          
          if (!data.roles) {
            updatedRoles.push('player');
            needsUpdate = true;
          }
          
          // Auto-assign super_admin role to hardcoded email
          if (isHardcodedSuperAdmin && !updatedRoles.includes('super_admin')) {
            updatedRoles.push('super_admin');
            needsUpdate = true;
          }

          // Auto-assign admin role to admin demo
          if (isHardcodedAdmin && !updatedRoles.includes('admin')) {
            updatedRoles.push('admin');
            needsUpdate = true;
          }

          if (needsUpdate) {
            await updateDoc(userDocRef, { 
              roles: updatedRoles, 
              role: isHardcodedSuperAdmin ? 'super_admin' : (isHardcodedAdmin ? 'admin' : (data.role || 'user')) 
            });
          }
          
          // Get private data (email)
          let email = data.email || '';
          if (!email) {
            try {
              const privateDoc = await getDoc(userPrivateDocRef);
              if (privateDoc.exists()) {
                email = privateDoc.data().email || '';
              }
            } catch (error) {
              console.error('Error fetching private data:', error);
            }
          }

          setProfile({ ...data, email });
          
          // Ensure email is in users collection for admin visibility
          if (!data.email && email) {
            await updateDoc(userDocRef, { email });
          }

          // Initialize points if missing
          if (data.points === undefined) {
            await updateDoc(userDocRef, { 
              points: 0, 
              quarterlyPoints: { [getCurrentQuarter()]: 0 }
            });
          }

          // Initialize createdAt if missing for legacy users
          if (!data.createdAt) {
            await updateDoc(userDocRef, { 
              createdAt: new Date().toISOString() 
            });
          }
        } else {
          // Create new profile
          const demoType = localStorage.getItem('demo_login_type');
          const isHardcodedSuperAdmin = user.email === 'dhirajsinghkarki@gmail.com' || demoType === 'super_admin';
          const defaultRole = demoType === 'super_admin' ? 'super_admin' : (demoType === 'admin' ? 'admin' : 'user');
          const defaultRoles = demoType === 'super_admin' 
            ? ['super_admin', 'player'] 
            : (demoType === 'admin' ? ['admin', 'player'] : ['player']);
          const defaultUsername = demoType === 'super_admin'
            ? 'Super Admin (Demo)'
            : (demoType === 'admin' ? 'Admin (Demo)' : (user.displayName || `Player_${user.uid.slice(0, 5)}`));
          
          // Handle referral
          const urlParams = new URLSearchParams(window.location.search);
          const refId = urlParams.get('ref');
          let referredBy: string | null = null;

          if (refId && refId !== user.uid) {
            try {
              const referrerRef = doc(db, 'users', refId);
              const referrerDoc = await getDoc(referrerRef);
              
              if (referrerDoc.exists()) {
                referredBy = refId;
                const referrerData = referrerDoc.data() as UserProfile;
                const currentPoints = referrerData.points || 0;
                const currentQuarter = getCurrentQuarter();
                const quarterlyPoints = referrerData.quarterlyPoints || {};
                const currentQuarterPoints = quarterlyPoints[currentQuarter] || 0;

                // Award 2 points to referrer
                await updateDoc(referrerRef, {
                  points: currentPoints + 2,
                  [`quarterlyPoints.${currentQuarter}`]: currentQuarterPoints + 2
                });

                // Log referral activity
                await logActivity(
                  refId,
                  referrerData.username,
                  'referral_bonus',
                  `Earned 2 points for referring ${defaultUsername}`
                );
              }
            } catch (error) {
              console.error('Error processing referral:', error);
            }
          }

          const newProfile: UserProfile = {
            uid: user.uid,
            username: defaultUsername,
            avatar: user.photoURL || `https://api.dicebear.com/7.x/adventurer/svg?seed=${user.uid}`,
            email: user.email || (demoType ? `demo_${demoType}@example.com` : ''),
            role: defaultRole,
            roles: defaultRoles,
            totalMatches: 0,
            wins: 0,
            losses: 0,
            winRate: 0,
            rankingPoints: 0,
            points: 0,
            quarterlyPoints: { [getCurrentQuarter()]: 0 },
            followersCount: 0,
            followingCount: 0,
            achievements: [],
            referredBy,
            preferences: {
              timezone: 'IST',
              currency: 'INR',
              theme: 'dark'
            },
            createdAt: new Date().toISOString(),
          };

          const newPrivateProfile = {
            email: newProfile.email,
            uid: user.uid
          };
          
          await setDoc(userDocRef, newProfile);
          await setDoc(userPrivateDocRef, newPrivateProfile);
          setProfile(newProfile);
        }
      } catch (error) {
        console.error("Profile processing error:", error);
        // Don't throw inside onSnapshot to avoid crashing the listener
      } finally {
        setLoading(false);
      }
    }, (error) => {
      console.error("Profile snapshot error:", error);
      setLoading(false);
    });

    const unsubWallet = onSnapshot(doc(db, 'wallets', user.uid), async (docSnap) => {
      if (docSnap.exists()) {
        setWallet(docSnap.data() as Wallet);
      } else {
        const newWallet: Wallet = {
          uid: user.uid,
          balance: 0,
          lastUpdated: new Date().toISOString()
        };
        try {
          await setDoc(doc(db, 'wallets', user.uid), newWallet);
          setWallet(newWallet);
        } catch (error) {
          console.error('Error creating wallet:', error);
        }
      }
    }, (error) => {
      console.error('Wallet snapshot error:', error);
    });

    return () => {
      unsubProfile();
      unsubWallet();
    };
  }, [user]);

  const hasPermission = (collectionName: string, action: PermissionAction): boolean => {
    if (!profile || !profile.roles) return false;
    
    // Superadmin override (hardcoded email or super_admin role)
    if (profile.role === 'super_admin' || user?.email === 'dhirajsinghkarki@gmail.com') return true;

    // Check all assigned roles
    return profile.roles.some(roleId => {
      const role = roles.find(r => r.id === roleId);
      if (!role) return false;
      
      const permissions = role.permissions[collectionName];
      return permissions?.includes(action);
    });
  };

  const value = {
    user,
    profile,
    wallet,
    loading,
    isAdmin: profile?.role === 'admin' || profile?.role === 'super_admin' || profile?.roles?.includes('admin') || profile?.roles?.includes('super_admin') || user?.email === 'dhirajsinghkarki@gmail.com' || hasPermission('admin', 'read'),
    isSuperAdmin: profile?.role === 'super_admin' || profile?.roles?.includes('super_admin') || user?.email === 'dhirajsinghkarki@gmail.com',
    roles,
    hasPermission,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
