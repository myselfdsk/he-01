import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, getDoc, collection, query, where, onSnapshot, limit, addDoc, getDocs, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Trophy, Users, Gamepad2, Plus, UserPlus, MoreHorizontal, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../AuthContext';
import { useCurrency } from '../utils/currency';
import toast from 'react-hot-toast';
import { Game, Tournament, GameAccount } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';

const REGIONS = [
  { id: 'ind', name: 'India (ind)' },
  { id: 'br', name: 'Brazil (br)' },
  { id: 'id', name: 'Indonesia (id)' },
  { id: 'vn', name: 'Vietnam (vn)' },
  { id: 'mena', name: 'Middle East (mena)' },
  { id: 'sg', name: 'Singapore (sg)' },
  { id: 'ru', name: 'CIS Countries (ru)' },
  { id: 'tw', name: 'Taiwan (tw)' },
  { id: 'us', name: 'United States (us)' },
  { id: 'sac', name: 'South America (sac)' },
  { id: 'na', name: 'North America (na)' },
  { id: 'eu', name: 'Europe (eu)' },
  { id: 'th', name: 'Thailand (th)' },
  { id: 'bd', name: 'Bangladesh (bd)' },
  { id: 'pkmb', name: 'Pakistan (pkmb)' },
];

const GameDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, isSuperAdmin } = useAuth();
  const { currencySymbol } = useCurrency();
  const [game, setGame] = useState<Game | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('Overview');
  
  // Add Account Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [region, setRegion] = useState('');
  const [uid, setUid] = useState('');
  const [nickname, setNickname] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [existingAccount, setExistingAccount] = useState<GameAccount | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [lastVerifyTime, setLastVerifyTime] = useState(() => {
    const saved = localStorage.getItem(`ff_verify_cooldown_${user?.uid}`);
    return saved ? parseInt(saved, 10) : 0;
  });

  useEffect(() => {
    if (lastVerifyTime > 0) {
      const now = Date.now();
      const diff = now - lastVerifyTime;
      if (diff < 60000) {
        setCooldown(Math.ceil((60000 - diff) / 1000));
      }
    }
  }, [lastVerifyTime]);

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setInterval(() => {
        setCooldown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [cooldown]);

  useEffect(() => {
    if (!id || !user) return;
    
    const q = query(
      collection(db, 'game_accounts'),
      where('uid', '==', user.uid),
      where('gameId', '==', id)
    );
    
    const unsub = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        setExistingAccount({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as GameAccount);
      } else {
        setExistingAccount(null);
      }
    }, (error) => {
      console.error("Game account subscription error:", error);
    });
    
    return () => unsub();
  }, [id, user]);

  useEffect(() => {
    if (!id) return;

    const fetchGame = async () => {
      const docRef = doc(db, 'games', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setGame({ id: docSnap.id, ...docSnap.data() } as Game);
      }
    };

    fetchGame();

    const q = query(
      collection(db, 'tournaments'),
      where('gameTitle', '==', id), // Assuming gameTitle stores the game ID or name. Let's check how tournaments are created.
      limit(6)
    );

    // Note: If gameTitle stores the name, we might need to adjust this.
    // In CreateTournament.tsx, it usually stores the game name.
    
    const unsubTournaments = onSnapshot(q, (snapshot) => {
      setTournaments(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Tournament)));
      setLoading(false);
    }, (error) => {
      console.error("Tournaments subscription error:", error);
      setLoading(false);
    });

    return () => unsubTournaments();
  }, [id]);

  const fetchNickname = async () => {
    if (!region || !uid) {
      toast.error("Please select region and enter UID");
      return;
    }

    const now = Date.now();
    if (now - lastVerifyTime < 60000) {
      const remaining = Math.ceil((60000 - (now - lastVerifyTime)) / 1000);
      toast.error(`Please wait ${remaining} seconds before verifying again.`);
      return;
    }

    setIsFetching(true);
    setNickname('');
    try {
      const apiKey = import.meta.env.VITE_FF_API_KEY || 'ffinfo1012';
      const response = await fetch(`https://www.info.freefireofficial.com/api/${region}/${uid}?key=${apiKey}`);
      const data = await response.json();
      
      if (data && data.basicInfo && data.basicInfo.nickname) {
        setNickname(data.basicInfo.nickname);
        setLastVerifyTime(now);
        localStorage.setItem(`ff_verify_cooldown_${user?.uid}`, now.toString());
        setCooldown(60);
      } else {
        toast.error("Account not found or invalid UID");
      }
    } catch (error) {
      console.error("Error fetching nickname:", error);
      toast.error("Failed to fetch account details");
    } finally {
      setIsFetching(false);
    }
  };

  const handleRemoveAccount = async (accountId: string) => {
    if (!isSuperAdmin) {
      toast.error("Only Super Admins can remove linked accounts.");
      return;
    }

    if (!window.confirm("Are you sure you want to remove this linked account? This action cannot be undone.")) {
      return;
    }

    try {
      await deleteDoc(doc(db, 'game_accounts', accountId));
      toast.success("Account unlinked successfully");
      if (existingAccount?.id === accountId) {
        setExistingAccount(null);
      }
    } catch (error) {
      console.error("Error removing account:", error);
      toast.error("Failed to remove account");
    }
  };

  const handleAddAccount = async () => {
    if (!user || !game || !nickname || !isConfirmed) return;

    setLoading(true);
    try {
      // Check for uniqueness across all users for this game
      const q = query(
        collection(db, 'game_accounts'),
        where('gameId', '==', game.id),
        where('gameUid', '==', uid),
        where('region', '==', region)
      );
      
      const snapshot = await getDocs(q);
      if (!snapshot.empty) {
        toast.error("This UID is already linked to another account");
        setLoading(false);
        return;
      }

      await addDoc(collection(db, 'game_accounts'), {
        uid: user.uid,
        gameId: game.id,
        gameUid: uid,
        region,
        nickname,
        createdAt: new Date().toISOString(),
      });

      toast.success("Account linked successfully!");
      setIsModalOpen(false);
      // Reset form
      setRegion('');
      setUid('');
      setNickname('');
      setIsConfirmed(false);
    } catch (error) {
      console.error("Error adding account:", error);
      handleFirestoreError(error, OperationType.WRITE, 'game_accounts');
      toast.error("Failed to link account");
    } finally {
      setLoading(false);
    }
  };

  // Fallback query if the first one yields nothing (maybe it's searching by name)
  useEffect(() => {
    if (game && tournaments.length === 0) {
        const q = query(
            collection(db, 'tournaments'),
            where('gameTitle', '==', game.name),
            limit(6)
          );
          const unsub = onSnapshot(q, (snapshot) => {
            if (snapshot.docs.length > 0) {
                setTournaments(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Tournament)));
            }
          });
          return () => unsub();
    }
  }, [game, tournaments.length]);

  if (game && game.isActive === false && !isSuperAdmin) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-6 text-center">
        <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center">
          <Gamepad2 className="w-10 h-10 text-red-500" />
        </div>
        <div className="space-y-2">
          <h2 className="text-3xl font-black uppercase tracking-tighter">Game Disabled</h2>
          <p className="text-white/40 max-w-md mx-auto">This game is currently disabled by the administrator. No new tournaments can be created or joined for this game.</p>
        </div>
        <Link to="/games" className="px-8 py-3 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-black uppercase tracking-widest border border-white/10 transition-all">
          Back to Games
        </Link>
      </div>
    );
  }

  if (loading && !game) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!game) {
    return (
      <div className="text-center py-20">
        <h1 className="text-2xl font-bold">Game not found</h1>
        <Link to="/games" className="text-emerald-500 hover:underline mt-4 inline-block">Back to Games</Link>
      </div>
    );
  }

  const tabs = ['Overview', 'Tournaments', 'Matchmaking', 'Custom Games', 'Team Finder', 'Spaces'];

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8">
      {/* Banner Section */}
      <div className="relative h-[400px] w-full overflow-hidden">
        <img 
          src={game.image} 
          alt={game.name} 
          className="w-full h-full object-cover blur-sm brightness-50 scale-100"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-transparent to-transparent" />
        
        {/* Overlay Content */}
        <div className="absolute bottom-0 left-0 right-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
          <div className="flex flex-col md:flex-row items-end gap-8">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-48 h-64 rounded-2xl overflow-hidden border-4 border-[#0a0a0a] shadow-2xl flex-shrink-0"
            >
              <img 
                src={game.image} 
                alt={game.name} 
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </motion.div>
            
            <div className="flex-1 space-y-4 pb-4">
              <h1 className="text-6xl font-black tracking-tighter uppercase">{game.name}</h1>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 text-white/40">
                  <MoreHorizontal className="w-6 h-6" />
                </div>
                <Link 
                  to="/create-tournament" 
                  className="px-8 py-3 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl transition-all flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Create
                </Link>

                {game.name === "Free Fire Max" && (
                  <>
                    {!existingAccount ? (
                      <button 
                        onClick={() => setIsModalOpen(true)}
                        className="px-8 py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all flex items-center gap-2"
                      >
                        <UserPlus className="w-5 h-5" />
                        Add account
                      </button>
                    ) : (
                      <div className="flex items-center gap-4 bg-white/5 p-3 rounded-2xl border border-white/10">
                        <div className="w-10 h-10 bg-yellow-500/20 rounded-xl flex items-center justify-center overflow-hidden">
                          <img 
                            src="https://play-lh.googleusercontent.com/m-8m9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9-9" 
                            alt="FF Logo"
                            className="w-full h-full object-cover scale-150"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = 'https://i.postimg.cc/4xWm8GH3/ff-icon.webp';
                            }}
                          />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-black uppercase tracking-tight text-white">
                              {existingAccount.nickname} - {existingAccount.gameUid}
                            </span>
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 fill-emerald-500/20" />
                          </div>
                          <button 
                            onClick={() => handleRemoveAccount(existingAccount.id)}
                            className="text-blue-400 hover:text-blue-300 text-[10px] font-bold uppercase tracking-widest transition-colors"
                          >
                            Edit game account
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Account Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[#1a1a1a] border border-white/10 rounded-[32px] w-full max-w-md overflow-hidden shadow-2xl"
            >
              <div className="p-8 space-y-8">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <h2 className="text-2xl font-black uppercase tracking-tighter">Link Game Account</h2>
                    <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Connect your {game.name} profile</p>
                  </div>
                  <button 
                    onClick={() => setIsModalOpen(false)}
                    className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                  >
                    <X className="w-6 h-6 text-white/40" />
                  </button>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Select Region</label>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all appearance-none text-white"
                    >
                      <option value="" className="bg-[#1a1a1a]">Choose Region</option>
                      {REGIONS.map(r => (
                        <option key={r.id} value={r.id} className="bg-[#1a1a1a]">{r.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Game UID</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={uid}
                          onChange={(e) => setUid(e.target.value)}
                          placeholder="Enter your UID"
                          className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                        />
                        <button
                          onClick={fetchNickname}
                          disabled={isFetching || !region || !uid || cooldown > 0}
                          className="px-4 py-3 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl transition-all disabled:opacity-50 min-w-[80px]"
                        >
                          {isFetching ? '...' : cooldown > 0 ? `${cooldown}s` : 'Verify'}
                        </button>
                      </div>
                  </div>

                  {nickname && (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl space-y-4"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-emerald-500/20 rounded-xl flex items-center justify-center">
                          <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                        </div>
                        <div>
                          <p className="text-[10px] font-bold text-emerald-500/60 uppercase tracking-widest">In-Game Nickname</p>
                          <p className="text-lg font-black uppercase tracking-tight text-emerald-500">{nickname}</p>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-emerald-500/10">
                        <label className="flex items-start gap-3 cursor-pointer group">
                          <div className="relative flex items-center pt-1">
                            <input
                              type="checkbox"
                              checked={isConfirmed}
                              onChange={(e) => setIsConfirmed(e.target.checked)}
                              className="sr-only"
                            />
                            <div className={`w-5 h-5 rounded-md border-2 transition-all ${isConfirmed ? 'bg-emerald-500 border-emerald-500' : 'border-white/10 group-hover:border-emerald-500/50'}`}>
                              {isConfirmed && <CheckCircle2 className="w-4 h-4 text-black" />}
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-white/60 uppercase leading-relaxed">
                            I confirm this is my own game account UID. I understand that this cannot be changed later.
                          </span>
                        </label>
                      </div>
                    </motion.div>
                  )}

                  {!nickname && !isFetching && (
                    <div className="p-4 bg-white/5 border border-white/10 rounded-2xl flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-white/20 shrink-0 mt-0.5" />
                      <p className="text-[10px] font-bold text-white/40 uppercase leading-relaxed">
                        Enter your region and UID to verify your account. Make sure you use your own UID as it will be permanently linked.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex gap-4 pt-4">
                  <button
                    onClick={() => setIsModalOpen(false)}
                    className="flex-1 py-4 bg-white/5 text-white font-black rounded-2xl border border-white/10 hover:bg-white/10 transition-all uppercase text-xs tracking-widest"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAddAccount}
                    disabled={!nickname || !isConfirmed || loading}
                    className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-2xl transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50 uppercase text-xs tracking-widest"
                  >
                    {loading ? 'Linking...' : 'Confirm & Link'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Tabs Section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8">
        <div className="flex items-center gap-8 border-b border-white/5 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`pb-4 text-sm font-bold uppercase tracking-widest transition-all relative whitespace-nowrap ${
                activeTab === tab ? 'text-white' : 'text-white/40 hover:text-white'
              }`}
            >
              {tab}
              {activeTab === tab && (
                <motion.div 
                  layoutId="activeTab"
                  className="absolute bottom-0 left-0 right-0 h-1 bg-emerald-500 rounded-full"
                />
              )}
            </button>
          ))}
          {isSuperAdmin && game.name === "Free Fire Max" && (
            <button
              onClick={() => setActiveTab('Linked Accounts')}
              className={`pb-4 text-sm font-bold uppercase tracking-widest transition-all relative whitespace-nowrap ${
                activeTab === 'Linked Accounts' ? 'text-white' : 'text-white/40 hover:text-white'
              }`}
            >
              Linked Accounts
              {activeTab === 'Linked Accounts' && (
                <motion.div 
                  layoutId="activeTab"
                  className="absolute bottom-0 left-0 right-0 h-1 bg-emerald-500 rounded-full"
                />
              )}
            </button>
          )}
        </div>

        {/* Content Section */}
        <div className="py-12 space-y-12">
          <AnimatePresence mode="wait">
            {activeTab === 'Linked Accounts' && isSuperAdmin ? (
              <motion.div
                key="linked-accounts"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-6"
              >
                <LinkedAccountsList gameId={game.id} onRemove={handleRemoveAccount} />
              </motion.div>
            ) : (
              <motion.div
                key="other-tabs"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
              >
                <section className="space-y-6">
                  <h2 className="text-2xl font-bold uppercase tracking-tight">Recommended tournaments</h2>
                  
                  {tournaments.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {tournaments.map((t) => (
                        <Link 
                          key={t.id} 
                          to={`/tournament/${t.id}`}
                          className="group bg-white/5 border border-white/5 rounded-3xl overflow-hidden hover:border-emerald-500/30 transition-all"
                        >
                          <div className="aspect-video relative overflow-hidden">
                            <img 
                              src={game.image} 
                              alt={t.name} 
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                            <div className="absolute top-4 left-4">
                              <div className="w-8 h-8 bg-black/50 backdrop-blur-md rounded-lg flex items-center justify-center border border-white/10">
                                <Gamepad2 className="w-4 h-4 text-emerald-500" />
                              </div>
                            </div>
                          </div>
                          <div className="p-6 space-y-4">
                            <h3 className="text-xl font-bold uppercase tracking-tight group-hover:text-emerald-500 transition-colors">{t.name}</h3>
                            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-white/40">
                              <div className="flex items-center gap-2">
                                <Users className="w-4 h-4" />
                                <span>{t.participants.length} / {t.maxParticipants}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <Trophy className="w-4 h-4 text-emerald-500" />
                                <span>{currencySymbol}{t.prizePool}</span>
                              </div>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="py-20 text-center bg-white/5 rounded-[40px] border border-dashed border-white/10">
                      <Trophy className="w-12 h-12 text-white/10 mx-auto mb-4" />
                      <p className="text-white/40">No tournaments found for this game yet.</p>
                      <Link to="/create-tournament" className="text-emerald-500 hover:underline mt-2 inline-block font-bold uppercase text-xs tracking-widest">Create one now</Link>
                    </div>
                  )}
                </section>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

const LinkedAccountsList: React.FC<{ gameId: string; onRemove: (id: string) => void }> = ({ gameId, onRemove }) => {
  const [accounts, setAccounts] = useState<GameAccount[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(
      collection(db, 'game_accounts'),
      where('gameId', '==', gameId)
    );

    const unsub = onSnapshot(q, (snapshot) => {
      setAccounts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as GameAccount)));
      setLoading(false);
    });

    return () => unsub();
  }, [gameId]);

  if (loading) return <div className="text-white/40">Loading accounts...</div>;

  return (
    <div className="bg-white/5 rounded-3xl border border-white/10 overflow-hidden">
      <div className="p-6 border-b border-white/10">
        <h3 className="text-xl font-black uppercase tracking-tight">Linked Accounts (Admin)</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-white/5">
              <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">User UID</th>
              <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Nickname</th>
              <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Game UID</th>
              <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Region</th>
              <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {accounts.map((acc) => (
              <tr key={acc.id} className="hover:bg-white/5 transition-colors">
                <td className="px-6 py-4 font-mono text-xs text-white/60">{acc.uid}</td>
                <td className="px-6 py-4 font-bold text-white uppercase">{acc.nickname}</td>
                <td className="px-6 py-4 font-mono text-xs text-white/60">{acc.gameUid}</td>
                <td className="px-6 py-4 text-xs text-white/60 uppercase">{acc.region}</td>
                <td className="px-6 py-4">
                  <button
                    onClick={() => onRemove(acc.id!)}
                    className="px-4 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all"
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-white/20 uppercase font-bold tracking-widest">
                  No accounts linked yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default GameDetail;
