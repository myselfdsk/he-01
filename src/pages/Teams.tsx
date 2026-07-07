import React, { useState, useEffect } from 'react';
import { Users, Plus, X, MoreVertical, Check, XCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../AuthContext';
import { db } from '../firebase';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp, getDocs, getDoc, doc, updateDoc, deleteDoc, arrayUnion, limit, startAfter, QueryDocumentSnapshot } from 'firebase/firestore';
import { Team, Notification } from '../types';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, ChevronDown } from 'lucide-react';

const ITEMS_PER_PAGE = 10;

const Teams: React.FC = () => {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const {
    data: teamsData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading
  } = useInfiniteQuery({
    queryKey: ['user-teams', user?.uid],
    queryFn: async ({ pageParam }) => {
      if (!user) return { docs: [], lastVisible: null };
      let q = query(
        collection(db, 'teams'),
        where('members', 'array-contains', user.uid),
        limit(ITEMS_PER_PAGE)
      );
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Team));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: !!user
  });

  const teams = teamsData?.pages.flatMap(page => page.docs) || [];

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [creating, setCreating] = useState(false);

  const queryClient = useQueryClient();
  const [pendingInvites, setPendingInvites] = useState<{ notification: Notification; team: Team }[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;

    const fetchPendingInvites = async () => {
      setLoadingInvites(true);
      try {
        const snapshot = await getDocs(collection(db, 'notifications'));
        const notifications = snapshot.docs
          .map(doc => ({ id: doc.id, ...doc.data() } as Notification))
          .filter(n => n.uid === user.uid && n.type === 'team_invite' && n.status === 'unread');

        const invites = await Promise.all(
          notifications.map(async (notif) => {
            if (!notif.data?.teamId) return null;
            try {
              const teamSnap = await getDoc(doc(db, 'teams', notif.data.teamId));
              if (!teamSnap.exists()) return null;
              const team = { id: teamSnap.id, ...teamSnap.data() } as Team;
              return { notification: notif, team };
            } catch {
              return null;
            }
          })
        );

        setPendingInvites(invites.filter((inv): inv is { notification: Notification; team: Team } => inv !== null));
      } catch (error) {
        console.error('Error fetching pending invites:', error);
      } finally {
        setLoadingInvites(false);
      }
    };

    fetchPendingInvites();
  }, [user]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !teamName.trim()) return;

    setCreating(true);
    try {
      const inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      const teamData = {
        name: teamName.trim(),
        ownerUid: user.uid,
        members: [user.uid],
        inviteCode,
        createdAt: new Date().toISOString()
      };

      const docRef = await addDoc(collection(db, 'teams'), teamData);
      toast.success('Team created successfully!');
      navigate(`/teams/${docRef.id}/${encodeURIComponent(teamData.name.toLowerCase().replace(/\s+/g, '-'))}/overview`);
    } catch (error) {
      console.error('Error creating team:', error);
      toast.error('Failed to create team');
    } finally {
      setCreating(false);
      setIsCreateModalOpen(false);
    }
  };

  const handleAcceptInvite = async (notif: Notification) => {
    if (!user || !notif.data?.teamId) return;
    setAcceptingId(notif.id);
    setOpenMenuId(null);
    try {
      const teamSnap = await getDoc(doc(db, 'teams', notif.data.teamId));
      await updateDoc(doc(db, 'teams', notif.data.teamId), {
        members: arrayUnion(user.uid)
      });
      await deleteDoc(doc(db, 'notifications', notif.id));
      if (teamSnap.exists()) {
        const teamData = teamSnap.data() as Team;
        await addDoc(collection(db, 'notifications'), {
          uid: teamData.ownerUid,
          title: 'Invitation Accepted',
          message: `${profile?.username || 'A user'} has accepted your invitation to join ${teamData.name}.`,
          type: 'general',
          status: 'unread',
          data: {
            teamId: notif.data.teamId,
            acceptedUserUid: user.uid
          },
          createdAt: serverTimestamp()
        });
      }
      setPendingInvites(prev => prev.filter(inv => inv.notification.id !== notif.id));
      queryClient.invalidateQueries({ queryKey: ['user-teams', user?.uid] });
      toast.success('Team joined successfully!');
    } catch (error) {
      console.error('Error accepting invite:', error);
      toast.error('Failed to accept invite');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleRejectInvite = async (notif: Notification) => {
    if (!user || !notif.data?.teamId) return;
    setRejectingId(notif.id);
    setOpenMenuId(null);
    try {
      const teamSnap = await getDoc(doc(db, 'teams', notif.data.teamId));
      if (teamSnap.exists()) {
        const teamData = teamSnap.data() as Team;
        await addDoc(collection(db, 'notifications'), {
          uid: teamData.ownerUid,
          title: 'Invitation Rejected',
          message: `${profile?.username || 'A user'} has declined the invitation to join ${teamData.name}.`,
          type: 'general',
          status: 'unread',
          data: {
            teamId: notif.data.teamId,
            invitedUserUid: user.uid
          },
          createdAt: serverTimestamp()
        });
      }
      await deleteDoc(doc(db, 'notifications', notif.id));
      setPendingInvites(prev => prev.filter(inv => inv.notification.id !== notif.id));
      toast.success('Invitation rejected');
    } catch (error) {
      console.error('Error rejecting invite:', error);
      toast.error('Failed to reject invite');
    } finally {
      setRejectingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-12 px-4">
      <div className="flex items-center justify-between mb-12">
        <h1 className="text-4xl font-black uppercase tracking-tighter">Your Teams</h1>
        {(teams.length > 0 || pendingInvites.length > 0) && (
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="flex items-center gap-2 px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all active:scale-95"
          >
            <Plus className="w-5 h-5" />
            Create team
          </button>
        )}
      </div>

      {pendingInvites.length > 0 && (
        <div className="mb-12">
          <div className="flex items-center gap-3 mb-6">
            <Users className="w-5 h-5 text-emerald-500" />
            <h2 className="text-2xl font-black uppercase tracking-tighter">Pending Invites</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingInvites.map(({ notification, team }) => (
              <div
                key={notification.id}
                className="p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 bg-emerald-500/10 rounded-2xl flex items-center justify-center overflow-hidden border border-emerald-500/20 shrink-0">
                    {team.avatar ? (
                      <img src={team.avatar} alt={team.name} className="w-full h-full object-cover" />
                    ) : (
                      <Users className="w-7 h-7 text-emerald-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold truncate">{team.name}</p>
                    <p className="text-sm text-white/40">{team.members.length} {team.members.length === 1 ? 'member' : 'members'}</p>
                    <p className="text-[10px] text-white/20 font-medium truncate">Invited by {notification.data?.inviterName || 'someone'}</p>
                  </div>
                </div>
                <div className="relative shrink-0">
                  <button
                    onClick={() => setOpenMenuId(openMenuId === notification.id ? null : notification.id)}
                    className="p-2 hover:bg-white/10 rounded-xl transition-all text-white/40 hover:text-white"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>
                  <AnimatePresence>
                    {openMenuId === notification.id && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setOpenMenuId(null)} />
                        <motion.div
                          initial={{ opacity: 0, y: 10, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 10, scale: 0.95 }}
                          className="absolute right-0 mt-2 w-48 bg-[#0f0f0f] border border-white/10 rounded-2xl shadow-2xl z-20 overflow-hidden"
                        >
                          <div className="p-2">
                            <button
                              onClick={() => handleAcceptInvite(notification)}
                              disabled={acceptingId === notification.id}
                              className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-emerald-500 hover:bg-emerald-500/10 rounded-xl transition-all disabled:opacity-50"
                            >
                              <Check className="w-4 h-4" />
                              {acceptingId === notification.id ? 'Accepting...' : 'Accept Invite'}
                            </button>
                            <button
                              onClick={() => handleRejectInvite(notification)}
                              disabled={rejectingId === notification.id}
                              className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-400 hover:bg-red-500/10 rounded-xl transition-all disabled:opacity-50"
                            >
                              <XCircle className="w-4 h-4" />
                              {rejectingId === notification.id ? 'Rejecting...' : 'Reject Invite'}
                            </button>
                          </div>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {teams.length === 0 && pendingInvites.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-20 h-20 bg-white/5 rounded-3xl flex items-center justify-center mb-6">
            <Users className="w-10 h-10 text-white/20" />
          </div>
          <h2 className="text-2xl font-bold mb-2">No Teams</h2>
          <p className="text-white/40 mb-8">You are not a member of any team.</p>
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="px-8 py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all active:scale-95"
          >
            Create team
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {teams.map((team) => (
            <Link
              key={team.id}
              to={`/teams/${team.id}/${encodeURIComponent(team.name.toLowerCase().replace(/\s+/g, '-'))}/overview`}
              className="p-6 bg-white/5 border border-white/10 rounded-3xl hover:bg-white/10 transition-all group"
            >
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 bg-emerald-500/10 rounded-2xl flex items-center justify-center overflow-hidden border border-emerald-500/20">
                  {team.avatar ? (
                    <img src={team.avatar} alt={team.name} className="w-full h-full object-cover" />
                  ) : (
                    <Users className="w-8 h-8 text-emerald-500" />
                  )}
                </div>
                <div>
                  <h3 className="text-xl font-bold group-hover:text-emerald-500 transition-colors">{team.name}</h3>
                  <p className="text-sm text-white/40">{team.members.length} members</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Load More Button */}
      {hasNextPage && (
        <div className="flex justify-center pt-12">
          <button
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            className="px-10 py-4 bg-white/5 hover:bg-white/10 text-white text-xs font-black uppercase tracking-[0.2em] rounded-2xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-3 group"
          >
            {isFetchingNextPage ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ChevronDown className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" />
            )}
            {isFetchingNextPage ? 'Loading...' : 'Load More Teams'}
          </button>
        </div>
      )}

      <AnimatePresence>
        {isCreateModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCreateModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-[#0a0a0a] border border-white/10 rounded-[32px] p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-bold">Create Team</h2>
                <button
                  onClick={() => setIsCreateModalOpen(false)}
                  className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                >
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <form onSubmit={handleCreateTeam} className="space-y-6">
                <div>
                  <label className="block text-xs font-black uppercase tracking-widest text-white/40 mb-2">
                    Team Name
                  </label>
                  <input
                    type="text"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="Enter team name"
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white placeholder:text-white/20 focus:outline-none focus:border-emerald-500/50 transition-all"
                    autoFocus
                  />
                </div>

                <button
                  type="submit"
                  disabled={creating || !teamName.trim()}
                  className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:hover:bg-emerald-500 text-black font-black uppercase tracking-widest rounded-2xl transition-all active:scale-95"
                >
                  {creating ? 'Creating...' : 'Continue'}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Teams;
