import React, { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { doc, onSnapshot, collection, query, where, orderBy, deleteDoc, getDocs, getDoc, updateDoc, addDoc, setDoc, runTransaction, serverTimestamp, writeBatch, or, documentId } from 'firebase/firestore';
import { db } from '../firebase';
import { UserProfile, Match, GameAccount, Game, Tournament, Team, Role } from '../types';
import { Trophy, Users, Star, Target, TrendingUp, Award, MapPin, Globe, Calendar, Gamepad2, Trash2, UserPlus, UserMinus, ChevronDown, ChevronUp, ExternalLink, Shield, LayoutGrid, MoreVertical, X, Check, Lock, Wallet as WalletIcon, RotateCcw, Edit2, User } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { safeFormat, getCurrentQuarter } from '../utils/date';
import { useAuth } from '../AuthContext';
import { useCurrency } from '../utils/currency';
import toast from 'react-hot-toast';
import { followUser, unfollowUser, isFollowing } from '../services/followService';
import FollowListModal from '../components/FollowListModal';

const Profile: React.FC = () => {
  const { uid } = useParams<{ uid: string }>();
  const navigate = useNavigate();
  const { user: currentUser, isSuperAdmin, hasPermission } = useAuth();
  const { currencySymbol } = useCurrency();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [tournaments, setTournaments] = useState<Record<string, Tournament>>({});
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);
  const [gameAccounts, setGameAccounts] = useState<GameAccount[]>([]);
  const [userTeam, setUserTeam] = useState<Team | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFollowingUser, setIsFollowingUser] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followModal, setFollowModal] = useState<{ isOpen: boolean; mode: 'followers' | 'following' }>({
    isOpen: false,
    mode: 'followers'
  });

  const [isManageMenuOpen, setIsManageMenuOpen] = useState(false);
  const [isManageUserModalOpen, setIsManageUserModalOpen] = useState(false);
  const [manageUserTab, setManageUserTab] = useState<'roles' | 'balance' | 'stats' | 'profile'>('roles');
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [editUserForm, setEditUserForm] = useState<Partial<UserProfile>>({});
  const [balanceAmount, setBalanceAmount] = useState<number>(0);
  const [balanceAction, setBalanceAction] = useState<'add' | 'deduct'>('add');
  const [balanceNote, setBalanceNote] = useState('');
  const [isUpdatingBalance, setIsUpdatingBalance] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetOptions, setResetOptions] = useState({
    wallet: true,
    stats: true,
    transactions: true,
    history: true,
    gameAccounts: true,
    notifications: true,
    follows: true,
    achievements: true
  });
  const [isDeleteUserModalOpen, setIsDeleteUserModalOpen] = useState(false);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  useEffect(() => {
    if (!uid) return;

    const unsubProfile = onSnapshot(doc(db, 'users', uid), (docSnap) => {
      if (docSnap.exists()) {
        setProfile(docSnap.data() as UserProfile);
      }
      setLoading(false);
    }, (error) => {
      console.error("Profile subscription error:", error);
      setLoading(false);
    });

    if (currentUser && uid !== currentUser.uid) {
      isFollowing(currentUser.uid, uid).then(setIsFollowingUser);
    }

    const qMatches = query(
      collection(db, 'matches'),
      or(
        where('player1Uid', '==', uid),
        where('player2Uid', '==', uid),
        where('participants', 'array-contains', uid)
      ),
      orderBy('createdAt', 'desc')
    );
    const unsubMatches = onSnapshot(qMatches, (snapshot) => {
      setMatches(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Match)));
    }, (error) => {
      console.error("Matches subscription error:", error);
    });

    const qAccounts = query(
      collection(db, 'game_accounts'),
      where('uid', '==', uid)
    );
    const unsubAccounts = onSnapshot(qAccounts, (snapshot) => {
      setGameAccounts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as GameAccount)));
    }, (error) => {
      console.error("Accounts subscription error:", error);
    });

    const unsubGames = onSnapshot(collection(db, 'games'), (snapshot) => {
      setGames(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Game)));
    }, (error) => {
      console.error("Games subscription error:", error);
    });

    const qTeams = query(
      collection(db, 'teams'),
      where('members', 'array-contains', uid)
    );
    const unsubTeams = onSnapshot(qTeams, (snapshot) => {
      if (!snapshot.empty) {
        setUserTeam({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Team);
      } else {
        setUserTeam(null);
      }
    }, (error) => {
      console.error("Teams subscription error:", error);
    });

    const unsubRoles = onSnapshot(collection(db, 'roles'), (snapshot) => {
      setRoles(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Role)));
    }, (error) => {
      console.error("Roles subscription error:", error);
    });

    return () => {
      unsubProfile();
      unsubMatches();
      unsubAccounts();
      unsubGames();
      unsubTeams();
      unsubRoles();
    };
  }, [uid, currentUser]);

  useEffect(() => {
    const fetchTournaments = async () => {
      const uniqueIds = Array.from(new Set(matches.map(m => m.tournamentId)));
      const newIds = uniqueIds.filter(id => !tournaments[id]);
      
      if (newIds.length === 0) return;

      const tournamentData: Record<string, Tournament> = { ...tournaments };
      
      // Fetch in batches of 30 (Firestore 'in' limit)
      const batches = [];
      for (let i = 0; i < newIds.length; i += 30) {
        batches.push(newIds.slice(i, i + 30));
      }

      for (const batch of batches) {
        try {
          const q = query(
            collection(db, 'tournaments'),
            where(documentId(), 'in', batch)
          );
          const snap = await getDocs(q);
          snap.forEach(doc => {
            tournamentData[doc.id] = { id: doc.id, ...doc.data() } as Tournament;
          });
        } catch (error) {
          console.error(`Error fetching tournament batch:`, error);
        }
      }
      setTournaments(tournamentData);
    };

    if (matches.length > 0) {
      fetchTournaments();
    }
  }, [matches]);

  const handleDeleteAccount = async (accountId: string) => {
    try {
      await deleteDoc(doc(db, 'game_accounts', accountId));
      toast.success('Game account removed successfully');
    } catch (error) {
      console.error('Error deleting game account:', error);
      toast.error('Failed to remove game account');
    }
  };

  const handleFollowToggle = async () => {
    if (!currentUser) {
      toast.error('Please login to follow players');
      return;
    }
    if (!uid || uid === currentUser.uid) return;

    setFollowLoading(true);
    try {
      if (isFollowingUser) {
        await unfollowUser(currentUser.uid, uid);
        setIsFollowingUser(false);
        toast.success(`Unfollowed ${profile?.username}`);
      } else {
        await followUser(currentUser.uid, uid);
        setIsFollowingUser(true);
        toast.success(`Following ${profile?.username}`);
      }
    } catch (error) {
      console.error('Error toggling follow:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      toast.error(`Failed to update follow status: ${errorMessage}`);
    } finally {
      setFollowLoading(false);
    }
  };

  const handleToggleRole = (roleId: string) => {
    setUserRoles(prev =>
      prev.includes(roleId) ? prev.filter(id => id !== roleId) : [...prev, roleId]
    );
  };

  const handleSaveRoles = async () => {
    if (!profile) return;
    const loadingToast = toast.loading('Updating user roles...');
    try {
      const aggregatePermissions: { [key: string]: string[] } = {};
      userRoles.forEach(roleId => {
        const role = roles.find(r => r.id === roleId);
        if (role) {
          Object.entries(role.permissions).forEach(([col, acts]) => {
            if (!aggregatePermissions[col]) aggregatePermissions[col] = [];
            (acts as string[]).forEach(act => {
              if (!aggregatePermissions[col].includes(act)) aggregatePermissions[col].push(act);
            });
          });
        }
      });
      await updateDoc(doc(db, 'users', profile.uid), { roles: userRoles, permissions: aggregatePermissions });
      toast.success('User roles and permissions updated!', { id: loadingToast });
      setIsManageUserModalOpen(false);
    } catch (error) {
      console.error("Update roles error:", error);
      toast.error('Failed to update roles', { id: loadingToast });
    }
  };

  const handleUpdateBalance = async () => {
    if (!profile || balanceAmount <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }
    setIsUpdatingBalance(true);
    const loadingToast = toast.loading('Updating balance...');
    try {
      await runTransaction(db, async (transaction) => {
        const walletRef = doc(db, 'wallets', profile.uid);
        const walletSnap = await transaction.get(walletRef);
        let currentBalance = 0;
        if (walletSnap.exists()) currentBalance = walletSnap.data().balance || 0;
        const adjustment = balanceAction === 'add' ? balanceAmount : -balanceAmount;
        const newBalance = currentBalance + adjustment;
        if (newBalance < 0) throw new Error('Insufficient balance for deduction');
        if (walletSnap.exists()) {
          transaction.update(walletRef, { balance: newBalance, lastUpdated: serverTimestamp() });
        } else {
          transaction.set(walletRef, { uid: profile.uid, balance: newBalance, lastUpdated: serverTimestamp() });
        }
        const auditLogRef = doc(collection(db, 'audit_logs'));
        transaction.set(auditLogRef, {
          userId: profile.uid, username: profile.username,
          type: balanceAction === 'add' ? 'balance_added' : 'balance_deducted',
          details: `Manual balance ${balanceAction === 'add' ? 'addition' : 'deduction'} by admin: ${balanceNote || 'No note provided'}`,
          amount: balanceAmount, timestamp: serverTimestamp(), adminUid: currentUser?.uid
        });
        const notifRef = doc(collection(db, 'notifications'));
        transaction.set(notifRef, {
          uid: profile.uid,
          title: balanceAction === 'add' ? '💰 Balance Added' : '💸 Balance Deducted',
          message: balanceAction === 'add'
            ? `Admin has added ${currencySymbol}${balanceAmount.toLocaleString()} to your wallet. ${balanceNote ? `Note: ${balanceNote}` : ''}`
            : `Admin has deducted ${currencySymbol}${balanceAmount.toLocaleString()} from your wallet. ${balanceNote ? `Reason: ${balanceNote}` : ''}`,
          type: balanceAction === 'add' ? 'payment_success' : 'general',
          status: 'unread', data: { amount: balanceAmount, action: balanceAction }, createdAt: serverTimestamp()
        });
      });
      toast.success(`Balance ${balanceAction === 'add' ? 'added' : 'deducted'} successfully`, { id: loadingToast });
      setIsManageUserModalOpen(false);
      setBalanceAmount(0);
      setBalanceNote('');
    } catch (error: any) {
      console.error('Error updating balance:', error);
      toast.error(error.message || 'Failed to update balance', { id: loadingToast });
    } finally {
      setIsUpdatingBalance(false);
    }
  };

  const handleUpdateUser = async () => {
    if (!profile) return;
    const loadingToast = toast.loading('Updating user profile...');
    try {
      const cleanData = Object.fromEntries(
        Object.entries(editUserForm).filter(([_, v]) => v !== undefined)
      );
      const updateData: any = { ...cleanData, lastUpdated: serverTimestamp() };
      delete updateData.uid;
      delete updateData.role;
      delete updateData.roles;
      delete updateData.createdAt;
      await updateDoc(doc(db, 'users', profile.uid), updateData);
      if (editUserForm.email && editUserForm.email !== profile.email) {
        await setDoc(doc(db, 'users_private', profile.uid), { email: editUserForm.email }, { merge: true });
      }
      toast.success('User profile updated successfully!', { id: loadingToast });
      setIsManageUserModalOpen(false);
    } catch (error) {
      console.error('Error updating user profile:', error);
      toast.error('Failed to update user profile', { id: loadingToast });
    }
  };

  const handleResetUserStats = async () => {
    if (!profile) return;
    const selectedCount = Object.values(resetOptions).filter(Boolean).length;
    if (selectedCount === 0) {
      toast.error('Please select at least one item to reset');
      return;
    }
    setIsResetting(true);
    const loadingToast = toast.loading(`Resetting selected data for ${profile.username}...`);
    try {
      const userRef = doc(db, 'users', profile.uid);
      const updates: any = { lastUpdated: serverTimestamp() };
      if (resetOptions.stats) {
        updates.totalMatches = 0; updates.wins = 0; updates.losses = 0;
        updates.winRate = 0; updates.rankingPoints = 0; updates.points = 0;
        updates.quarterlyPoints = {};
      }
      if (resetOptions.follows) { updates.followersCount = 0; updates.followingCount = 0; }
      if (resetOptions.achievements) { updates.achievements = []; }
      if (resetOptions.stats || resetOptions.follows || resetOptions.achievements) {
        await updateDoc(userRef, updates);
      }
      if (resetOptions.wallet) {
        await setDoc(doc(db, 'wallets', profile.uid), { uid: profile.uid, balance: 0, lastUpdated: serverTimestamp() }, { merge: true });
      }
      if (resetOptions.transactions) {
        const [prSnap, wrSnap] = await Promise.all([
          getDocs(query(collection(db, 'payment_requests'), where('uid', '==', profile.uid))),
          getDocs(query(collection(db, 'withdrawal_requests'), where('uid', '==', profile.uid)))
        ]);
        await Promise.all([...prSnap.docs.map(d => deleteDoc(d.ref)), ...wrSnap.docs.map(d => deleteDoc(d.ref))]);
      }
      if (resetOptions.history) {
        const [m1, m2, m3] = await Promise.all([
          getDocs(query(collection(db, 'matches'), where('player1Uid', '==', profile.uid))),
          getDocs(query(collection(db, 'matches'), where('player2Uid', '==', profile.uid))),
          getDocs(query(collection(db, 'matches'), where('participants', 'array-contains', profile.uid)))
        ]);
        await Promise.all([...m1.docs, ...m2.docs, ...m3.docs].map(d => deleteDoc(d.ref)));
        const tSnap = await getDocs(query(collection(db, 'tournaments'), where('participants', 'array-contains', profile.uid)));
        await Promise.all(tSnap.docs.map(d => {
          const participants = d.data().participants || [];
          return updateDoc(d.ref, { participants: participants.filter((id: string) => id !== profile.uid) });
        }));
      }
      if (resetOptions.gameAccounts) {
        const gaSnap = await getDocs(query(collection(db, 'game_accounts'), where('uid', '==', profile.uid)));
        await Promise.all(gaSnap.docs.map(d => deleteDoc(d.ref)));
      }
      if (resetOptions.notifications) {
        const nSnap = await getDocs(query(collection(db, 'notifications'), where('uid', '==', profile.uid)));
        await Promise.all(nSnap.docs.map(d => deleteDoc(d.ref)));
      }
      if (resetOptions.follows) {
        const [f1, f2] = await Promise.all([
          getDocs(query(collection(db, 'follows'), where('followerUid', '==', profile.uid))),
          getDocs(query(collection(db, 'follows'), where('followingUid', '==', profile.uid)))
        ]);
        await Promise.all([...f1.docs, ...f2.docs].map(d => deleteDoc(d.ref)));
      }
      const resetDetails = Object.entries(resetOptions).filter(([_, v]) => v).map(([k]) => k).join(', ');
      await addDoc(collection(db, 'audit_logs'), {
        userId: profile.uid, username: profile.username,
        type: 'user_stats_reset',
        details: `Selective stats reset (${resetDetails}) by admin: ${profile?.username || currentUser?.displayName || 'Admin'}`,
        timestamp: serverTimestamp(), adminUid: currentUser?.uid
      });
      toast.success(`${profile.username}'s selected data has been reset successfully!`, { id: loadingToast });
      setIsManageUserModalOpen(false);
    } catch (error: any) {
      console.error('Error resetting user stats:', error);
      toast.error(error.message || 'Failed to reset user stats', { id: loadingToast });
    } finally {
      setIsResetting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!profile) return;
    setIsDeletingUser(true);
    const loadingToast = toast.loading(`Permanently deleting user ${profile.username}...`);
    try {
      const uid = profile.uid;
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid));
      batch.delete(doc(db, 'wallets', uid));
      const [prSnap, wrSnap, gaSnap, nSnap] = await Promise.all([
        getDocs(query(collection(db, 'payment_requests'), where('uid', '==', uid))),
        getDocs(query(collection(db, 'withdrawal_requests'), where('uid', '==', uid))),
        getDocs(query(collection(db, 'game_accounts'), where('uid', '==', uid))),
        getDocs(query(collection(db, 'notifications'), where('uid', '==', uid)))
      ]);
      prSnap.docs.forEach(d => batch.delete(d.ref));
      wrSnap.docs.forEach(d => batch.delete(d.ref));
      gaSnap.docs.forEach(d => batch.delete(d.ref));
      nSnap.docs.forEach(d => batch.delete(d.ref));
      const [f1, f2] = await Promise.all([
        getDocs(query(collection(db, 'follows'), where('followerUid', '==', uid))),
        getDocs(query(collection(db, 'follows'), where('followingUid', '==', uid)))
      ]);
      f1.docs.forEach(d => batch.delete(d.ref));
      f2.docs.forEach(d => batch.delete(d.ref));
      const [m1, m2, m3] = await Promise.all([
        getDocs(query(collection(db, 'matches'), where('player1Uid', '==', uid))),
        getDocs(query(collection(db, 'matches'), where('player2Uid', '==', uid))),
        getDocs(query(collection(db, 'matches'), where('participants', 'array-contains', uid)))
      ]);
      [...m1.docs, ...m2.docs, ...m3.docs].forEach(d => batch.delete(d.ref));
      const tSnap = await getDocs(query(collection(db, 'tournaments'), where('participants', 'array-contains', uid)));
      tSnap.docs.forEach(d => {
        const participants = d.data().participants || [];
        batch.update(d.ref, { participants: participants.filter((id: string) => id !== uid) });
      });
      await batch.commit();
      await deleteDoc(doc(db, 'users_private', uid));
      await addDoc(collection(db, 'audit_logs'), {
        userId: uid, username: profile.username,
        type: 'user_deleted',
        details: `User permanently deleted by admin: ${profile?.username || currentUser?.displayName || 'Admin'}`,
        timestamp: serverTimestamp(), adminUid: currentUser?.uid
      });
      toast.success(`User ${profile.username} has been permanently deleted`, { id: loadingToast });
      setIsDeleteUserModalOpen(false);
      setIsManageUserModalOpen(false);
    } catch (error) {
      console.error('Error deleting user:', error);
      toast.error('Failed to delete user', { id: loadingToast });
    } finally {
      setIsDeletingUser(false);
    }
  };

  if (loading) return <div className="py-20 text-center text-white/40">Loading profile...</div>;
  if (!profile) return <div className="py-20 text-center text-white/40">Profile not found.</div>;

  const ffMaxAccount = gameAccounts.find(acc => {
    const game = games.find(g => g.id === acc.gameId);
    return game?.name.toLowerCase().includes('free fire');
  });

  const ffGame = ffMaxAccount ? games.find(g => g.id === ffMaxAccount.gameId) : null;

  const stats = [
    { label: 'Total Matches', value: profile.totalMatches, icon: Target },
    { label: 'Wins', value: profile.wins, icon: Trophy, color: 'text-emerald-500' },
    { label: 'Losses', value: profile.losses, icon: Star, color: 'text-red-400' },
    { label: 'Win Rate', value: `${(profile.winRate * 100).toFixed(1)}%`, icon: TrendingUp },
  ];

  return (
    <div className="space-y-12">
      {/* Profile Header */}
      <section className="relative p-8 md:p-12 bg-white/5 rounded-[40px] border border-white/5 overflow-hidden">
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 bg-emerald-500/10 blur-[100px] rounded-full" />
        {(isSuperAdmin || hasPermission('users', 'update')) && (
          <div className="absolute top-6 right-6 z-20">
            <button
              onClick={() => setIsManageMenuOpen(!isManageMenuOpen)}
              className="p-3 bg-white/5 hover:bg-white/10 rounded-2xl border border-white/10 transition-all"
            >
              <MoreVertical className="w-5 h-5 text-white/60" />
            </button>
            {isManageMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setIsManageMenuOpen(false)} />
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, y: -10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  className="absolute right-0 top-14 z-40 w-52 bg-[#1a1a1a] border border-white/10 rounded-2xl overflow-hidden shadow-2xl"
                >
                  <button
                    onClick={() => {
                      setIsManageMenuOpen(false);
                      setManageUserTab('roles');
                      setUserRoles(profile?.roles || []);
                      setEditUserForm({
                        username: profile?.username || '',
                        fullName: profile?.fullName || '',
                        email: profile?.email || '',
                        phone: profile?.phone || '',
                        dob: profile?.dob || '',
                        gender: profile?.gender || '',
                        country: profile?.country || '',
                        bio: profile?.bio || ''
                      });
                      setBalanceAmount(0);
                      setBalanceAction('add');
                      setBalanceNote('');
                      setResetOptions({
                        wallet: true, stats: true, transactions: true,
                        history: true, gameAccounts: true, notifications: true,
                        follows: true, achievements: true
                      });
                      setIsManageUserModalOpen(true);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-blue-500/10 text-blue-400/60 hover:text-blue-400 transition-colors"
                  >
                    <User className="w-4 h-4" /> Manage User
                  </button>
                </motion.div>
              </>
            )}
          </div>
        )}
        <div className="relative z-10 flex flex-col md:flex-row gap-12 items-center md:items-start">
          <div className="relative">
            <img
              src={profile.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile.uid}`}
              alt={profile.username}
              className="w-40 h-40 rounded-[32px] border-4 border-white/10 object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute -bottom-4 -right-4 w-12 h-12 bg-emerald-500 rounded-2xl flex items-center justify-center border-4 border-[#0a0a0a]">
              <Shield className="w-6 h-6 text-black" />
            </div>
          </div>

          <div className="flex-1 space-y-6 text-center md:text-left">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
                <h1 className="text-5xl font-black tracking-tighter">{profile.fullName || profile.username}</h1>
                {profile.fullName && <p className="text-white/40 text-lg font-medium -mt-1">@{profile.username}</p>}
                <div className="flex flex-wrap gap-2">
                  {profile.roles && profile.roles.length > 0 ? (
                    (() => {
                      const userRoles = profile.roles
                        .map(roleId => roles.find(r => r.id === roleId))
                        .filter((r): r is Role => !!r)
                        .sort((a, b) => (b.priority || 0) - (a.priority || 0));
                      
                      const visibleRoles = userRoles.slice(0, 3);
                      const remainingCount = userRoles.length - 3;

                      return (
                        <>
                          {visibleRoles.map((role) => (
                            <div 
                              key={role.id}
                              className="flex items-center gap-1.5 px-3 py-1 bg-white/10 border border-white/10 rounded-full group cursor-default hover:bg-white/20 transition-all"
                              title={role.description}
                            >
                              {role.badgeUrl ? (
                                <img src={role.badgeUrl} alt={role.name} className="w-4 h-4 object-contain" referrerPolicy="no-referrer" />
                              ) : (
                                <Shield className="w-3 h-3 text-emerald-500" />
                              )}
                              <span className="text-[10px] font-black uppercase tracking-widest text-white/80">{role.name}</span>
                            </div>
                          ))}
                          {remainingCount > 0 && (
                            <div className="px-3 py-1 bg-white/5 border border-white/10 rounded-full cursor-default">
                              <span className="text-[10px] font-black uppercase tracking-widest text-white/40">+{remainingCount} more</span>
                            </div>
                          )}
                        </>
                      );
                    })()
                  ) : (
                    <span className="px-3 py-1 bg-white/10 text-white/40 text-[10px] font-black rounded-full uppercase tracking-widest">
                      {profile.role}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-6 text-white/40 text-sm font-medium">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4" />
                  {profile.country || 'Global'}
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  Joined {safeFormat(profile.createdAt, 'MMM yyyy')}
                </div>
                <button 
                  onClick={() => setFollowModal({ isOpen: true, mode: 'followers' })}
                  className="flex items-center gap-2 hover:text-emerald-400 transition-colors"
                >
                  <span className="text-white font-black">{profile.followersCount || 0}</span>
                  Followers
                </button>
                <button 
                  onClick={() => setFollowModal({ isOpen: true, mode: 'following' })}
                  className="flex items-center gap-2 hover:text-emerald-400 transition-colors"
                >
                  <span className="text-white font-black">{profile.followingCount || 0}</span>
                  Following
                </button>
              </div>
            </div>
            <p className="text-lg text-white/60 max-w-2xl leading-relaxed">
              {profile.bio || "This player hasn't added a bio yet. They're too busy winning tournaments!"}
            </p>
            <div className="flex flex-wrap justify-center md:justify-start gap-4">
              {currentUser && currentUser.uid !== profile.uid && (
                <button 
                  onClick={handleFollowToggle}
                  disabled={followLoading}
                  className={`px-8 py-3 font-black rounded-xl transition-all flex items-center gap-2 ${
                    isFollowingUser 
                      ? 'bg-white/10 text-white border border-white/10 hover:bg-red-500/10 hover:text-red-500 hover:border-red-500/30' 
                      : 'bg-emerald-500 text-black hover:bg-emerald-400'
                  }`}
                >
                  {followLoading ? (
                    <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : isFollowingUser ? (
                    <>
                      <UserMinus className="w-5 h-5" />
                      Unfollow
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-5 h-5" />
                      Follow Player
                    </>
                  )}
                </button>
              )}
              <button 
                onClick={() => navigate(`/messages?uid=${profile.uid}`)}
                className="px-8 py-3 bg-white/5 text-white font-black rounded-xl border border-white/10 hover:bg-white/10 transition-all"
              >
                Message
              </button>
            </div>
          </div>
        </div>
      </section>

      <FollowListModal
        isOpen={followModal.isOpen}
        onClose={() => setFollowModal({ ...followModal, isOpen: false })}
        id={profile.uid}
        type="user"
        mode={followModal.mode}
        title={followModal.mode === 'followers' ? 'Followers' : 'Following'}
      />

      {/* Stats Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
            className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-4"
          >
            <div className="w-10 h-10 bg-white/5 rounded-xl flex items-center justify-center">
              <stat.icon className={`w-5 h-5 ${stat.color || 'text-white/40'}`} />
            </div>
            <div>
              <p className="text-3xl font-black tracking-tighter">{stat.value}</p>
              <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">{stat.label}</p>
            </div>
          </motion.div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Match History */}
        <div className="lg:col-span-2 space-y-8">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-black tracking-tighter uppercase">Match History</h2>
            <button className="text-xs font-bold text-white/40 hover:text-white uppercase tracking-widest">View All</button>
          </div>
          
          {matches.length > 0 ? (
            <div className="space-y-4">
              {matches.map((match) => {
                const tournament = tournaments[match.tournamentId];
                const isSolo = tournament?.mode === 'Solo';
                const userResult = isSolo 
                  ? match.results?.find(r => r.uid === uid)
                  : match.results?.find(r => r.teamId === userTeam?.id || r.uid === userTeam?.id);
                
                const isExpanded = expandedMatchId === match.id;
                const isWinner = isSolo 
                  ? match.winnerUid === uid 
                  : (match.winnerTeamId === userTeam?.id || match.winnerUid === userTeam?.id);
                
                // Calculate winning amount
                let winningAmount = 0;
                if (tournament && userResult) {
                  // 1. Position-based prize
                  if (tournament.prizeType === 'Winner Takes All') {
                    if (userResult.position === 1) winningAmount = tournament.prizePool;
                  } else if (tournament.prizeType === 'Top-N Preset') {
                    const pool = tournament.prizePool;
                    if (tournament.prizePreset === 'Top 2') {
                      if (userResult.position === 1) winningAmount = pool * 0.7;
                      else if (userResult.position === 2) winningAmount = pool * 0.3;
                    } else if (tournament.prizePreset === 'Top 3') {
                      if (userResult.position === 1) winningAmount = pool * 0.5;
                      else if (userResult.position === 2) winningAmount = pool * 0.3;
                      else if (userResult.position === 3) winningAmount = pool * 0.2;
                    } else if (tournament.prizePreset === 'Top 5') {
                      if (userResult.position === 1) winningAmount = pool * 0.4;
                      else if (userResult.position === 2) winningAmount = pool * 0.25;
                      else if (userResult.position === 3) winningAmount = pool * 0.15;
                      else if (userResult.position === 4) winningAmount = pool * 0.1;
                      else if (userResult.position === 5) winningAmount = pool * 0.1;
                    }
                  } else if (tournament.prizeType === 'Custom' && tournament.customPrizes) {
                    const customPrize = tournament.customPrizes[userResult.position - 1];
                    if (customPrize) winningAmount = customPrize.amount;
                  }

                  // 2. Performance-based prize (kills)
                  if (tournament.perKillAmount) {
                    winningAmount += (userResult.kills || 0) * tournament.perKillAmount;
                  }

                  // 3. For teams, split the prize among members
                  if (!isSolo && winningAmount > 0) {
                    const teamPart = tournament.teamParticipants?.find(tp => tp.teamId === (userResult.teamId || userResult.uid));
                    if (teamPart && teamPart.members.length > 0) {
                      winningAmount = winningAmount / teamPart.members.length;
                    }
                  }
                }

                const getResultLabel = () => {
                  if (isWinner) return 'Winner';
                  
                  if (tournament?.type === 'Knockout') {
                    const maxEntries = tournament.maxParticipants || 8;
                    const bracketSize = Math.pow(2, Math.ceil(Math.log2(maxEntries)));
                    const participantsInRound = bracketSize / Math.pow(2, (match.round || 1) - 1);
                    
                    if (participantsInRound === 2) return 'Finalist';
                    if (participantsInRound === 4) return 'Semi-Finalist';
                    if (participantsInRound === 8) return 'Quarter-Finalist';
                  }

                  if (userResult?.position === 2) return 'Runner UP';
                  if (userResult?.position === 3) return '2nd Runner Up';

                  if (userResult?.position) {
                    const pos = userResult.position;
                    const suffix = (pos % 10 === 1 && pos % 100 !== 11) ? 'st' :
                                   (pos % 10 === 2 && pos % 100 !== 12) ? 'nd' :
                                   (pos % 10 === 3 && pos % 100 !== 13) ? 'rd' : 'th';
                    return `${pos}${suffix} Position`;
                  }
                  
                  return 'Defeat';
                };

                return (
                  <div 
                    key={match.id} 
                    className={`bg-white/5 rounded-2xl border transition-all overflow-hidden ${
                      isExpanded ? 'border-emerald-500/50 ring-1 ring-emerald-500/20' : 'border-white/5 hover:border-emerald-500/30'
                    }`}
                  >
                    <div 
                      onClick={() => setExpandedMatchId(isExpanded ? null : match.id)}
                      className="p-6 flex items-center justify-between cursor-pointer"
                    >
                      <div className="flex items-center gap-6">
                        <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                          isWinner ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-400/10 text-red-400'
                        }`}>
                          {isWinner ? <Trophy className="w-6 h-6" /> : <Star className="w-6 h-6" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <Link 
                              to={`/tournament/${match.tournamentId}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-bold hover:text-emerald-500 transition-colors flex items-center gap-1"
                            >
                              {tournament?.name || 'Loading Tournament...'}
                              <ExternalLink className="w-3 h-3 opacity-40" />
                            </Link>
                          </div>
                          <p className="text-xs text-white/40">{safeFormat(match.createdAt, 'MMM dd, yyyy')}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-8">
                        <div className="text-right hidden md:block">
                          <p className={`font-black uppercase tracking-tight ${
                            isWinner ? 'text-emerald-500' : 'text-white/60'
                          }`}>
                            {getResultLabel()}
                          </p>
                          <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Status: {match.status}</p>
                        </div>
                        {isExpanded ? <ChevronUp className="w-5 h-5 text-white/20" /> : <ChevronDown className="w-5 h-5 text-white/20" />}
                      </div>
                    </div>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="border-t border-white/5 bg-black/20"
                        >
                          <div className="p-6 grid grid-cols-2 md:grid-cols-4 gap-6">
                            <div className="space-y-1">
                              <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Kills</p>
                              <p className="text-xl font-black text-white">{userResult?.kills || 0}</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Position</p>
                              <p className="text-xl font-black text-white">
                                {userResult?.position ? (
                                  userResult.position === 1 ? '1st' :
                                  userResult.position === 2 ? '2nd' :
                                  userResult.position === 3 ? '3rd' :
                                  `${userResult.position}th`
                                ) : 'N/A'}
                              </p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Points</p>
                              <p className="text-xl font-black text-white">{userResult?.points || 0}</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Winning Amount</p>
                              <p className="text-xl font-black text-emerald-500">
                                {winningAmount > 0 ? `${currencySymbol}${winningAmount.toLocaleString()}` : '—'}
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl">
              <Gamepad2 className="w-12 h-12 text-white/10 mx-auto mb-4" />
              <p className="text-white/40 font-medium">No matches played yet.</p>
            </div>
          )}
        </div>

        {/* Game Accounts & Achievements */}
        <div className="space-y-8">
          {/* Game Accounts */}
          {ffMaxAccount && (
            <div className="space-y-4">
              <h2 className="text-2xl font-black tracking-tighter uppercase">Game Accounts</h2>
              <div className="p-6 bg-white/5 rounded-3xl border border-white/5 relative group">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden border border-white/10 shrink-0">
                    <img 
                      src={ffGame?.image || 'https://picsum.photos/seed/freefire/200/200'} 
                      alt="Free Fire Max" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-lg font-black uppercase tracking-tight truncate">{ffMaxAccount.nickname}</p>
                    </div>
                    <p className="text-xs text-white/40 font-bold uppercase tracking-widest mt-1">UID: {ffMaxAccount.gameUid}</p>
                    {ffMaxAccount.region && (
                      <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest mt-0.5">Region: {ffMaxAccount.region}</p>
                    )}
                  </div>
                  {isSuperAdmin && (
                    <button 
                      onClick={() => handleDeleteAccount(ffMaxAccount.id)}
                      className="p-3 bg-red-500/10 text-red-500 rounded-xl opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500 hover:text-white"
                      title="Remove Game Account"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Team Details */}
          {userTeam && (
            <div className="space-y-4">
              <h2 className="text-2xl font-black tracking-tighter uppercase">Team Details</h2>
              <Link to={`/teams/${userTeam.id}/${encodeURIComponent(userTeam.name.toLowerCase().replace(/\s+/g, '-'))}/overview`} className="block p-6 bg-white/5 rounded-3xl border border-white/5 hover:border-emerald-500/30 transition-all group">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden border border-white/10 shrink-0">
                    <img 
                      src={userTeam.avatar || `https://api.dicebear.com/7.x/identicon/svg?seed=${userTeam.id}`} 
                      alt={userTeam.name} 
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-lg font-black uppercase tracking-tight truncate group-hover:text-emerald-500 transition-colors">{userTeam.name}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Users className="w-3 h-3 text-white/40" />
                      <p className="text-xs text-white/40 font-bold uppercase tracking-widest">
                        {userTeam.members?.length || 0} Members
                      </p>
                    </div>
                  </div>
                  <div className="w-10 h-10 bg-white/5 rounded-xl flex items-center justify-center group-hover:bg-emerald-500/10 transition-colors">
                    <ExternalLink className="w-4 h-4 text-white/20 group-hover:text-emerald-500 transition-colors" />
                  </div>
                </div>
              </Link>
            </div>
          )}

          {/* Achievements */}
          <div className="space-y-8">
            <h2 className="text-2xl font-black tracking-tighter uppercase">Achievements</h2>
            <div className="grid grid-cols-1 gap-4">
              {profile.achievements.length > 0 ? (
                profile.achievements.map((ach, i) => (
                  <div key={i} className="p-4 bg-white/5 rounded-2xl border border-white/5 flex items-center gap-4">
                    <div className="w-10 h-10 bg-emerald-500/10 rounded-lg flex items-center justify-center">
                      <Award className="w-5 h-5 text-emerald-500" />
                    </div>
                    <p className="text-sm font-bold">{ach}</p>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center border border-dashed border-white/10 rounded-3xl">
                  <Award className="w-8 h-8 text-white/10 mx-auto mb-3" />
                  <p className="text-xs text-white/40 font-medium">No achievements earned yet.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Manage User Modal */}
      {isManageUserModalOpen && profile && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsManageUserModalOpen(false)}
            className="absolute inset-0 bg-black/90 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative w-full max-w-2xl bg-[#0a0a0a] border border-white/10 rounded-[40px] overflow-hidden flex flex-col shadow-2xl max-h-[90vh]"
          >
            {/* Header */}
            <div className="p-6 border-b border-white/5 flex items-center justify-between bg-white/5 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white/5 rounded-2xl flex items-center justify-center overflow-hidden">
                  <img src={profile.avatar} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </div>
                <div>
                  <h2 className="text-lg font-black uppercase tracking-tight">{profile.username}</h2>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Manage User</p>
                </div>
              </div>
              <button onClick={() => setIsManageUserModalOpen(false)} className="p-3 hover:bg-white/5 rounded-2xl transition-all">
                <X className="w-5 h-5 text-white/40" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex p-3 gap-2 border-b border-white/5 bg-white/5 shrink-0 overflow-x-auto">
              {[
                { id: 'roles', label: 'Manage Roles', icon: Shield, adminOnly: false },
                { id: 'balance', label: 'Manage Balance', icon: WalletIcon, adminOnly: true },
                { id: 'stats', label: 'Manage Stats', icon: RotateCcw, adminOnly: true },
                { id: 'profile', label: 'Edit Profile', icon: Edit2, adminOnly: true },
              ].map(tab => {
                const disabled = tab.adminOnly && !isSuperAdmin;
                return (
                  <button
                    key={tab.id}
                    onClick={() => !disabled && setManageUserTab(tab.id as 'roles' | 'balance' | 'stats' | 'profile')}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                      disabled
                        ? 'text-white/20 cursor-not-allowed'
                        : manageUserTab === tab.id
                          ? 'bg-emerald-500/20 text-emerald-400 shadow-lg shadow-emerald-500/10'
                          : 'text-white/40 hover:text-white hover:bg-white/5'
                    }`}
                    title={disabled ? 'Super Admin only' : tab.label}
                  >
                    <tab.icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              {/* Roles Tab */}
              {manageUserTab === 'roles' && (
                <div className="p-6 space-y-4">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest">Available Roles</p>
                  <div className="grid grid-cols-1 gap-2">
                    {roles.map((role) => {
                      const isSelected = userRoles.includes(role.id);
                      return (
                        <button
                          key={role.id}
                          onClick={() => handleToggleRole(role.id)}
                          className={`flex items-center justify-between p-3 rounded-2xl border transition-all text-left group ${
                            isSelected
                              ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400'
                              : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10 hover:border-white/20'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className={`text-sm font-bold tracking-tight ${isSelected ? 'text-emerald-400' : 'group-hover:text-white'}`}>{role.name}</span>
                              {role.isDefault && <span className="text-[8px] font-black uppercase tracking-widest text-white/20">Default</span>}
                            </div>
                            <p className="text-[10px] font-medium leading-tight opacity-60">{role.description}</p>
                          </div>
                          <div className={`w-5 h-5 rounded-lg border flex items-center justify-center transition-all ${
                            isSelected
                              ? 'bg-emerald-500 border-emerald-500 text-black'
                              : 'bg-white/5 border-white/10 text-transparent'
                          }`}>
                            <Check className="w-3 h-3" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={() => setIsManageUserModalOpen(false)}
                      className="flex-1 py-3 bg-white/5 hover:bg-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest border border-white/10 transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveRoles}
                      className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-black rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20"
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              )}

              {/* Balance Tab */}
              {manageUserTab === 'balance' && isSuperAdmin && (
                <div className="p-6 space-y-5">
                  <div className="flex p-1 bg-white/5 rounded-2xl border border-white/10">
                    <button
                      onClick={() => setBalanceAction('add')}
                      className={`flex-1 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                        balanceAction === 'add' ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      Add Balance
                    </button>
                    <button
                      onClick={() => setBalanceAction('deduct')}
                      className={`flex-1 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                        balanceAction === 'deduct' ? 'bg-red-500 text-white shadow-lg shadow-red-500/20' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      Deduct Balance
                    </button>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Amount ({currencySymbol})</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 font-bold">{currencySymbol}</span>
                      <input
                        type="number"
                        value={balanceAmount || ''}
                        onChange={e => setBalanceAmount(Number(e.target.value))}
                        placeholder="0.00"
                        className="w-full bg-white/5 border border-white/10 rounded-2xl pl-10 pr-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-lg font-bold"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Note / Reason</label>
                    <textarea
                      value={balanceNote}
                      onChange={e => setBalanceNote(e.target.value)}
                      placeholder="Enter reason for this adjustment..."
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all h-20 resize-none text-sm"
                    />
                  </div>
                  <button
                    onClick={handleUpdateBalance}
                    disabled={isUpdatingBalance || balanceAmount <= 0}
                    className={`w-full py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg disabled:opacity-50 ${
                      balanceAction === 'add'
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20'
                        : 'bg-red-500 hover:bg-red-400 text-white shadow-red-500/20'
                    }`}
                  >
                    {isUpdatingBalance ? 'Updating...' : `Confirm ${balanceAction === 'add' ? 'Addition' : 'Deduction'}`}
                  </button>
                </div>
              )}
              {manageUserTab === 'balance' && !isSuperAdmin && (
                <div className="p-12 text-center">
                  <Lock className="w-8 h-8 text-white/20 mx-auto mb-3" />
                  <p className="text-sm text-white/40 font-medium">Super Admin access required</p>
                </div>
              )}

              {/* Stats Tab */}
              {manageUserTab === 'stats' && isSuperAdmin && (
                <div className="p-6 space-y-4">
                  <p className="text-sm text-white/60 leading-relaxed">
                    Select which data categories you want to reset for <span className="text-white font-bold">{profile.username}</span>.
                  </p>
                  <div className="p-4 bg-white/5 rounded-2xl border border-white/10 space-y-3">
                    <p className="text-[10px] font-black text-white/20 uppercase tracking-widest mb-2">Select items to reset:</p>
                    <div className="grid grid-cols-1 gap-2">
                      {[
                        { id: 'wallet', label: 'Wallet Balance' },
                        { id: 'stats', label: 'Match & Tournament Stats' },
                        { id: 'transactions', label: 'Transaction History' },
                        { id: 'history', label: 'Match & Tournament History' },
                        { id: 'gameAccounts', label: 'Game Accounts' },
                        { id: 'notifications', label: 'Notifications' },
                        { id: 'follows', label: 'Followers & Following' },
                        { id: 'achievements', label: 'Achievements' },
                      ].map((option) => (
                        <label key={option.id} className="flex items-center gap-3 cursor-pointer group">
                          <div className="relative flex items-center justify-center">
                            <input
                              type="checkbox"
                              checked={resetOptions[option.id as keyof typeof resetOptions]}
                              onChange={(e) => setResetOptions(prev => ({ ...prev, [option.id]: e.target.checked }))}
                              className="peer appearance-none w-5 h-5 rounded-lg border-2 border-white/10 checked:border-orange-500 checked:bg-orange-500 transition-all cursor-pointer"
                            />
                            <Check className="absolute w-3 h-3 text-black opacity-0 peer-checked:opacity-100 transition-opacity pointer-events-none" />
                          </div>
                          <span className="text-sm text-white/60 group-hover:text-white transition-colors">{option.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-red-400 font-medium italic">* This action is permanent and cannot be undone.</p>
                  <button
                    onClick={handleResetUserStats}
                    disabled={isResetting}
                    className="w-full py-3 bg-orange-500 hover:bg-orange-400 disabled:opacity-50 disabled:cursor-not-allowed text-black rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-orange-500/20"
                  >
                    {isResetting ? 'Resetting...' : 'Confirm Reset'}
                  </button>
                </div>
              )}
              {manageUserTab === 'stats' && !isSuperAdmin && (
                <div className="p-12 text-center">
                  <Lock className="w-8 h-8 text-white/20 mx-auto mb-3" />
                  <p className="text-sm text-white/40 font-medium">Super Admin access required</p>
                </div>
              )}

              {/* Profile Tab */}
              {manageUserTab === 'profile' && isSuperAdmin && (
                <div className="p-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Username</label>
                      <input type="text" value={editUserForm.username || ''} onChange={e => setEditUserForm({...editUserForm, username: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Full Name</label>
                      <input type="text" value={editUserForm.fullName || ''} onChange={e => setEditUserForm({...editUserForm, fullName: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Email Address</label>
                      <input type="email" value={editUserForm.email || ''} onChange={e => setEditUserForm({...editUserForm, email: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Phone Number</label>
                      <input type="tel" value={editUserForm.phone || ''} onChange={e => setEditUserForm({...editUserForm, phone: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Date of Birth</label>
                      <input type="date" value={editUserForm.dob || ''} onChange={e => setEditUserForm({...editUserForm, dob: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Gender</label>
                      <select value={editUserForm.gender || ''} onChange={e => setEditUserForm({...editUserForm, gender: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all">
                        <option value="" className="bg-[#0a0a0a]">Select Gender</option>
                        <option value="male" className="bg-[#0a0a0a]">Male</option>
                        <option value="female" className="bg-[#0a0a0a]">Female</option>
                        <option value="other" className="bg-[#0a0a0a]">Other</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Country</label>
                      <input type="text" value={editUserForm.country || ''} onChange={e => setEditUserForm({...editUserForm, country: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Bio</label>
                    <textarea value={editUserForm.bio || ''} onChange={e => setEditUserForm({...editUserForm, bio: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all h-24 resize-none"
                      placeholder="Tell us about this user..." />
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => setIsManageUserModalOpen(false)}
                      className="flex-1 py-3 bg-white/5 hover:bg-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest border border-white/10 transition-all">Cancel</button>
                    <button onClick={handleUpdateUser}
                      className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-black rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20">Save Changes</button>
                  </div>
                </div>
              )}
              {manageUserTab === 'profile' && !isSuperAdmin && (
                <div className="p-12 text-center">
                  <Lock className="w-8 h-8 text-white/20 mx-auto mb-3" />
                  <p className="text-sm text-white/40 font-medium">Super Admin access required</p>
                </div>
              )}
            </div>

            {/* Delete User Section */}
            <div className="p-4 border-t border-white/5 bg-white/5 shrink-0">
              <button
                onClick={() => setIsDeleteUserModalOpen(true)}
                className="w-full flex items-center justify-center gap-2 py-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all border border-red-500/20 hover:border-red-500/40"
              >
                <Trash2 className="w-4 h-4" /> Delete User Permanently
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {isDeleteUserModalOpen && profile && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !isDeletingUser && setIsDeleteUserModalOpen(false)}
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative w-full max-w-md bg-[#1a1a1a] border border-white/10 rounded-[32px] p-8 space-y-6 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-4 text-red-500">
              <div className="p-3 bg-red-500/10 rounded-2xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold uppercase tracking-tight">Delete User Permanently?</h3>
            </div>
            <div className="space-y-4">
              <p className="text-sm text-white/60 leading-relaxed">
                You are about to permanently delete <span className="text-white font-bold">{profile.username}</span> from the system.
              </p>
              <div className="p-4 bg-red-500/5 rounded-2xl border border-red-500/10">
                <p className="text-xs text-red-400 font-medium">All data related to this user will be permanently deleted, including:</p>
                <ul className="mt-2 text-xs text-red-400/80 space-y-1 list-disc list-inside">
                  <li>Profile & account details</li>
                  <li>Wallet balance & transaction history</li>
                  <li>Match & tournament history</li>
                  <li>Game accounts & achievements</li>
                  <li>Notifications, follows & connections</li>
                  <li>Team memberships & tournament participation</li>
                </ul>
              </div>
              <div className="p-4 bg-red-500/10 rounded-2xl border border-red-500/20">
                <p className="text-xs text-red-300 font-black uppercase tracking-widest text-center">
                  ⚠ This action cannot be undone. All data will be permanently deleted.
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setIsDeleteUserModalOpen(false)}
                disabled={isDeletingUser}
                className="flex-1 px-6 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteUser}
                disabled={isDeletingUser}
                className="flex-1 px-6 py-3 bg-red-500 hover:bg-red-400 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-red-500/20"
              >
                {isDeletingUser ? 'Deleting...' : 'Yes, Delete Forever'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default Profile;
