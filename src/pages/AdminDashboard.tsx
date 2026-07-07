import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { collection, query, onSnapshot, orderBy, limit, doc, updateDoc, deleteDoc, addDoc, setDoc, runTransaction, getDoc, getDocs, where, serverTimestamp, getCountFromServer, writeBatch, startAfter, QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { UserProfile, Tournament, Match, Organization, Game, PaymentRequest, WithdrawalRequest, Wallet, Page } from '../types';
import { AuditLog, logActivity } from '../services/auditService';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { sendNotification } from '../services/notificationService';
import { useAuth } from '../AuthContext';
import { useSettings, RevenueSettings, RevenueTier } from '../SettingsContext';
import { useCurrency } from '../utils/currency';
import { 
  ShieldAlert, Users, Trophy, AlertTriangle, CheckCircle2, XCircle, Trash2, Eye, Star,
  LayoutDashboard, Building2, Gamepad2, CreditCard, Megaphone, FileText, 
  History, Lock, Settings, ChevronRight, Search, Filter, Bell, MessageSquare,
  Plus, Edit2, X, Image as ImageIcon, ExternalLink, Calendar, MoreVertical,
  ChevronUp, ChevronDown, User, Globe, Palette, Monitor, DollarSign, Clock,
  Languages, Moon, Sun, Laptop, Globe2, Upload, Shield, Check, Wallet as WalletIcon,
  Youtube, Instagram, RotateCcw, TrendingUp, Loader2, HeartPulse
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { safeFormat, getCurrentQuarter } from '../utils/date';
import ExpandableSearch from '../components/ExpandableSearch';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import RolesPermissions from '../components/admin/RolesPermissions';
import AnalyticsDashboard from '../components/admin/AnalyticsDashboard';
import SystemHealthDashboard from './SystemHealthDashboard';
import { seedInitialData } from '../services/seedService';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { isQuotaExceeded } from '../utils/firestoreError';

const ITEMS_PER_PAGE = 20;

type AdminTab = 
  | 'dashboard' | 'health' | 'users' | 'organizations' | 'teams' | 'games' | 'tournaments' 
  | 'payments' | 'announcement' | 'content' | 'disputes' 
  | 'logs' | 'roles' | 'settings' | 'analytics' | 'pages';

const AdminDashboard: React.FC = () => {
  const { isSuperAdmin, user, profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { tab: urlTab } = useParams<{ tab?: string }>();
  const { siteSettings: globalSiteSettings, revenueSettings: globalRevenueSettings } = useSettings();
  const { currencySymbol, currencyCode, CurrencyIcon } = useCurrency();
  const [activeTab, setActiveTab] = useState<AdminTab>((urlTab as AdminTab) || 'dashboard');

  useEffect(() => {
    if (!urlTab) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, []);

  useEffect(() => {
    if (urlTab && urlTab !== activeTab) {
      setActiveTab(urlTab as AdminTab);
    }
  }, [urlTab]);
  const [totalUsersCount, setTotalUsersCount] = useState(0);
  const [totalOrgsCount, setTotalOrgsCount] = useState(0);
  const [totalTeamsCount, setTotalTeamsCount] = useState(0);
  const [totalGamesCount, setTotalGamesCount] = useState(0);
  const [totalTournamentsCount, setTotalTournamentsCount] = useState(0);
  const [selectedOrgForDetails, setSelectedOrgForDetails] = useState<Organization | null>(null);
  const [isOrgDetailsModalOpen, setIsOrgDetailsModalOpen] = useState(false);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [logsLimit, setLogsLimit] = useState(20);
  const [hasMoreLogs, setHasMoreLogs] = useState(true);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [banners, setBanners] = useState<any[]>([]);
  const [newAnnouncement, setNewAnnouncement] = useState({ title: '', content: '', type: 'info' });
  const [selectedTransaction, setSelectedTransaction] = useState<any>(null);
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [newBanner, setNewBanner] = useState({ title: '', link: '', image: '' });
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [disputeResolution, setDisputeResolution] = useState<{ [id: string]: string }>({});
  const [lastPaymentsViewed, setLastPaymentsViewed] = useState<number>(() => {
    const saved = localStorage.getItem('lastPaymentsViewed');
    return saved ? parseInt(saved) : Date.now();
  });
  const [roles, setRoles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Search
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [orgSearchQuery, setOrgSearchQuery] = useState('');
  const [teamSearchQuery, setTeamSearchQuery] = useState('');
  const [gameSearchQuery, setGameSearchQuery] = useState('');
  const [tournamentSearchQuery, setTournamentSearchQuery] = useState('');
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState<string>('all');

  // Selection for Bulk Actions
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [selectedOrgs, setSelectedOrgs] = useState<string[]>([]);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [selectedGames, setSelectedGames] = useState<string[]>([]);
  const [selectedTournaments, setSelectedTournaments] = useState<string[]>([]);

  // Modals & Forms
  const [isOrgModalOpen, setIsOrgModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);
  const [orgForm, setOrgForm] = useState({ name: '', description: '', logo: '', verified: false });

  const [isGameModalOpen, setIsGameModalOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [gameForm, setGameForm] = useState({ name: '', image: '', isActive: true });
  const [activeMenu, setActiveMenu] = useState<string | null>(null);

  // Pages
  const [pages, setPages] = useState<Page[]>([]);
  const [isPageModalOpen, setIsPageModalOpen] = useState(false);
  const [editingPage, setEditingPage] = useState<Page | null>(null);
  const [pageForm, setPageForm] = useState({ title: '', slug: '', content: '', status: 'draft' as 'published' | 'draft' });

  const handleSavePage = async () => {
    if (!pageForm.title || !pageForm.slug || !pageForm.content) {
      toast.error('Please fill in all required fields');
      return;
    }

    const loadingToast = toast.loading('Saving page...');
    try {
      const pageData = {
        title: pageForm.title,
        slug: pageForm.slug,
        content: pageForm.content,
        status: pageForm.status,
        updatedAt: serverTimestamp(),
        lastUpdatedBy: user?.uid || 'system'
      };

      if (editingPage) {
        await updateDoc(doc(db, 'pages', editingPage.id), pageData);
        toast.success('Page updated successfully', { id: loadingToast });
      } else {
        await addDoc(collection(db, 'pages'), {
          ...pageData,
          createdAt: serverTimestamp()
        });
        toast.success('Page created successfully', { id: loadingToast });
      }
      setIsPageModalOpen(false);
      setEditingPage(null);
      setPageForm({ title: '', slug: '', content: '', status: 'draft' });
    } catch (error) {
      console.error('Error saving page:', error);
      handleFirestoreError(error, editingPage ? OperationType.UPDATE : OperationType.CREATE, editingPage ? `pages/${editingPage.id}` : 'pages');
      toast.error('Failed to save page', { id: loadingToast });
    }
  };

  const handleDeletePage = async (id: string) => {
    const loadingToast = toast.loading('Deleting page...');
    try {
      await deleteDoc(doc(db, 'pages', id));
      toast.success('Page deleted successfully', { id: loadingToast });
      setPageToDelete(null);
    } catch (error) {
      console.error('Error deleting page:', error);
      handleFirestoreError(error, OperationType.DELETE, `pages/${id}`);
      toast.error('Failed to delete page', { id: loadingToast });
    }
  };

  // Role Assignment Modal
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [selectedUserForRole, setSelectedUserForRole] = useState<UserProfile | null>(null);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [selectedUserForEdit, setSelectedUserForEdit] = useState<UserProfile | null>(null);
  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);
  const [pageToDelete, setPageToDelete] = useState<string | null>(null);
  const [editUserForm, setEditUserForm] = useState<Partial<UserProfile>>({});

  // Balance Management State
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [selectedUserForBalance, setSelectedUserForBalance] = useState<UserProfile | null>(null);
  const [balanceAmount, setBalanceAmount] = useState<number>(0);
  const [balanceAction, setBalanceAction] = useState<'add' | 'deduct'>('add');
  const [balanceNote, setBalanceNote] = useState('');
  const [isUpdatingBalance, setIsUpdatingBalance] = useState(false);

  // Reset Stats State
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [userToReset, setUserToReset] = useState<UserProfile | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [isDeleteTeamModalOpen, setIsDeleteTeamModalOpen] = useState(false);
  const [teamToDelete, setTeamToDelete] = useState<any>(null);
  const [isDeletingTeam, setIsDeletingTeam] = useState(false);

  // Ban User State
  const [isBanModalOpen, setIsBanModalOpen] = useState(false);
  const [userToBan, setUserToBan] = useState<UserProfile | null>(null);
  const [isBanning, setIsBanning] = useState(false);

  // Manage User Modal
  const [isManageUserModalOpen, setIsManageUserModalOpen] = useState(false);
  const [selectedUserForManage, setSelectedUserForManage] = useState<UserProfile | null>(null);
  const [manageUserTab, setManageUserTab] = useState<'roles' | 'balance' | 'stats' | 'profile'>('roles');

  // Delete User State
  const [isDeleteUserModalOpen, setIsDeleteUserModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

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

  const handleToggleRole = (roleId: string) => {
    setUserRoles(prev => 
      prev.includes(roleId) ? prev.filter(id => id !== roleId) : [...prev, roleId]
    );
  };

  const handleSaveRoles = async () => {
    if (!selectedUserForRole) return;
    
    const loadingToast = toast.loading('Updating user roles...');
    try {
      // Calculate aggregate permissions
      const aggregatePermissions: { [key: string]: string[] } = {};
      userRoles.forEach(roleId => {
        const role = roles.find(r => r.id === roleId);
        if (role) {
          Object.entries(role.permissions).forEach(([col, acts]) => {
            if (!aggregatePermissions[col]) {
              aggregatePermissions[col] = [];
            }
            (acts as string[]).forEach(act => {
              if (!aggregatePermissions[col].includes(act)) {
                aggregatePermissions[col].push(act);
              }
            });
          });
        }
      });

      await updateDoc(doc(db, 'users', selectedUserForRole.uid), {
        roles: userRoles,
        permissions: aggregatePermissions
      });
      toast.success('User roles and permissions updated!', { id: loadingToast });
      setIsRoleModalOpen(false);
    } catch (error) {
      console.error("Update roles error:", error);
      toast.error('Failed to update roles', { id: loadingToast });
    }
  };

  const handleUpdateBalance = async () => {
    if (!selectedUserForBalance || balanceAmount <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    setIsUpdatingBalance(true);
    const loadingToast = toast.loading('Updating balance...');

    try {
      await runTransaction(db, async (transaction) => {
        const walletRef = doc(db, 'wallets', selectedUserForBalance.uid);
        const walletSnap = await transaction.get(walletRef);
        
        let currentBalance = 0;
        if (walletSnap.exists()) {
          currentBalance = walletSnap.data().balance || 0;
        }

        const adjustment = balanceAction === 'add' ? balanceAmount : -balanceAmount;
        const newBalance = currentBalance + adjustment;

        if (newBalance < 0) {
          throw new Error('Insufficient balance for deduction');
        }

        if (walletSnap.exists()) {
          transaction.update(walletRef, {
            balance: newBalance,
            lastUpdated: serverTimestamp()
          });
        } else {
          transaction.set(walletRef, {
            uid: selectedUserForBalance.uid,
            balance: newBalance,
            lastUpdated: serverTimestamp()
          });
        }

        // Create audit log
        const auditLogRef = doc(collection(db, 'audit_logs'));
        transaction.set(auditLogRef, {
          userId: selectedUserForBalance.uid,
          username: selectedUserForBalance.username,
          type: balanceAction === 'add' ? 'balance_added' : 'balance_deducted',
          details: `Manual balance ${balanceAction === 'add' ? 'addition' : 'deduction'} by admin: ${balanceNote || 'No note provided'}`,
          amount: balanceAmount,
          timestamp: serverTimestamp(),
          adminUid: user?.uid
        });

        // Send notification to user
        const notifRef = doc(collection(db, 'notifications'));
        transaction.set(notifRef, {
          uid: selectedUserForBalance.uid,
          title: balanceAction === 'add' ? '💵 Balance Added' : '💸 Balance Deducted',
          message: balanceAction === 'add' 
            ? `Admin has added ${currencySymbol}${balanceAmount.toLocaleString()} to your wallet. ${balanceNote ? `Note: ${balanceNote}` : ''}`
            : `Admin has deducted ${currencySymbol}${balanceAmount.toLocaleString()} from your wallet. ${balanceNote ? `Reason: ${balanceNote}` : ''}`,
          type: balanceAction === 'add' ? 'payment_success' : 'general',
          status: 'unread',
          data: { amount: balanceAmount, action: balanceAction },
          createdAt: serverTimestamp()
        });
      });

      toast.success(`Balance ${balanceAction === 'add' ? 'added' : 'deducted'} successfully`, { id: loadingToast });
      setIsBalanceModalOpen(false);
      setBalanceAmount(0);
      setBalanceNote('');
    } catch (error: any) {
      console.error('Error updating balance:', error);
      toast.error(error.message || 'Failed to update balance', { id: loadingToast });
    } finally {
      setIsUpdatingBalance(false);
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    setIsDeletingTeam(true);
    const loadingToast = toast.loading('Deleting team...');
    try {
      await deleteDoc(doc(db, 'teams', teamId));
      queryClient.invalidateQueries({ queryKey: ['admin-teams'] });
      toast.success('Team deleted successfully', { id: loadingToast });
      setIsDeleteTeamModalOpen(false);
      setTeamToDelete(null);
    } catch (error) {
      console.error("Delete team error:", error);
      toast.error('Failed to delete team', { id: loadingToast });
    } finally {
      setIsDeletingTeam(false);
    }
  };

  const handleBanUser = async () => {
    if (!userToBan) return;
    setIsBanning(true);
    const loadingToast = toast.loading(`Banning user ${userToBan.username}...`);
    try {
      await updateDoc(doc(db, 'users', userToBan.uid), {
        banned: true,
        bannedAt: serverTimestamp(),
        bannedBy: user?.uid,
        lastUpdated: serverTimestamp()
      });

      await addDoc(collection(db, 'audit_logs'), {
        userId: userToBan.uid,
        username: userToBan.username,
        type: 'user_banned',
        details: `User banned by admin: ${profile?.username || user?.displayName || 'Admin'}`,
        timestamp: serverTimestamp(),
        adminUid: user?.uid
      });

      toast.success(`User ${userToBan.username} has been banned`, { id: loadingToast });
      setIsBanModalOpen(false);
      setUserToBan(null);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (error) {
      console.error('Error banning user:', error);
      toast.error('Failed to ban user', { id: loadingToast });
    } finally {
      setIsBanning(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeletingUser(true);
    const loadingToast = toast.loading(`Permanently deleting user ${userToDelete.username}...`);
    try {
      const uid = userToDelete.uid;

      // Delete user document and wallet
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid));
      batch.delete(doc(db, 'wallets', uid));

      // Delete payment requests
      const prSnap = await getDocs(query(collection(db, 'payment_requests'), where('uid', '==', uid)));
      prSnap.docs.forEach(d => batch.delete(d.ref));

      // Delete withdrawal requests
      const wrSnap = await getDocs(query(collection(db, 'withdrawal_requests'), where('uid', '==', uid)));
      wrSnap.docs.forEach(d => batch.delete(d.ref));

      // Delete game accounts
      const gaSnap = await getDocs(query(collection(db, 'game_accounts'), where('uid', '==', uid)));
      gaSnap.docs.forEach(d => batch.delete(d.ref));

      // Delete notifications
      const nSnap = await getDocs(query(collection(db, 'notifications'), where('uid', '==', uid)));
      nSnap.docs.forEach(d => batch.delete(d.ref));

      // Delete follows
      const f1Snap = await getDocs(query(collection(db, 'follows'), where('followerUid', '==', uid)));
      f1Snap.docs.forEach(d => batch.delete(d.ref));
      const f2Snap = await getDocs(query(collection(db, 'follows'), where('followingUid', '==', uid)));
      f2Snap.docs.forEach(d => batch.delete(d.ref));

      // Delete matches involving user
      const m1Snap = await getDocs(query(collection(db, 'matches'), where('player1Uid', '==', uid)));
      m1Snap.docs.forEach(d => batch.delete(d.ref));
      const m2Snap = await getDocs(query(collection(db, 'matches'), where('player2Uid', '==', uid)));
      m2Snap.docs.forEach(d => batch.delete(d.ref));
      const m3Snap = await getDocs(query(collection(db, 'matches'), where('participants', 'array-contains', uid)));
      m3Snap.docs.forEach(d => batch.delete(d.ref));

      // Remove from tournament participants
      const tSnap = await getDocs(query(collection(db, 'tournaments'), where('participants', 'array-contains', uid)));
      tSnap.docs.forEach(d => {
        const participants = d.data().participants || [];
        batch.update(d.ref, { participants: participants.filter((id: string) => id !== uid) });
      });

      // Commit all batched writes
      await batch.commit();

      // Delete private user data
      await deleteDoc(doc(db, 'users_private', uid));

      // Log audit
      await addDoc(collection(db, 'audit_logs'), {
        userId: uid,
        username: userToDelete.username,
        type: 'user_deleted',
        details: `User permanently deleted by admin: ${profile?.username || user?.displayName || 'Admin'}`,
        timestamp: serverTimestamp(),
        adminUid: user?.uid
      });

      toast.success(`User ${userToDelete.username} has been permanently deleted`, { id: loadingToast });
      setIsDeleteUserModalOpen(false);
      setUserToDelete(null);
      setIsManageUserModalOpen(false);
      setSelectedUserForManage(null);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (error) {
      console.error('Error deleting user:', error);
      toast.error('Failed to delete user', { id: loadingToast });
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleUpdateUser = async () => {
    if (!selectedUserForEdit) return;
    
    const loadingToast = toast.loading('Updating user profile...');
    try {
      // Filter out undefined values to prevent Firestore errors
      const cleanData = Object.fromEntries(
        Object.entries(editUserForm).filter(([_, v]) => v !== undefined)
      );

      const updateData: any = { ...cleanData, lastUpdated: serverTimestamp() };

      // Prevent updating read-only system fields on the user doc
      delete updateData.uid;
      delete updateData.role;
      delete updateData.roles;
      delete updateData.createdAt;

      await updateDoc(doc(db, 'users', selectedUserForEdit.uid), updateData);
      
      // Also update users_private if email is changed
      if (editUserForm.email && editUserForm.email !== selectedUserForEdit.email) {
        await setDoc(doc(db, 'users_private', selectedUserForEdit.uid), {
          email: editUserForm.email
        }, { merge: true });
      }

      toast.success('User profile updated successfully!', { id: loadingToast });
      setIsEditUserModalOpen(false);
      setSelectedUserForEdit(null);
    } catch (error) {
      console.error('Error updating user profile:', error);
      toast.error('Failed to update user profile', { id: loadingToast });
    }
  };

  const handleResetUserStats = async (targetUser: UserProfile) => {
    if (!isSuperAdmin) {
      toast.error('Only super admins can reset user stats');
      return;
    }

    const selectedCount = Object.values(resetOptions).filter(Boolean).length;
    if (selectedCount === 0) {
      toast.error('Please select at least one item to reset');
      return;
    }

    setIsResetting(true);
    const loadingToast = toast.loading(`Resetting selected data for ${targetUser.username}...`);

    try {
      const userRef = doc(db, 'users', targetUser.uid);
      const updates: any = { lastUpdated: serverTimestamp() };

      // 1. Reset User Profile Stats
      if (resetOptions.stats) {
        updates.totalMatches = 0;
        updates.wins = 0;
        updates.losses = 0;
        updates.winRate = 0;
        updates.rankingPoints = 0;
        updates.points = 0;
        updates.quarterlyPoints = {};
      }

      if (resetOptions.follows) {
        updates.followersCount = 0;
        updates.followingCount = 0;
      }

      if (resetOptions.achievements) {
        updates.achievements = [];
      }

      if (resetOptions.stats || resetOptions.follows || resetOptions.achievements) {
        await updateDoc(userRef, updates);
      }

      // 2. Reset Wallet
      if (resetOptions.wallet) {
        const walletRef = doc(db, 'wallets', targetUser.uid);
        await setDoc(walletRef, {
          uid: targetUser.uid,
          balance: 0,
          lastUpdated: serverTimestamp()
        }, { merge: true });
      }

      // 3. Delete Transaction History (Payment Requests)
      if (resetOptions.transactions) {
        const prQuery = query(collection(db, 'payment_requests'), where('uid', '==', targetUser.uid));
        const prSnap = await getDocs(prQuery);
        const prDeletes = prSnap.docs.map(d => deleteDoc(d.ref));
        await Promise.all(prDeletes);

        const wrQuery = query(collection(db, 'withdrawal_requests'), where('uid', '==', targetUser.uid));
        const wrSnap = await getDocs(wrQuery);
        const wrDeletes = wrSnap.docs.map(d => deleteDoc(d.ref));
        await Promise.all(wrDeletes);
      }

      // 4. Delete Match History
      if (resetOptions.history) {
        const m1Query = query(collection(db, 'matches'), where('player1Uid', '==', targetUser.uid));
        const m2Query = query(collection(db, 'matches'), where('player2Uid', '==', targetUser.uid));
        const m3Query = query(collection(db, 'matches'), where('participants', 'array-contains', targetUser.uid));
        
        const [m1Snap, m2Snap, m3Snap] = await Promise.all([
          getDocs(m1Query),
          getDocs(m2Query),
          getDocs(m3Query)
        ]);

        const matchDeletes = [
          ...m1Snap.docs,
          ...m2Snap.docs,
          ...m3Snap.docs
        ].map(d => deleteDoc(d.ref));
        await Promise.all(matchDeletes);

        // Remove from Tournament Participants
        const tQuery = query(collection(db, 'tournaments'), where('participants', 'array-contains', targetUser.uid));
        const tSnap = await getDocs(tQuery);
        const tUpdates = tSnap.docs.map(d => {
          const participants = d.data().participants || [];
          return updateDoc(d.ref, {
            participants: participants.filter((id: string) => id !== targetUser.uid)
          });
        });
        await Promise.all(tUpdates);
      }

      // 5. Delete Game Accounts
      if (resetOptions.gameAccounts) {
        const gaQuery = query(collection(db, 'game_accounts'), where('uid', '==', targetUser.uid));
        const gaSnap = await getDocs(gaQuery);
        const gaDeletes = gaSnap.docs.map(d => deleteDoc(d.ref));
        await Promise.all(gaDeletes);
      }

      // 6. Delete Notifications
      if (resetOptions.notifications) {
        const nQuery = query(collection(db, 'notifications'), where('uid', '==', targetUser.uid));
        const nSnap = await getDocs(nQuery);
        const nDeletes = nSnap.docs.map(d => deleteDoc(d.ref));
        await Promise.all(nDeletes);
      }

      // 7. Delete Follows
      if (resetOptions.follows) {
        const f1Query = query(collection(db, 'follows'), where('followerUid', '==', targetUser.uid));
        const f2Query = query(collection(db, 'follows'), where('followingUid', '==', targetUser.uid));
        const [f1Snap, f2Snap] = await Promise.all([getDocs(f1Query), getDocs(f2Query)]);
        const fDeletes = [...f1Snap.docs, ...f2Snap.docs].map(d => deleteDoc(d.ref));
        await Promise.all(fDeletes);
      }

      // 8. Log Audit
      const resetDetails = Object.entries(resetOptions)
        .filter(([_, v]) => v)
        .map(([k]) => k)
        .join(', ');

      await addDoc(collection(db, 'audit_logs'), {
        userId: targetUser.uid,
        username: targetUser.username,
        type: 'user_stats_reset',
        details: `Selective stats reset (${resetDetails}) by admin: ${profile?.username || user?.displayName || 'Admin'}`,
        timestamp: serverTimestamp(),
        adminUid: user?.uid
      });

      toast.success(`${targetUser.username}'s selected data has been reset successfully!`, { id: loadingToast });
      setIsResetModalOpen(false);
      setUserToReset(null);
    } catch (error: any) {
      console.error('Error resetting user stats:', error);
      toast.error(error.message || 'Failed to reset user stats', { id: loadingToast });
    } finally {
      setIsResetting(false);
    }
  };

  // Settings State
  const [personalProfile, setPersonalProfile] = useState({
    name: '',
    email: '',
    phone: '',
    dob: '',
    gender: '',
    country: ''
  });
  const [accountSettings, setAccountSettings] = useState({
    username: ''
  });
  const [otherSettings, setOtherSettings] = useState<{ timezone: string; currency: string; theme: string }>({
    timezone: 'UTC',
    currency: 'USD',
    theme: 'dark'
  });
  const [siteSettings, setSiteSettings] = useState({
    siteIcon: '',
    siteText: 'PlayZone',
    favicon: '',
    siteTitle: 'PlayZone - Esports Platform',
    maintenanceMode: false
  });
  const [revenueSettings, setRevenueSettings] = useState<RevenueSettings>({
    tiers: [
      { min: 0, max: 100, feePercentage: 10 },
      { min: 101, max: 500, feePercentage: 8 },
      { min: 501, max: 1000, feePercentage: 5 },
      { min: 1001, max: null, feePercentage: 5 }
    ]
  });

  // Sorting
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  useEffect(() => {
    setSortConfig(null);
    setSelectedUsers([]);
    setSelectedOrgs([]);
    setSelectedTeams([]);
    setSelectedGames([]);
    setSelectedTournaments([]);
  }, [activeTab]);

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortedData = <T extends any>(data: T[]): T[] => {
    if (!sortConfig) return data;

    return [...data].sort((a, b) => {
      const aValue = sortConfig.key.split('.').reduce((obj, key) => obj?.[key], a);
      const bValue = sortConfig.key.split('.').reduce((obj, key) => obj?.[key], b);

      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });
  };

  const SortIcon = ({ columnKey }: { columnKey: string }) => {
    if (sortConfig?.key !== columnKey) return <div className="w-4 h-4" />;
    return sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />;
  };

  // Confirmation Modal
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [confirmData, setConfirmData] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);

  const {
    data: usersData,
    fetchNextPage: fetchNextUsersPage,
    hasNextPage: hasNextUsersPage,
    isFetchingNextPage: isFetchingNextUsersPage,
    isLoading: isUsersLoading
  } = useInfiniteQuery({
    queryKey: ['admin-users'],
    queryFn: async ({ pageParam }) => {
      if (isQuotaExceeded) throw new Error('Quota exceeded');
      let q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(ITEMS_PER_PAGE));
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ uid: doc.id, ...(doc.data() as any) } as UserProfile));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: activeTab === 'users' || activeTab === 'dashboard' || activeTab === 'teams' || activeTab === 'organizations'
  });

  const rawUsers = usersData?.pages.flatMap(page => page.docs) || [];
  const seenUsers = new Set<string>();
  const users = rawUsers.filter(u => {
    if (!u.uid || seenUsers.has(u.uid)) return false;
    seenUsers.add(u.uid);
    return true;
  });

  const {
    data: orgsData,
    fetchNextPage: fetchNextOrgsPage,
    hasNextPage: hasNextOrgsPage,
    isFetchingNextPage: isFetchingNextOrgsPage
  } = useInfiniteQuery({
    queryKey: ['admin-organizations'],
    queryFn: async ({ pageParam }) => {
      let q = query(collection(db, 'organizations'), orderBy('createdAt', 'desc'), limit(ITEMS_PER_PAGE));
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as Organization));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: activeTab === 'organizations'
  });

  const rawOrgs = orgsData?.pages.flatMap(page => page.docs) || [];
  const seenOrgs = new Set<string>();
  const organizations = rawOrgs.filter(o => {
    if (!o.id || seenOrgs.has(o.id)) return false;
    seenOrgs.add(o.id);
    return true;
  });

  const {
    data: teamsData,
    fetchNextPage: fetchNextTeamsPage,
    hasNextPage: hasNextTeamsPage,
    isFetchingNextPage: isFetchingNextTeamsPage
  } = useInfiniteQuery({
    queryKey: ['admin-teams'],
    queryFn: async ({ pageParam }) => {
      let q = query(collection(db, 'teams'), orderBy('createdAt', 'desc'), limit(ITEMS_PER_PAGE));
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) }));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: activeTab === 'teams'
  });

  const rawTeams = teamsData?.pages.flatMap(page => page.docs) || [];
  const seenTeams = new Set<string>();
  const teams = rawTeams.filter(t => {
    if (!t.id || seenTeams.has(t.id)) return false;
    seenTeams.add(t.id);
    return true;
  });

  const {
    data: gamesData,
    fetchNextPage: fetchNextGamesPage,
    hasNextPage: hasNextGamesPage,
    isFetchingNextPage: isFetchingNextGamesPage
  } = useInfiniteQuery({
    queryKey: ['admin-games'],
    queryFn: async ({ pageParam }) => {
      let q = query(collection(db, 'games'), orderBy('createdAt', 'desc'), limit(ITEMS_PER_PAGE));
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as Game));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: activeTab === 'games'
  });

  const rawGames = gamesData?.pages.flatMap(page => page.docs) || [];
  const seenGames = new Set<string>();
  const games = rawGames.filter(g => {
    if (!g.id || seenGames.has(g.id)) return false;
    seenGames.add(g.id);
    return true;
  });

  const {
    data: dashboardTournamentsData,
    fetchNextPage: fetchNextTournamentsPage,
    hasNextPage: hasNextTournamentsPage,
    isFetchingNextPage: isFetchingNextTournamentsPage
  } = useInfiniteQuery({
    queryKey: ['admin-tournaments'],
    queryFn: async ({ pageParam }) => {
      let q = query(collection(db, 'tournaments'), orderBy('createdAt', 'desc'), limit(ITEMS_PER_PAGE));
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as Tournament));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: activeTab === 'tournaments' || activeTab === 'dashboard'
  });

  const rawTournaments = dashboardTournamentsData?.pages.flatMap(page => page.docs) || [];
  const seenTournaments = new Set<string>();
  const tournaments = rawTournaments.filter(t => {
    if (!t.id || seenTournaments.has(t.id)) return false;
    seenTournaments.add(t.id);
    return true;
  });

  const { data: counts } = useQuery({
    queryKey: ['admin-counts'],
    queryFn: async () => {
      const fetchCount = async (path: string) => {
        try {
          const result = await getCountFromServer(collection(db, path));
          return result.data().count;
        } catch (error) {
          console.warn(`Count query failed for "${path}":`, error);
          return 0;
        }
      };
      const [users, orgs, teams, games, tournaments] = await Promise.all([
        fetchCount('users'),
        fetchCount('organizations'),
        fetchCount('teams'),
        fetchCount('games'),
        fetchCount('tournaments')
      ]);
      return { users, orgs, teams, games, tournaments };
    },
    staleTime: 1000 * 60 * 5,
    retry: 2,
    retryDelay: 1000,
  });

  useEffect(() => {
    if (counts) {
      setTotalUsersCount(counts.users);
      setTotalOrgsCount(counts.orgs);
      setTotalTeamsCount(counts.teams);
      setTotalGamesCount(counts.games);
      setTotalTournamentsCount(counts.tournaments);
    }
  }, [counts]);

  const { data: fallbackCounts } = useQuery({
    queryKey: ['admin-counts-fallback'],
    queryFn: async () => {
      const countViaDocs = async (path: string) => {
        try {
          const snap = await getDocs(query(collection(db, path), limit(1000)));
          return snap.size;
        } catch (error) {
          console.warn(`Fallback count failed for "${path}":`, error);
          return 0;
        }
      };
      const [users, orgs, teams, games, tournaments] = await Promise.all([
        countViaDocs('users'),
        countViaDocs('organizations'),
        countViaDocs('teams'),
        countViaDocs('games'),
        countViaDocs('tournaments')
      ]);
      return { users, orgs, teams, games, tournaments };
    },
    enabled: !!counts && counts.users === 0,
    staleTime: 0,
  });

  useEffect(() => {
    if (fallbackCounts && fallbackCounts.users > 0) {
      setTotalUsersCount(fallbackCounts.users);
      setTotalOrgsCount(fallbackCounts.orgs);
      setTotalTeamsCount(fallbackCounts.teams);
      setTotalGamesCount(fallbackCounts.games);
      setTotalTournamentsCount(fallbackCounts.tournaments);
    }
  }, [fallbackCounts]);

  useEffect(() => {
    if (!user) return;

    setLoading(true);
    
    const fetchDashboardData = async () => {
      try {
        // Use getDocs for dashboard to avoid constant listeners
        const [paymentsSnap, withdrawalsSnap, walletsSnap, rolesSnap] = await Promise.all([
          getDocs(query(collection(db, 'payment_requests'), orderBy('createdAt', 'desc'), limit(10))),
          getDocs(query(collection(db, 'withdrawal_requests'), orderBy('createdAt', 'desc'), limit(10))),
          getDocs(query(collection(db, 'wallets'), limit(1000))),
          getDocs(collection(db, 'roles'))
        ]);

        setPaymentRequests(paymentsSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as PaymentRequest)));
        setWithdrawalRequests(withdrawalsSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as WithdrawalRequest)));
        setWallets(walletsSnap.docs.map(doc => ({ uid: doc.id, ...(doc.data() as any) } as Wallet)));
        setRoles(rolesSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) })));
        
        setLoading(false);
      } catch (error) {
        console.error("Dashboard data fetch error:", error);
        setLoading(false);
      }
    };

    const fetchTabData = async () => {
      try {
        let q;
        switch (activeTab) {
          case 'users':
            // Handled by React Query for users, but we need wallets for balance
            const unsubWallets = onSnapshot(collection(db, 'wallets'), (snapshot) => {
              setWallets(snapshot.docs.map(doc => ({ uid: doc.id, ...(doc.data() as any) } as Wallet)));
            });
            // Load roles for Manage Roles modal
            getDocs(collection(db, 'roles')).then(rSnap => {
              setRoles(rSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) })));
            }).catch(err => console.error('Error loading roles:', err));
            return () => unsubWallets();
          case 'tournaments':
          case 'organizations':
          case 'teams':
          case 'games':
            // Handled by React Query
            break;
          case 'payments':
            // Keep payments real-time as it's critical
            const unsubPayments = onSnapshot(query(collection(db, 'payment_requests'), orderBy('createdAt', 'desc')), (snapshot) => {
              setPaymentRequests(snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as PaymentRequest)));
            });
            const unsubWithdrawals = onSnapshot(query(collection(db, 'withdrawal_requests'), orderBy('createdAt', 'desc')), (snapshot) => {
              setWithdrawalRequests(snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as WithdrawalRequest)));
            });
            return () => {
              unsubPayments();
              unsubWithdrawals();
            };
          case 'announcement':
            q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));
            const aSnap = await getDocs(q);
            setAnnouncements(aSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) })));
            break;
          case 'disputes':
            q = query(collection(db, 'disputes'), orderBy('createdAt', 'desc'));
            const dSnap = await getDocs(q);
            setDisputes(dSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) })));
            break;
          case 'content':
            const bannersQuery = query(collection(db, 'banners'), orderBy('order', 'asc'));
            const unsubBanners = onSnapshot(bannersQuery, (snapshot) => {
              setBanners(snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) })));
            });
            return () => unsubBanners();
          case 'pages':
            const unsubPages = onSnapshot(query(collection(db, 'pages'), orderBy('createdAt', 'desc')), (snapshot) => {
              setPages(snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) })) as Page[]);
            });
            return () => unsubPages();
          case 'roles':
            q = collection(db, 'roles');
            const rSnap = await getDocs(q);
            setRoles(rSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) })));
            break;
        }
        setLoading(false);
      } catch (error) {
        console.error(`Error fetching ${activeTab} data:`, error);
        setLoading(false);
      }
    };

    let unsub: any;
    if (activeTab === 'dashboard') {
      fetchDashboardData();
    } else {
      fetchTabData().then(u => {
        if (typeof u === 'function') unsub = u;
      });
    }

    return () => {
      if (unsub) unsub();
    };
  }, [activeTab, user]);

  useEffect(() => {
    if (activeTab !== 'logs') return;

    const fetchLogs = async () => {
      try {
        const q = query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(logsLimit));
        const snapshot = await getDocs(q);
        setAuditLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AuditLog)));
        setHasMoreLogs(snapshot.docs.length === logsLimit);
      } catch (error) {
        console.error("Audit logs fetch error:", error);
      }
    };
    fetchLogs();
  }, [logsLimit, activeTab]);

  useEffect(() => {
    if (activeTab === 'payments') {
      const now = Date.now();
      setLastPaymentsViewed(now);
      localStorage.setItem('lastPaymentsViewed', now.toString());
    }
  }, [activeTab]);

  useEffect(() => {
    // Populate settings from user profile
    if (profile) {
      setPersonalProfile({
        name: profile.username || '',
        email: profile.email || '',
        phone: '', 
        dob: '',
        gender: '',
        country: profile.country || ''
      });
      setAccountSettings({
        username: profile.username || ''
      });
      setOtherSettings({
        timezone: profile.preferences?.timezone || 'UTC',
        currency: profile.preferences?.currency || 'INR',
        theme: profile.preferences?.theme || 'dark'
      });
    }

    if (globalSiteSettings) {
      setSiteSettings(globalSiteSettings);
    }
    if (globalRevenueSettings) {
      setRevenueSettings(globalRevenueSettings);
    }
  }, [profile, globalSiteSettings, globalRevenueSettings]);

  // Check for any admin permission if not superadmin
  const canAccessAdmin = isSuperAdmin || hasPermission('admin', 'read');

  if (!canAccessAdmin) {
    return (
      <div className="py-20 text-center space-y-4">
        <ShieldAlert className="w-16 h-16 text-red-500 mx-auto" />
        <h1 className="text-3xl font-black uppercase tracking-tighter">Access Denied</h1>
        <p className="text-white/40">You do not have permission to view this page.</p>
      </div>
    );
  }

  const handleSeedData = async () => {
    const loadingToast = toast.loading('Seeding initial data...');
    try {
      await seedInitialData();
      toast.success('Initial data seeded successfully!', { id: loadingToast });
    } catch (error) {
      console.error('Error seeding data:', error);
      toast.error('Failed to seed data', { id: loadingToast });
    }
  };

  const menuItems = [
    { id: 'dashboard', name: 'Dashboard', icon: LayoutDashboard, permission: 'admin' },
    { id: 'health', name: 'System Health', icon: HeartPulse, permission: 'admin' },
    { id: 'users', name: 'Users', icon: Users, permission: 'users' },
    { id: 'organizations', name: 'Organizations', icon: Building2, permission: 'organizations' },
    { id: 'teams', name: 'Teams', icon: Users, permission: 'teams' },
    { id: 'games', name: 'Games', icon: Gamepad2, permission: 'games' },
    { id: 'tournaments', name: 'Tournaments', icon: Trophy, permission: 'tournaments' },
    { 
      id: 'payments', 
      name: 'Payments', 
      icon: CreditCard, 
      permission: 'payments',
      badge: (() => {
        const count = [...paymentRequests, ...withdrawalRequests].filter(r => {
          const createdAt = r.createdAt?.toDate ? r.createdAt.toDate() : new Date(r.createdAt);
          return r.status === 'pending' && !isNaN(createdAt.getTime()) && createdAt.getTime() > lastPaymentsViewed;
        }).length;
        return count > 0 ? count : undefined;
      })()
    },
    { id: 'announcement', name: 'Announcement', icon: Megaphone, permission: 'announcements' },
    { id: 'pages', name: 'Pages', icon: FileText, permission: 'content' },
    { id: 'content', name: 'Content', icon: FileText, permission: 'content' },
    { id: 'disputes', name: 'Disputes', icon: AlertTriangle, permission: 'disputes' },
    { id: 'analytics', name: 'Analytics', icon: TrendingUp, permission: 'admin' },
    { id: 'logs', name: 'Logs & Audit', icon: History, permission: 'logs' },
    { id: 'roles', name: 'Roles & Permissions', icon: Lock, permission: 'roles' },
    { id: 'settings', name: 'Settings', icon: Settings, permission: 'settings' },

  ].filter(item => isSuperAdmin || hasPermission(item.permission, 'read'));

  const handleToggleFeatured = async (tournamentId: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'tournaments', tournamentId), {
        isFeatured: !currentStatus
      });
      toast.success(`Tournament ${!currentStatus ? 'featured' : 'unfeatured'} successfully!`);
    } catch (error) {
      console.error("Error toggling featured status:", error);
      toast.error("Failed to update featured status.");
    }
  };

  const handleBulkDelete = async (type: 'users' | 'organizations' | 'teams' | 'games' | 'tournaments') => {
    const selectedIds = 
      type === 'users' ? selectedUsers : 
      type === 'organizations' ? selectedOrgs : 
      type === 'teams' ? selectedTeams :
      type === 'games' ? selectedGames : 
      selectedTournaments;

    if (selectedIds.length === 0) return;

    setConfirmData({
      title: `Delete Selected ${type.charAt(0).toUpperCase() + type.slice(1)}`,
      message: `Are you sure you want to delete ${selectedIds.length} selected ${type}? This action cannot be undone.`,
      onConfirm: async () => {
        setIsConfirmModalOpen(false);
        const loadingToast = toast.loading(`Deleting ${selectedIds.length} ${type}...`);
        try {
          const collectionName = type;
          for (const id of selectedIds) {
            await deleteDoc(doc(db, collectionName, id));
          }
          
          // Clear selection
          if (type === 'users') setSelectedUsers([]);
          if (type === 'organizations') setSelectedOrgs([]);
          if (type === 'teams') setSelectedTeams([]);
          if (type === 'games') setSelectedGames([]);
          if (type === 'tournaments') setSelectedTournaments([]);

          toast.success(`Successfully deleted ${selectedIds.length} ${type}`, { id: loadingToast });
        } catch (error) {
          console.error(`Bulk delete error for ${type}:`, error);
          toast.error(`Failed to delete some ${type}`, { id: loadingToast });
        }
      }
    });
    setIsConfirmModalOpen(true);
  };

  const handleDeactivateAccount = () => {
    setConfirmData({
      title: 'Deactivate Account',
      message: 'Are you sure you want to deactivate your account? This action is permanent and will remove your access to the platform.',
      onConfirm: async () => {
        setIsConfirmModalOpen(false);
        const loadingToast = toast.loading('Deactivating account...');
        try {
          // In a real app, you would call a cloud function or update a status
          // For now, we'll just simulate it
          await new Promise(resolve => setTimeout(resolve, 1500));
          toast.success('Account deactivated successfully. You will be logged out.', { id: loadingToast });
          // Redirect to logout or home
        } catch (error) {
          toast.error('Failed to deactivate account.', { id: loadingToast });
        }
      }
    });
    setIsConfirmModalOpen(true);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'siteIcon' | 'favicon' | 'banner') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        // Max dimensions for banners/icons to keep size down
        let MAX_WIDTH = 1920;
        let MAX_HEIGHT = 1080;

        if (type === 'banner') {
          MAX_HEIGHT = 200;
          // For banners, we prioritize height and let width be calculated based on perspective
          // but we still cap width at 1920 to avoid massive files
        } else if (type === 'siteIcon' || type === 'favicon') {
          MAX_WIDTH = 512;
          MAX_HEIGHT = 512;
        }

        if (width > MAX_WIDTH) {
          height *= MAX_WIDTH / width;
          width = MAX_WIDTH;
        }
        if (height > MAX_HEIGHT) {
          width *= MAX_HEIGHT / height;
          height = MAX_HEIGHT;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        // Compress with quality 0.7 to stay well under 1MB
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
        
        if (type === 'banner') {
          setNewBanner(prev => ({ ...prev, image: compressedBase64 }));
        } else {
          setSiteSettings(prev => ({ ...prev, [type]: compressedBase64 }));
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleOrgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const loadingToast = toast.loading(editingOrg ? 'Updating organization...' : 'Adding organization...');
    try {
      if (editingOrg) {
        await updateDoc(doc(db, 'organizations', editingOrg.id), orgForm);
        toast.success('Organization updated successfully!', { id: loadingToast });
      } else {
        await addDoc(collection(db, 'organizations'), {
          ...orgForm,
          ownerUid: user?.uid || '',
          members: [user?.uid || ''],
          createdAt: new Date().toISOString(),
          status: 'approved' // Admin added orgs are approved by default
        });
        toast.success('Organization added successfully!', { id: loadingToast });
      }
      setIsOrgModalOpen(false);
      setEditingOrg(null);
      setOrgForm({ name: '', description: '', logo: '', verified: false });
    } catch (error) {
      console.error("Org save error:", error);
      toast.error('Failed to save organization', { id: loadingToast });
    }
  };

  const handleApproveOrg = async (orgId: string) => {
    const loadingToast = toast.loading('Approving organization...');
    try {
      const orgDoc = await getDoc(doc(db, 'organizations', orgId));
      if (!orgDoc.exists()) throw new Error('Organization not found');
      const orgData = orgDoc.data() as Organization;

      await updateDoc(doc(db, 'organizations', orgId), {
        status: 'approved',
        verified: true
      });

      // Send notification to owner
      if (orgData.ownerUid) {
        await sendNotification(
          orgData.ownerUid,
          'Organization Approved! 🎊',
          `Your organization "${orgData.name}" has been approved. You can now create tournaments and manage your community.`,
          'general'
        );
      }

      toast.success('Organization approved successfully!', { id: loadingToast });
    } catch (error) {
      console.error("Org approval error:", error);
      toast.error('Failed to approve organization', { id: loadingToast });
    }
  };

  const handleRejectOrg = async (orgId: string) => {
    const loadingToast = toast.loading('Rejecting organization...');
    try {
      const orgDoc = await getDoc(doc(db, 'organizations', orgId));
      if (!orgDoc.exists()) throw new Error('Organization not found');
      const orgData = orgDoc.data() as Organization;

      await updateDoc(doc(db, 'organizations', orgId), {
        status: 'rejected',
        verified: false
      });

      // Send notification to owner
      if (orgData.ownerUid) {
        await sendNotification(
          orgData.ownerUid,
          'Organization Application Update',
          `Your application for "${orgData.name}" was not approved at this time. Please contact support for more details.`,
          'general'
        );
      }

      toast.success('Organization rejected successfully!', { id: loadingToast });
    } catch (error) {
      console.error("Org rejection error:", error);
      toast.error('Failed to reject organization', { id: loadingToast });
    }
  };

  const handleGameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const loadingToast = toast.loading(editingGame ? 'Updating game...' : 'Adding game...');
    try {
      if (editingGame) {
        await updateDoc(doc(db, 'games', editingGame.id), gameForm);
        toast.success('Game updated successfully!', { id: loadingToast });
      } else {
        await addDoc(collection(db, 'games'), {
          ...gameForm,
          createdAt: new Date().toISOString()
        });
        toast.success('Game added successfully!', { id: loadingToast });
      }
      setIsGameModalOpen(false);
      setEditingGame(null);
      setGameForm({ name: '', image: '', isActive: true });
    } catch (error) {
      console.error("Game save error:", error);
      toast.error('Failed to save game', { id: loadingToast });
    }
  };

  const handleDeleteGame = (gameId: string) => {
    setConfirmData({
      title: 'Delete Game',
      message: 'Are you sure you want to delete this game? This action cannot be undone.',
      onConfirm: async () => {
        const loadingToast = toast.loading('Deleting game...');
        try {
          await deleteDoc(doc(db, 'games', gameId));
          toast.success('Game deleted successfully!', { id: loadingToast });
          setIsConfirmModalOpen(false);
        } catch (error) {
          console.error("Game delete error:", error);
          toast.error('Failed to delete game', { id: loadingToast });
        }
      }
    });
    setIsConfirmModalOpen(true);
  };

  const handleDeleteOrg = (orgId: string) => {
    setConfirmData({
      title: 'Delete Organization',
      message: 'Are you sure you want to delete this organization? All associated data will be removed.',
      onConfirm: async () => {
        const loadingToast = toast.loading('Deleting organization...');
        try {
          await deleteDoc(doc(db, 'organizations', orgId));
          toast.success('Organization deleted successfully!', { id: loadingToast });
          setIsConfirmModalOpen(false);
        } catch (error) {
          console.error("Org delete error:", error);
          toast.error('Failed to delete organization', { id: loadingToast });
        }
      }
    });
    setIsConfirmModalOpen(true);
  };

  const handleDeleteTournament = (tournamentId: string) => {
    setConfirmData({
      title: 'Delete Tournament',
      message: 'Are you sure you want to delete this tournament? This will remove all matches and participants.',
      onConfirm: async () => {
        const loadingToast = toast.loading('Deleting tournament...');
        try {
          await deleteDoc(doc(db, 'tournaments', tournamentId));
          toast.success('Tournament deleted successfully!', { id: loadingToast });
          setIsConfirmModalOpen(false);
        } catch (error) {
          console.error("Tournament delete error:", error);
          toast.error('Failed to delete tournament', { id: loadingToast });
        }
      }
    });
    setIsConfirmModalOpen(true);
  };

  const handleSettingsSave = async (section: string) => {
    if (!profile) return;
    const loadingToast = toast.loading(`Saving ${section} settings...`);
    try {
      if (section === 'Personal' || section === 'Account') {
        const userDocRef = doc(db, 'users', profile.uid);
        const updates: any = {};
        
        if (section === 'Personal') {
          updates.username = personalProfile.name;
          updates.country = personalProfile.country;
          // Add other fields if they exist in your schema
          // updates.phone = personalProfile.phone;
          // updates.dob = personalProfile.dob;
          // updates.gender = personalProfile.gender;
        } else if (section === 'Account') {
          updates.username = accountSettings.username;
        }
        
        await updateDoc(userDocRef, updates);
      } else if (section === 'Global') {
        const siteSettingsRef = doc(db, 'settings', 'site_config');
        await setDoc(siteSettingsRef, siteSettings, { merge: true });
      } else if (section === 'Revenue') {
        const revenueSettingsRef = doc(db, 'settings', 'revenue_config');
        await setDoc(revenueSettingsRef, revenueSettings, { merge: true });
      } else if (section === 'Preferences') {
        // You could save theme/timezone/currency to user profile as well
        const userDocRef = doc(db, 'users', profile.uid);
        await updateDoc(userDocRef, {
          preferences: {
            timezone: otherSettings.timezone,
            currency: otherSettings.currency
          }
        });
      }
      
      toast.success(`${section} settings updated successfully!`, { id: loadingToast });
    } catch (error) {
      console.error(`Settings save error for ${section}:`, error);
      toast.error(`Failed to save ${section} settings.`, { id: loadingToast });
    }
  };

  const handleApprovePayment = async (request: PaymentRequest) => {
    const loadingToast = toast.loading('Approving payment...');
    try {
      await runTransaction(db, async (transaction) => {
        const walletRef = doc(db, 'wallets', request.uid);
        const userRef = doc(db, 'users', request.uid);
        
        // Execute all reads first
        const [walletDoc, userDoc] = await Promise.all([
          transaction.get(walletRef),
          transaction.get(userRef)
        ]);
        
        let currentBalance = 0;
        if (walletDoc.exists()) {
          currentBalance = walletDoc.data().balance || 0;
        }

        const newBalance = currentBalance + request.amount;

        // Execute all writes after reads
        transaction.set(walletRef, {
          uid: request.uid,
          balance: newBalance,
          lastUpdated: serverTimestamp()
        }, { merge: true });

        transaction.update(doc(db, 'payment_requests', request.id), {
          status: 'approved',
          approvedAt: serverTimestamp(),
          approvedBy: user?.uid || 'system',
          approvedByName: profile?.username || 'Admin'
        });

        // Award points for top-up: 1 point per 10 INR
        const pointsToAward = Math.floor(request.amount / 10);
        if (pointsToAward > 0 && userDoc.exists()) {
          const userData = userDoc.data() as UserProfile;
          const currentPoints = userData.points || 0;
          const currentQuarter = getCurrentQuarter();
          const quarterlyPoints = userData.quarterlyPoints || {};
          const currentQuarterPoints = quarterlyPoints[currentQuarter] || 0;

          transaction.update(userRef, {
            points: currentPoints + pointsToAward,
            [`quarterlyPoints.${currentQuarter}`]: currentQuarterPoints + pointsToAward
          });
        }
      });

      // Send notification to user
      await sendNotification(
        request.uid,
        '💰 Deposit Successful',
        `Your deposit of ${currencyCode} ${request.amount.toLocaleString()} has been approved and added to your wallet.`,
        'payment_success',
        { amount: request.amount, requestId: request.id }
      );

      // Log activity
      await logActivity(
        user?.uid || 'system',
        profile?.username || 'Admin',
        'payment_approved',
        `Approved deposit request of ${currencyCode} ${request.amount} for user ${request.username}`,
        request.amount,
        { requestId: request.id, targetUserId: request.uid, targetUsername: request.username }
      );

      toast.success('Payment approved and wallet updated!', { id: loadingToast });
    } catch (error) {
      console.error("Payment approval error:", error);
      toast.error('Failed to approve payment', { id: loadingToast });
    }
  };

  const handleRejectPayment = async (requestId: string) => {
    try {
      const request = paymentRequests.find(r => r.id === requestId);
      await updateDoc(doc(db, 'payment_requests', requestId), {
        status: 'rejected',
        rejectedAt: serverTimestamp()
      });

      // Send notification to user
      if (request) {
        await sendNotification(
          request.uid,
          'Deposit Rejected',
          `Your deposit request of ${currencyCode} ${request.amount.toLocaleString()} has been rejected.`,
          'general',
          { amount: request.amount, requestId }
        );
      }

      // Log activity
      if (request) {
        await logActivity(
          user?.uid || 'system',
          profile?.username || 'Admin',
          'payment_rejected',
          `Rejected deposit request of ${currencyCode} ${request.amount} for user ${request.username}`,
          request.amount,
          { requestId, targetUserId: request.uid, targetUsername: request.username }
        );
      }

      toast.success('Payment request rejected');
    } catch (error) {
      console.error("Payment rejection error:", error);
      toast.error('Failed to reject payment');
    }
  };

  const handleCompleteWithdrawal = async (request: WithdrawalRequest) => {
    const loadingToast = toast.loading('Completing withdrawal...');
    try {
      await updateDoc(doc(db, 'withdrawal_requests', request.id), {
        status: 'completed',
        completedAt: serverTimestamp(),
        completedBy: user?.uid || 'system',
        completedByName: profile?.username || 'Admin'
      });

      // Send notification to user
      await sendNotification(
        request.uid,
        'Withdrawal Completed',
        `Your withdrawal of ${currencyCode} ${request.amount.toLocaleString()} has been processed successfully.`,
        'withdrawal_update',
        { amount: request.amount, requestId: request.id }
      );

      // Log activity
      await logActivity(
        user?.uid || 'system',
        profile?.username || 'Admin',
        'withdrawal_completed',
        `Completed withdrawal request of ${currencyCode} ${request.amount} for user ${request.username}`,
        request.amount,
        { requestId: request.id, targetUserId: request.uid, targetUsername: request.username }
      );

      toast.success('Withdrawal marked as completed!', { id: loadingToast });
    } catch (error) {
      console.error("Withdrawal completion error:", error);
      toast.error('Failed to complete withdrawal', { id: loadingToast });
    }
  };

  const handleCreateAnnouncement = async (title: string, content: string, type: string) => {
    const loadingToast = toast.loading('Creating announcement and notifying users...');
    try {
      const announcementRef = await addDoc(collection(db, 'announcements'), {
        title,
        content,
        type,
        active: true,
        createdAt: serverTimestamp(),
        createdBy: user?.uid
      });

      // Notify all users
      const usersSnap = await getDocs(collection(db, 'users'));
      const userDocs = usersSnap.docs;
      
      // Firestore batch limit is 500 operations
      const BATCH_SIZE = 500;
      for (let i = 0; i < userDocs.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        const chunk = userDocs.slice(i, i + BATCH_SIZE);
        
        chunk.forEach(userDoc => {
          const notifRef = doc(collection(db, 'notifications'));
          batch.set(notifRef, {
            uid: userDoc.id,
            title: `📢 ${title}`,
            message: content,
            type: type, // Use the announcement type
            status: 'unread',
            data: { announcementId: announcementRef.id },
            createdAt: serverTimestamp()
          });
        });
        
        await batch.commit();
      }

      toast.success('Announcement created and all users notified!', { id: loadingToast });
    } catch (error) {
      console.error("Announcement creation error:", error);
      toast.error('Failed to create announcement', { id: loadingToast });
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'announcements', id));
      toast.success('Announcement deleted');
    } catch (error) {
      console.error("Announcement deletion error:", error);
      toast.error('Failed to delete announcement');
    }
  };

  const handleToggleAnnouncement = async (id: string, active: boolean) => {
    try {
      await updateDoc(doc(db, 'announcements', id), { active });
      toast.success(`Announcement ${active ? 'activated' : 'deactivated'}`);
    } catch (error) {
      console.error("Announcement toggle error:", error);
      toast.error('Failed to update announcement');
    }
  };

  const handleResolveDispute = async (id: string, resolution: string, status: 'resolved' | 'dismissed') => {
    const loadingToast = toast.loading('Updating dispute...');
    try {
      await updateDoc(doc(db, 'disputes', id), {
        status,
        resolution,
        resolvedBy: user?.uid,
        resolvedAt: serverTimestamp()
      });
      toast.success(`Dispute ${status}!`, { id: loadingToast });
    } catch (error) {
      console.error("Dispute resolution error:", error);
      toast.error('Failed to update dispute', { id: loadingToast });
    }
  };

  const handleAddBanner = async (image: string, link: string, title: string) => {
    const loadingToast = toast.loading(editingBannerId ? 'Updating banner...' : 'Adding banner...');
    try {
      if (editingBannerId) {
        await updateDoc(doc(db, 'banners', editingBannerId), {
          image,
          link,
          title,
          updatedAt: new Date().toISOString()
        });
        toast.success('Banner updated!', { id: loadingToast });
        setEditingBannerId(null);
      } else {
        const order = banners.length;
        await addDoc(collection(db, 'banners'), {
          image,
          link,
          title,
          active: true,
          order,
          createdAt: new Date().toISOString()
        });
        toast.success('Banner added!', { id: loadingToast });
      }
      setNewBanner({ title: '', link: '', image: '' });
    } catch (error) {
      console.error("Banner save error:", error);
      toast.error(editingBannerId ? 'Failed to update banner' : 'Failed to add banner', { id: loadingToast });
    }
  };

  const handleDeleteBanner = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'banners', id));
      toast.success('Banner deleted');
    } catch (error) {
      console.error("Banner deletion error:", error);
      toast.error('Failed to delete banner');
    }
  };

  const handleRejectWithdrawal = async (requestId: string) => {
    const loadingToast = toast.loading('Rejecting withdrawal...');
    try {
      let requestData: WithdrawalRequest | null = null;
      await runTransaction(db, async (transaction) => {
        const requestRef = doc(db, 'withdrawal_requests', requestId);
        const requestDoc = await transaction.get(requestRef);
        
        if (!requestDoc.exists()) throw new Error('Request not found');
        requestData = requestDoc.data() as WithdrawalRequest;

        // Refund the amount to wallet
        const walletRef = doc(db, 'wallets', requestData.uid);
        const walletDoc = await transaction.get(walletRef);
        
        if (walletDoc.exists()) {
          const currentBalance = walletDoc.data().balance || 0;
          transaction.update(walletRef, {
            balance: currentBalance + requestData.amount,
            lastUpdated: serverTimestamp()
          });
        }

        transaction.update(requestRef, {
          status: 'rejected',
          rejectedAt: serverTimestamp()
        });
      });

      // Log activity
      if (requestData) {
        await logActivity(
          user?.uid || 'system',
          profile?.username || 'Admin',
          'withdrawal_rejected',
          `Rejected withdrawal request of ${currencyCode} ${(requestData as WithdrawalRequest).amount} for user ${(requestData as WithdrawalRequest).username}`,
          (requestData as WithdrawalRequest).amount,
          { requestId, targetUserId: (requestData as WithdrawalRequest).uid, targetUsername: (requestData as WithdrawalRequest).username }
        );
      }

      toast.success('Withdrawal rejected and funds refunded!', { id: loadingToast });
    } catch (error) {
      console.error("Withdrawal rejection error:", error);
      toast.error('Failed to reject withdrawal', { id: loadingToast });
    }
  };

  const renderPagesManagement = () => (
    <div className="space-y-12">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <h2 className="text-2xl font-black tracking-tighter">Pages Management</h2>
          <p className="text-sm text-white/40 font-medium leading-relaxed">Create and manage static content pages like Terms and Privacy Policy.</p>
        </div>
        <Link
          to="/admin/page-builder/new"
          className="px-6 py-3 bg-emerald-500 text-black text-xs font-black uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-all flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Create Page
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {pages.length === 0 ? (
          <div className="p-12 text-center bg-white/5 rounded-3xl border border-white/5">
            <FileText className="w-12 h-12 text-white/10 mx-auto mb-4" />
            <p className="text-white/40 font-medium">No pages created yet.</p>
          </div>
        ) : (
          pages.map(page => (
            <div key={page.id} className="p-6 bg-white/5 rounded-2xl border border-white/5 flex items-center justify-between group hover:border-white/10 transition-all">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-white/5 rounded-xl flex items-center justify-center">
                  <FileText className="w-6 h-6 text-white/20" />
                </div>
                <div>
                  <h4 className="font-bold text-white/90">{page.title}</h4>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-[10px] text-white/40 font-mono">/{page.slug}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-widest ${
                      page.status === 'published' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-white/10 text-white/40'
                    }`}>
                      {page.status}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <Link
                  to={`/p/${page.slug}`}
                  target="_blank"
                  className="p-2 hover:bg-emerald-500/10 rounded-lg text-white/40 hover:text-emerald-500 transition-colors"
                  title="View Page"
                >
                  <ExternalLink className="w-4 h-4" />
                </Link>
                <Link
                  to={`/admin/page-builder/${page.id}`}
                  className="p-2 hover:bg-white/10 rounded-lg text-white/40 hover:text-white transition-colors"
                >
                  <Edit2 className="w-4 h-4" />
                </Link>
                <button 
                  onClick={() => setPageToDelete(page.id)}
                  className="p-2 hover:bg-red-500/10 rounded-lg text-white/40 hover:text-red-500 transition-colors"
                  title="Delete Page"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Page Modal */}
      {isPageModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-4xl bg-[#0A0A0A] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
          >
            <div className="p-8 border-b border-white/5 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-black tracking-tight">{editingPage ? 'Edit Page' : 'Create New Page'}</h3>
                <p className="text-xs text-white/40 font-medium mt-1">Fill in the details for your static page.</p>
              </div>
              <button onClick={() => setIsPageModalOpen(false)} className="p-2 hover:bg-white/5 rounded-full transition-colors">
                <X className="w-5 h-5 text-white/40" />
              </button>
            </div>

            <div className="p-8 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Page Title</label>
                  <input 
                    type="text" 
                    value={pageForm.title}
                    onChange={e => {
                      const title = e.target.value;
                      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                      setPageForm({...pageForm, title, slug: editingPage ? pageForm.slug : slug});
                    }}
                    placeholder="Terms & Conditions"
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Slug (URL Path)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 text-sm">/</span>
                    <input 
                      type="text" 
                      value={pageForm.slug}
                      onChange={e => setPageForm({...pageForm, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '')})}
                      placeholder="terms-and-conditions"
                      className="w-full bg-white/5 border border-white/10 rounded-xl pl-8 pr-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" 
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Page Content (HTML Supported)</label>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button 
                        onClick={() => {
                          const textarea = document.getElementById('page-content') as HTMLTextAreaElement;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const after = text.substring(end);
                          const selected = text.substring(start, end);
                          setPageForm({...pageForm, content: `${before}<b>${selected}</b>${after}`});
                        }}
                        className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                      >
                        Bold
                      </button>
                      <button 
                        onClick={() => {
                          const textarea = document.getElementById('page-content') as HTMLTextAreaElement;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const after = text.substring(end);
                          const selected = text.substring(start, end);
                          setPageForm({...pageForm, content: `${before}<i>${selected}</i>${after}`});
                        }}
                        className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                      >
                        Italic
                      </button>
                      <button 
                        onClick={() => {
                          const textarea = document.getElementById('page-content') as HTMLTextAreaElement;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const after = text.substring(end);
                          const selected = text.substring(start, end);
                          setPageForm({...pageForm, content: `${before}<u>${selected}</u>${after}`});
                        }}
                        className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                      >
                        Underline
                      </button>
                      <button 
                        onClick={() => {
                          const textarea = document.getElementById('page-content') as HTMLTextAreaElement;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const after = text.substring(end);
                          const selected = text.substring(start, end);
                          setPageForm({...pageForm, content: `${before}<h1>${selected}</h1>${after}`});
                        }}
                        className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                      >
                        H1
                      </button>
                      <button 
                        onClick={() => {
                          const textarea = document.getElementById('page-content') as HTMLTextAreaElement;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const after = text.substring(end);
                          const selected = text.substring(start, end);
                          setPageForm({...pageForm, content: `${before}<h2>${selected}</h2>${after}`});
                        }}
                        className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                      >
                        H2
                      </button>
                      <button 
                        onClick={() => {
                          const textarea = document.getElementById('page-content') as HTMLTextAreaElement;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const after = text.substring(end);
                          const selected = text.substring(start, end);
                          setPageForm({...pageForm, content: `${before}<p>${selected}</p>${after}`});
                        }}
                        className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                      >
                        Para
                      </button>
                      <button 
                        onClick={() => {
                          const textarea = document.getElementById('page-content') as HTMLTextAreaElement;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const after = text.substring(end);
                          const selected = text.substring(start, end);
                          setPageForm({...pageForm, content: `${before}<a href="#" class="text-emerald-500 hover:underline">${selected}</a>${after}`});
                        }}
                        className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                      >
                        Link
                      </button>
                    </div>
                </div>
                <textarea 
                  id="page-content"
                  value={pageForm.content}
                  onChange={e => setPageForm({...pageForm, content: e.target.value})}
                  placeholder="<h1>Terms & Conditions</h1><p>Welcome to our platform...</p>"
                  rows={12}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:outline-none focus:border-emerald-500/50 resize-none" 
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Status</label>
                <div className="flex gap-4">
                  {['draft', 'published'].map((status) => (
                    <button
                      key={status}
                      onClick={() => setPageForm({...pageForm, status: status as 'draft' | 'published'})}
                      className={`flex-1 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all border ${
                        pageForm.status === status 
                          ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-500' 
                          : 'bg-white/5 border-white/10 text-white/40 hover:border-white/20'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-8 bg-white/5 border-t border-white/5 flex gap-4">
              <button 
                onClick={() => setIsPageModalOpen(false)}
                className="flex-1 py-4 bg-white/5 text-white/60 text-xs font-black uppercase tracking-widest rounded-2xl hover:bg-white/10 transition-all"
              >
                Cancel
              </button>
              <button 
                onClick={handleSavePage}
                className="flex-1 py-4 bg-emerald-500 text-black text-xs font-black uppercase tracking-widest rounded-2xl hover:bg-emerald-400 transition-all"
              >
                {editingPage ? 'Update Page' : 'Create Page'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );

  const renderContent = () => {
    const filteredUsers = users.map(u => ({
      ...u,
      balance: wallets.find(w => w.uid === u.uid)?.balance || 0
    })).filter(u => 
      u.username?.toLowerCase().includes(userSearchQuery.toLowerCase()) ||
      u.email?.toLowerCase().includes(userSearchQuery.toLowerCase())
    );

    const filteredOrgs = organizations.filter(org => 
      org.name?.toLowerCase().includes(orgSearchQuery.toLowerCase()) ||
      org.description?.toLowerCase().includes(orgSearchQuery.toLowerCase())
    );

    const filteredTeams = teams.filter(team => 
      team.name?.toLowerCase().includes(teamSearchQuery.toLowerCase()) ||
      team.description?.toLowerCase().includes(teamSearchQuery.toLowerCase())
    );

    const filteredGames = games.map(game => ({
      ...game,
      tournamentCount: tournaments.filter(t => t.gameTitle === game.name).length
    })).filter(game => 
      game.name?.toLowerCase().includes(gameSearchQuery.toLowerCase())
    );

    const filteredTournaments = tournaments.filter(t => 
      t.name?.toLowerCase().includes(tournamentSearchQuery.toLowerCase()) ||
      t.gameTitle?.toLowerCase().includes(tournamentSearchQuery.toLowerCase())
    );

    const featuredTournaments = filteredTournaments.filter(t => t.isFeatured);
    const otherTournaments = filteredTournaments.filter(t => !t.isFeatured);

    switch (activeTab) {
      case 'analytics': {
        return <AnalyticsDashboard />;
      }
      case 'pages': {
        return renderPagesManagement();
      }
      case 'roles': {
        return (
          <div className="space-y-12">
            <RolesPermissions />
          </div>
        );
      }
      case 'health':
        return <SystemHealthDashboard />;
      case 'dashboard': {
        const totalRevenue = paymentRequests.filter(r => r.status === 'approved').reduce((acc, r) => acc + r.amount, 0);
        const totalWithdrawals = withdrawalRequests.filter(r => r.status === 'completed').reduce((acc, r) => acc + r.amount, 0);
        const profit = totalRevenue - totalWithdrawals;

        return (
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { label: 'Total Users', value: totalUsersCount.toString(), icon: Users, color: 'text-blue-500' },
                { label: 'Active Tournaments', value: tournaments.filter(t => t.status === 'ongoing' || t.status === 'upcoming').length.toString(), icon: Trophy, color: 'text-emerald-500' },
                { 
                  label: 'Revenue', 
                  value: `${currencySymbol}${totalRevenue.toLocaleString()}`, 
                  subValue: `+${currencySymbol}${profit.toLocaleString()}`,
                  icon: CurrencyIcon, 
                  color: 'text-emerald-500' 
                },
                { label: 'Pending Requests', value: (paymentRequests.filter(r => r.status === 'pending').length + withdrawalRequests.filter(r => r.status === 'pending').length).toString(), icon: Clock, color: 'text-orange-500' },
              ].map((stat, i) => (
                <div key={i} className="p-6 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <stat.icon className={`w-5 h-5 ${stat.color}`} />
                    {!stat.subValue && (
                      <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">+12%</span>
                    )}
                  </div>
                  {stat.subValue && (
                    <p className="text-xs font-black text-emerald-500 uppercase tracking-widest">{stat.subValue}</p>
                  )}
                  <p className="text-2xl font-black tracking-tight">{stat.value}</p>
                  <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">{stat.label}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Users Management */}
              <section className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Users className="w-6 h-6 text-emerald-500" />
                    <h2 className="text-xl font-bold tracking-tight">Recent Users</h2>
                  </div>
                  <button onClick={() => navigate('/admin/users')} className="text-[10px] font-black text-emerald-500 uppercase tracking-widest hover:underline">View All</button>
                </div>

                <div className="space-y-4">
                  {users.slice(0, 3).map((u) => (
                    <div key={u.uid} className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5">
                      <div className="flex items-center gap-4">
                        <img src={u.avatar} alt="" className="w-10 h-10 rounded-full" referrerPolicy="no-referrer" />
                        <div>
                          <Link to={`/profile/${u.uid}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">{u.username}</Link>
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {u.roles && u.roles.length > 0 ? (
                              u.roles.map(roleId => (
                                <span key={roleId} className="text-[8px] font-black text-emerald-500 uppercase tracking-widest">
                                  {roles.find(r => r.id === roleId)?.name || roleId}
                                </span>
                              ))
                            ) : (
                              <span className="text-[8px] text-white/20 uppercase font-bold tracking-widest">{u.role}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button className="p-2 hover:bg-white/10 rounded-lg text-white/40 transition-all">
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Tournament Moderation */}
              <section className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Trophy className="w-6 h-6 text-emerald-500" />
                    <h2 className="text-xl font-bold tracking-tight">Recent Events</h2>
                  </div>
                  <button onClick={() => navigate('/admin/tournaments')} className="text-[10px] font-black text-emerald-500 uppercase tracking-widest hover:underline">View All</button>
                </div>

                <div className="space-y-4">
                  {tournaments.slice(0, 3).map((t) => (
                    <div key={t.id} className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Link to={`/tournaments/${t.id}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">{t.name}</Link>
                          <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">{t.gameTitle}</p>
                        </div>
                        <span className={`px-2 py-1 rounded text-[10px] font-black uppercase ${
                          t.status === 'upcoming' ? 'bg-blue-500/20 text-blue-400' : 
                          t.status === 'ongoing' ? 'bg-emerald-500/20 text-emerald-400' :
                          'bg-white/10 text-white/40'
                        }`}>
                          {t.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Quick Actions & System Status */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <RotateCcw className="w-6 h-6 text-emerald-500" />
                    <h2 className="text-xl font-bold tracking-tight">Quick Actions</h2>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <button 
                    onClick={handleSeedData}
                    className="flex flex-col items-center justify-center gap-3 p-6 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl hover:bg-emerald-500/20 transition-all group"
                  >
                    <Plus className="w-6 h-6 text-emerald-500 group-hover:scale-110 transition-transform" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Seed Initial Data</span>
                  </button>
                  <Link 
                    to="/tournaments/create"
                    className="flex flex-col items-center justify-center gap-3 p-6 bg-blue-500/10 border border-blue-500/20 rounded-2xl hover:bg-blue-500/20 transition-all group"
                  >
                    <Trophy className="w-6 h-6 text-blue-500 group-hover:scale-110 transition-transform" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Create Tournament</span>
                  </Link>
                </div>
              </div>

              <div className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Shield className="w-6 h-6 text-emerald-500" />
                    <h2 className="text-xl font-bold tracking-tight">System Status</h2>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1 bg-emerald-500/10 rounded-full">
                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                    <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">Healthy</span>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/40 font-bold uppercase tracking-widest">Firestore Database</span>
                    <span className="font-black text-emerald-500 uppercase tracking-widest">Connected</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/40 font-bold uppercase tracking-widest">Auth Service</span>
                    <span className="font-black text-emerald-500 uppercase tracking-widest">Active</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/40 font-bold uppercase tracking-widest">Storage Bucket</span>
                    <span className="font-black text-emerald-500 uppercase tracking-widest">Ready</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      }
      case 'users': {
        return (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-black tracking-tighter">User Management</h2>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Total Users: {totalUsersCount}</p>
                </div>
                {selectedUsers.length > 0 && (
                  <motion.button
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    onClick={() => handleBulkDelete('users')}
                    className="flex items-center gap-2 px-4 py-2 bg-red-500 hover:bg-red-400 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete Selected ({selectedUsers.length})
                  </motion.button>
                )}
              </div>
              <div className="flex gap-2">
                <ExpandableSearch 
                  value={userSearchQuery}
                  onChange={setUserSearchQuery}
                  placeholder="Search users..."
                />
                <button className="p-2 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all">
                  <Filter className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-white/5 rounded-3xl border border-white/5">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5">
                    <th className="px-6 py-4 w-10">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                        checked={selectedUsers.length === filteredUsers.length && filteredUsers.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedUsers(filteredUsers.map(u => u.uid));
                          } else {
                            setSelectedUsers([]);
                          }
                        }}
                      />
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('username')}
                    >
                      <div className="flex items-center gap-1">
                        User <SortIcon columnKey="username" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('email')}
                    >
                      <div className="flex items-center gap-1">
                        Email <SortIcon columnKey="email" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('role')}
                    >
                      <div className="flex items-center gap-1">
                        Role <SortIcon columnKey="role" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('balance')}
                    >
                      <div className="flex items-center gap-1">
                        Balance <SortIcon columnKey="balance" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('status')}
                    >
                      <div className="flex items-center gap-1">
                        Status <SortIcon columnKey="status" />
                      </div>
                    </th>
                    <th className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {getSortedData(filteredUsers).map(u => (
                    <tr key={u.uid} className="hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <input 
                          type="checkbox" 
                          className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                          checked={selectedUsers.includes(u.uid)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedUsers(prev => [...prev, u.uid]);
                            } else {
                              setSelectedUsers(prev => prev.filter(id => id !== u.uid));
                            }
                          }}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <img src={u.avatar} className="w-8 h-8 rounded-full" referrerPolicy="no-referrer" />
                          <Link to={`/profile/${u.uid}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">
                            {u.username}
                          </Link>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs font-medium text-white/40">{u.email}</td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1">
                          {u.roles && u.roles.length > 0 ? (
                            u.roles.map(roleId => (
                              <span key={roleId} className="px-1.5 py-0.5 bg-emerald-500/10 text-emerald-500 text-[8px] font-black rounded uppercase tracking-widest border border-emerald-500/20">
                                {roles.find(r => r.id === roleId)?.name || roleId}
                              </span>
                            ))
                          ) : (
                            <span className="text-[10px] text-white/20 italic">No roles</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm font-bold text-emerald-500">
                          {currencySymbol}{(wallets.find(w => w.uid === u.uid)?.balance || 0).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2 py-1 bg-emerald-500/10 text-emerald-500 text-[10px] font-black rounded uppercase">Active</span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="relative">
                          <button 
                            onClick={() => setActiveMenu(activeMenu === u.uid ? null : u.uid)}
                            className="p-2 hover:bg-white/10 rounded-lg text-white/40"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          <AnimatePresence>
                            {activeMenu === u.uid && (
                              <>
                                <div className="fixed inset-0 z-10" onClick={() => setActiveMenu(null)} />
                                <motion.div 
                                  initial={{ opacity: 0, scale: 0.95, y: -10 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.95, y: -10 }}
                                  className="absolute right-0 mt-2 w-48 bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-20 overflow-hidden"
                                >
                                  <Link 
                                    to={`/profile/${u.uid}`}
                                    onClick={() => setActiveMenu(null)}
                                    className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-white/5 text-white/60 hover:text-white transition-colors"
                                  >
                                    <Eye className="w-4 h-4" /> View Details
                                  </Link>
                                  <button 
                                    onClick={() => { 
                                      setActiveMenu(null); 
                                      setSelectedUserForManage(u);
                                      setManageUserTab('roles');
                                      setSelectedUserForRole(u);
                                      setUserRoles(u.roles || []);
                                      setSelectedUserForEdit(u);
                                      setEditUserForm({
                                        username: u.username || '',
                                        fullName: u.fullName || '',
                                        email: u.email || '',
                                        phone: u.phone || '',
                                        dob: u.dob || '',
                                        gender: u.gender || '',
                                        country: u.country || '',
                                        bio: u.bio || ''
                                      });
                                      setSelectedUserForBalance(u);
                                      setBalanceAmount(0);
                                      setBalanceAction('add');
                                      setBalanceNote('');
                                      setUserToReset(u);
                                      setResetOptions({
                                        wallet: true,
                                        stats: true,
                                        transactions: true,
                                        history: true,
                                        gameAccounts: true,
                                        notifications: true,
                                        follows: true,
                                        achievements: true
                                      });
                                      setIsManageUserModalOpen(true);
                                    }} 
                                    className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-blue-500/10 text-blue-400/60 hover:text-blue-400 transition-colors border-t border-white/5"
                                  >
                                    <User className="w-4 h-4" /> Manage User
                                  </button>
                                </motion.div>
                              </>
                            )}
                          </AnimatePresence>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Load More Button */}
            {hasNextUsersPage && (
              <div className="flex justify-center pt-8">
                <button
                  onClick={() => fetchNextUsersPage()}
                  disabled={isFetchingNextUsersPage}
                  className="px-8 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {isFetchingNextUsersPage ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                  {isFetchingNextUsersPage ? 'Loading...' : 'Load More Users'}
                </button>
              </div>
            )}
          </div>
        );
      }
      case 'teams': {
        return (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-black tracking-tighter">Teams</h2>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Total Teams: {totalTeamsCount}</p>
                </div>
                {selectedTeams.length > 0 && (
                  <motion.button
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    onClick={() => handleBulkDelete('teams')}
                    className="flex items-center gap-2 px-4 py-2 bg-red-500 hover:bg-red-400 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete Selected ({selectedTeams.length})
                  </motion.button>
                )}
              </div>
              <div className="flex gap-2">
                <ExpandableSearch 
                  value={teamSearchQuery}
                  onChange={setTeamSearchQuery}
                  placeholder="Search teams..."
                />
              </div>
            </div>
            <div className="bg-white/5 rounded-3xl border border-white/5 overflow-hidden">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5">
                    <th className="px-6 py-4 w-10">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                        checked={selectedTeams.length === teams.length && teams.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedTeams(teams.map(t => t.id));
                          } else {
                            setSelectedTeams([]);
                          }
                        }}
                      />
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('name')}
                    >
                      <div className="flex items-center gap-1">
                        Team <SortIcon columnKey="name" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('members.length')}
                    >
                      <div className="flex items-center gap-1">
                        Members <SortIcon columnKey="members.length" />
                      </div>
                    </th>
                    <th className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest">Created By</th>
                    <th className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {getSortedData(filteredTeams).map(team => (
                    <tr key={team.id} className="hover:bg-white/5 transition-colors group">
                      <td className="px-6 py-4">
                        <input 
                          type="checkbox" 
                          className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                          checked={selectedTeams.includes(team.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedTeams(prev => [...prev, team.id]);
                            } else {
                              setSelectedTeams(prev => prev.filter(id => id !== team.id));
                            }
                          }}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center overflow-hidden border border-white/5">
                            {team.avatar ? (
                              <img src={team.avatar} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              <Users className="w-5 h-5 text-white/20" />
                            )}
                          </div>
                          <div>
                            <Link to={`/teams/${team.id}/${encodeURIComponent(team.name.toLowerCase().replace(/\s+/g, '-'))}/overview`}>
                              <p className="text-sm font-bold text-white hover:text-emerald-500 transition-colors">{team.name}</p>
                            </Link>
                            <p className="text-[10px] text-white/40 font-medium uppercase tracking-widest">ID: {team.id.slice(0, 8)}...</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{team.members?.length || 0}</span>
                          <span className="text-[10px] text-white/20 font-black uppercase tracking-widest">Members</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {team.ownerUid ? (
                          <Link to={`/profile/${team.ownerUid}`} className="flex items-center gap-2 group/owner">
                            <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center overflow-hidden">
                              {users.find(u => u.uid === team.ownerUid)?.avatar ? (
                                <img src={users.find(u => u.uid === team.ownerUid)?.avatar} className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-3 h-3 text-white/20" />
                              )}
                            </div>
                            <span className="text-xs font-bold text-white/60 group-hover/owner:text-emerald-500 transition-colors">
                              {users.find(u => u.uid === team.ownerUid)?.username || 'Unknown'}
                            </span>
                          </Link>
                        ) : (
                          <span className="text-xs font-bold text-white/20 italic">No Owner</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Link 
                            to={`/teams/${team.id}/${encodeURIComponent(team.name.toLowerCase().replace(/\s+/g, '-'))}/overview`}
                            className="p-2 bg-white/5 hover:bg-emerald-500 text-white/40 hover:text-black rounded-xl transition-all"
                            title="View Team"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>
                          <button 
                            onClick={() => {
                              setTeamToDelete(team);
                              setIsDeleteTeamModalOpen(true);
                            }}
                            className="p-2 bg-white/5 hover:bg-red-500 text-white/40 hover:text-white rounded-xl transition-all"
                            title="Delete Team"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredTeams.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center">
                        <div className="flex flex-col items-center gap-2 opacity-20">
                          <Users className="w-12 h-12" />
                          <p className="text-sm font-bold uppercase tracking-widest">No teams found</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Load More Button */}
            {hasNextTeamsPage && (
              <div className="flex justify-center pt-8">
                <button
                  onClick={() => fetchNextTeamsPage()}
                  disabled={isFetchingNextTeamsPage}
                  className="px-8 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {isFetchingNextTeamsPage ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                  {isFetchingNextTeamsPage ? 'Loading...' : 'Load More Teams'}
                </button>
              </div>
            )}
          </div>
        );
      }
      case 'organizations': {
        return (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-black tracking-tighter">Organizations</h2>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Total Organizations: {totalOrgsCount}</p>
                </div>
                {selectedOrgs.length > 0 && (
                  <motion.button
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    onClick={() => handleBulkDelete('organizations')}
                    className="flex items-center gap-2 px-4 py-2 bg-red-500 hover:bg-red-400 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete Selected ({selectedOrgs.length})
                  </motion.button>
                )}
              </div>
              <div className="flex gap-2">
                <ExpandableSearch 
                  value={orgSearchQuery}
                  onChange={setOrgSearchQuery}
                  placeholder="Search organizations..."
                />
                <button 
                  onClick={() => {
                    setEditingOrg(null);
                    setOrgForm({ name: '', description: '', logo: '', verified: false });
                    setIsOrgModalOpen(true);
                  }}
                  className="flex items-center gap-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all"
                >
                  <Plus className="w-4 h-4" />
                  Add Organization
                </button>
              </div>
            </div>
            <div className="bg-white/5 rounded-3xl border border-white/5">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5">
                    <th className="px-6 py-4 w-10">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                        checked={selectedOrgs.length === organizations.length && organizations.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedOrgs(organizations.map(o => o.id));
                          } else {
                            setSelectedOrgs([]);
                          }
                        }}
                      />
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('name')}
                    >
                      <div className="flex items-center gap-1">
                        Organization <SortIcon columnKey="name" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('status')}
                    >
                      <div className="flex items-center gap-1">
                        Status <SortIcon columnKey="status" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('members.length')}
                    >
                      <div className="flex items-center gap-1">
                        Members <SortIcon columnKey="members.length" />
                      </div>
                    </th>
                    <th className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest">Created By</th>
                    <th className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {getSortedData(filteredOrgs).map(org => (
                    <tr key={org.id} className="hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <input 
                          type="checkbox" 
                          className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                          checked={selectedOrgs.includes(org.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedOrgs(prev => [...prev, org.id]);
                            } else {
                              setSelectedOrgs(prev => prev.filter(id => id !== org.id));
                            }
                          }}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-white/10 rounded flex items-center justify-center overflow-hidden">
                            {org.logo ? <img src={org.logo} className="w-full h-full object-cover" /> : <Building2 className="w-4 h-4 text-white/20" />}
                          </div>
                          <Link to={`/organization/${org.id}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">
                            {org.name}
                          </Link>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {org.status === 'approved' ? (
                          <span className="px-2 py-1 bg-emerald-500/10 text-emerald-500 text-[10px] font-black rounded uppercase">Approved</span>
                        ) : org.status === 'rejected' ? (
                          <span className="px-2 py-1 bg-red-500/10 text-red-500 text-[10px] font-black rounded uppercase">Rejected</span>
                        ) : (
                          <span className="px-2 py-1 bg-orange-500/10 text-orange-500 text-[10px] font-black rounded uppercase">Pending</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs font-medium text-white/60">{org.members.length}</td>
                      <td className="px-6 py-4">
                        {org.ownerUid ? (
                          <Link to={`/profile/${org.ownerUid}`} className="flex items-center gap-2 group/owner">
                            <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center overflow-hidden">
                              {users.find(u => u.uid === org.ownerUid)?.avatar ? (
                                <img src={users.find(u => u.uid === org.ownerUid)?.avatar} className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-3 h-3 text-white/20" />
                              )}
                            </div>
                            <span className="text-xs font-bold text-white/60 group-hover/owner:text-emerald-500 transition-colors">
                              {users.find(u => u.uid === org.ownerUid)?.username || 'Unknown'}
                            </span>
                          </Link>
                        ) : (
                          <span className="text-xs font-bold text-white/20 italic">No Owner</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          {org.status === 'pending' && (
                            <>
                              <button 
                                onClick={() => handleApproveOrg(org.id)}
                                className="p-2 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-500 hover:text-black rounded-lg transition-all"
                                title="Approve"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => handleRejectOrg(org.id)}
                                className="p-2 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white rounded-lg transition-all"
                                title="Reject"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <div className="relative">
                            <button 
                              onClick={() => setActiveMenu(activeMenu === org.id ? null : org.id)}
                              className="p-2 hover:bg-white/10 rounded-lg text-white/40"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                            <AnimatePresence>
                              {activeMenu === org.id && (
                                <>
                                  <div className="fixed inset-0 z-10" onClick={() => setActiveMenu(null)} />
                                  <motion.div 
                                    initial={{ opacity: 0, scale: 0.95, y: -10 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.95, y: -10 }}
                                    className="absolute right-0 mt-2 w-48 bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-20 overflow-hidden"
                                  >
                                    <button 
                                      onClick={() => {
                                        setSelectedOrgForDetails(org);
                                        setIsOrgDetailsModalOpen(true);
                                        setActiveMenu(null);
                                      }}
                                      className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-white/5 text-white/60 hover:text-white transition-colors"
                                    >
                                      <Eye className="w-4 h-4" /> View Details
                                    </button>
                                    <button 
                                      onClick={() => {
                                        setEditingOrg(org);
                                        setOrgForm({ name: org.name, description: org.description || '', logo: org.logo || '', verified: org.verified });
                                        setIsOrgModalOpen(true);
                                        setActiveMenu(null);
                                      }}
                                      className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-white/5 text-white/60 hover:text-white transition-colors border-t border-white/5"
                                    >
                                      <Edit2 className="w-4 h-4" /> Edit Org
                                    </button>
                                    <button 
                                      onClick={() => {
                                        handleDeleteOrg(org.id);
                                        setActiveMenu(null);
                                      }}
                                      className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-red-500/10 text-red-400/60 hover:text-red-400 transition-colors"
                                    >
                                      <Trash2 className="w-4 h-4" /> Delete
                                    </button>
                                  </motion.div>
                                </>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Load More Button */}
            {hasNextOrgsPage && (
              <div className="flex justify-center pt-8">
                <button
                  onClick={() => fetchNextOrgsPage()}
                  disabled={isFetchingNextOrgsPage}
                  className="px-8 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {isFetchingNextOrgsPage ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                  {isFetchingNextOrgsPage ? 'Loading...' : 'Load More Organizations'}
                </button>
              </div>
            )}
          </div>
        );
      }
      case 'games': {
        return (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-black tracking-tighter">Games</h2>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Total Games: {totalGamesCount}</p>
                </div>
                {selectedGames.length > 0 && (
                  <motion.button
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    onClick={() => handleBulkDelete('games')}
                    className="flex items-center gap-2 px-4 py-2 bg-red-500 hover:bg-red-400 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete Selected ({selectedGames.length})
                  </motion.button>
                )}
              </div>
              <div className="flex gap-2">
                <ExpandableSearch 
                  value={gameSearchQuery}
                  onChange={setGameSearchQuery}
                  placeholder="Search games..."
                />
                <button 
                  onClick={() => {
                    setEditingGame(null);
                    setGameForm({ name: '', image: '', isActive: true });
                    setIsGameModalOpen(true);
                  }}
                  className="flex items-center gap-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all"
                >
                  <Plus className="w-4 h-4" />
                  Add Game
                </button>
              </div>
            </div>
            <div className="bg-white/5 rounded-3xl border border-white/5">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5">
                    <th className="px-6 py-4 w-10">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                        checked={selectedGames.length === games.length && games.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedGames(games.map(g => g.id));
                          } else {
                            setSelectedGames([]);
                          }
                        }}
                      />
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('name')}
                    >
                      <div className="flex items-center gap-1">
                        Game <SortIcon columnKey="name" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('tournamentCount')}
                    >
                      <div className="flex items-center gap-1">
                        Tournaments <SortIcon columnKey="tournamentCount" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('isActive')}
                    >
                      <div className="flex items-center gap-1">
                        Status <SortIcon columnKey="isActive" />
                      </div>
                    </th>
                    <th 
                      className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                      onClick={() => handleSort('createdAt')}
                    >
                      <div className="flex items-center gap-1">
                        Created At <SortIcon columnKey="createdAt" />
                      </div>
                    </th>
                    <th className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {getSortedData(filteredGames).map(game => (
                    <tr key={game.id} className="hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <input 
                          type="checkbox" 
                          className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                          checked={selectedGames.includes(game.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedGames(prev => [...prev, game.id]);
                            } else {
                              setSelectedGames(prev => prev.filter(id => id !== game.id));
                            }
                          }}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-8 bg-white/10 rounded flex items-center justify-center overflow-hidden">
                            <img src={game.image} className="w-full h-full object-cover" />
                          </div>
                          <span className="text-sm font-bold">{game.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2 py-1 bg-white/5 text-white/60 text-[10px] font-black rounded uppercase border border-white/10">
                          {tournaments.filter(t => t.gameTitle === game.name).length} Events
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded text-[10px] font-black uppercase ${
                          game.isActive !== false ? 'bg-emerald-500/20 text-emerald-500' : 'bg-red-500/20 text-red-400'
                        }`}>
                          {game.isActive !== false ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs font-medium text-white/40">
                        {game.createdAt ? safeFormat(game.createdAt, 'MMM dd, yyyy') : 'N/A'}
                      </td>
                      <td className="px-6 py-4">
                        <div className="relative">
                          <button 
                            onClick={() => setActiveMenu(activeMenu === game.id ? null : game.id)}
                            className="p-2 hover:bg-white/10 rounded-lg text-white/40"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          <AnimatePresence>
                            {activeMenu === game.id && (
                              <>
                                <div className="fixed inset-0 z-10" onClick={() => setActiveMenu(null)} />
                                <motion.div 
                                  initial={{ opacity: 0, scale: 0.95, y: -10 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.95, y: -10 }}
                                  className="absolute right-0 mt-2 w-48 bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-20 overflow-hidden"
                                >
                                  <button 
                                    onClick={() => {
                                      setEditingGame(game);
                                      setGameForm({ name: game.name, image: game.image, isActive: game.isActive !== false });
                                      setIsGameModalOpen(true);
                                      setActiveMenu(null);
                                    }}
                                    className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-white/5 text-white/60 hover:text-white transition-colors"
                                  >
                                    <Edit2 className="w-4 h-4" /> Edit Game
                                  </button>
                                  <button 
                                    onClick={() => {
                                      handleDeleteGame(game.id);
                                      setActiveMenu(null);
                                    }}
                                    className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-red-500/10 text-red-400/60 hover:text-red-400 transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" /> Delete
                                  </button>
                                </motion.div>
                              </>
                            )}
                          </AnimatePresence>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Load More Button */}
            {hasNextGamesPage && (
              <div className="flex justify-center pt-8">
                <button
                  onClick={() => fetchNextGamesPage()}
                  disabled={isFetchingNextGamesPage}
                  className="px-8 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {isFetchingNextGamesPage ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                  {isFetchingNextGamesPage ? 'Loading...' : 'Load More Games'}
                </button>
              </div>
            )}
          </div>
        );
      }
      case 'tournaments': {
        const runningTournaments = tournaments.filter(t => t.status === 'ongoing');
        const otherTournaments = tournaments.filter(t => t.status !== 'ongoing');

        return (
          <div className="space-y-12">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-black tracking-tighter">Tournaments</h2>
                  <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Total Tournaments: {totalTournamentsCount}</p>
                </div>
                {selectedTournaments.length > 0 && (
                  <motion.button
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    onClick={() => handleBulkDelete('tournaments')}
                    className="flex items-center gap-2 px-4 py-2 bg-red-500 hover:bg-red-400 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete Selected ({selectedTournaments.length})
                  </motion.button>
                )}
              </div>
              <div className="flex gap-2">
                <ExpandableSearch 
                  value={tournamentSearchQuery}
                  onChange={setTournamentSearchQuery}
                  placeholder="Search tournaments..."
                />
                <Link 
                  to="/create-tournament"
                  className="flex items-center gap-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all"
                >
                  <Plus className="w-4 h-4" />
                  Add Tournament
                </Link>
              </div>
            </div>

            {runningTournaments.length > 0 && (
              <section className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                  <h3 className="text-lg font-bold uppercase tracking-tight">Currently Running</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {runningTournaments.map(t => (
                    <div key={t.id} className="p-6 bg-emerald-500/5 border border-emerald-500/20 rounded-3xl space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">Ongoing</span>
                        <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">{t.gameTitle}</span>
                      </div>
                      <h4 className="text-xl font-bold uppercase tracking-tight">{t.name}</h4>
                      <div className="flex items-center justify-between text-xs text-white/40">
                        <span>{t.participants.length} / {t.maxParticipants} Players</span>
                        <span>{currencySymbol}{t.prizePool} Pool</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <Link to={`/tournament/${t.id}`} className="py-3 bg-white/5 hover:bg-white/10 text-white text-center text-xs font-black uppercase rounded-xl transition-all">Manage</Link>
                        {isSuperAdmin && (
                          <Link 
                            to={`/tournament/${t.id}?tab=results&action=record`}
                            className="py-3 bg-emerald-500 text-black text-center text-xs font-black uppercase rounded-xl hover:bg-emerald-400 transition-all"
                          >
                            Record Result
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-6">
              <h3 className="text-lg font-bold uppercase tracking-tight">All Events</h3>
              <div className="bg-white/5 rounded-3xl border border-white/5">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-white/5 bg-white/5">
                      <th className="px-6 py-4 w-10">
                        <input 
                          type="checkbox" 
                          className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                          checked={selectedTournaments.length === otherTournaments.length && otherTournaments.length > 0}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedTournaments(otherTournaments.map(t => t.id));
                            } else {
                              setSelectedTournaments([]);
                            }
                          }}
                        />
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('name')}
                      >
                        <div className="flex items-center gap-1">
                          Tournament <SortIcon columnKey="name" />
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('gameTitle')}
                      >
                        <div className="flex items-center gap-1">
                          Game <SortIcon columnKey="gameTitle" />
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('status')}
                      >
                        <div className="flex items-center gap-1">
                          Status <SortIcon columnKey="status" />
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('startDate')}
                      >
                        <div className="flex items-center gap-1">
                          Date <SortIcon columnKey="startDate" />
                        </div>
                      </th>
                      {isSuperAdmin && (
                        <th 
                          className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                          onClick={() => handleSort('featured')}
                        >
                          <div className="flex items-center gap-1">
                            Featured <SortIcon columnKey="featured" />
                          </div>
                        </th>
                      )}
                      <th className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {getSortedData(otherTournaments).map(t => (
                      <tr key={t.id} className="hover:bg-white/5 transition-colors">
                        <td className="px-6 py-4">
                          <input 
                            type="checkbox" 
                            className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500"
                            checked={selectedTournaments.includes(t.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedTournaments(prev => [...prev, t.id]);
                              } else {
                                setSelectedTournaments(prev => prev.filter(id => id !== t.id));
                              }
                            }}
                          />
                        </td>
                        <td className="px-6 py-4">
                          <Link to={`/tournament/${t.id}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">{t.name}</Link>
                        </td>
                        <td className="px-6 py-4 text-xs font-medium text-white/60">{t.gameTitle}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded text-[10px] font-black uppercase ${
                            t.status === 'upcoming' ? 'bg-blue-500/20 text-blue-400' : 
                            t.status === 'completed' ? 'bg-white/10 text-white/40' :
                            'bg-red-500/20 text-red-400'
                          }`}>
                            {t.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-xs font-medium text-white/40">
                          {safeFormat(t.startDate, 'MMM dd, yyyy')}
                        </td>
                        {isSuperAdmin && (
                          <td className="px-6 py-4">
                            <button 
                              onClick={() => handleToggleFeatured(t.id, !!t.isFeatured)}
                              className={`p-2 rounded-lg transition-all ${t.isFeatured ? 'bg-emerald-500/20 text-emerald-500' : 'bg-white/5 text-white/20 hover:text-white'}`}
                            >
                              <Star className={`w-4 h-4 ${t.isFeatured ? 'fill-emerald-500' : ''}`} />
                            </button>
                          </td>
                        )}
                        <td className="px-6 py-4">
                          <div className="relative">
                            <button 
                              onClick={() => setActiveMenu(activeMenu === t.id ? null : t.id)}
                              className="p-2 hover:bg-white/10 rounded-lg text-white/40"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                            <AnimatePresence>
                              {activeMenu === t.id && (
                                <>
                                  <div className="fixed inset-0 z-10" onClick={() => setActiveMenu(null)} />
                                  <motion.div 
                                    initial={{ opacity: 0, scale: 0.95, y: -10 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.95, y: -10 }}
                                    className="absolute right-0 mt-2 w-48 bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-20 overflow-hidden"
                                  >
                                    <Link 
                                      to={`/tournament/${t.id}`}
                                      className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-white/5 text-white/60 hover:text-white transition-colors"
                                    >
                                      <Eye className="w-4 h-4" /> View Details
                                    </Link>
                                    <Link 
                                      to={`/edit-tournament/${t.id}`}
                                      className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-white/5 text-white/60 hover:text-white transition-colors"
                                    >
                                      <Edit2 className="w-4 h-4" /> Edit Tournament
                                    </Link>
                                    <button 
                                      onClick={() => {
                                        handleDeleteTournament(t.id);
                                        setActiveMenu(null);
                                      }}
                                      className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight hover:bg-red-500/10 text-red-400/60 hover:text-red-400 transition-colors"
                                    >
                                      <Trash2 className="w-4 h-4" /> Delete
                                    </button>
                                  </motion.div>
                                </>
                              )}
                            </AnimatePresence>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Load More Button */}
              {hasNextTournamentsPage && (
                <div className="flex justify-center pt-8">
                  <button
                    onClick={() => fetchNextTournamentsPage()}
                    disabled={isFetchingNextTournamentsPage}
                    className="px-8 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    {isFetchingNextTournamentsPage ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                    {isFetchingNextTournamentsPage ? 'Loading...' : 'Load More Tournaments'}
                  </button>
                </div>
              )}
            </section>
          </div>
        );
      }
      case 'disputes': {
        return (
          <div className="space-y-12">
            <div className="space-y-2">
              <h2 className="text-2xl font-black tracking-tighter">Match Disputes</h2>
              <p className="text-sm text-white/40 font-medium leading-relaxed">Review and resolve match result disputes reported by players.</p>
            </div>

            <div className="grid grid-cols-1 gap-6">
              {disputes.length === 0 ? (
                <div className="py-20 text-center border border-dashed border-white/10 rounded-[40px] space-y-4">
                  <AlertTriangle className="w-12 h-12 text-white/10 mx-auto" />
                  <p className="text-white/40 uppercase font-bold tracking-widest text-xs">No active disputes</p>
                </div>
              ) : (
                disputes.map(dispute => (
                  <div key={dispute.id} className="p-8 bg-white/5 border border-white/5 rounded-[32px] space-y-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                          dispute.status === 'pending' ? 'bg-yellow-500/10 text-yellow-500' :
                          dispute.status === 'resolved' ? 'bg-emerald-500/10 text-emerald-500' :
                          'bg-white/10 text-white/40'
                        }`}>
                          <AlertTriangle className="w-6 h-6" />
                        </div>
                        <div>
                          <h4 className="text-lg font-bold uppercase tracking-tight">Match Dispute #{dispute.matchId.slice(-6)}</h4>
                          <p className="text-xs text-white/40 font-medium">Reported by {dispute.reporterUid.slice(-6)} • {safeFormat(dispute.createdAt, 'MMM dd, HH:mm')}</p>
                        </div>
                      </div>
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
                        dispute.status === 'pending' ? 'bg-yellow-500/20 text-yellow-500' :
                        dispute.status === 'resolved' ? 'bg-emerald-500/20 text-emerald-500' :
                        'bg-white/10 text-white/40'
                      }`}>
                        {dispute.status}
                      </span>
                    </div>

                    <div className="p-6 bg-black/20 rounded-2xl space-y-4">
                      <div className="space-y-1">
                        <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">Reason for Dispute</span>
                        <p className="text-sm text-white/80 leading-relaxed">{dispute.reason}</p>
                      </div>
                      {dispute.proofUrl && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">Proof Provided</span>
                          <a 
                            href={dispute.proofUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="block w-full max-w-md aspect-video bg-white/5 rounded-xl overflow-hidden border border-white/10 hover:border-emerald-500/50 transition-all group"
                          >
                            <img src={dispute.proofUrl} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          </a>
                        </div>
                      )}
                    </div>

                    {dispute.status === 'pending' && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Resolution Note</label>
                          <textarea 
                            value={disputeResolution[dispute.id] || ''}
                            onChange={e => setDisputeResolution({...disputeResolution, [dispute.id]: e.target.value})}
                            placeholder="Explain the resolution..."
                            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50 h-24 resize-none" 
                          />
                        </div>
                        <div className="flex gap-3">
                          <button 
                            onClick={() => handleResolveDispute(dispute.id, disputeResolution[dispute.id] || '', 'dismissed')}
                            className="flex-1 py-3 bg-white/5 hover:bg-red-500/10 text-white/40 hover:text-red-400 text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all"
                          >
                            Dismiss Dispute
                          </button>
                          <button 
                            onClick={() => handleResolveDispute(dispute.id, disputeResolution[dispute.id] || '', 'resolved')}
                            className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-black text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                          >
                            Resolve Dispute
                          </button>
                        </div>
                      </div>
                    )}

                    {dispute.status !== 'pending' && dispute.resolution && (
                      <div className="p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-2xl">
                        <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest block mb-1">Resolution</span>
                        <p className="text-sm text-white/60 italic">"{dispute.resolution}"</p>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        );
      }
      case 'content': {
        return (
          <div className="space-y-12">
            <div className="space-y-2">
              <h2 className="text-2xl font-black tracking-tighter">Content Management</h2>
              <p className="text-sm text-white/40 font-medium leading-relaxed">Manage home screen banners and other visual content.</p>
            </div>

            {/* Add/Edit Banner */}
            <section className="p-8 bg-white/5 rounded-[32px] border border-white/5 space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold uppercase tracking-tight">
                  {editingBannerId ? 'Edit Home Banner' : 'Add Home Banner'}
                </h3>
                {editingBannerId && (
                  <button 
                    onClick={() => {
                      setEditingBannerId(null);
                      setNewBanner({ title: '', link: '', image: '' });
                    }}
                    className="text-xs font-bold text-white/40 hover:text-white uppercase tracking-widest"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Banner Title</label>
                    <input 
                      type="text" 
                      value={newBanner.title}
                      onChange={e => setNewBanner({...newBanner, title: e.target.value})}
                      placeholder="Season 5 Launch"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Link URL</label>
                    <input 
                      type="text" 
                      value={newBanner.link}
                      onChange={e => setNewBanner({...newBanner, link: e.target.value})}
                      placeholder="/tournament/..."
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" 
                    />
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Banner Image</label>
                    <div className="flex gap-4">
                      <div className="flex-1 relative group">
                        <input 
                          type="file" 
                          accept="image/*"
                          onChange={e => handleFileUpload(e, 'banner')}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        />
                        <div className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm flex items-center gap-3 group-hover:border-emerald-500/50 transition-colors">
                          <Upload className="w-4 h-4 text-white/20" />
                          <span className="text-white/40">Browse Image...</span>
                        </div>
                      </div>
                      {newBanner.image && (
                        <div className="w-12 h-12 bg-white/5 rounded-xl border border-white/10 overflow-hidden">
                          <img src={newBanner.image} className="w-full h-full object-cover" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <button 
                onClick={() => {
                  handleAddBanner(newBanner.image, newBanner.link, newBanner.title);
                }}
                disabled={!newBanner.image}
                className="w-full py-4 bg-emerald-500 text-black text-xs font-black uppercase tracking-widest rounded-2xl hover:bg-emerald-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {editingBannerId ? 'Update Banner' : 'Add Banner'}
              </button>
            </section>

            {/* Banner List */}
            <section className="space-y-6">
              <h3 className="text-lg font-bold uppercase tracking-tight">Active Banners</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {banners.length === 0 ? (
                  <div className="col-span-2 p-12 text-center border border-dashed border-white/10 rounded-3xl">
                    <p className="text-sm text-white/20 font-bold uppercase tracking-widest">No banners found</p>
                  </div>
                ) : (
                  banners.map(banner => (
                    <div key={banner.id} className="group relative aspect-video bg-white/5 rounded-3xl overflow-hidden border border-white/5">
                      <img src={banner.image} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent p-6 flex flex-col justify-end">
                        <h4 className="text-lg font-bold uppercase tracking-tight">{banner.title}</h4>
                        <p className="text-xs text-white/40 font-medium">{banner.link}</p>
                      </div>
                      <div className="absolute top-4 right-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                          onClick={() => {
                            setEditingBannerId(banner.id);
                            setNewBanner({
                              title: banner.title || '',
                              link: banner.link || '',
                              image: banner.image || ''
                            });
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="p-2 bg-emerald-500 text-black rounded-lg hover:bg-emerald-400"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => handleDeleteBanner(banner.id)}
                          className="p-2 bg-red-500 text-white rounded-lg hover:bg-red-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        );
      }
      default:
        return (
          <div className="py-20 text-center border border-dashed border-white/10 rounded-[40px] space-y-4">
            <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto">
              <Settings className="w-8 h-8 text-white/10" />
            </div>
            <h3 className="text-xl font-bold uppercase tracking-tight">{(activeTab as string).charAt(0).toUpperCase() + (activeTab as string).slice(1)} Module</h3>
            <p className="text-white/40 max-w-xs mx-auto">This administrative module is currently under development.</p>
          </div>
        );
      case 'settings': {
        return (
          <div className="space-y-12 max-w-4xl">
            <div className="space-y-2">
              <h2 className="text-2xl font-black tracking-tighter">Settings</h2>
              <p className="text-sm text-white/40 font-medium leading-relaxed">Manage your personal profile, account preferences, and global site configurations.</p>
            </div>

            <div className="space-y-8">
              {/* Preferences Settings */}
              <section className="p-8 bg-white/5 rounded-[32px] border border-white/5 space-y-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center">
                      <Globe className="w-5 h-5 text-blue-500" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold uppercase tracking-tight">User Preferences</h3>
                      <p className="text-xs text-white/40 font-medium">Configure your personal display preferences.</p>
                    </div>
                  </div>
                  <button onClick={() => handleSettingsSave('Preferences')} className="px-6 py-2 bg-emerald-500 text-black rounded-xl text-[10px] font-black uppercase tracking-widest transition-all">Save Preferences</button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Timezone</label>
                    <select 
                      value={otherSettings.timezone} 
                      onChange={e => setOtherSettings({...otherSettings, timezone: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50"
                    >
                      <option value="UTC">UTC (Universal Time)</option>
                      <option value="Asia/Kolkata">IST (India Standard Time)</option>
                      <option value="America/New_York">EST (Eastern Standard Time)</option>
                      <option value="Europe/London">GMT (Greenwich Mean Time)</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Preferred Currency</label>
                    <select 
                      value={otherSettings.currency} 
                      onChange={e => setOtherSettings({...otherSettings, currency: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50"
                    >
                      <option value="USD">USD ($) - US Dollar</option>
                      <option value="INR">INR (₹) - Indian Rupee</option>
                      <option value="EUR">EUR (€) - Euro</option>
                      <option value="GBP">GBP (£) - British Pound</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* Superadmin Settings */}
              {isSuperAdmin && (
                <section className="p-8 bg-white/5 rounded-[32px] border border-white/5 space-y-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center">
                      <ShieldAlert className="w-5 h-5 text-emerald-500" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold uppercase tracking-tight">Superadmin Global Settings</h3>
                      <p className="text-xs text-white/40 font-medium">Configure platform-wide branding and metadata.</p>
                    </div>
                  </div>
                  <button onClick={() => handleSettingsSave('Global')} className="px-6 py-2 bg-emerald-500 text-black rounded-xl text-[10px] font-black uppercase tracking-widest transition-all">Save Global Changes</button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Site Name (Text)</label>
                      <input type="text" value={siteSettings.siteText} onChange={e => setSiteSettings({...siteSettings, siteText: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Site Title (Meta)</label>
                      <input type="text" value={siteSettings.siteTitle} onChange={e => setSiteSettings({...siteSettings, siteTitle: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" />
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Site Icon (Logo)</label>
                      <div className="flex gap-4">
                        <div className="flex-1 relative group">
                          <input 
                            type="file" 
                            accept="image/*"
                            onChange={e => handleFileUpload(e, 'siteIcon')}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                          />
                          <div className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm flex items-center gap-3 group-hover:border-emerald-500/50 transition-colors">
                            <Upload className="w-4 h-4 text-white/20" />
                            <span className="text-white/40">Browse Logo...</span>
                          </div>
                        </div>
                        <div 
                          onClick={() => setSiteSettings({...siteSettings, siteIcon: ''})}
                          className="w-12 h-12 bg-white/5 rounded-xl border border-white/10 flex items-center justify-center overflow-hidden cursor-pointer hover:border-red-500/50 transition-all group/icon"
                          title="Click to remove icon"
                        >
                          {siteSettings.siteIcon ? (
                            <div className="relative w-full h-full">
                              <img src={siteSettings.siteIcon} className="w-full h-full object-cover" />
                              <div className="absolute inset-0 bg-red-500/20 opacity-0 group-hover/icon:opacity-100 flex items-center justify-center transition-opacity">
                                <X className="w-4 h-4 text-white" />
                              </div>
                            </div>
                          ) : (
                            <ImageIcon className="w-5 h-5 text-white/10" />
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Favicon</label>
                      <div className="flex gap-4">
                        <div className="flex-1 relative group">
                          <input 
                            type="file" 
                            accept="image/*"
                            onChange={e => handleFileUpload(e, 'favicon')}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                          />
                          <div className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm flex items-center gap-3 group-hover:border-emerald-500/50 transition-colors">
                            <Upload className="w-4 h-4 text-white/20" />
                            <span className="text-white/40">Browse Favicon...</span>
                          </div>
                        </div>
                        <div 
                          onClick={() => setSiteSettings({...siteSettings, favicon: ''})}
                          className="w-12 h-12 bg-white/5 rounded-xl border border-white/10 flex items-center justify-center overflow-hidden p-2 cursor-pointer hover:border-red-500/50 transition-all group/favicon"
                          title="Click to remove favicon"
                        >
                          {siteSettings.favicon ? (
                            <div className="relative w-full h-full">
                              <img src={siteSettings.favicon} className="w-full h-full object-contain" />
                              <div className="absolute inset-0 bg-red-500/20 opacity-0 group-hover/favicon:opacity-100 flex items-center justify-center transition-opacity">
                                <X className="w-4 h-4 text-white" />
                              </div>
                            </div>
                          ) : (
                            <ImageIcon className="w-5 h-5 text-white/10" />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Maintenance Mode Row */}
                <div className="pt-8 border-t border-white/5">
                  <div className="flex items-center justify-between p-6 bg-white/5 rounded-2xl border border-white/5">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all ${siteSettings.maintenanceMode ? 'bg-red-500/20' : 'bg-emerald-500/20'}`}>
                        <Monitor className={`w-6 h-6 ${siteSettings.maintenanceMode ? 'text-red-500' : 'text-emerald-500'}`} />
                      </div>
                      <div>
                        <h4 className="text-sm font-black uppercase tracking-tight">Maintenance Mode</h4>
                        <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">When active, only superadmins can access the site.</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => setSiteSettings({...siteSettings, maintenanceMode: !siteSettings.maintenanceMode})}
                      className={`relative w-14 h-7 rounded-full transition-all duration-300 ${siteSettings.maintenanceMode ? 'bg-red-500' : 'bg-white/10'}`}
                    >
                      <div className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-all duration-300 shadow-lg ${siteSettings.maintenanceMode ? 'left-8' : 'left-1'}`} />
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Revenue Settings */}
            {isSuperAdmin && (
              <section className="p-8 bg-white/5 rounded-[32px] border border-white/5 space-y-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center">
                      <TrendingUp className="w-5 h-5 text-emerald-500" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold uppercase tracking-tight">Revenue Settings</h3>
                      <p className="text-xs text-white/40 font-medium">Configure platform fees based on tournament entry fee ranges.</p>
                    </div>
                  </div>
                  <button onClick={() => handleSettingsSave('Revenue')} className="px-6 py-2 bg-emerald-500 text-black rounded-xl text-[10px] font-black uppercase tracking-widest transition-all">Save Revenue Settings</button>
                </div>

                <div className="space-y-6">
                  <div className="grid grid-cols-1 gap-4">
                    {revenueSettings.tiers.map((tier, index) => (
                      <div key={index} className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 bg-white/5 rounded-2xl border border-white/5 items-end">
                        <div className="space-y-2">
                          <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Entry Fee Range ({currencySymbol})</label>
                          <div className="flex items-center gap-3">
                            <input 
                              type="number" 
                              value={tier.min} 
                              onChange={e => {
                                const newTiers = [...revenueSettings.tiers];
                                newTiers[index].min = parseInt(e.target.value) || 0;
                                setRevenueSettings({ tiers: newTiers });
                              }}
                              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" 
                              placeholder="Min"
                            />
                            <span className="text-white/20">-</span>
                            <input 
                              type="number" 
                              value={tier.max || ''} 
                              onChange={e => {
                                const newTiers = [...revenueSettings.tiers];
                                newTiers[index].max = e.target.value ? parseInt(e.target.value) : null;
                                setRevenueSettings({ tiers: newTiers });
                              }}
                              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" 
                              placeholder="Max (Empty for Fixed)"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Platform Fee (%)</label>
                          <div className="relative">
                            <input 
                              type="number" 
                              value={tier.feePercentage} 
                              onChange={e => {
                                const newTiers = [...revenueSettings.tiers];
                                newTiers[index].feePercentage = parseInt(e.target.value) || 0;
                                setRevenueSettings({ tiers: newTiers });
                              }}
                              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50 pr-10" 
                            />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-white/20 font-bold">%</span>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => {
                              const newTiers = revenueSettings.tiers.filter((_, i) => i !== index);
                              setRevenueSettings({ tiers: newTiers });
                            }}
                            className="p-3 bg-red-500/10 text-red-500 rounded-xl hover:bg-red-500/20 transition-all"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button 
                    onClick={() => setRevenueSettings({ tiers: [...revenueSettings.tiers, { min: 0, max: null, feePercentage: 0 }] })}
                    className="flex items-center gap-2 px-6 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    Add New Tier
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      );
    }
      case 'payments': {
        const pendingPayments = paymentRequests.filter(r => r.status === 'pending');
        const completedPayments = paymentRequests.filter(r => r.status !== 'pending');
        const pendingWithdrawals = withdrawalRequests.filter(r => r.status === 'pending');
        const completedWithdrawals = withdrawalRequests.filter(r => r.status !== 'pending');

        return (
          <div className="space-y-12">
            <div className="space-y-2">
              <h2 className="text-2xl font-black tracking-tighter">Payment Management</h2>
              <p className="text-sm text-white/40 font-medium leading-relaxed">Approve deposit requests and manage user withdrawals.</p>
            </div>

            {/* Deposit Requests */}
            <section className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                  <h3 className="text-lg font-bold uppercase tracking-tight">Deposit Requests</h3>
                </div>
                <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">{pendingPayments.length} Pending</span>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {pendingPayments.length === 0 ? (
                  <div className="p-12 text-center border border-dashed border-white/10 rounded-3xl">
                    <p className="text-sm text-white/20 font-bold uppercase tracking-widest">No pending deposits</p>
                  </div>
                ) : (
                  pendingPayments.map(req => (
                    <div key={req.id} className="p-6 bg-white/5 border border-white/5 rounded-3xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center">
                          <Plus className="w-6 h-6 text-emerald-500" />
                        </div>
                        <div>
                          <Link to={`/profile/${req.uid}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">{req.username}</Link>
                          <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">Transaction ID: {req.transactionId}</p>
                        </div>
                      </div>
                      
                      <div className="flex flex-col md:items-center">
                        <p className="text-xl font-black tracking-tight text-emerald-500">{currencySymbol}{req.amount.toLocaleString()}</p>
                        <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">{safeFormat(req.createdAt, 'MMM dd, HH:mm')}</p>
                      </div>

                      <div className="flex gap-3 w-full md:w-auto">
                        <button 
                          onClick={() => handleRejectPayment(req.id)}
                          className="flex-1 md:flex-none px-6 py-3 bg-white/5 hover:bg-red-500/10 text-white/40 hover:text-red-400 text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all"
                        >
                          Reject
                        </button>
                        <button 
                          onClick={() => handleApprovePayment(req)}
                          className="flex-1 md:flex-none px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-black text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                        >
                          Approve
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Withdrawal Requests */}
            <section className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                  <h3 className="text-lg font-bold uppercase tracking-tight">Withdrawal Requests</h3>
                </div>
                <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">{pendingWithdrawals.length} Pending</span>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {pendingWithdrawals.length === 0 ? (
                  <div className="p-12 text-center border border-dashed border-white/10 rounded-3xl">
                    <p className="text-sm text-white/20 font-bold uppercase tracking-widest">No pending withdrawals</p>
                  </div>
                ) : (
                  pendingWithdrawals.map(req => (
                    <div key={req.id} className="p-6 bg-white/5 border border-white/5 rounded-3xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-red-500/10 rounded-2xl flex items-center justify-center">
                          <CurrencyIcon className="w-6 h-6 text-red-500" />
                        </div>
                        <div>
                          <Link to={`/profile/${req.uid}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">{req.username}</Link>
                          <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">UPI ID: {req.upiId}</p>
                        </div>
                      </div>
                      
                      <div className="flex flex-col md:items-center">
                        <p className="text-xl font-black tracking-tight text-red-500">{currencySymbol}{req.amount.toLocaleString()}</p>
                        <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">{safeFormat(req.createdAt, 'MMM dd, HH:mm')}</p>
                      </div>

                      <div className="flex gap-3 w-full md:w-auto">
                        <button 
                          onClick={() => handleRejectWithdrawal(req.id)}
                          className="flex-1 md:flex-none px-6 py-3 bg-white/5 hover:bg-red-500/10 text-white/40 hover:text-red-400 text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all"
                        >
                          Reject
                        </button>
                        <button 
                          onClick={() => handleCompleteWithdrawal(req)}
                          className="flex-1 md:flex-none px-6 py-3 bg-blue-500 hover:bg-blue-400 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all"
                        >
                          Mark as Done
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* History */}
            <section className="space-y-6">
              <h3 className="text-lg font-bold uppercase tracking-tight">Recent History</h3>
              <div className="bg-white/5 rounded-3xl border border-white/5 overflow-hidden">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-white/5 bg-white/5">
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('username')}
                      >
                        <div className="flex items-center gap-2">
                          User
                          <SortIcon columnKey="username" />
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('type')}
                      >
                        <div className="flex items-center gap-2">
                          Type
                          <SortIcon columnKey="type" />
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('amount')}
                      >
                        <div className="flex items-center gap-2">
                          Amount
                          <SortIcon columnKey="amount" />
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('status')}
                      >
                        <div className="flex items-center gap-2">
                          Status
                          <SortIcon columnKey="status" />
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-white/20 uppercase tracking-widest cursor-pointer hover:text-white transition-colors"
                        onClick={() => handleSort('createdAt')}
                      >
                        <div className="flex items-center gap-2">
                          Date
                          <SortIcon columnKey="createdAt" />
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {getSortedData(
                      [...completedPayments, ...completedWithdrawals].map(req => ({
                        ...req,
                        type: 'transactionId' in req ? 'Deposit' : 'Withdrawal'
                      }))
                    )
                      .slice(0, 10)
                      .map((req: any) => (
                        <tr 
                          key={`${req.type}-${req.id}`} 
                          className="hover:bg-white/5 transition-colors cursor-pointer"
                          onClick={() => {
                            setSelectedTransaction(req);
                            setIsTransactionModalOpen(true);
                          }}
                        >
                          <td className="px-6 py-4">
                            <Link to={`/profile/${req.uid}`} className="text-sm font-bold hover:text-emerald-500 transition-colors">{req.username}</Link>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`text-[10px] font-black uppercase tracking-widest ${'transactionId' in req ? 'text-emerald-500' : 'text-red-500'}`}>
                              {'transactionId' in req ? 'Deposit' : 'Withdrawal'}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-sm font-bold">{currencySymbol}{req.amount.toLocaleString()}</span>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`px-2 py-1 rounded text-[10px] font-black uppercase ${
                              req.status === 'approved' || req.status === 'completed' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-400'
                            }`}>
                              {req.status}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-xs font-medium text-white/40">
                            {safeFormat(req.createdAt, 'MMM dd, yyyy')}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Transaction Details Modal */}
            <AnimatePresence>
              {isTransactionModalOpen && selectedTransaction && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="w-full max-w-lg bg-[#111] border border-white/10 rounded-[40px] overflow-hidden shadow-2xl"
                  >
                    <div className="p-8 space-y-8">
                      <div className="flex items-center justify-between">
                        <div className="space-y-1">
                          <h3 className="text-2xl font-black tracking-tighter">Transaction Details</h3>
                          <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">
                            ID: {selectedTransaction.id}
                          </p>
                        </div>
                        <button 
                          onClick={() => setIsTransactionModalOpen(false)}
                          className="w-10 h-10 bg-white/5 rounded-full flex items-center justify-center hover:bg-white/10 transition-all"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-6">
                        <div className="p-6 bg-white/5 rounded-3xl border border-white/5 space-y-2">
                          <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Amount</p>
                          <p className={`text-2xl font-black tracking-tight ${'transactionId' in selectedTransaction ? 'text-emerald-500' : 'text-red-500'}`}>
                            {currencySymbol}{selectedTransaction.amount.toLocaleString()}
                          </p>
                        </div>
                        <div className="p-6 bg-white/5 rounded-3xl border border-white/5 space-y-2">
                          <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Status</p>
                          <span className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
                            selectedTransaction.status === 'approved' || selectedTransaction.status === 'completed' 
                              ? 'bg-emerald-500/10 text-emerald-500' 
                              : selectedTransaction.status === 'pending'
                              ? 'bg-blue-500/10 text-blue-400'
                              : 'bg-red-500/10 text-red-400'
                          }`}>
                            {selectedTransaction.status}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div className="flex items-center justify-between py-3 border-b border-white/5">
                          <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">User</span>
                          <Link to={`/profile/${selectedTransaction.uid}`} className="text-sm font-bold text-emerald-500 hover:underline">
                            {selectedTransaction.username}
                          </Link>
                        </div>
                        <div className="flex items-center justify-between py-3 border-b border-white/5">
                          <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Type</span>
                          <span className="text-sm font-bold">
                            {'transactionId' in selectedTransaction ? 'Deposit' : 'Withdrawal'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-3 border-b border-white/5">
                          <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">
                            {'transactionId' in selectedTransaction ? 'Transaction ID' : 'UPI ID'}
                          </span>
                          <span className="text-sm font-bold font-mono">
                            {selectedTransaction.transactionId || selectedTransaction.upiId}
                          </span>
                        </div>
                        {selectedTransaction.utr && (
                          <div className="flex items-center justify-between py-3 border-b border-white/5">
                            <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">UTR Number</span>
                            <span className="text-sm font-bold font-mono">{selectedTransaction.utr}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between py-3 border-b border-white/5">
                          <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Created At</span>
                          <span className="text-sm font-bold">{safeFormat(selectedTransaction.createdAt, 'MMM dd, yyyy HH:mm')}</span>
                        </div>
                        {(selectedTransaction.approvedAt || selectedTransaction.completedAt) && (
                          <div className="flex items-center justify-between py-3 border-b border-white/5">
                            <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">
                              {selectedTransaction.approvedAt ? 'Approved At' : 'Completed At'}
                            </span>
                            <span className="text-sm font-bold">
                              {safeFormat(selectedTransaction.approvedAt || selectedTransaction.completedAt, 'MMM dd, yyyy HH:mm')}
                            </span>
                          </div>
                        )}
                        {(selectedTransaction.approvedByName || selectedTransaction.completedByName) && (
                          <div className="flex items-center justify-between py-3 border-b border-white/5">
                            <span className="text-[10px] text-white/40 font-bold uppercase tracking-widest">
                              {selectedTransaction.approvedByName ? 'Approved By' : 'Completed By'}
                            </span>
                            <span className="text-sm font-bold">{selectedTransaction.approvedByName || selectedTransaction.completedByName}</span>
                          </div>
                        )}
                      </div>

                      <button 
                        onClick={() => setIsTransactionModalOpen(false)}
                        className="w-full py-4 bg-white/5 hover:bg-white/10 text-white text-xs font-black uppercase tracking-widest rounded-2xl border border-white/10 transition-all"
                      >
                        Close Details
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </div>
        );
      }
      case 'logs': {
        const filteredLogs = auditLogs.filter(log => {
          const matchesSearch = 
            log.username?.toLowerCase().includes(logSearchQuery.toLowerCase()) ||
            log.details?.toLowerCase().includes(logSearchQuery.toLowerCase()) ||
            log.type?.toLowerCase().includes(logSearchQuery.toLowerCase());
          
          const matchesFilter = logTypeFilter === 'all' || log.type === logTypeFilter;
          
          return matchesSearch && matchesFilter;
        });

        const activityTypes = Array.from(new Set(auditLogs.map(log => log.type)));

        return (
          <div className="space-y-12">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2">
                <h2 className="text-2xl font-black tracking-tighter">Logs & Audit</h2>
                <p className="text-sm text-white/40 font-medium leading-relaxed">System-wide activity timeline and audit trails.</p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                  <input 
                    type="text"
                    placeholder="Search logs..."
                    value={logSearchQuery}
                    onChange={(e) => setLogSearchQuery(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl pl-12 pr-6 py-3 text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
                  />
                </div>
                <div className="relative w-full md:w-48">
                  <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                  <select
                    value={logTypeFilter}
                    onChange={(e) => setLogTypeFilter(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl pl-12 pr-6 py-3 text-sm focus:outline-none focus:border-emerald-500/50 transition-all appearance-none cursor-pointer"
                  >
                    <option value="all">All Activities</option>
                    {activityTypes.map(type => (
                      <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="relative space-y-12 before:absolute before:inset-0 before:left-[19px] before:h-full before:w-px before:bg-white/5">
              {filteredLogs.length > 0 ? (
                <>
                  {filteredLogs.map((log, i) => (
                    <motion.div 
                      key={log.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="relative pl-12 group"
                    >
                      {/* Timeline Dot/Icon */}
                      <div className="absolute left-0 top-0 w-10 h-10 rounded-full border border-white/10 bg-[#0a0a0a] flex items-center justify-center z-10 transition-all group-hover:border-emerald-500/50 group-hover:scale-110">
                        {log.type.includes('tournament') ? <Trophy className="w-4 h-4 text-emerald-500" /> : 
                         log.type.includes('payment') || log.type.includes('deposit') ? <Plus className="w-4 h-4 text-blue-500" /> :
                         log.type.includes('withdrawal') ? <CurrencyIcon className="w-4 h-4 text-orange-500" /> :
                         log.type.includes('profile') ? <User className="w-4 h-4 text-purple-500" /> :
                         <History className="w-4 h-4 text-white/40" />}
                      </div>

                      <div className="space-y-4">
                        <div className="flex flex-col md:flex-row md:items-center gap-2">
                          <div className="flex items-center gap-2">
                            <Link to={`/profile/${log.userId}`} className="text-sm font-black text-white hover:text-emerald-500 transition-colors">{log.username}</Link>
                            <span className="text-sm text-white/40 font-medium">{log.type.replace(/_/g, ' ')}</span>
                          </div>
                          <span className="hidden md:inline text-white/10">•</span>
                          <time className="text-[10px] text-white/20 font-black uppercase tracking-widest">
                            {log.timestamp ? safeFormat(log.timestamp.toDate ? log.timestamp.toDate() : log.timestamp, 'MMM d, HH:mm') : '...'}
                          </time>
                        </div>

                        <div className="p-6 bg-white/5 border border-white/5 rounded-3xl group-hover:bg-white/[0.07] transition-all">
                          <p className="text-sm text-white/60 leading-relaxed font-medium">{log.details}</p>
                          {log.amount && (
                            <div className="mt-4 pt-4 border-t border-white/5">
                              <span className="text-xs font-black text-emerald-500 uppercase tracking-widest">
                                Amount: {currencySymbol}{log.amount.toLocaleString()}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}

                  {hasMoreLogs && (
                    <div className="pl-12 pt-8">
                      <button 
                        onClick={() => setLogsLimit(prev => prev + 20)}
                        className="flex items-center gap-2 px-6 py-3 bg-white/5 border border-white/10 rounded-2xl text-xs font-black uppercase tracking-widest text-white/40 hover:text-white hover:bg-white/10 transition-all"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Load More Activity
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-20 text-center space-y-4">
                  <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto">
                    <Search className="w-8 h-8 text-white/10" />
                  </div>
                  <p className="text-white/20 font-black uppercase tracking-widest text-xs">No logs found matching your criteria</p>
                </div>
              )}
            </div>
          </div>
        );
      }
      case 'announcement': {
        return (
          <div className="space-y-12">
            <div className="space-y-2">
              <h2 className="text-2xl font-black tracking-tighter">Announcement Management</h2>
              <p className="text-sm text-white/40 font-medium leading-relaxed">Create and manage platform-wide announcements.</p>
            </div>

            {/* Create Announcement */}
            <section className="p-8 bg-white/5 rounded-[32px] border border-white/5 space-y-6">
              <h3 className="text-lg font-bold uppercase tracking-tight">Create New Announcement</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Title</label>
                    <input 
                      type="text" 
                      value={newAnnouncement.title}
                      onChange={e => setNewAnnouncement({...newAnnouncement, title: e.target.value})}
                      placeholder="Maintenance Update"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Type</label>
                    <select 
                      value={newAnnouncement.type}
                      onChange={e => setNewAnnouncement({...newAnnouncement, type: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50"
                    >
                      <option value="info">Info (Blue)</option>
                      <option value="warning">Warning (Yellow)</option>
                      <option value="success">Success (Emerald)</option>
                      <option value="error">Error (Red)</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Content</label>
                    <textarea 
                      value={newAnnouncement.content}
                      onChange={e => setNewAnnouncement({...newAnnouncement, content: e.target.value})}
                      placeholder="We will be undergoing maintenance..."
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50 h-[104px] resize-none" 
                    />
                  </div>
                </div>
              </div>
              <button 
                onClick={() => {
                  handleCreateAnnouncement(newAnnouncement.title, newAnnouncement.content, newAnnouncement.type);
                  setNewAnnouncement({ title: '', content: '', type: 'info' });
                }}
                disabled={!newAnnouncement.title || !newAnnouncement.content}
                className="w-full py-4 bg-emerald-500 text-black text-xs font-black uppercase tracking-widest rounded-2xl hover:bg-emerald-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Publish Announcement
              </button>
            </section>

            {/* Active Announcements */}
            <section className="space-y-6">
              <h3 className="text-lg font-bold uppercase tracking-tight">Active Announcements</h3>
              <div className="grid grid-cols-1 gap-4">
                {announcements.length === 0 ? (
                  <div className="p-12 text-center border border-dashed border-white/10 rounded-3xl">
                    <p className="text-sm text-white/20 font-bold uppercase tracking-widest">No announcements found</p>
                  </div>
                ) : (
                  announcements.map(ann => (
                    <div key={ann.id} className="p-6 bg-white/5 border border-white/5 rounded-3xl flex items-center justify-between gap-6">
                      <div className="flex items-center gap-4">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                          ann.type === 'info' ? 'bg-blue-500/10 text-blue-500' :
                          ann.type === 'warning' ? 'bg-yellow-500/10 text-yellow-500' :
                          ann.type === 'success' ? 'bg-emerald-500/10 text-emerald-500' :
                          'bg-red-500/10 text-red-500'
                        }`}>
                          <Megaphone className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold">{ann.title}</h4>
                          <p className="text-xs text-white/40 line-clamp-1">{ann.content}</p>
                          <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest mt-1">
                            {safeFormat(ann.createdAt, 'MMM dd, yyyy HH:mm')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <button 
                          onClick={() => handleToggleAnnouncement(ann.id, !ann.active)}
                          className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
                            ann.active ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'
                          }`}
                        >
                          {ann.active ? 'SUCCESS' : 'FAILURE'}
                        </button>
                        <button 
                          onClick={() => handleDeleteAnnouncement(ann.id)}
                          className="p-2 hover:bg-red-500/10 text-white/20 hover:text-red-400 rounded-lg transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        );
      }
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-12rem)] gap-8">
      {/* Sidebar */}
      <aside className="w-64 flex-shrink-0 space-y-2">
        <div className="px-4 py-2">
          <h3 className="text-[10px] font-black text-white/20 uppercase tracking-widest">Admin Menu</h3>
        </div>
        <nav className="space-y-1">
          {menuItems.map((item) => (
            <button
              key={item.id}
              onClick={() => navigate('/admin/' + item.id)}
              className={`w-full flex items-center justify-between px-4 py-3 rounded-xl transition-all group relative ${
                activeTab === item.id 
                  ? 'bg-emerald-500 text-black' 
                  : 'text-white/60 hover:text-white hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-3">
                <item.icon className={`w-5 h-5 ${activeTab === item.id ? 'text-black' : 'text-white/40 group-hover:text-white'}`} />
                <span className="text-sm font-bold tracking-tight">{item.name}</span>
              </div>
              <div className="flex items-center gap-2">
                {item.badge && item.badge > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${activeTab === item.id ? 'bg-black text-emerald-500' : 'bg-emerald-500 text-black'}`}>
                    {item.badge}
                  </span>
                )}
                {activeTab === item.id && <ChevronRight className="w-4 h-4" />}
              </div>
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {renderContent()}
        </motion.div>
      </main>

      {/* Modals */}
      <AnimatePresence>
        {isOrgModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsOrgModalOpen(false)} className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="relative w-full max-w-md bg-[#111] border border-white/10 rounded-[32px] p-8 space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold uppercase tracking-tight">{editingOrg ? 'Edit' : 'Add'} Organization</h2>
                <button onClick={() => setIsOrgModalOpen(false)} className="p-2 hover:bg-white/5 rounded-lg"><X className="w-5 h-5 text-white/40" /></button>
              </div>
              <form onSubmit={handleOrgSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Name</label>
                  <input required type="text" value={orgForm.name} onChange={e => setOrgForm({...orgForm, name: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Logo URL</label>
                  <input type="url" value={orgForm.logo} onChange={e => setOrgForm({...orgForm, logo: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Description</label>
                  <textarea value={orgForm.description} onChange={e => setOrgForm({...orgForm, description: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 h-24 resize-none" />
                </div>
                <div className="flex items-center gap-3">
                  <input type="checkbox" checked={orgForm.verified} onChange={e => setOrgForm({...orgForm, verified: e.target.checked})} className="w-4 h-4 rounded border-white/10 bg-neutral-900 text-emerald-500 focus:ring-emerald-500/50 accent-emerald-500" />
                  <label className="text-xs font-bold uppercase tracking-tight">Verified Organization</label>
                </div>
                <div className="flex gap-4 pt-4">
                  <button type="button" onClick={() => setIsOrgModalOpen(false)} className="flex-1 py-3 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-black uppercase tracking-widest border border-white/10">Cancel</button>
                  <button type="submit" className="flex-1 py-3 bg-emerald-500 text-black rounded-xl text-xs font-black uppercase tracking-widest">Save</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {/* Organization Details Modal */}
        {isOrgDetailsModalOpen && selectedOrgForDetails && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOrgDetailsModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-[#0a0a0a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
            >
              <div className="p-6 border-b border-white/5 flex items-center justify-between bg-white/5">
                <div className="flex items-center gap-3">
                  <Building2 className="w-6 h-6 text-emerald-500" />
                  <h3 className="text-xl font-black uppercase tracking-tight">Organization Application</h3>
                </div>
                <button onClick={() => setIsOrgDetailsModalOpen(false)} className="p-2 hover:bg-white/5 rounded-lg">
                  <X className="w-5 h-5 text-white/40" />
                </button>
              </div>

              <div className="p-8 overflow-y-auto max-h-[70vh] space-y-8 text-white">
                {/* Org Info */}
                <section className="space-y-4">
                  <h4 className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">Organization Details</h4>
                  <div className="grid grid-cols-2 gap-6">
                    <div className="space-y-1">
                      <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Name</p>
                      <p className="text-sm font-bold">{selectedOrgForDetails.name}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Username</p>
                      <p className="text-sm font-bold">@{selectedOrgForDetails.username}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Email</p>
                      <p className="text-sm font-bold">{selectedOrgForDetails.email}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Status</p>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                        selectedOrgForDetails.status === 'approved' ? 'bg-emerald-500/20 text-emerald-400' :
                        selectedOrgForDetails.status === 'rejected' ? 'bg-red-500/20 text-red-400' :
                        'bg-orange-500/20 text-orange-400'
                      }`}>
                        {selectedOrgForDetails.status}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Description</p>
                    <p className="text-sm text-white/60 leading-relaxed">{selectedOrgForDetails.description}</p>
                  </div>
                </section>

                {/* Personal Info */}
                {selectedOrgForDetails.personalDetails && (
                  <section className="space-y-4 pt-8 border-t border-white/5">
                    <h4 className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">Personal Details</h4>
                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-1">
                        <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Full Name</p>
                        <p className="text-sm font-bold">{selectedOrgForDetails.personalDetails.fullName}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Email</p>
                        <p className="text-sm font-bold">{selectedOrgForDetails.personalDetails.email}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">WhatsApp</p>
                        <p className="text-sm font-bold">{selectedOrgForDetails.personalDetails.whatsapp}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">PAN Number</p>
                        <p className="text-sm font-bold uppercase">{selectedOrgForDetails.personalDetails.pan}</p>
                      </div>
                    </div>
                  </section>
                )}

                {/* Socials */}
                {selectedOrgForDetails.socials && (
                  <section className="space-y-4 pt-8 border-t border-white/5">
                    <h4 className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">Social Links</h4>
                    <div className="grid grid-cols-2 gap-4">
                      {selectedOrgForDetails.socials.website && (
                        <a href={selectedOrgForDetails.socials.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 bg-white/5 rounded-xl hover:bg-white/10 transition-all group">
                          <Globe className="w-4 h-4 text-white/40 group-hover:text-emerald-500" />
                          <span className="text-xs font-bold truncate">Website</span>
                          <ExternalLink className="w-3 h-3 ml-auto opacity-0 group-hover:opacity-100 transition-all" />
                        </a>
                      )}
                      {selectedOrgForDetails.socials.youtube && (
                        <a href={selectedOrgForDetails.socials.youtube} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 bg-white/5 rounded-xl hover:bg-white/10 transition-all group">
                          <Youtube className="w-4 h-4 text-white/40 group-hover:text-red-500" />
                          <span className="text-xs font-bold truncate">YouTube</span>
                          <ExternalLink className="w-3 h-3 ml-auto opacity-0 group-hover:opacity-100 transition-all" />
                        </a>
                      )}
                      {selectedOrgForDetails.socials.instagram && (
                        <a href={selectedOrgForDetails.socials.instagram} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 bg-white/5 rounded-xl hover:bg-white/10 transition-all group">
                          <Instagram className="w-4 h-4 text-white/40 group-hover:text-pink-500" />
                          <span className="text-xs font-bold truncate">Instagram</span>
                          <ExternalLink className="w-3 h-3 ml-auto opacity-0 group-hover:opacity-100 transition-all" />
                        </a>
                      )}
                      {selectedOrgForDetails.socials.others?.map((social, idx) => (
                        <a key={idx} href={social.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 bg-white/5 rounded-xl hover:bg-white/10 transition-all group">
                          <Globe2 className="w-4 h-4 text-white/40 group-hover:text-emerald-500" />
                          <span className="text-xs font-bold truncate">{social.platform}</span>
                          <ExternalLink className="w-3 h-3 ml-auto opacity-0 group-hover:opacity-100 transition-all" />
                        </a>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {selectedOrgForDetails.status === 'pending' && (
                <div className="p-6 bg-white/5 border-t border-white/5 flex gap-4">
                  <button
                    onClick={() => {
                      handleApproveOrg(selectedOrgForDetails.id);
                      setIsOrgDetailsModalOpen(false);
                    }}
                    className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black uppercase tracking-widest rounded-2xl transition-all flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Approve Application
                  </button>
                  <button
                    onClick={() => {
                      handleRejectOrg(selectedOrgForDetails.id);
                      setIsOrgDetailsModalOpen(false);
                    }}
                    className="flex-1 py-4 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-xs font-black uppercase tracking-widest rounded-2xl border border-red-500/20 transition-all flex items-center justify-center gap-2"
                  >
                    <XCircle className="w-4 h-4" />
                    Reject Application
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}

        {isGameModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsGameModalOpen(false)} className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="relative w-full max-w-md bg-[#111] border border-white/10 rounded-[32px] p-8 space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold uppercase tracking-tight">{editingGame ? 'Edit' : 'Add'} Game</h2>
                <button onClick={() => setIsGameModalOpen(false)} className="p-2 hover:bg-white/5 rounded-lg"><X className="w-5 h-5 text-white/40" /></button>
              </div>
              <form onSubmit={handleGameSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Game Name</label>
                  <input required type="text" value={gameForm.name} onChange={e => setGameForm({...gameForm, name: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Game Image URL</label>
                  <input required type="url" value={gameForm.image} onChange={e => setGameForm({...gameForm, image: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50" />
                </div>
                <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/10">
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-tight">Status</p>
                    <p className="text-[10px] text-white/40 font-medium uppercase tracking-widest">Enable or disable this game</p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setGameForm({...gameForm, isActive: !gameForm.isActive})}
                    className={`relative w-12 h-6 rounded-full transition-all duration-300 ${gameForm.isActive ? 'bg-emerald-500' : 'bg-white/10'}`}
                  >
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 shadow-lg ${gameForm.isActive ? 'left-7' : 'left-1'}`} />
                  </button>
                </div>
                <div className="flex gap-4 pt-4">
                  <button type="button" onClick={() => setIsGameModalOpen(false)} className="flex-1 py-3 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-black uppercase tracking-widest border border-white/10">Cancel</button>
                  <button type="submit" className="flex-1 py-3 bg-emerald-500 text-black rounded-xl text-xs font-black uppercase tracking-widest">Submit</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirmation Modal */}
      <AnimatePresence>
        {isConfirmModalOpen && confirmData && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setIsConfirmModalOpen(false)} 
              className="absolute inset-0 bg-black/90 backdrop-blur-md" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.9, y: 20 }} 
              className="relative w-full max-w-sm bg-[#111] border border-white/10 rounded-[32px] p-8 text-center space-y-6 shadow-2xl"
            >
              <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto">
                <AlertTriangle className="w-8 h-8 text-red-500" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold uppercase tracking-tight">{confirmData.title}</h2>
                <p className="text-sm text-white/40 font-medium leading-relaxed">{confirmData.message}</p>
              </div>
              <div className="flex gap-4 pt-2">
                <button 
                  onClick={() => setIsConfirmModalOpen(false)} 
                  className="flex-1 py-3 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-black uppercase tracking-widest border border-white/10 transition-all"
                >
                  Cancel
                </button>
                <button 
                  onClick={confirmData.onConfirm} 
                  className="flex-1 py-3 bg-red-500 hover:bg-red-400 text-black rounded-xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-red-500/20"
                >
                  Confirm
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Page Deletion Confirmation Modal */}
      <AnimatePresence>
        {pageToDelete && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0A0A0A] border border-white/10 rounded-3xl overflow-hidden shadow-2xl"
            >
              <div className="p-8 text-center">
                <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center mx-auto mb-6">
                  <Trash2 className="w-8 h-8 text-red-500" />
                </div>
                <h3 className="text-xl font-black uppercase tracking-tight text-white mb-2">Delete Page?</h3>
                <p className="text-white/40 text-sm leading-relaxed mb-8">
                  Are you sure you want to delete this page? This action cannot be undone and the page will be permanently removed.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setPageToDelete(null)}
                    className="flex-1 px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleDeletePage(pageToDelete)}
                    className="flex-1 px-6 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold transition-all shadow-lg shadow-red-500/20"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Role Assignment Modal */}
        {isRoleModalOpen && selectedUserForRole && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setIsRoleModalOpen(false)} 
              className="absolute inset-0 bg-black/90 backdrop-blur-md" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.9, y: 20 }} 
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[40px] overflow-hidden flex flex-col shadow-2xl"
            >
              <div className="p-8 border-b border-white/5 flex items-center justify-between bg-white/5">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center overflow-hidden">
                    <img src={selectedUserForRole.avatar} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black uppercase tracking-tight">{selectedUserForRole.username}</h2>
                    <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Assign Roles</p>
                  </div>
                </div>
                <button onClick={() => setIsRoleModalOpen(false)} className="p-3 hover:bg-white/5 rounded-2xl transition-all">
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="p-8 space-y-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
                <div className="space-y-4">
                  <p className="text-[10px] font-black text-white/20 uppercase tracking-widest">Available Roles</p>
                  <div className="grid grid-cols-1 gap-3">
                    {roles.map((role) => {
                      const isSelected = userRoles.includes(role.id);
                      return (
                        <button
                          key={role.id}
                          onClick={() => handleToggleRole(role.id)}
                          className={`flex items-center justify-between p-4 rounded-2xl border transition-all text-left group ${
                            isSelected 
                              ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400' 
                              : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10 hover:border-white/20'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className={`text-sm font-bold tracking-tight ${isSelected ? 'text-emerald-400' : 'group-hover:text-white'}`}>{role.name}</span>
                              {role.isDefault && <span className="text-[8px] font-black uppercase tracking-widest text-white/20">Default</span>}
                            </div>
                            <p className="text-[10px] font-medium leading-tight opacity-60">{role.description}</p>
                          </div>
                          <div className={`w-6 h-6 rounded-lg border flex items-center justify-center transition-all ${
                            isSelected 
                              ? 'bg-emerald-500 border-emerald-500 text-black' 
                              : 'bg-white/5 border-white/10 text-transparent'
                          }`}>
                            <Check className="w-4 h-4" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-8 border-t border-white/5 bg-white/5 flex gap-4">
                <button 
                  onClick={() => setIsRoleModalOpen(false)} 
                  className="flex-1 py-4 bg-white/5 hover:bg-white/10 rounded-2xl text-xs font-black uppercase tracking-widest border border-white/10 transition-all"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleSaveRoles}
                  className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black rounded-2xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20"
                >
                  Save Changes
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Edit User Profile Modal */}
        {isEditUserModalOpen && selectedUserForEdit && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setIsEditUserModalOpen(false)} 
              className="absolute inset-0 bg-black/90 backdrop-blur-md" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.9, y: 20 }} 
              className="relative w-full max-w-2xl bg-[#0a0a0a] border border-white/10 rounded-[40px] overflow-hidden flex flex-col shadow-2xl"
            >
              <div className="p-8 border-b border-white/5 flex items-center justify-between bg-white/5">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center overflow-hidden">
                    <img src={selectedUserForEdit.avatar} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black uppercase tracking-tight">Edit Profile: {selectedUserForEdit.username}</h2>
                    <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">Super Admin Access</p>
                  </div>
                </div>
                <button onClick={() => setIsEditUserModalOpen(false)} className="p-3 hover:bg-white/5 rounded-2xl transition-all">
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="p-8 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Username</label>
                    <input 
                      type="text" 
                      value={editUserForm.username || ''} 
                      onChange={e => setEditUserForm({...editUserForm, username: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Full Name</label>
                    <input 
                      type="text" 
                      value={editUserForm.fullName || ''} 
                      onChange={e => setEditUserForm({...editUserForm, fullName: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Email Address</label>
                    <input 
                      type="email" 
                      value={editUserForm.email || ''} 
                      onChange={e => setEditUserForm({...editUserForm, email: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Phone Number</label>
                    <input 
                      type="tel" 
                      value={editUserForm.phone || ''} 
                      onChange={e => setEditUserForm({...editUserForm, phone: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Date of Birth</label>
                    <input 
                      type="date" 
                      value={editUserForm.dob || ''} 
                      onChange={e => setEditUserForm({...editUserForm, dob: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Gender</label>
                    <select 
                      value={editUserForm.gender || ''} 
                      onChange={e => setEditUserForm({...editUserForm, gender: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                    >
                      <option value="" className="bg-[#0a0a0a]">Select Gender</option>
                      <option value="male" className="bg-[#0a0a0a]">Male</option>
                      <option value="female" className="bg-[#0a0a0a]">Female</option>
                      <option value="other" className="bg-[#0a0a0a]">Other</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Country</label>
                    <input 
                      type="text" 
                      value={editUserForm.country || ''} 
                      onChange={e => setEditUserForm({...editUserForm, country: e.target.value})}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Bio</label>
                  <textarea 
                    value={editUserForm.bio || ''} 
                    onChange={e => setEditUserForm({...editUserForm, bio: e.target.value})}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all h-32 resize-none"
                    placeholder="Tell us about this user..."
                  />
                </div>
              </div>

              <div className="p-8 border-t border-white/5 flex gap-4 bg-white/5">
                <button 
                  onClick={() => setIsEditUserModalOpen(false)} 
                  className="flex-1 py-4 bg-white/5 hover:bg-white/10 rounded-2xl text-xs font-black uppercase tracking-widest border border-white/10 transition-all"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleUpdateUser} 
                  className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black rounded-2xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20"
                >
                  Save Changes
                </button>
              </div>
            </motion.div>
          </div>
        )}
        {/* Balance Management Modal */}
        {isBalanceModalOpen && selectedUserForBalance && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => !isUpdatingBalance && setIsBalanceModalOpen(false)} 
              className="absolute inset-0 bg-black/90 backdrop-blur-md" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.9, y: 20 }} 
              className="relative w-full max-w-md bg-[#0a0a0a] border border-white/10 rounded-[40px] overflow-hidden flex flex-col shadow-2xl"
            >
              <div className="p-8 border-b border-white/5 flex items-center justify-between bg-white/5">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center">
                    <WalletIcon className="w-6 h-6 text-emerald-500" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black uppercase tracking-tight">Manage Balance</h2>
                    <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">{selectedUserForBalance.username}</p>
                  </div>
                </div>
                <button onClick={() => setIsBalanceModalOpen(false)} className="p-3 hover:bg-white/5 rounded-2xl transition-all">
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="p-8 space-y-6">
                <div className="flex p-1 bg-white/5 rounded-2xl border border-white/10">
                  <button
                    onClick={() => setBalanceAction('add')}
                    className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                      balanceAction === 'add' ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20' : 'text-white/40 hover:text-white'
                    }`}
                  >
                    Add Balance
                  </button>
                  <button
                    onClick={() => setBalanceAction('deduct')}
                    className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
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
                      className="w-full bg-white/5 border border-white/10 rounded-2xl pl-10 pr-4 py-4 focus:outline-none focus:border-emerald-500/50 transition-all text-xl font-bold"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Note / Reason</label>
                  <textarea 
                    value={balanceNote} 
                    onChange={e => setBalanceNote(e.target.value)}
                    placeholder="Enter reason for this adjustment..."
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all h-24 resize-none text-sm"
                  />
                </div>
              </div>

              <div className="p-8 border-t border-white/5 flex gap-4 bg-white/5">
                <button 
                  onClick={() => setIsBalanceModalOpen(false)} 
                  disabled={isUpdatingBalance}
                  className="flex-1 py-4 bg-white/5 hover:bg-white/10 rounded-2xl text-xs font-black uppercase tracking-widest border border-white/10 transition-all disabled:opacity-50"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleUpdateBalance}
                  disabled={isUpdatingBalance || balanceAmount <= 0}
                  className={`flex-1 py-4 rounded-2xl text-xs font-black uppercase tracking-widest transition-all shadow-lg disabled:opacity-50 ${
                    balanceAction === 'add' 
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20' 
                      : 'bg-red-500 hover:bg-red-400 text-white shadow-red-500/20'
                  }`}
                >
                  {isUpdatingBalance ? 'Updating...' : `Confirm ${balanceAction === 'add' ? 'Addition' : 'Deduction'}`}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Reset Stats Confirmation Modal */}
        {isResetModalOpen && userToReset && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => !isResetting && setIsResetModalOpen(false)} 
              className="absolute inset-0 bg-black/80 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }} 
              animate={{ opacity: 1, scale: 1 }} 
              exit={{ opacity: 0, scale: 0.95 }} 
              className="relative w-full max-w-md bg-[#1a1a1a] border border-white/10 rounded-[32px] p-8 space-y-6 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center gap-4 text-orange-500">
                <div className="p-3 bg-orange-500/10 rounded-2xl">
                  <RotateCcw className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold uppercase tracking-tight">Reset User Stats?</h3>
              </div>

              <div className="space-y-4">
                <p className="text-sm text-white/60 leading-relaxed">
                  Select which data categories you want to reset for <span className="text-white font-bold">{userToReset.username}</span>.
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

                <p className="text-xs text-red-400 font-medium italic">
                  * This action is permanent and cannot be undone.
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setIsResetModalOpen(false);
                    setUserToReset(null);
                  }}
                  disabled={isResetting}
                  className="flex-1 px-6 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleResetUserStats(userToReset)}
                  disabled={isResetting}
                  className="flex-1 px-6 py-3 bg-orange-500 hover:bg-orange-400 disabled:opacity-50 disabled:cursor-not-allowed text-black text-[10px] font-black uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-orange-500/20"
                >
                  {isResetting ? 'Resetting...' : 'Confirm Reset'}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Manage User Modal */}
        {isManageUserModalOpen && selectedUserForManage && (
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
                    <img src={selectedUserForManage.avatar} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black uppercase tracking-tight">{selectedUserForManage.username}</h2>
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
                        onClick={() => {
                          setSelectedUserForRole(selectedUserForManage);
                          handleSaveRoles();
                        }}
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
                      onClick={() => {
                        setSelectedUserForBalance(selectedUserForManage);
                        handleUpdateBalance();
                      }}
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
                      Select which data categories you want to reset for <span className="text-white font-bold">{selectedUserForManage.username}</span>.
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

                    <p className="text-xs text-red-400 font-medium italic">
                      * This action is permanent and cannot be undone.
                    </p>

                    <button
                      onClick={() => handleResetUserStats(selectedUserForManage)}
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
                        <input 
                          type="text" 
                          value={editUserForm.username || ''} 
                          onChange={e => setEditUserForm({...editUserForm, username: e.target.value})}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Full Name</label>
                        <input 
                          type="text" 
                          value={editUserForm.fullName || ''} 
                          onChange={e => setEditUserForm({...editUserForm, fullName: e.target.value})}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Email Address</label>
                        <input 
                          type="email" 
                          value={editUserForm.email || ''} 
                          onChange={e => setEditUserForm({...editUserForm, email: e.target.value})}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Phone Number</label>
                        <input 
                          type="tel" 
                          value={editUserForm.phone || ''} 
                          onChange={e => setEditUserForm({...editUserForm, phone: e.target.value})}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Date of Birth</label>
                        <input 
                          type="date" 
                          value={editUserForm.dob || ''} 
                          onChange={e => setEditUserForm({...editUserForm, dob: e.target.value})}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Gender</label>
                        <select 
                          value={editUserForm.gender || ''} 
                          onChange={e => setEditUserForm({...editUserForm, gender: e.target.value})}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                        >
                          <option value="" className="bg-[#0a0a0a]">Select Gender</option>
                          <option value="male" className="bg-[#0a0a0a]">Male</option>
                          <option value="female" className="bg-[#0a0a0a]">Female</option>
                          <option value="other" className="bg-[#0a0a0a]">Other</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Country</label>
                        <input 
                          type="text" 
                          value={editUserForm.country || ''} 
                          onChange={e => setEditUserForm({...editUserForm, country: e.target.value})}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Bio</label>
                      <textarea 
                        value={editUserForm.bio || ''} 
                        onChange={e => setEditUserForm({...editUserForm, bio: e.target.value})}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all h-24 resize-none"
                        placeholder="Tell us about this user..."
                      />
                    </div>
                    <div className="flex gap-3">
                      <button 
                        onClick={() => setIsManageUserModalOpen(false)} 
                        className="flex-1 py-3 bg-white/5 hover:bg-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest border border-white/10 transition-all"
                      >
                        Cancel
                      </button>
                      <button 
                        onClick={() => {
                          setSelectedUserForEdit(selectedUserForManage);
                          handleUpdateUser();
                        }}
                        className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-black rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20"
                      >
                        Save Changes
                      </button>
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
                  onClick={() => {
                    setUserToDelete(selectedUserForManage);
                    setIsDeleteUserModalOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all border border-red-500/20 hover:border-red-500/40"
                >
                  <Trash2 className="w-4 h-4" /> Delete User Permanently
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Delete User Confirmation Modal */}
        {isDeleteUserModalOpen && userToDelete && (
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
                  You are about to permanently delete <span className="text-white font-bold">{userToDelete.username}</span> from the system.
                </p>
                
                <div className="p-4 bg-red-500/5 rounded-2xl border border-red-500/10">
                  <p className="text-xs text-red-400 font-medium">
                    All data related to this user will be permanently deleted from our database, including:
                  </p>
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
                  onClick={() => {
                    setIsDeleteUserModalOpen(false);
                    setUserToDelete(null);
                  }}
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

        {/* Delete Team Confirmation Modal */}
        {isDeleteTeamModalOpen && teamToDelete && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => !isDeletingTeam && setIsDeleteTeamModalOpen(false)} 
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
                <h3 className="text-xl font-bold uppercase tracking-tight">Delete Team?</h3>
              </div>

              <div className="space-y-4">
                <p className="text-sm text-white/60 leading-relaxed">
                  Are you sure you want to delete <span className="text-white font-bold">{teamToDelete.name}</span>? This action is permanent and will remove all members from the team.
                </p>
                
                <div className="p-4 bg-red-500/5 rounded-2xl border border-red-500/10">
                  <p className="text-xs text-red-400 font-medium italic">
                    * All tournament registrations for this team will also be affected.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setIsDeleteTeamModalOpen(false);
                    setTeamToDelete(null);
                  }}
                  disabled={isDeletingTeam}
                  className="flex-1 px-6 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDeleteTeam(teamToDelete.id)}
                  disabled={isDeletingTeam}
                  className="flex-1 px-6 py-3 bg-red-500 hover:bg-red-400 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-red-500/20"
                >
                  {isDeletingTeam ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AdminDashboard;
