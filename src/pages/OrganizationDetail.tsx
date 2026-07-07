import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, onSnapshot, collection, query, where, orderBy } from 'firebase/firestore';
import { db } from '../firebase';
import { Organization, Tournament } from '../types';
import { Shield, Users, Trophy, Calendar, ExternalLink, MapPin, Globe, Twitter, Mail, UserPlus, UserMinus, Youtube, Instagram } from 'lucide-react';
import { motion } from 'motion/react';
import { useCurrency } from '../utils/currency';
import { safeFormat } from '../utils/date';
import { useAuth } from '../AuthContext';
import toast from 'react-hot-toast';
import { followOrg, unfollowOrg, isFollowing } from '../services/followService';
import FollowListModal from '../components/FollowListModal';

const OrganizationDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user: currentUser } = useAuth();
  const { currencySymbol } = useCurrency();
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFollowingOrg, setIsFollowingOrg] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followModalOpen, setFollowModalOpen] = useState(false);

  useEffect(() => {
    if (!id) return;

    const unsubOrg = onSnapshot(doc(db, 'organizations', id), (docSnap) => {
      if (docSnap.exists()) {
        setOrganization({ id: docSnap.id, ...docSnap.data() } as Organization);
      }
      setLoading(false);
    }, (error) => {
      console.error("Organization subscription error:", error);
      setLoading(false);
    });

    if (currentUser && id) {
      isFollowing(currentUser.uid, id).then(setIsFollowingOrg);
    }

    const qTournaments = query(
      collection(db, 'tournaments'),
      where('orgId', '==', id),
      orderBy('startDate', 'desc')
    );
    const unsubTournaments = onSnapshot(qTournaments, (snapshot) => {
      setTournaments(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Tournament)));
    }, (error) => {
      console.error("Tournaments subscription error:", error);
    });

    return () => {
      unsubOrg();
      unsubTournaments();
    };
  }, [id]);

  const handleFollowToggle = async () => {
    if (!currentUser) {
      toast.error('Please login to follow organizations');
      return;
    }
    if (!id) return;

    setFollowLoading(true);
    try {
      if (isFollowingOrg) {
        await unfollowOrg(currentUser.uid, id);
        setIsFollowingOrg(false);
        toast.success(`Unfollowed ${organization?.name}`);
      } else {
        await followOrg(currentUser.uid, id);
        setIsFollowingOrg(true);
        toast.success(`Following ${organization?.name}`);
      }
    } catch (error) {
      console.error('Error toggling follow:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      toast.error(`Failed to update follow status: ${errorMessage}`);
    } finally {
      setFollowLoading(false);
    }
  };

  if (loading) return <div className="py-20 text-center text-white/40">Loading organization...</div>;
  if (!organization) return <div className="py-20 text-center text-white/40">Organization not found.</div>;

  return (
    <div className="space-y-12">
      {/* Hero Header */}
      <div className="relative rounded-[40px] overflow-hidden border border-white/5 bg-[#0a0a0a]">
        <div className="absolute inset-0 opacity-20">
          <img 
            src={`https://picsum.photos/seed/${organization.id}/1200/400`} 
            alt="" 
            className="w-full h-full object-cover blur-xl"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0a0a0a]/80 to-[#0a0a0a]" />
        
        <div className="relative p-8 md:p-16 flex flex-col md:flex-row items-center md:items-end gap-8">
          <div className="w-32 h-32 md:w-48 md:h-48 bg-white/10 rounded-[32px] border border-white/10 flex items-center justify-center overflow-hidden shadow-2xl">
            {organization.logo ? (
              <img src={organization.logo} alt={organization.name} className="w-full h-full object-cover" />
            ) : (
              <Shield className="w-16 h-16 md:w-24 md:h-24 text-white/20" />
            )}
          </div>
          
          <div className="flex-1 text-center md:text-left space-y-4">
            <div className="flex flex-wrap justify-center md:justify-start gap-3">
              {organization.verified && (
                <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 text-[10px] font-black rounded-full uppercase tracking-widest border border-emerald-500/20">
                  Verified Organization
                </span>
              )}
              <span className="px-3 py-1 bg-white/5 text-white/40 text-[10px] font-black rounded-full uppercase tracking-widest border border-white/10">
                Est. {safeFormat(organization.createdAt, 'yyyy')}
              </span>
            </div>
            <h1 className="text-4xl md:text-7xl font-black tracking-tighter leading-tight">
              {organization.name}
            </h1>
            <p className="text-white/60 max-w-2xl text-lg font-medium leading-relaxed">
              {organization.description || "A premier gaming organization dedicated to excellence and community growth."}
            </p>
            <div className="flex flex-wrap justify-center md:justify-start gap-4">
              <button 
                onClick={handleFollowToggle}
                disabled={followLoading}
                className={`px-8 py-3 font-black rounded-xl transition-all flex items-center gap-2 ${
                  isFollowingOrg 
                    ? 'bg-white/10 text-white border border-white/10 hover:bg-red-500/10 hover:text-red-500 hover:border-red-500/30' 
                    : 'bg-emerald-500 text-black hover:bg-emerald-400'
                }`}
              >
                {followLoading ? (
                  <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : isFollowingOrg ? (
                  <>
                    <UserMinus className="w-5 h-5" />
                    Unfollow
                  </>
                ) : (
                  <>
                    <UserPlus className="w-5 h-5" />
                    Follow Organization
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      <FollowListModal
        isOpen={followModalOpen}
        onClose={() => setFollowModalOpen(false)}
        id={organization.id}
        type="organization"
        mode="followers"
        title="Followers"
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Sidebar Stats */}
        <div className="space-y-6">
          <div className="p-8 bg-white/5 rounded-[32px] border border-white/5 space-y-6">
            <h4 className="text-xs font-black text-white/20 uppercase tracking-widest">Quick Stats</h4>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-white/40">
                  <Users className="w-4 h-4" />
                  <span className="text-xs font-bold uppercase">Members</span>
                </div>
                <span className="text-sm font-black">{organization.members.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <button 
                  onClick={() => setFollowModalOpen(true)}
                  className="flex items-center gap-3 text-white/40 hover:text-emerald-400 transition-colors"
                >
                  <Users className="w-4 h-4" />
                  <span className="text-xs font-bold uppercase">Followers</span>
                </button>
                <span className="text-sm font-black">{organization.followersCount || 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-white/40">
                  <Trophy className="w-4 h-4" />
                  <span className="text-xs font-bold uppercase">Tournaments</span>
                </div>
                <span className="text-sm font-black">{tournaments.length}</span>
              </div>
            </div>
          </div>

          <div className="p-8 bg-white/5 rounded-[32px] border border-white/5 space-y-6">
            <h4 className="text-xs font-black text-white/20 uppercase tracking-widest">Connect</h4>
            <div className="grid grid-cols-2 gap-3">
              {organization.socials?.website && (
                <a 
                  href={organization.socials.website} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center justify-center p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition-all"
                  title="Website"
                >
                  <Globe className="w-5 h-5" />
                </a>
              )}
              {organization.socials?.youtube && (
                <a 
                  href={organization.socials.youtube} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center justify-center p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition-all"
                  title="YouTube"
                >
                  <Youtube className="w-5 h-5" />
                </a>
              )}
              {organization.socials?.instagram && (
                <a 
                  href={organization.socials.instagram} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center justify-center p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition-all"
                  title="Instagram"
                >
                  <Instagram className="w-5 h-5" />
                </a>
              )}
              {organization.email && (
                <a 
                  href={`mailto:${organization.email}`}
                  className="flex items-center justify-center p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition-all"
                  title="Email"
                >
                  <Mail className="w-5 h-5" />
                </a>
              )}
              {organization.socials?.others?.map((other, idx) => (
                <a 
                  key={idx}
                  href={other.url} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center justify-center p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition-all"
                  title={other.platform}
                >
                  <ExternalLink className="w-5 h-5" />
                </a>
              ))}
            </div>
            {(!organization.socials?.website && !organization.socials?.youtube && !organization.socials?.instagram && !organization.email && (!organization.socials?.others || organization.socials.others.length === 0)) && (
              <p className="text-[10px] text-white/20 italic text-center">No contact info provided</p>
            )}
          </div>
        </div>

        {/* Main Content - Tournaments */}
        <div className="lg:col-span-3 space-y-8">
          <div className="flex items-center justify-between">
            <h2 className="text-3xl font-black tracking-tighter uppercase">Hosted Tournaments</h2>
            <div className="text-xs font-black text-white/20 uppercase tracking-widest">
              {tournaments.length} Events
            </div>
          </div>

          {tournaments.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {tournaments.map((t, idx) => (
                <motion.div
                  key={t.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.1 }}
                  className="group relative bg-white/5 border border-white/5 rounded-[32px] overflow-hidden hover:border-emerald-500/30 transition-all"
                >
                  <div className="aspect-video bg-white/5 relative overflow-hidden">
                    <img 
                      src={`https://picsum.photos/seed/${t.id}/800/450`} 
                      alt={t.name}
                      className="w-full h-full object-cover opacity-50 group-hover:scale-105 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute top-4 left-4 px-3 py-1 bg-emerald-500 text-black text-[10px] font-black rounded-full uppercase">
                      {t.gameTitle}
                    </div>
                    <div className="absolute bottom-4 right-4 px-3 py-1 bg-black/60 backdrop-blur-md text-white text-[10px] font-black rounded-full uppercase border border-white/10">
                      {t.status}
                    </div>
                  </div>
                  <div className="p-8 space-y-6">
                    <h3 className="text-2xl font-black tracking-tight leading-tight group-hover:text-emerald-400 transition-colors uppercase">
                      {t.name}
                    </h3>
                    
                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-1">
                        <p className="text-[10px] text-white/20 uppercase font-black tracking-widest flex items-center gap-2">
                          <Calendar className="w-3 h-3" /> Start Date
                        </p>
                        <p className="text-sm font-bold">{safeFormat(t.startDate, 'MMM dd, yyyy')}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] text-white/20 uppercase font-black tracking-widest flex items-center gap-2">
                          <Trophy className="w-3 h-3" /> Prize Pool
                        </p>
                        <p className="text-sm font-bold text-emerald-500">{currencySymbol}{t.prizePool}</p>
                      </div>
                    </div>

                    <Link
                      to={`/tournament/${t.id}`}
                      className="block w-full py-4 bg-white/5 hover:bg-white/10 rounded-2xl text-center text-xs font-black uppercase tracking-widest border border-white/10 transition-all"
                    >
                      View Tournament
                    </Link>
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="py-32 text-center border border-dashed border-white/10 rounded-[40px]">
              <Trophy className="w-16 h-16 text-white/10 mx-auto mb-6" />
              <h3 className="text-xl font-bold uppercase tracking-tight">No tournaments yet</h3>
              <p className="text-white/40 mt-2">This organization hasn't hosted any events yet.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OrganizationDetail;
