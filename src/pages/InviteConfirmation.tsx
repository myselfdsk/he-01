import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Users, User, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { db } from '../firebase';
import { doc, getDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import { useAuth } from '../AuthContext';
import { Team, UserProfile } from '../types';
import toast from 'react-hot-toast';

const InviteConfirmation: React.FC = () => {
  const { teamId } = useParams<{ teamId: string }>();
  const { user, profile } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [inviter, setInviter] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchInviteData = async () => {
      if (!teamId) return;

      try {
        const teamDoc = await getDoc(doc(db, 'teams', teamId));
        if (!teamDoc.exists()) {
          toast.error('Invalid invite link');
          navigate('/');
          return;
        }

        const teamData = { id: teamDoc.id, ...teamDoc.data() } as Team;
        setTeam(teamData);

        // Fetch inviter (owner)
        const inviterDoc = await getDoc(doc(db, 'users', teamData.ownerUid));
        if (inviterDoc.exists()) {
          setInviter(inviterDoc.data() as UserProfile);
        }
      } catch (error) {
        console.error('Error fetching invite data:', error);
        toast.error('Failed to load invitation');
      } finally {
        setLoading(false);
      }
    };

    fetchInviteData();
  }, [teamId, navigate]);

  const handleAccept = async () => {
    if (!user) {
      toast.error('Please login to join the team');
      return;
    }

    if (!team) return;

    if (team.members.includes(user.uid)) {
      toast.success('You are already a member of this team!');
      navigate(`/teams/${team.id}/${encodeURIComponent(team.name.toLowerCase().replace(/\s+/g, '-'))}/overview`);
      return;
    }

    setJoining(true);
    try {
      await updateDoc(doc(db, 'teams', team.id), {
        members: arrayUnion(user.uid)
      });
      toast.success('Joined team successfully!');
      navigate(`/teams/${team.id}/${encodeURIComponent(team.name.toLowerCase().replace(/\s+/g, '-'))}/overview`);
    } catch (error) {
      console.error('Error joining team:', error);
      toast.error('Failed to join team');
    } finally {
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
      </div>
    );
  }

  if (!team) return null;

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-[#111] border border-white/10 rounded-[2.5rem] p-8 text-center relative overflow-hidden"
      >
        {/* Background Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-64 bg-emerald-500/10 blur-[100px] -z-10" />

        <div className="mb-8">
          <div className="w-24 h-24 bg-white/5 rounded-3xl flex items-center justify-center mx-auto mb-6 border border-white/10 overflow-hidden">
            {team.avatar ? (
              <img src={team.avatar} alt={team.name} className="w-full h-full object-cover" />
            ) : (
              <Users className="w-10 h-10 text-emerald-500" />
            )}
          </div>
          <h1 className="text-2xl font-black text-white mb-2">Team Invitation</h1>
          <p className="text-white/40 text-sm leading-relaxed">
            You have been invited via Mr. <span className="text-white font-bold">{inviter?.username || 'Unknown'}</span> to join <span className="text-white font-bold">{team.name}</span>.
          </p>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-2xl p-6 mb-8">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-black uppercase tracking-widest text-white/40">Team Details</span>
            <span className="text-[10px] font-bold text-emerald-500 px-2 py-0.5 bg-emerald-500/10 rounded-full">
              Active Team
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                <Users className="w-5 h-5 text-white/40" />
              </div>
              <div className="text-left">
                <p className="text-sm font-bold text-white">{team.name}</p>
                <p className="text-[10px] text-white/40">{team.members.length} Members</p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => navigate('/')}
            className="flex items-center justify-center gap-2 px-6 py-4 bg-white/5 hover:bg-white/10 text-white font-black uppercase tracking-widest text-xs rounded-2xl transition-all border border-white/10"
          >
            <XCircle className="w-4 h-4" />
            Reject
          </button>
          <button
            onClick={handleAccept}
            disabled={joining}
            className="flex items-center justify-center gap-2 px-6 py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black uppercase tracking-widest text-xs rounded-2xl transition-all shadow-[0_0_20px_rgba(16,185,129,0.2)]"
          >
            {joining ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            Accept
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default InviteConfirmation;
