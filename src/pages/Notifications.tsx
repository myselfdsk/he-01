import React from 'react';
import { db } from '../firebase';
import { collection, onSnapshot, updateDoc, doc, deleteDoc, writeBatch, getDocs } from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { Notification } from '../types';
import { Bell, Trash2, CheckCircle2, Users, CreditCard, ArrowUpRight, Clock, AlertTriangle, Loader2, ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { useNavigate, Link } from 'react-router-dom';

const ITEMS_PER_PAGE = 15;

const Notifications: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [allNotifications, setAllNotifications] = React.useState<Notification[]>([]);
  const [displayCount, setDisplayCount] = React.useState(ITEMS_PER_PAGE);
  const [isLoading, setIsLoading] = React.useState(true);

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
        });
      setAllNotifications(notifs);
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  const notifications = allNotifications.slice(0, displayCount);
  const hasNextPage = displayCount < allNotifications.length;

  const handleMarkAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { status: 'read' });
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!user || notifications.length === 0) return;
    const unreadNotifs = notifications.filter(n => n.status === 'unread');
    if (unreadNotifs.length === 0) return;

    const batch = writeBatch(db);
    unreadNotifs.forEach(notif => {
      batch.update(doc(db, 'notifications', notif.id), { status: 'read' });
    });

    try {
      await batch.commit();
      toast.success('All notifications marked as read');
    } catch (error) {
      console.error('Error marking all as read:', error);
      toast.error('Failed to mark all as read');
    }
  };

  const handleDeleteNotification = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
      toast.success('Notification deleted');
    } catch (error) {
      console.error('Error deleting notification:', error);
      toast.error('Failed to delete notification');
    }
  };

  const handleClearAll = async () => {
    if (!user || notifications.length === 0) return;
    if (!window.confirm('Are you sure you want to clear all notifications?')) return;

    const batch = writeBatch(db);
    notifications.forEach(notif => {
      batch.delete(doc(db, 'notifications', notif.id));
    });

    try {
      await batch.commit();
      toast.success('All notifications cleared');
    } catch (error) {
      console.error('Error clearing notifications:', error);
      toast.error('Failed to clear notifications');
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'team_invite': return <Users className="w-5 h-5 text-emerald-500" />;
      case 'payment_success': return <CreditCard className="w-5 h-5 text-emerald-500" />;
      case 'withdrawal_update': return <ArrowUpRight className="w-5 h-5 text-emerald-500" />;
      case 'match_win': return <CheckCircle2 className="w-5 h-5 text-emerald-500" />;
      case 'tournament_win': return <CheckCircle2 className="w-5 h-5 text-emerald-500" />;
      case 'info': return <Bell className="w-5 h-5 text-blue-500" />;
      case 'warning': return <Bell className="w-5 h-5 text-yellow-500" />;
      case 'success': return <CheckCircle2 className="w-5 h-5 text-emerald-500" />;
      case 'error': return <AlertTriangle className="w-5 h-5 text-red-500" />;
      default: return <Bell className="w-5 h-5 text-white/40" />;
    }
  };

  const getNotificationStyles = (type: string, status: string) => {
    const isUnread = status === 'unread';
    switch (type) {
      case 'error':
        return isUnread 
          ? 'border-red-500/50 bg-red-500/10' 
          : 'border-red-500/20 bg-red-500/5';
      case 'warning':
        return isUnread 
          ? 'border-yellow-500/50 bg-yellow-500/10' 
          : 'border-yellow-500/20 bg-yellow-500/5';
      case 'info':
        return isUnread 
          ? 'border-blue-500/50 bg-blue-500/10' 
          : 'border-blue-500/20 bg-blue-500/5';
      case 'success':
        return isUnread 
          ? 'border-emerald-500/50 bg-emerald-500/10' 
          : 'border-emerald-500/20 bg-emerald-500/5';
      default:
        return isUnread 
          ? 'border-emerald-500/30 bg-emerald-500/[0.02]' 
          : 'bg-white/5 border-white/10';
    }
  };

  const renderMessage = (notif: Notification) => {
    if (notif.data?.tournamentId && notif.data?.tournamentName) {
      const parts = notif.message.split(notif.data.tournamentName);
      return (
        <p className="text-white/60 text-sm leading-relaxed max-w-2xl">
          {parts.map((part, i) => (
            <React.Fragment key={i}>
              {part}
              {i < parts.length - 1 && (
                <Link 
                  to={`/tournament/${notif.data?.tournamentId}`}
                  className="text-emerald-500 hover:text-emerald-400 font-bold underline underline-offset-4 transition-colors"
                >
                  {notif.data.tournamentName}
                </Link>
              )}
            </React.Fragment>
          ))}
        </p>
      );
    }
    return (
      <p className="text-white/60 text-sm leading-relaxed max-w-2xl">
        {notif.message}
      </p>
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-black uppercase tracking-tighter mb-2">Notifications</h1>
          <p className="text-white/40 text-sm">Stay updated with your latest activity</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={handleMarkAllAsRead}
            className="px-4 py-2 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white text-xs font-black uppercase tracking-widest rounded-xl transition-all border border-white/10"
          >
            Mark all as read
          </button>
          <button
            onClick={handleClearAll}
            className="px-4 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-black uppercase tracking-widest rounded-xl transition-all border border-red-500/20"
          >
            Clear all
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {notifications.length === 0 ? (
          <div className="bg-white/5 border border-white/10 rounded-3xl p-12 text-center">
            <Bell className="w-12 h-12 text-white/10 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-white mb-2">No notifications yet</h3>
            <p className="text-white/40 text-sm">We'll notify you when something important happens.</p>
          </div>
        ) : (
          <AnimatePresence mode="popLayout">
            {notifications.map((notif) => (
              <motion.div
                key={notif.id}
                layout
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className={`group relative border rounded-3xl p-6 transition-all hover:bg-white/[0.07] ${getNotificationStyles(notif.type, notif.status)}`}
              >
                <div className="flex gap-6">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border transition-transform group-hover:scale-110 ${
                    notif.type === 'error' ? 'bg-red-500/10 border-red-500/20' :
                    notif.type === 'warning' ? 'bg-yellow-500/10 border-yellow-500/20' :
                    notif.type === 'info' ? 'bg-blue-500/10 border-blue-500/20' :
                    notif.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20' :
                    'bg-white/5 border-white/10'
                  }`}>
                    {getNotificationIcon(notif.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <div>
                        <h3 className="text-lg font-bold text-white group-hover:text-emerald-400 transition-colors">
                          {notif.title}
                        </h3>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="flex items-center gap-1.5 text-[10px] font-bold text-white/20 uppercase tracking-widest">
                            <Clock className="w-3 h-3" />
                            {notif.createdAt ? formatDistanceToNow(notif.createdAt.toDate ? notif.createdAt.toDate() : new Date(notif.createdAt), { addSuffix: true }) : 'Just now'}
                          </span>
                          {notif.status === 'unread' && (
                            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        {notif.status === 'unread' && (
                          <button
                            onClick={() => handleMarkAsRead(notif.id)}
                            className="p-2 bg-emerald-500/10 text-emerald-500 rounded-lg hover:bg-emerald-500/20 transition-colors"
                            title="Mark as read"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteNotification(notif.id)}
                          className="p-2 bg-red-500/10 text-red-400 rounded-lg hover:bg-red-500/20 transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {renderMessage(notif)}
                    
                    {(notif.type === 'team_invite' || notif.data?.tournamentId) && notif.status === 'unread' && (
                      <div className="flex gap-3 mt-4">
                        {notif.type === 'team_invite' ? (
                          <button
                            onClick={() => navigate(`/invite/${notif.data?.teamId}`)}
                            className="px-6 py-2 bg-emerald-500 text-black text-xs font-black uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-colors"
                          >
                            View Invitation
                          </button>
                        ) : notif.data?.tournamentId && (
                          <button
                            onClick={() => navigate(`/tournament/${notif.data?.tournamentId}`)}
                            className="px-6 py-2 bg-emerald-500 text-black text-xs font-black uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-colors"
                          >
                            View Tournament
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        )}

        {/* Load More Button */}
        {hasNextPage && (
          <div className="flex justify-center pt-12">
            <button
              onClick={() => setDisplayCount(prev => prev + ITEMS_PER_PAGE)}
              className="px-10 py-4 bg-white/5 hover:bg-white/10 text-white text-xs font-black uppercase tracking-[0.2em] rounded-2xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-3 group"
            >
              <ChevronDown className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" />
              Load More Notifications
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Notifications;
