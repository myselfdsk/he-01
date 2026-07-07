import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Users, User, Trophy, Settings, Plus, X, Copy, Search, Flame, Video, Info, CheckCircle2, MoreVertical, Edit2, Shield, UserMinus, Trash2, ChevronRight, AlertTriangle, Bell } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../AuthContext';
import { db } from '../firebase';
import { doc, onSnapshot, collection, query, where, getDocs, getDoc, updateDoc, arrayUnion, addDoc, serverTimestamp, limit, deleteDoc, arrayRemove } from 'firebase/firestore';
import { Team, TeamInvite, TeamInviteLog, UserProfile, Tournament } from '../types';
import toast from 'react-hot-toast';

const TEAM_ROLES = [
  'In Game Leader',
  'Rusher',
  'Sniper',
  'Support',
  'Nedar',
  'Team Coach',
  'Team Manager'
];

const TeamDetail: React.FC = () => {
  const params = useParams<{ id: string; teamname?: string; tab?: string }>();
  const id = params.id || '';
  const urlTab = params.tab as 'overview' | 'member' | 'stats' | undefined;
  const { user, profile, isSuperAdmin } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'member' | 'stats'>('overview');
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [defaultUsers, setDefaultUsers] = useState<UserProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [activities, setActivities] = useState<any[]>([]);
  const navigate = useNavigate();
  const isOwner = user?.uid === team?.ownerUid;

  // Settings & Modals
  const [isSettingsDropdownOpen, setIsSettingsDropdownOpen] = useState(false);
  const [isEditTeamModalOpen, setIsEditTeamModalOpen] = useState(false);
  const [isAssignRoleModalOpen, setIsAssignRoleModalOpen] = useState(false);
  const [isTransferCaptainshipModalOpen, setIsTransferCaptainshipModalOpen] = useState(false);
  const [isDeleteTeamModalOpen, setIsDeleteTeamModalOpen] = useState(false);

  // Forms
  const [teamForm, setTeamForm] = useState({ name: '', description: '', avatar: '' });
  const [selectedMemberForRole, setSelectedMemberForRole] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [newCaptainUid, setNewCaptainUid] = useState<string>('');
  const [isUpdating, setIsUpdating] = useState(false);
  const isDeletingRef = React.useRef(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 1024 * 1024) {
        toast.error('Image size must be less than 1MB');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setTeamForm({ ...teamForm, avatar: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const getSetupProgress = () => {
    if (!team) return { completed: 0, total: 3, currentStep: 1 };
    
    let completed = 0;
    // Step 1: Details (Name is always there, so check description and avatar)
    const hasDetails = !!(team.description && team.avatar);
    if (hasDetails) completed++;
    
    // Step 2: Members (Owner is always there, so check if length > 1)
    const hasMembers = team.members.length > 1;
    if (hasMembers) completed++;
    
    // Step 3: Roles (Check if any roles assigned)
    const hasRoles = !!(team.memberRoles && Object.keys(team.memberRoles).length > 0);
    if (hasRoles) completed++;
    
    let currentStep = 1;
    if (!hasDetails) currentStep = 1;
    else if (!hasMembers) currentStep = 2;
    else if (!hasRoles) currentStep = 3;
    else currentStep = 4; // All done

    return { completed, total: 3, currentStep };
  };

  const { completed, total, currentStep } = getSetupProgress();
  const isSetupComplete = completed === total;

  useEffect(() => {
    if (!id) return;

    const unsubscribe = onSnapshot(doc(db, 'teams', id), async (snapshot) => {
      if (!snapshot.exists()) {
        if (!isDeletingRef.current) {
          toast.error('Team not found');
          navigate('/teams');
        }
        return;
      }

      const teamData = { id: snapshot.id, ...snapshot.data() } as Team;
      setTeam(teamData);

      // Redirect old /team/:id URL to new /teams/:id/:teamname/:tab format
      if (!params.teamname) {
        navigate(`/teams/${teamData.id}/${encodeURIComponent(teamData.name.toLowerCase().replace(/\s+/g, '-'))}/${activeTab}`, { replace: true });
      }

      // Fetch members
      if (teamData.members && teamData.members.length > 0) {
        const membersQuery = query(
          collection(db, 'users'),
          where('id', 'in', teamData.members)
        );
        const membersSnapshot = await getDocs(membersQuery);
        const membersData = membersSnapshot.docs.map(doc => doc.data() as UserProfile);
        setMembers(membersData);
      } else {
        setMembers([]);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [id, navigate]);

  useEffect(() => {
    if (urlTab && ['overview', 'member', 'stats'].includes(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  useEffect(() => {
    if (!id) return;

    const fetchActivities = async () => {
      try {
        // Fetch tournaments where this team is registered
        const tournamentsQuery = query(
          collection(db, 'tournaments'),
          where('mode', '==', 'Team')
        );
        const tournamentsSnapshot = await getDocs(tournamentsQuery);
        
        const teamActivities: any[] = [];
        
        tournamentsSnapshot.docs.forEach(doc => {
          const tournament = doc.data() as Tournament;
          const registration = tournament.teamParticipants?.find((tp: any) => tp.teamId === id);
          if (registration) {
            teamActivities.push({
              id: `${doc.id}_join`,
              type: 'tournament_join',
              tournamentName: tournament.name,
              tournamentId: doc.id,
              timestamp: registration.registeredAt || tournament.createdAt,
            });
          }
        });

        // Sort by timestamp descending
        teamActivities.sort((a, b) => {
          const timeA = a.timestamp?.seconds || 0;
          const timeB = b.timestamp?.seconds || 0;
          return timeB - timeA;
        });

        setActivities(teamActivities);
      } catch (error) {
        console.error('Error fetching team activities:', error);
      }
    };

    fetchActivities();
  }, [id]);

  // Fetch default users for invite modal
  useEffect(() => {
    const fetchDefaultUsers = async () => {
      if (!isInviteModalOpen) return;
      try {
        const q = query(collection(db, 'users'), limit(10));
        const snapshot = await getDocs(q);
        const users = snapshot.docs
          .map(doc => doc.data() as UserProfile)
          .filter(u => u.uid !== user?.uid && !team?.members.includes(u.uid));
        setDefaultUsers(users);
      } catch (error) {
        console.error('Error fetching default users:', error);
      }
    };
    fetchDefaultUsers();
  }, [isInviteModalOpen, user?.uid, team?.members]);

  useEffect(() => {
    const searchUsers = async () => {
      if (searchQuery.length < 2) {
        setSearchResults([]);
        return;
      }

      setSearching(true);
      try {
        const q = query(
          collection(db, 'users'),
          where('username', '>=', searchQuery),
          where('username', '<=', searchQuery + '\uf8ff'),
          limit(10)
        );
        const snapshot = await getDocs(q);
        const users = snapshot.docs
          .map(doc => doc.data() as UserProfile)
          .filter(u => u.uid !== user?.uid && !team?.members.includes(u.uid));
        setSearchResults(users);
      } catch (error) {
        console.error('Error searching users:', error);
      } finally {
        setSearching(false);
      }
    };

    const timer = setTimeout(searchUsers, 500);
    return () => clearTimeout(timer);
  }, [searchQuery, team?.members, user?.uid]);

  const handleCopyInvite = () => {
    if (!team) return;
    const link = `${window.location.origin}/invite/${team.id}`;
    navigator.clipboard.writeText(link);
    toast.success('Invite link copied!');
  };

  const handleInviteUser = async (targetUser: UserProfile) => {
    if (!user || !team || !profile) return;

    try {
      const existingInvite = (team.pendingInvites || []).find(inv => inv.uid === targetUser.uid);
      if (existingInvite) {
        toast.error('This user has already been invited.');
        return;
      }
      const newInvite: TeamInvite = {
        uid: targetUser.uid,
        username: targetUser.username,
        invitedByUid: user.uid,
        invitedByName: profile.username,
        invitedAt: new Date().toISOString(),
        remindCount: 0,
      };
      const logEntry: TeamInviteLog = {
        invitedUserUid: targetUser.uid,
        invitedUser: targetUser.username,
        invitedByUid: user.uid,
        invitedBy: profile.username,
        timestamp: new Date().toISOString(),
      };
      const teamSnap = await getDoc(doc(db, 'teams', team.id));
      const currentTeam = teamSnap.data() as Team;
      await updateDoc(doc(db, 'teams', team.id), {
        pendingInvites: [...(currentTeam.pendingInvites || []), newInvite],
        inviteLog: [...(currentTeam.inviteLog || []), logEntry],
      });
      setTeam(prev => prev ? {
        ...prev,
        pendingInvites: [...(prev.pendingInvites || []), newInvite],
        inviteLog: [...(prev.inviteLog || []), logEntry],
      } : null);
      toast.success(`Invitation sent to ${targetUser.username}!`);
    } catch (error: any) {
      console.error('Error sending invitation:', error);
      toast.error(error?.message ? `Invite failed: ${error.message}` : 'Failed to send invitation');
    }
  };

  const handleCancelInvite = async (invite: TeamInvite) => {
    if (!team) return;
    try {
      const teamSnap = await getDoc(doc(db, 'teams', team.id));
      const currentTeam = teamSnap.data() as Team;
      await updateDoc(doc(db, 'teams', team.id), {
        pendingInvites: (currentTeam.pendingInvites || []).filter(inv => inv.uid !== invite.uid),
      });
      setTeam(prev => prev ? { ...prev, pendingInvites: (prev.pendingInvites || []).filter(inv => inv.uid !== invite.uid) } : null);
      toast.success(`Invite cancelled for ${invite.username}`);
    } catch (error) {
      console.error('Error cancelling invite:', error);
      toast.error('Failed to cancel invite');
    }
  };

  const handleRemindInvite = async (invite: TeamInvite) => {
    if (!team || !profile) return;
    try {
      const teamSnap = await getDoc(doc(db, 'teams', team.id));
      const currentTeam = teamSnap.data() as Team;
      const updated: TeamInvite = { ...invite, remindCount: invite.remindCount + 1, invitedAt: new Date().toISOString() };
      await updateDoc(doc(db, 'teams', team.id), {
        pendingInvites: [...(currentTeam.pendingInvites || []).filter(inv => inv.uid !== invite.uid), updated],
      });
      setTeam(prev => prev ? {
        ...prev,
        pendingInvites: [...(prev.pendingInvites || []).filter(inv => inv.uid !== invite.uid), updated],
      } : null);
      await addDoc(collection(db, 'notifications'), {
        uid: invite.uid,
        title: 'Team Invitation Reminder',
        message: `${profile.username} reminded you to join ${team.name}`,
        type: 'team_invite',
        status: 'unread',
        data: {
          teamId: team.id,
          teamName: team.name,
          inviterUid: user?.uid,
          inviterName: profile.username,
          reminder: true,
        },
        createdAt: serverTimestamp(),
      });
      toast.success(`Reminder sent to ${invite.username}`);
    } catch (error) {
      console.error('Error sending reminder:', error);
      toast.error('Failed to send reminder');
    }
  };

  const handleEditTeam = async () => {
    if (!team || (!isOwner && !isSuperAdmin)) return;
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, 'teams', team.id), {
        name: teamForm.name,
        description: teamForm.description,
        avatar: teamForm.avatar
      });
      setTeam(prev => prev ? { ...prev, name: teamForm.name, description: teamForm.description, avatar: teamForm.avatar } : null);
      toast.success('Team updated successfully!');
      setIsEditTeamModalOpen(false);
    } catch (error) {
      console.error('Error updating team:', error);
      toast.error('Failed to update team');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAssignRole = async () => {
    if (!team || (!isOwner && !isSuperAdmin) || !selectedMemberForRole || !selectedRole) return;
    setIsUpdating(true);
    try {
      const updatedRoles = { ...(team.memberRoles || {}), [selectedMemberForRole]: selectedRole };
      await updateDoc(doc(db, 'teams', team.id), {
        memberRoles: updatedRoles
      });
      setTeam(prev => prev ? { ...prev, memberRoles: updatedRoles } : null);
      toast.success('Role assigned successfully!');
      setIsAssignRoleModalOpen(false);
    } catch (error) {
      console.error('Error assigning role:', error);
      toast.error('Failed to assign role');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleTransferCaptainship = async () => {
    if (!team || (!isOwner && !isSuperAdmin) || !newCaptainUid) return;
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, 'teams', team.id), {
        ownerUid: newCaptainUid
      });
      setTeam(prev => prev ? { ...prev, ownerUid: newCaptainUid } : null);
      toast.success('Ownership transferred!');
      setIsTransferCaptainshipModalOpen(false);
    } catch (error) {
      console.error('Error transferring ownership:', error);
      toast.error('Failed to transfer ownership');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteTeam = async () => {
    if (!team || (!isOwner && !isSuperAdmin)) return;
    
    const confirm = window.confirm('Are you sure you want to delete this team? This action cannot be undone.');
    if (!confirm) return;

    setIsUpdating(true);
    isDeletingRef.current = true;
    try {
      await deleteDoc(doc(db, 'teams', team.id));
      toast.success('Team deleted successfully!');
      navigate('/teams');
    } catch (error) {
      console.error('Error deleting team:', error);
      isDeletingRef.current = false;
      toast.error('Failed to delete team');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!team || (!isOwner && !isSuperAdmin)) return;
    if (memberUid === team.ownerUid) {
      toast.error('Cannot remove the captain');
      return;
    }

    const confirm = window.confirm('Are you sure you want to remove this member?');
    if (!confirm) return;

    try {
      await updateDoc(doc(db, 'teams', team.id), {
        members: arrayRemove(memberUid)
      });
      setTeam(prev => prev ? { ...prev, members: prev.members.filter(m => m !== memberUid) } : null);
      setMembers(prev => prev.filter(m => m.uid !== memberUid));
      toast.success('Member removed successfully!');
    } catch (error) {
      console.error('Error removing member:', error);
      toast.error('Failed to remove member');
    }
  };

  useEffect(() => {
    if (team) {
      setTeamForm({
        name: team.name,
        description: team.description || '',
        avatar: team.avatar || ''
      });
    }
  }, [team]);

  if (loading || !team) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto py-8 px-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 mb-12">
        <div className="flex items-center gap-6">
          <div className="relative group">
            <div className="w-24 h-24 md:w-32 md:h-32 bg-white/5 rounded-[40px] flex items-center justify-center overflow-hidden border border-white/10 shadow-2xl transition-transform group-hover:scale-105">
              {team.avatar ? (
                <img src={team.avatar} alt={team.name} className="w-full h-full object-cover" />
              ) : (
                <Users className="w-12 h-12 md:w-16 md:h-16 text-white/20" />
              )}
            </div>
            {(isOwner || isSuperAdmin) && (
              <button className="absolute bottom-0 right-0 p-2 bg-[#0a0a0a] border border-white/10 rounded-xl text-white/40 hover:text-white transition-colors shadow-xl">
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-500">Team</span>
            </div>
            <h1 className="text-4xl md:text-6xl font-black tracking-tighter mb-2">{team.name}</h1>
            <p className="text-white/40 font-medium">{team.members.length} {team.members.length === 1 ? 'member' : 'members'}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsInviteModalOpen(true)}
            className="px-8 py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-widest rounded-xl transition-all active:scale-95 shadow-lg shadow-emerald-500/20"
          >
            Invite
          </button>
          {(isOwner || isSuperAdmin) && (
            <div className="relative">
              <button
                onClick={() => setIsSettingsDropdownOpen(!isSettingsDropdownOpen)}
                className={`p-3 bg-white/5 border border-white/10 rounded-xl text-white/60 hover:text-white hover:bg-white/10 transition-all ${isSettingsDropdownOpen ? 'bg-white/10 text-white' : ''}`}
              >
                <Settings className="w-5 h-5" />
              </button>

              <AnimatePresence>
                {isSettingsDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setIsSettingsDropdownOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      className="absolute right-0 mt-2 w-56 bg-[#0f0f0f] border border-white/10 rounded-2xl shadow-2xl z-20 overflow-hidden"
                    >
                      <div className="p-2">
                        <button
                          onClick={() => {
                            setIsEditTeamModalOpen(true);
                            setIsSettingsDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                        >
                          <Edit2 className="w-4 h-4" />
                          Edit Team
                        </button>
                        <button
                          onClick={() => {
                            setIsAssignRoleModalOpen(true);
                            setIsSettingsDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                        >
                          <Shield className="w-4 h-4" />
                          Assign Role
                        </button>
                        <button
                          onClick={() => {
                            setIsTransferCaptainshipModalOpen(true);
                            setIsSettingsDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-white/60 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                        >
                          <Users className="w-4 h-4" />
                          Transfer Ownership
                        </button>
                        <div className="h-px bg-white/5 my-2" />
                        <button
                          onClick={() => {
                            setIsDeleteTeamModalOpen(true);
                            setIsSettingsDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-500 hover:bg-red-500/10 rounded-xl transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                          Delete Team
                        </button>
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-8 border-b border-white/5 mb-12">
        {(['overview', 'member', 'stats'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => {
              setActiveTab(tab);
              if (team) {
                navigate(`/teams/${team.id}/${encodeURIComponent(team.name.toLowerCase().replace(/\s+/g, '-'))}/${tab}`);
              }
            }}
            className={`pb-4 text-sm font-black uppercase tracking-widest transition-all relative ${
              activeTab === tab ? 'text-white' : 'text-white/40 hover:text-white'
            }`}
          >
            {tab}
            {activeTab === tab && (
              <motion.div
                layoutId="activeTab"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500"
              />
            )}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-12">
          {activeTab === 'overview' && (
            <div className="space-y-12">
              <section>
                <div className="flex items-center gap-3 mb-8">
                  <Flame className="w-5 h-5 text-emerald-500" />
                  <h2 className="text-2xl font-bold uppercase tracking-tight">Activities</h2>
                </div>
                {activities.length > 0 ? (
                  <div className="space-y-4">
                    {activities.map((activity) => (
                      <div key={activity.id} className="p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center">
                            <Trophy className="w-6 h-6 text-emerald-500" />
                          </div>
                          <div>
                            <p className="font-bold">Joined Tournament</p>
                            <p className="text-sm text-white/40">Registered for "{activity.tournamentName}"</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-black uppercase tracking-widest text-white/20">
                            {activity.timestamp?.seconds ? new Date(activity.timestamp.seconds * 1000).toLocaleDateString() : 'Recently'}
                          </p>
                          <Link 
                            to={`/tournaments/${activity.tournamentId}`}
                            className="text-xs font-bold text-emerald-500 hover:text-emerald-400 transition-colors"
                          >
                            View Tournament
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-20 bg-white/5 border border-white/10 rounded-[40px] text-center">
                    <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mb-4">
                      <Flame className="w-8 h-8 text-white/10" />
                    </div>
                    <h3 className="text-lg font-bold mb-1">No activities</h3>
                    <p className="text-white/40">This team has not played anything yet.</p>
                  </div>
                )}
              </section>

              {(team.inviteLog && team.inviteLog.length > 0) && (
                <section>
                  <div className="flex items-center gap-3 mb-8">
                    <User className="w-5 h-5 text-emerald-500" />
                    <h2 className="text-2xl font-bold uppercase tracking-tight">Invite History</h2>
                  </div>
                  <div className="space-y-3">
                    {[...team.inviteLog].reverse().slice(0, 10).map((log, idx) => (
                      <div key={idx} className="p-5 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-white/5 rounded-xl flex items-center justify-center">
                            <User className="w-5 h-5 text-emerald-500" />
                          </div>
                          <div>
                            <p className="font-bold text-sm">
                              <span className="text-emerald-400">{log.invitedBy}</span>
                              <span className="text-white/40 mx-1.5">invited</span>
                              <span className="text-white">{log.invitedUser}</span>
                            </p>
                          </div>
                        </div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-white/20 shrink-0">
                          {new Date(log.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'member' && (
            <div className="space-y-12">
              {/* Players Row */}
              <section className="space-y-6">
                <div className="flex items-center gap-3">
                  <Users className="w-5 h-5 text-emerald-500" />
                  <h3 className="text-xl font-bold uppercase tracking-tight">Players</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {members
                    .filter(m => team.memberRoles?.[m.uid] !== 'Team Coach' && team.memberRoles?.[m.uid] !== 'Team Manager')
                    .sort((a, b) => {
                      const roleA = team.memberRoles?.[a.uid];
                      const roleB = team.memberRoles?.[b.uid];
                      if (roleA === 'In Game Leader') return -1;
                      if (roleB === 'In Game Leader') return 1;
                      return 0;
                    })
                    .map((member) => (
                      <div key={member.uid} className="p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4 group">
                        <div className="flex items-center gap-4">
                          <Link to={`/profile/${member.uid}`} className="w-12 h-12 rounded-xl bg-white/10 overflow-hidden hover:ring-2 hover:ring-emerald-500/50 transition-all">
                            {member.avatar ? (
                              <img src={member.avatar} alt={member.username} className="w-full h-full object-cover" />
                            ) : (
                              <User className="w-6 h-6 text-white/20 m-3" />
                            )}
                          </Link>
                          <div>
                            <Link to={`/profile/${member.uid}`} className="font-bold hover:text-emerald-500 transition-colors">{member.username}</Link>
                            <div className="flex flex-col gap-0.5">
                              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">
                                {member.uid === team.ownerUid ? 'Captain' : 'Member'}
                              </p>
                              {team.memberRoles?.[member.uid] && (
                                <p className="text-[10px] font-black uppercase tracking-widest text-white/40">
                                  {team.memberRoles[member.uid]}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {(isOwner || isSuperAdmin) && member.uid !== team.ownerUid && (
                          <button
                            onClick={() => handleRemoveMember(member.uid)}
                            className="p-2 text-white/20 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all opacity-0 group-hover:opacity-100"
                            title="Remove Member"
                          >
                            <UserMinus className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              </section>

              {/* Coach Row */}
              <section className="space-y-6">
                <div className="flex items-center gap-3">
                  <Shield className="w-5 h-5 text-emerald-500" />
                  <h3 className="text-xl font-bold uppercase tracking-tight">Team Coach</h3>
                </div>
                {members.some(m => team.memberRoles?.[m.uid] === 'Team Coach') ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {members
                      .filter(m => team.memberRoles?.[m.uid] === 'Team Coach')
                      .map((member) => (
                        <div key={member.uid} className="p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4 group">
                          <div className="flex items-center gap-4">
                            <Link to={`/profile/${member.uid}`} className="w-12 h-12 rounded-xl bg-white/10 overflow-hidden hover:ring-2 hover:ring-emerald-500/50 transition-all">
                              {member.avatar ? (
                                <img src={member.avatar} alt={member.username} className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-6 h-6 text-white/20 m-3" />
                              )}
                            </Link>
                            <div>
                              <Link to={`/profile/${member.uid}`} className="font-bold hover:text-emerald-500 transition-colors">{member.username}</Link>
                              <div className="flex flex-col gap-0.5">
                                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">
                                  {member.uid === team.ownerUid ? 'Captain' : 'Member'}
                                </p>
                                <p className="text-[10px] font-black uppercase tracking-widest text-white/40">
                                  Team Coach
                                </p>
                              </div>
                            </div>
                          </div>

                          {(isOwner || isSuperAdmin) && member.uid !== team.ownerUid && (
                            <button
                              onClick={() => handleRemoveMember(member.uid)}
                              className="p-2 text-white/20 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all opacity-0 group-hover:opacity-100"
                              title="Remove Member"
                            >
                              <UserMinus className="w-5 h-5" />
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="p-8 bg-white/5 border border-white/10 border-dashed rounded-3xl text-center">
                    <p className="text-sm text-white/20 font-bold uppercase tracking-widest">No Coach Assigned</p>
                  </div>
                )}
              </section>

              {/* Manager Row */}
              <section className="space-y-6">
                <div className="flex items-center gap-3">
                  <User className="w-5 h-5 text-emerald-500" />
                  <h3 className="text-xl font-bold uppercase tracking-tight">Team Manager</h3>
                </div>
                {members.some(m => team.memberRoles?.[m.uid] === 'Team Manager') ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {members
                      .filter(m => team.memberRoles?.[m.uid] === 'Team Manager')
                      .map((member) => (
                        <div key={member.uid} className="p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4 group">
                          <div className="flex items-center gap-4">
                            <Link to={`/profile/${member.uid}`} className="w-12 h-12 rounded-xl bg-white/10 overflow-hidden hover:ring-2 hover:ring-emerald-500/50 transition-all">
                              {member.avatar ? (
                                <img src={member.avatar} alt={member.username} className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-6 h-6 text-white/20 m-3" />
                              )}
                            </Link>
                            <div>
                              <Link to={`/profile/${member.uid}`} className="font-bold hover:text-emerald-500 transition-colors">{member.username}</Link>
                              <div className="flex flex-col gap-0.5">
                                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">
                                  {member.uid === team.ownerUid ? 'Captain' : 'Member'}
                                </p>
                                <p className="text-[10px] font-black uppercase tracking-widest text-white/40">
                                  Team Manager
                                </p>
                              </div>
                            </div>
                          </div>

                          {(isOwner || isSuperAdmin) && member.uid !== team.ownerUid && (
                            <button
                              onClick={() => handleRemoveMember(member.uid)}
                              className="p-2 text-white/20 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all opacity-0 group-hover:opacity-100"
                              title="Remove Member"
                            >
                              <UserMinus className="w-5 h-5" />
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="p-8 bg-white/5 border border-white/10 border-dashed rounded-3xl text-center">
                    <p className="text-sm text-white/20 font-bold uppercase tracking-widest">No Manager Assigned</p>
                  </div>
                )}
              </section>

              {/* Invites Section */}
              <section className="space-y-6">
                <div className="flex items-center gap-3">
                  <User className="w-5 h-5 text-emerald-500" />
                  <h3 className="text-xl font-bold uppercase tracking-tight">Invites</h3>
                </div>
                {team.pendingInvites && team.pendingInvites.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {team.pendingInvites.map((invite) => (
                      <div key={invite.uid} className="p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4 group">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 overflow-hidden relative">
                            {invite.username && (
                              <img
                                src={`https://api.dicebear.com/9.x/avataaars/svg?seed=${invite.username}`}
                                alt={invite.username}
                                className="w-full h-full object-cover"
                                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                              />
                            )}
                            <User className="w-6 h-6 text-white/20 absolute inset-0 m-auto" />
                          </div>
                          <div>
                            <Link to={`/profile/${invite.uid}`} className="font-bold text-sm hover:text-emerald-500 transition-colors">{invite.username}</Link>
                            <p className="text-[10px] text-white/40 font-medium">
                              Invited {new Date(invite.invitedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleRemindInvite(invite)}
                            className="p-2 bg-emerald-500/10 text-emerald-500 rounded-xl hover:bg-emerald-500/20 transition-all text-xs font-bold"
                            title="Send Reminder"
                          >
                            <Bell className="w-4 h-4" />
                          </button>
                          {(invite.invitedByUid === user?.uid || isOwner || isSuperAdmin) && (
                            <button
                              onClick={() => handleCancelInvite(invite)}
                              className="p-2 text-white/20 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all"
                              title="Cancel Invite"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 bg-white/5 border border-white/10 border-dashed rounded-3xl text-center">
                    <p className="text-sm text-white/20 font-bold uppercase tracking-widest">No Pending Invites</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'stats' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {[
                { label: 'Matches Played', value: team.totalMatches || 0, icon: Trophy },
                { label: 'Wins', value: team.wins || 0, icon: Trophy },
                { label: 'Win Rate', value: `${(team.winRate || 0).toFixed(1)}%`, icon: Trophy },
              ].map((stat, i) => (
                <div key={i} className="p-8 bg-white/5 border border-white/10 rounded-[40px] text-center">
                  <stat.icon className="w-8 h-8 text-emerald-500 mx-auto mb-4" />
                  <p className="text-3xl font-black mb-1">{stat.value}</p>
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/40">{stat.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-8">
          {!isSetupComplete && (isOwner || isSuperAdmin) && (
            <section className="p-8 bg-white/5 border border-white/10 rounded-[40px] space-y-6">
              <h3 className="text-xl font-bold uppercase tracking-tight">Setup</h3>
              <div className="space-y-6">
                <div className="p-6 bg-white/5 rounded-3xl space-y-4">
                  <h4 className="font-bold">Set up your team</h4>
                  <p className="text-sm text-white/40">Get your team started by completing these steps. You can do them now, or come back later to finish up.</p>
                  <div className="space-y-2">
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                      <span>{completed} of {total} steps completed</span>
                    </div>
                    <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${(completed / total) * 100}%` }} />
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      if (currentStep === 1) setIsEditTeamModalOpen(true);
                      else if (currentStep === 2) setIsInviteModalOpen(true);
                      else if (currentStep === 3) setIsAssignRoleModalOpen(true);
                    }}
                    className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-widest rounded-xl transition-all"
                  >
                    {completed === 0 ? 'Get started' : 'Continue setup'}
                  </button>
                </div>
              </div>
            </section>
          )}

          {team.description && (
            <section className="p-8 bg-white/5 border border-white/10 rounded-[40px] space-y-4">
              <h3 className="text-xl font-bold uppercase tracking-tight">Description</h3>
              <p className="text-white/60 leading-relaxed whitespace-pre-wrap">{team.description}</p>
            </section>
          )}

          <section className="p-8 bg-white/5 border border-white/10 rounded-[40px] space-y-6">
            <div className="space-y-6">
              <div className="p-6 bg-white/5 rounded-3xl flex flex-col items-center text-center gap-4">
                <Video className="w-8 h-8 text-white/20" />
                <p className="text-sm text-white/40">Highlight your team with a video.</p>
                <button className="px-6 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-lg transition-all">
                  Add video
                </button>
              </div>

              <div className="flex flex-col items-center text-center gap-4 py-4">
                <Info className="w-8 h-8 text-white/20" />
                <p className="text-[10px] font-black uppercase tracking-widest text-white/20">No information</p>
                <p className="text-xs text-white/40">{team.name} has not added any information.</p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Invite Modal */}
      <AnimatePresence>
        {isInviteModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsInviteModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[32px] p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-black uppercase tracking-tighter">Invite friends to {team.name}</h2>
                <button
                  onClick={() => setIsInviteModalOpen(false)}
                  className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                >
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="space-y-8">
                {/* Invite Link */}
                <div className="p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center shrink-0">
                      <Plus className="w-6 h-6 text-white/40 rotate-45" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{window.location.origin}/invite/{team.id}</p>
                      <p className="text-[10px] text-white/40">Share this link to invite members directly.</p>
                    </div>
                  </div>
                  <button
                    onClick={handleCopyInvite}
                    className="px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-lg transition-all shrink-0"
                  >
                    Copy
                  </button>
                </div>

                {/* User Search */}
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/20" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search for users..."
                      className="w-full bg-white/5 border border-white/10 rounded-2xl pl-12 pr-6 py-4 text-white placeholder:text-white/20 focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>

                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2 scrollbar-hide">
                    {searching ? (
                      <div className="text-center py-8">
                        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-emerald-500 mx-auto"></div>
                      </div>
                    ) : (searchQuery.length >= 2 ? searchResults : defaultUsers).length > 0 ? (
                      (searchQuery.length >= 2 ? searchResults : defaultUsers).map((u) => (
                        <div key={u.uid} className="flex items-center justify-between p-4 hover:bg-white/5 rounded-2xl transition-all group">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-white/10 overflow-hidden relative">
                              {u.avatar ? (
                                <img src={u.avatar} alt={u.username} className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-5 h-5 text-white/20 m-2.5" />
                              )}
                              <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 border-[#0a0a0a] rounded-full" />
                            </div>
                            <span className="font-bold">{u.username}</span>
                          </div>
                          <button
                            onClick={() => handleInviteUser(u)}
                            className="px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-500 hover:text-black font-bold rounded-lg transition-all"
                          >
                            Invite
                          </button>
                        </div>
                      ))
                    ) : searchQuery.length >= 2 ? (
                      <p className="text-center py-8 text-white/40 text-sm">No users found</p>
                    ) : (
                      <p className="text-center py-8 text-white/40 text-sm">No users available to invite</p>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Edit Team Modal */}
      <AnimatePresence>
        {isEditTeamModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsEditTeamModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[32px] p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-black uppercase tracking-tighter">Edit Team</h2>
                <button
                  onClick={() => setIsEditTeamModalOpen(false)}
                  className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                >
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="space-y-6">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Team Name</label>
                  <input
                    type="text"
                    value={teamForm.name}
                    onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white placeholder:text-white/20 focus:outline-none focus:border-emerald-500/50 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Description</label>
                  <textarea
                    value={teamForm.description}
                    onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white placeholder:text-white/20 focus:outline-none focus:border-emerald-500/50 transition-all min-h-[100px]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Team Logo</label>
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-center overflow-hidden">
                      {teamForm.avatar ? (
                        <img src={teamForm.avatar} alt="Preview" className="w-full h-full object-cover" />
                      ) : (
                        <Users className="w-8 h-8 text-white/10" />
                      )}
                    </div>
                    <label className="flex-1">
                      <div className="px-6 py-4 bg-white/5 border border-white/10 border-dashed rounded-2xl text-center cursor-pointer hover:bg-white/10 transition-all">
                        <span className="text-sm font-bold text-white/40">Click to upload logo</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </div>
                      <p className="text-[10px] text-white/20 mt-2 text-center">Max size: 1MB</p>
                    </label>
                  </div>
                </div>

                <button
                  onClick={handleEditTeam}
                  disabled={isUpdating}
                  className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-black uppercase tracking-widest rounded-2xl transition-all"
                >
                  {isUpdating ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Assign Role Modal */}
      <AnimatePresence>
        {isAssignRoleModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAssignRoleModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[32px] p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-black uppercase tracking-tighter">Assign Role</h2>
                <button
                  onClick={() => setIsAssignRoleModalOpen(false)}
                  className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                >
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="space-y-6">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Select Player</label>
                  <select
                    value={selectedMemberForRole}
                    onChange={(e) => setSelectedMemberForRole(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white focus:outline-none focus:border-emerald-500/50 transition-all appearance-none"
                  >
                    <option value="" className="bg-[#0a0a0a]">Choose a player</option>
                    {members.map(m => (
                      <option key={m.uid} value={m.uid} className="bg-[#0a0a0a]">{m.username}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Select Role</label>
                  <select
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white focus:outline-none focus:border-emerald-500/50 transition-all appearance-none"
                  >
                    <option value="" className="bg-[#0a0a0a]">Choose a role</option>
                    {TEAM_ROLES.map(role => (
                      <option key={role} value={role} className="bg-[#0a0a0a]">{role}</option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleAssignRole}
                  disabled={isUpdating || !selectedMemberForRole || !selectedRole}
                  className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-black uppercase tracking-widest rounded-2xl transition-all"
                >
                  {isUpdating ? 'Assigning...' : 'Assign Role'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Transfer Captainship Modal */}
      <AnimatePresence>
        {isTransferCaptainshipModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTransferCaptainshipModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[32px] p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-black uppercase tracking-tighter">Transfer Ownership</h2>
                <button
                  onClick={() => setIsTransferCaptainshipModalOpen(false)}
                  className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                >
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="space-y-6">
                <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-200/80">
                    Warning: Transferring ownership will remove your administrative control over this team. This action cannot be undone.
                  </p>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Select New Captain</label>
                  <select
                    value={newCaptainUid}
                    onChange={(e) => setNewCaptainUid(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white focus:outline-none focus:border-emerald-500/50 transition-all appearance-none"
                  >
                    <option value="" className="bg-[#0a0a0a]">Choose a member</option>
                    {members.filter(m => m.uid !== team.ownerUid).map(m => (
                      <option key={m.uid} value={m.uid} className="bg-[#0a0a0a]">{m.username}</option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleTransferCaptainship}
                  disabled={isUpdating || !newCaptainUid}
                  className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-black uppercase tracking-widest rounded-2xl transition-all"
                >
                  {isUpdating ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Team Modal */}
      <AnimatePresence>
        {isDeleteTeamModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDeleteTeamModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[32px] p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-black uppercase tracking-tighter">Delete Team</h2>
                <button
                  onClick={() => setIsDeleteTeamModalOpen(false)}
                  className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                >
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              <div className="space-y-6">
                <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-200/80">
                    Warning: This action is permanent and will delete all team data, including match history and stats.
                  </p>
                </div>

                <p className="text-white/60 text-center">
                  Are you sure you want to delete <span className="text-white font-bold">{team.name}</span>?
                </p>

                <div className="flex gap-4">
                  <button
                    onClick={() => setIsDeleteTeamModalOpen(false)}
                    className="flex-1 py-4 bg-white/5 hover:bg-white/10 text-white font-black uppercase tracking-widest rounded-2xl transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDeleteTeam}
                    disabled={isUpdating}
                    className="flex-1 py-4 bg-red-500 hover:bg-red-400 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black uppercase tracking-widest rounded-2xl transition-all"
                  >
                    {isUpdating ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TeamDetail;
