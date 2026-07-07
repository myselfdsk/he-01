import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  Trophy, Users, User, LayoutDashboard, LogOut, LogIn, 
  Menu, X, ShieldCheck, Gamepad2, Settings, ChevronDown, 
  Moon, Sun, Wallet, Plus, MessageSquare, Bell,
  CheckCircle2, XCircle, CreditCard, ArrowUpRight, PartyPopper, AlertTriangle
} from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useSettings } from '../SettingsContext';
import { useCurrency } from '../utils/currency';
import { db, logout } from '../firebase';
import { doc, updateDoc, collection, query, where, orderBy, limit, onSnapshot, arrayUnion } from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import WalletModal from './WalletModal';
import Breadcrumb from './Breadcrumb';
import { Notification } from '../types';

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, isAdmin, isSuperAdmin, wallet } = useAuth();
  const { siteSettings } = useSettings();
  const { currencySymbol } = useCurrency();
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = React.useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [messageUnreadCount, setMessageUnreadCount] = React.useState(0);
  const [isWalletModalOpen, setIsWalletModalOpen] = React.useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const userMenuRef = React.useRef<HTMLDivElement>(null);
  const notificationsRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshot(collection(db, 'notifications'), (snapshot) => {
      const notifs = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Notification))
        .filter(n => n.uid === user.uid)
        .sort((a, b) => {
          const aTime = a.createdAt?.toDate?.()?.getTime() ?? new Date(a.createdAt ?? 0).getTime();
          const bTime = b.createdAt?.toDate?.()?.getTime() ?? new Date(b.createdAt ?? 0).getTime();
          return bTime - aTime;
        })
        .slice(0, 20);
      setNotifications(notifs);
      setUnreadCount(notifs.filter(n => n.status === 'unread').length);
    });

    return () => unsubscribe();
  }, [user]);

  React.useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'conversations'),
      where('participants', 'array-contains', user.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const convs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      const unreadUsers = convs.filter(c => c.unreadCount?.[user.uid] > 0).length;
      setMessageUnreadCount(unreadUsers);
    });

    return () => unsubscribe();
  }, [user]);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { status: 'read' });
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const handleAcceptInvite = async (notif: Notification) => {
    if (!user || !notif.data?.teamId) return;

    try {
      await updateDoc(doc(db, 'teams', notif.data.teamId), {
        members: arrayUnion(user.uid)
      });
      await updateDoc(doc(db, 'notifications', notif.id), { status: 'read' });
      toast.success('Joined team successfully!');
      navigate(`/team/${notif.data.teamId}`);
      setIsNotificationsOpen(false);
    } catch (error) {
      console.error('Error joining team:', error);
      toast.error('Failed to join team');
    }
  };

  const handleRejectInvite = async (notif: Notification) => {
    try {
      await updateDoc(doc(db, 'notifications', notif.id), { status: 'read' });
      toast.success('Invitation declined');
    } catch (error) {
      console.error('Error declining invitation:', error);
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'team_invite': return <Users className="w-4 h-4 text-emerald-500" />;
      case 'payment_success': return <CreditCard className="w-4 h-4 text-emerald-500" />;
      case 'withdrawal_update': return <ArrowUpRight className="w-4 h-4 text-emerald-500" />;
      case 'match_win': return <PartyPopper className="w-4 h-4 text-emerald-500" />;
      case 'info': return <Bell className="w-4 h-4 text-blue-500" />;
      case 'warning': return <Bell className="w-4 h-4 text-yellow-500" />;
      case 'success': return <CheckCircle2 className="w-4 h-4 text-emerald-500" />;
      case 'error': return <AlertTriangle className="w-4 h-4 text-red-500" />;
      default: return <Bell className="w-4 h-4 text-white/40" />;
    }
  };

  const getNotificationStyles = (type: string, status: string) => {
    const isUnread = status === 'unread';
    switch (type) {
      case 'error':
        return isUnread 
          ? 'border-red-500/30 bg-red-500/10' 
          : 'border-red-500/10 bg-red-500/5';
      case 'warning':
        return isUnread 
          ? 'border-yellow-500/30 bg-yellow-500/10' 
          : 'border-yellow-500/10 bg-yellow-500/5';
      case 'info':
        return isUnread 
          ? 'border-blue-500/30 bg-blue-500/10' 
          : 'border-blue-500/10 bg-blue-500/5';
      case 'success':
        return isUnread 
          ? 'border-emerald-500/30 bg-emerald-500/10' 
          : 'border-emerald-500/10 bg-emerald-500/5';
      default:
        return isUnread 
          ? 'bg-white/[0.02]' 
          : '';
    }
  };

  React.useEffect(() => {
    const root = window.document.documentElement;
    root.classList.add('dark');
    root.style.backgroundColor = '#0a0a0a';
    root.style.color = 'white';
  }, []);

  const navItems = [
    { name: 'Tournaments', path: '/tournaments', icon: Trophy },
    { name: 'Games', path: '/games', icon: Gamepad2 },
    { name: 'Organizations', path: '/organizations', icon: Users },
    { name: 'Leaderboard', path: '/leaderboard', icon: LayoutDashboard },
  ];

  if (isAdmin) {
    navItems.push({ name: 'Admin', path: '/admin', icon: ShieldCheck });
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-emerald-500/30">
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-[#0a0a0a]/80 backdrop-blur-xl border-b border-white/5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-8">
              <Link to="/" className="flex items-center gap-2 group">
                <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center group-hover:rotate-12 transition-transform overflow-hidden">
                  {siteSettings.siteIcon ? (
                    <img src={siteSettings.siteIcon} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    <Trophy className="w-5 h-5 text-black" />
                  )}
                </div>
                <span className="text-xl font-bold tracking-tighter uppercase">{siteSettings.siteText}</span>
              </Link>

              <div className="hidden md:flex items-center gap-1">
                {navItems.map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                      location.pathname === item.path
                        ? 'bg-white/10 text-white'
                        : 'text-white/60 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {item.name}
                  </Link>
                ))}
              </div>
            </div>

            <div className="hidden md:flex items-center gap-4">
              {user ? (
                <div className="flex items-center gap-4">
                  {/* Notifications */}
                  <div className="relative" ref={notificationsRef}>
                    <button
                      onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                      className="p-2.5 bg-white/5 border border-white/10 rounded-xl text-white/40 hover:text-white hover:bg-white/10 transition-all relative"
                    >
                      <Bell className="w-5 h-5" />
                      {unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-bold flex items-center justify-center rounded-full border-2 border-[#0a0a0a] shadow-lg animate-in zoom-in duration-300">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </button>

                    <AnimatePresence>
                      {isNotificationsOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 10, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 10, scale: 0.95 }}
                          className="absolute right-0 mt-4 w-100 bg-[#0a0a0a] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50"
                        >
                          <div className="p-4 border-b border-white/5 flex items-center justify-between">
                            <h3 className="text-xs font-black uppercase tracking-widest text-white/40">Notifications</h3>
                            <div className="flex items-center gap-2">
                              {unreadCount > 0 && (
                                <span className="text-[12px] font-bold text-emerald-500 px-2 py-0.5 bg-emerald-500/10 rounded-full">
                                  {unreadCount} New
                                </span>
                              )}
                              <Link 
                                to="/notifications" 
                                onClick={() => setIsNotificationsOpen(false)}
                                className="text-[10px] font-bold text-white/40 hover:text-white transition-colors uppercase tracking-widest"
                              >
                                View All
                              </Link>
                            </div>
                          </div>

                          <div className="max-h-[400px] overflow-y-auto scrollbar-hide">
                            {notifications.length === 0 ? (
                              <div className="p-8 text-center">
                                <Bell className="w-8 h-8 text-white/10 mx-auto mb-2" />
                                <p className="text-xs text-white/40">No notifications yet</p>
                              </div>
                            ) : (
                              notifications.map((notif) => (
                                <div
                                  key={notif.id}
                                  className={`p-4 border-b border-white/5 hover:bg-white/5 transition-colors ${getNotificationStyles(notif.type, notif.status)}`}
                                  onClick={() => handleMarkAsRead(notif.id)}
                                >
                                  <div className="flex gap-3">
                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                                      notif.type === 'error' ? 'bg-red-500/10 border-red-500/20' :
                                      notif.type === 'warning' ? 'bg-yellow-500/10 border-yellow-500/20' :
                                      notif.type === 'info' ? 'bg-blue-500/10 border-blue-500/20' :
                                      notif.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20' :
                                      'bg-white/5 border-white/10'
                                    }`}>
                                      {getNotificationIcon(notif.type)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <p className="text-sm font-bold text-white mb-1">{notif.title}</p>
                                      <p className="text-[14px] text-white/40 leading-relaxed mb-2">{notif.message}</p>
                                      
                                      {notif.type === 'team_invite' && notif.status === 'unread' && (
                                        <div className="flex gap-2">
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleAcceptInvite(notif);
                                            }}
                                            className="px-3 py-1 bg-emerald-500 text-black text-[10px] font-black uppercase tracking-widest rounded-md hover:bg-emerald-400 transition-colors"
                                          >
                                            Accept
                                          </button>
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleRejectInvite(notif);
                                            }}
                                            className="px-3 py-1 bg-white/5 text-white/60 text-[10px] font-black uppercase tracking-widest rounded-md hover:bg-white/10 transition-colors"
                                          >
                                            Decline
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="relative" ref={userMenuRef}>
                    <button 
                      onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                    className="flex items-center gap-3 p-1.5 bg-white/5 border border-white/10 rounded-2xl hover:bg-white/10 transition-all group"
                  >
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center overflow-hidden border border-emerald-500/20 shrink-0">
                      {profile?.avatar ? (
                        <img src={profile.avatar} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-4 h-4 text-emerald-500" />
                      )}
                    </div>
                    <div className="text-left hidden sm:block pr-2">
                      <p className="text-xs font-black uppercase tracking-tight truncate max-w-[100px]">
                        {profile?.username || user.email?.split('@')[0]}
                      </p>
                      <p className="text-[10px] font-bold text-white/20 uppercase tracking-widest">
                        {isSuperAdmin ? 'Super Admin' : (profile?.role || 'Player')}
                      </p>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-white/20 transition-transform duration-300 ${isUserMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence>
                    {isUserMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setIsUserMenuOpen(false)} />
                        <motion.div
                          initial={{ opacity: 0, scale: 0.95, y: 10 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.95, y: 10 }}
                          className="absolute right-0 mt-3 w-64 bg-[#0a0a0a] border border-white/10 rounded-3xl shadow-2xl z-50 overflow-hidden backdrop-blur-xl"
                        >
                          <div className="p-4 border-b border-white/5 bg-white/5">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center overflow-hidden border border-emerald-500/20 shrink-0">
                                {profile?.avatar ? (
                                  <img src={profile.avatar} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <User className="w-5 h-5 text-emerald-500" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-black uppercase tracking-tight truncate">
                                  {profile?.username || user.email?.split('@')[0]}
                                </p>
                                <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest truncate">
                                  {user.email}
                                </p>
                                <div className="mt-1 flex items-center gap-2">
                                  <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">{currencySymbol}{wallet?.balance.toLocaleString() || '0'}</span>
                                  <button 
                                    onClick={() => {
                                      setIsWalletModalOpen(true);
                                      setIsUserMenuOpen(false);
                                    }}
                                    className="p-1 bg-emerald-500/10 hover:bg-emerald-500/20 rounded-md transition-colors"
                                  >
                                    <Plus className="w-3 h-3 text-emerald-500" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="p-2">
                            <Link 
                              to={`/profile/${user.uid}`}
                              onClick={() => setIsUserMenuOpen(false)}
                              className="flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                            >
                              <User className="w-4 h-4" /> Profile
                            </Link>
                            <Link 
                              to="/messages"
                              onClick={() => setIsUserMenuOpen(false)}
                              className="flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                            >
                              <MessageSquare className="w-4 h-4" /> Messages
                              {messageUnreadCount > 0 && (
                                <span className="ml-auto min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-bold flex items-center justify-center rounded-full border border-[#0a0a0a]">
                                  {messageUnreadCount}
                                </span>
                              )}
                            </Link>
                            
                            <Link 
                              to="/teams"
                              onClick={() => setIsUserMenuOpen(false)}
                              className="flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                            >
                              <Users className="w-4 h-4" /> Teams
                            </Link>

                            <Link 
                              to="/wallet"
                              onClick={() => setIsUserMenuOpen(false)}
                              className="flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                            >
                              <Wallet className="w-4 h-4" /> Wallet
                            </Link>

                            <Link 
                              to="/settings"
                              onClick={() => setIsUserMenuOpen(false)}
                              className="flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                            >
                              <Settings className="w-4 h-4" /> Settings
                            </Link>
                            
                            <div className="h-[1px] bg-white/5 my-2 mx-2" />
                            

                            <button 
                              onClick={() => {
                                logout();
                                setIsUserMenuOpen(false);
                              }}
                              className="w-full flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-tight text-red-400 hover:text-red-300 hover:bg-red-500/5 rounded-xl transition-all"
                            >
                              <LogOut className="w-4 h-4" /> Sign Out
                            </button>
                          </div>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            ) : (
              <button
                onClick={() => navigate('/login', { state: { from: { pathname: location.pathname } } })}
                className="flex items-center gap-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-full transition-all active:scale-95"
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </button>
            )}
          </div>

            <div className="md:hidden">
              <button
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className="p-2 text-white/60 hover:text-white"
              >
                {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu */}
        <AnimatePresence>
          {isMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden border-t border-white/5 bg-[#0a0a0a]"
            >
              <div className="px-4 py-6 space-y-4">
                {navItems.map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setIsMenuOpen(false)}
                    className="flex items-center gap-3 text-lg font-medium text-white/60 hover:text-white"
                  >
                    <item.icon className="w-5 h-5" />
                    {item.name}
                  </Link>
                ))}
                <div className="pt-4 border-t border-white/5">
                  {user ? (
                    <div className="space-y-4">
                      <Link
                        to={`/profile/${user.uid}`}
                        onClick={() => setIsMenuOpen(false)}
                        className="flex items-center gap-3 text-lg font-medium text-white/60 hover:text-white"
                      >
                        <User className="w-5 h-5" />
                        Profile
                      </Link>
                      <Link
                        to="/messages"
                        onClick={() => setIsMenuOpen(false)}
                        className="flex items-center gap-3 text-lg font-medium text-white/60 hover:text-white"
                      >
                        <MessageSquare className="w-5 h-5" />
                        Messages
                        {messageUnreadCount > 0 && (
                          <span className="ml-auto min-w-[20px] h-[20px] px-1 bg-red-500 text-white text-[10px] font-bold flex items-center justify-center rounded-full border border-[#0a0a0a]">
                            {messageUnreadCount}
                          </span>
                        )}
                      </Link>
                      <Link
                        to="/teams"
                        onClick={() => setIsMenuOpen(false)}
                        className="flex items-center gap-3 text-lg font-medium text-white/60 hover:text-white"
                      >
                        <Users className="w-5 h-5" />
                        Teams
                      </Link>
                      <Link
                        to="/wallet"
                        onClick={() => setIsMenuOpen(false)}
                        className="flex items-center gap-3 text-lg font-medium text-white/60 hover:text-white"
                      >
                        <Wallet className="w-5 h-5" />
                        Wallet
                      </Link>
                      <Link
                        to="/settings"
                        onClick={() => setIsMenuOpen(false)}
                        className="flex items-center gap-3 text-lg font-medium text-white/60 hover:text-white"
                      >
                        <Settings className="w-5 h-5" />
                        Settings
                      </Link>
                      <button
                        onClick={() => {
                          logout();
                          setIsMenuOpen(false);
                        }}
                        className="flex items-center gap-3 text-lg font-medium text-red-400"
                      >
                        <LogOut className="w-5 h-5" />
                        Logout
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        navigate('/login', { state: { from: { pathname: location.pathname } } });
                        setIsMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-500 text-black font-bold rounded-xl"
                    >
                      <LogIn className="w-4 h-4" />
                      Sign In
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <Breadcrumb />
        {children}
      </main>

      <WalletModal 
        isOpen={isWalletModalOpen} 
        onClose={() => setIsWalletModalOpen(false)} 
      />

      <footer className="border-t border-white/5 py-12 mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-white/10 rounded flex items-center justify-center overflow-hidden">
              {siteSettings.siteIcon ? (
                <img src={siteSettings.siteIcon} alt="Logo" className="w-full h-full object-cover" />
              ) : (
                <Trophy className="w-4 h-4 text-white/40" />
              )}
            </div>
            <span className="text-sm font-bold tracking-tighter uppercase text-white/40">{siteSettings.siteText}</span>
          </div>
          <p className="text-sm text-white/20">© 2026 {siteSettings.siteText}. All rights reserved.</p>
          <div className="flex gap-6">
            <a href="#" className="text-white/20 hover:text-white transition-colors">Twitter</a>
            <a href="#" className="text-white/20 hover:text-white transition-colors">Discord</a>
            <a href="#" className="text-white/20 hover:text-white transition-colors">Support</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Layout;
