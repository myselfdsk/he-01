import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, orderBy, limit, onSnapshot, where, getDocs, startAfter, QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { UserProfile, Role } from '../types';
import { Trophy, Medal, Star, TrendingUp, ChevronLeft, ChevronRight, Calendar, Loader2, ChevronDown, Shield } from 'lucide-react';
import { useSettings } from '../SettingsContext';
import { motion, AnimatePresence } from 'motion/react';
import { getCurrentQuarter, getPreviousQuarter } from '../utils/date';
import { useInfiniteQuery } from '@tanstack/react-query';

const ITEMS_PER_PAGE = 20;

const Leaderboard: React.FC = () => {
  const { siteSettings } = useSettings();
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedQuarter, setSelectedQuarter] = useState<string>(getCurrentQuarter());
  const [availableQuarters] = useState<string[]>([
    getCurrentQuarter(),
    getPreviousQuarter(1),
    getPreviousQuarter(2)
  ]);

  const {
    data: leaderboardData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading
  } = useInfiniteQuery({
    queryKey: ['leaderboard', selectedQuarter],
    queryFn: async ({ pageParam }) => {
      let q = query(
        collection(db, 'users'), 
        orderBy(`quarterlyPoints.${selectedQuarter}`, 'desc'), 
        limit(ITEMS_PER_PAGE)
      );
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as UserProfile));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
  });

  const rawPlayers = leaderboardData?.pages.flatMap(page => page.docs) || [];
  const seenPlayers = new Set<string>();
  const players = rawPlayers.filter(p => {
    if (!p.uid || seenPlayers.has(p.uid)) return false;
    seenPlayers.add(p.uid);
    return true;
  });

  useEffect(() => {
    const unsubRoles = onSnapshot(collection(db, 'roles'), (snapshot) => {
      setRoles(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Role)));
    }, (error) => {
      console.error("Roles subscription error:", error);
    });

    return () => unsubRoles();
  }, []);

  const getPoints = (player: UserProfile) => {
    return player.quarterlyPoints?.[selectedQuarter] || 0;
  };

  return (
    <div className="space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-5xl font-black tracking-tighter uppercase">Leaderboard</h1>
          <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">
            The top competitive players on {siteSettings.siteText} • {selectedQuarter}
          </p>
        </div>

        <div className="flex items-center gap-2 p-1 bg-white/5 rounded-2xl border border-white/10">
          {availableQuarters.map((q) => (
            <button
              key={q}
              onClick={() => setSelectedQuarter(q)}
              className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                selectedQuarter === q 
                  ? 'bg-emerald-500 text-black shadow-[0_0_20px_rgba(16,185,129,0.3)]' 
                  : 'text-white/40 hover:text-white hover:bg-white/5'
              }`}
            >
              {q === getCurrentQuarter() ? 'Current' : q}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Top 3 */}
        <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {players.slice(0, 3).sort((a, b) => {
            // Re-order for visual hierarchy: 2nd, 1st, 3rd
            const order = [1, 0, 2];
            const aIdx = players.indexOf(a);
            const bIdx = players.indexOf(b);
            return order.indexOf(aIdx) - order.indexOf(bIdx);
          }).map((player) => {
            const idx = players.indexOf(player);
            const isFirst = idx === 0;
            const isSecond = idx === 1;
            const isThird = idx === 2;

            return (
              <motion.div
                key={player.uid}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.1 }}
                className={`relative p-8 rounded-[40px] border flex flex-col items-center text-center transition-all duration-500 ${
                  isFirst 
                    ? 'bg-gradient-to-b from-amber-400/20 via-amber-400/5 to-transparent border-amber-400/30 shadow-[0_20px_50px_rgba(251,191,36,0.1)] md:-translate-y-4' 
                    : isSecond
                    ? 'bg-gradient-to-b from-slate-300/10 via-slate-300/5 to-transparent border-slate-300/20'
                    : 'bg-gradient-to-b from-amber-700/10 via-amber-700/5 to-transparent border-amber-700/20 md:translate-y-4'
                }`}
              >
                {/* Rank Badge */}
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 z-10">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-2xl rotate-12 border-2 ${
                    isFirst 
                      ? 'bg-amber-400 border-amber-300 text-black' 
                      : isSecond 
                      ? 'bg-slate-300 border-slate-200 text-black' 
                      : 'bg-amber-700 border-amber-600 text-white'
                  }`}>
                    <span className="text-xl font-black">{idx + 1}</span>
                  </div>
                </div>

                <Link to={`/profile/${player.uid}`} className="flex flex-col items-center text-center space-y-6 group w-full flex-1">
                  {/* Avatar Section */}
                  <div className="relative pt-4">
                    <div className={`absolute inset-0 rounded-[32px] blur-2xl opacity-20 ${
                      isFirst ? 'bg-amber-400' : isSecond ? 'bg-slate-300' : 'bg-amber-700'
                    }`} />
                    <img
                      src={player.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${player.uid}`}
                      alt=""
                      className={`relative w-24 h-24 rounded-[32px] border-4 transition-all duration-500 group-hover:scale-110 object-cover ${
                        isFirst ? 'border-amber-400' : isSecond ? 'border-slate-300' : 'border-amber-700'
                      }`}
                      referrerPolicy="no-referrer"
                    />
                    {isFirst && (
                      <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-amber-400 rounded-full flex items-center justify-center shadow-lg animate-bounce border-4 border-[#0a0a0a]">
                        <Trophy className="w-5 h-5 text-black" />
                      </div>
                    )}
                  </div>

                    {/* Info Section */}
                    <div className="space-y-3 w-full">
                      <div className="flex items-center justify-center gap-2 px-2">
                        <h3 className="text-2xl font-black tracking-tight group-hover:text-emerald-500 transition-colors line-clamp-1">
                          {player.username}
                        </h3>
                        {player.roles && player.roles.length > 0 && (
                          <div className="flex gap-1 shrink-0">
                            {player.roles
                              .map(roleId => roles.find(r => r.id === roleId))
                              .filter((r): r is Role => !!r)
                              .sort((a, b) => (b.priority || 0) - (a.priority || 0))
                              .map((role) => (
                                <div 
                                  key={role.id}
                                  className="w-5 h-5 flex items-center justify-center"
                                  title={role.name}
                                >
                                  {role.badgeUrl ? (
                                    <img src={role.badgeUrl} alt={role.name} className="w-3.5 h-3.5 object-contain" referrerPolicy="no-referrer" />
                                  ) : (
                                    <Shield className="w-3 h-3 text-emerald-500" />
                                  )}
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                      <div className="inline-flex flex-col items-center px-6 py-3 bg-white/5 rounded-2xl border border-white/5">
                      <p className={`text-3xl font-black tracking-tighter ${
                        isFirst ? 'text-amber-400' : isSecond ? 'text-slate-300' : 'text-amber-700'
                      }`}>
                        {getPoints(player).toLocaleString()}
                      </p>
                      <span className="text-[10px] font-black uppercase tracking-widest opacity-40">Points</span>
                    </div>
                  </div>
                </Link>

                {/* Stats Footer */}
                <div className="w-full mt-8 pt-6 border-t border-white/5 grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <p className="text-lg font-black tracking-tight text-white">{player.wins || 0}</p>
                    <p className="text-[9px] font-black uppercase tracking-widest text-white/20">Wins</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-lg font-black tracking-tight text-emerald-500">
                      {((player.winRate || 0) * 100).toFixed(0)}%
                    </p>
                    <p className="text-[9px] font-black uppercase tracking-widest text-white/20">Win Rate</p>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* List */}
        <div className="lg:col-span-3 bg-white/5 rounded-[40px] border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/10 bg-white/5">
                  <th className="px-8 py-6 text-[10px] font-black text-white/20 uppercase tracking-widest">Rank</th>
                  <th className="px-8 py-6 text-[10px] font-black text-white/20 uppercase tracking-widest">Player</th>
                  <th className="px-8 py-6 text-[10px] font-black text-white/20 uppercase tracking-widest">Points</th>
                  <th className="px-8 py-6 text-[10px] font-black text-white/20 uppercase tracking-widest">Matches</th>
                  <th className="px-8 py-6 text-[10px] font-black text-white/20 uppercase tracking-widest text-right">Win Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {players.slice(3).map((player, idx) => (
                  <tr key={player.uid} className="hover:bg-white/5 transition-colors group">
                    <td className="px-8 py-6">
                      <span className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-xs font-black text-white/40">
                        #{idx + 4}
                      </span>
                    </td>
                    <td className="px-8 py-6">
                      <Link to={`/profile/${player.uid}`} className="flex items-center gap-4 group/player">
                        <img 
                          src={player.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${player.uid}`} 
                          alt="" 
                          className="w-10 h-10 rounded-xl group-hover/player:ring-2 group-hover/player:ring-emerald-500/50 transition-all" 
                          referrerPolicy="no-referrer" 
                        />
                        <div className="flex items-center gap-2">
                          <span className="font-bold group-hover/player:text-emerald-500 transition-colors">{player.username}</span>
                          {player.roles && player.roles.length > 0 && (
                            <div className="flex gap-1">
                              {player.roles
                                .map(roleId => roles.find(r => r.id === roleId))
                                .filter((r): r is Role => !!r)
                                .sort((a, b) => (b.priority || 0) - (a.priority || 0))
                                .map((role) => (
                                  <div 
                                    key={role.id}
                                    className="w-5 h-5 flex items-center justify-center bg-white/5 rounded-lg border border-white/5"
                                    title={role.name}
                                  >
                                    {role.badgeUrl ? (
                                      <img src={role.badgeUrl} alt={role.name} className="w-3.5 h-3.5 object-contain" referrerPolicy="no-referrer" />
                                    ) : (
                                      <Shield className="w-3 h-3 text-emerald-500" />
                                    )}
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      </Link>
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black tracking-tight">{getPoints(player)}</span>
                        <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                      </div>
                    </td>
                    <td className="px-8 py-6 text-white/40 font-bold">{player.totalMatches || 0}</td>
                    <td className="px-8 py-6 text-right">
                      <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-500 text-xs font-black">
                        {((player.winRate || 0) * 100).toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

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
                {isFetchingNextPage ? 'Loading...' : 'Load More Players'}
              </button>
            </div>
          )}

          {players.length === 0 && !isLoading && (
            <div className="py-32 flex flex-col items-center justify-center space-y-4">
              <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center">
                <Calendar className="w-8 h-8 text-white/20" />
              </div>
              <p className="text-white/20 font-black uppercase tracking-widest text-xs">No data for this quarter</p>
            </div>
          )}
          {isLoading && (
            <div className="py-32 flex items-center justify-center">
              <div className="w-8 h-8 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin"></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Leaderboard;
