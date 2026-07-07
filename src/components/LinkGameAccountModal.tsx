import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';
import { doc, collection, query, where, onSnapshot, addDoc, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../AuthContext';
import { Game, GameAccount } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import toast from 'react-hot-toast';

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

interface LinkGameAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  game: Game;
  onAccountLinked?: (account: GameAccount) => void;
}

const LinkGameAccountModal: React.FC<LinkGameAccountModalProps> = ({ isOpen, onClose, game, onAccountLinked }) => {
  const { user } = useAuth();
  const [region, setRegion] = useState('');
  const [uid, setUid] = useState('');
  const [nickname, setNickname] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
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
  }, [lastVerifyTime, user?.uid]);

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

      const newAccount = {
        uid: user.uid,
        gameId: game.id,
        gameUid: uid,
        region,
        nickname,
        createdAt: new Date().toISOString(),
      };

      const docRef = await addDoc(collection(db, 'game_accounts'), newAccount);

      toast.success("Account linked successfully!");
      if (onAccountLinked) {
        onAccountLinked({ id: docRef.id, ...newAccount } as GameAccount);
      }
      onClose();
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

  return (
    <AnimatePresence>
      {isOpen && (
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
                  onClick={onClose}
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
                  onClick={onClose}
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
  );
};

export default LinkGameAccountModal;
