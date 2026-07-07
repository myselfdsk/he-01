import React, { useState } from 'react';
import { collection, query, getDocs, orderBy, where, limit, startAfter, QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { Tournament } from '../types';
import { Trophy, Calendar, Users, Search, Filter, Gamepad2, Repeat, ChevronRight, DollarSign, Clock, ChevronDown, Loader2, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import ExpandableSearch from '../components/ExpandableSearch';
import { useCurrency } from '../utils/currency';
import { useSettings } from '../SettingsContext';
import { calculateTotalFee } from '../utils/revenue';
import { safeFormat } from '../utils/date';
import { useAuth } from '../AuthContext';
import { isQuotaExceeded, handleFirestoreError, OperationType } from '../utils/firestoreError';
import { useInfiniteQuery } from '@tanstack/react-query';

const TOURNAMENTS_PER_PAGE = 12;

const Tournaments: React.FC = () => {
  const { user } = useAuth();
  const { revenueSettings } = useSettings();
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<'upcoming' | 'ongoing' | 'completed'>('upcoming');
  const [showRecurringOnly, setShowRecurringOnly] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const { currencySymbol } = useCurrency();

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    error
  } = useInfiniteQuery({
    queryKey: ['tournaments', filter],
    queryFn: async ({ pageParam }) => {
      if (isQuotaExceeded) throw new Error('Quota exceeded');
      
      try {
        let q = query(
          collection(db, 'tournaments'),
          where('status', '==', filter),
          orderBy('createdAt', 'desc'),
          limit(TOURNAMENTS_PER_PAGE)
        );

        if (pageParam) {
          q = query(q, startAfter(pageParam));
        }

        const snapshot = await getDocs(q);
        const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Tournament));
        const lastVisible = snapshot.docs[snapshot.docs.length - 1];

        return { docs, lastVisible };
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'tournaments');
        throw err;
      }
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < TOURNAMENTS_PER_PAGE ? undefined : lastPage.lastVisible,
  });

  const tournaments = data?.pages.flatMap(page => page.docs) || [];

  const filteredTournaments = tournaments
    .filter(t => {
      const matchesSearch = t.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                           t.gameTitle.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesRecurring = !showRecurringOnly || t.isRecurring;
      return matchesSearch && matchesRecurring;
    })
    .sort((a, b) => {
      // Participated tournaments first
      const aParticipated = user && a.participants.includes(user.uid);
      const bParticipated = user && b.participants.includes(user.uid);
      
      if (aParticipated && !bParticipated) return -1;
      if (!aParticipated && bParticipated) return 1;

      // Upcoming tournaments next (already filtered by status, but if we had 'all' this would be more relevant)
      // Since we filter by status, they are all the same status here.
      // But let's sort by start date within the groups
      return new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
    });

  const featuredTournaments = filteredTournaments.filter(t => t.isFeatured);
  const regularTournaments = filteredTournaments.filter(t => !t.isFeatured);

  return (
    <div className="space-y-20">
      {/* Header & Search */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
        <div className="space-y-4">
          <h1 className="text-5xl font-black tracking-tighter">
            Tournaments
          </h1>
          <p className="text-white/40 max-w-md font-medium">
            Join the most prestigious tournaments and compete for massive prize pools.
          </p>
        </div>
        
        <div className="flex flex-col sm:flex-row gap-4 w-full md:w-auto">
          <div className="flex items-center gap-2 px-4 py-2 bg-white/5 border border-white/10 rounded-xl">
            <button
              onClick={() => setShowRecurringOnly(!showRecurringOnly)}
              className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-all ${
                showRecurringOnly ? 'text-emerald-500' : 'text-white/40 hover:text-white'
              }`}
            >
              <Repeat className={`w-3 h-3 ${showRecurringOnly ? 'animate-spin-slow' : ''}`} />
              Recurring Only
            </button>
          </div>
          <div className="flex items-center gap-4">
            <ExpandableSearch 
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Search games or events..."
            />
            <div className="relative">
              <button
                onClick={() => setIsFilterOpen(!isFilterOpen)}
                className="flex items-center gap-3 px-6 py-3 bg-white/5 border border-white/10 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-white/10 transition-all text-white min-w-[160px] justify-between"
              >
                <div className="flex items-center gap-2">
                  <Filter className="w-3 h-3 text-emerald-500" />
                  <span>{filter}</span>
                </div>
                <ChevronDown className={`w-4 h-4 transition-transform ${isFilterOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {isFilterOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setIsFilterOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      className="absolute right-0 mt-2 w-full bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-20 overflow-hidden"
                    >
                      {(['upcoming', 'ongoing', 'completed'] as const).map((f) => (
                        <button
                          key={f}
                          onClick={() => {
                            setFilter(f);
                            setIsFilterOpen(false);
                          }}
                          className={`w-full text-left px-6 py-4 text-xs font-bold uppercase tracking-wider transition-all hover:bg-white/5 ${
                            filter === f ? 'text-emerald-500 bg-emerald-500/5' : 'text-white/40 hover:text-white'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="aspect-[4/5] bg-white/5 rounded-3xl animate-pulse border border-white/10" />
          ))}
        </div>
      ) : isError ? (
        <div className="text-center py-20 bg-white/5 rounded-3xl border border-white/10">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-xl font-bold mb-2">Failed to load tournaments</h3>
          <p className="text-white/40">{(error as Error).message}</p>
        </div>
      ) : filteredTournaments.length === 0 ? (
        <div className="text-center py-32 bg-white/5 rounded-[40px] border border-white/10">
          <Trophy className="w-16 h-16 text-white/10 mx-auto mb-6" />
          <h3 className="text-2xl font-black tracking-tight mb-2">No Tournaments Found</h3>
          <p className="text-white/40 font-medium">Try adjusting your filters or search term.</p>
        </div>
      ) : (
        <div className="space-y-24">
          {/* Featured Tournaments - Hero Style */}
          {featuredTournaments.length > 0 && (
            <section className="space-y-12">
              <div className="flex items-center gap-4">
                <div className="w-12 h-[1px] bg-emerald-500" />
                <h2 className="text-xs font-black uppercase tracking-[0.3em] text-emerald-500">Featured Events</h2>
              </div>
              
              <div className="grid grid-cols-1 gap-12">
                {featuredTournaments.map(tournament => (
                  <Link key={tournament.id} to={`/tournament/${tournament.id}`}>
                    <motion.div
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      className="group relative h-[600px] rounded-[40px] overflow-hidden border border-white/10 shadow-none cursor-pointer"
                    >
                      <img 
                        src={`https://picsum.photos/seed/${tournament.id}/1920/1080`}
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                        alt={tournament.name}
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                      
                      <div className="absolute inset-0 p-12 flex flex-col justify-end space-y-8">
                        <div className="flex items-center gap-4">
                          <span className="px-4 py-2 bg-emerald-500 text-black text-[10px] font-black uppercase tracking-widest rounded-full">
                            Featured Event
                          </span>
                          <span className="px-4 py-2 bg-white/10 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-widest rounded-full border border-white/10">
                            {tournament.gameTitle}
                          </span>
                        </div>
                        
                        <div className="space-y-4 max-w-3xl">
                          <h3 className="text-5xl md:text-7xl font-black tracking-tight leading-tight text-white group-hover:text-emerald-500 transition-colors">
                            {tournament.name}
                          </h3>
                          <p className="text-xl text-white/60 font-medium line-clamp-2">
                            {tournament.description || "Join the most prestigious tournaments and compete for massive prize pools."}
                          </p>
                        </div>
                        
                        <div className="flex flex-wrap items-center gap-12 pt-4">
                          <div className="space-y-1">
                            <span className="text-[10px] font-black uppercase tracking-widest text-white/20">Prize Pool</span>
                            <div className="text-3xl font-black text-emerald-500">{currencySymbol}{tournament.prizePool.toLocaleString()}</div>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] font-black uppercase tracking-widest text-white/20">Participants</span>
                            <div className="text-3xl font-black text-white">{tournament.participants.length} / {tournament.maxParticipants}</div>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] font-black uppercase tracking-widest text-white/20">Starts In</span>
                            <div className="text-3xl font-black uppercase tracking-tighter text-white">
                              {safeFormat(tournament.startDate, 'MMM dd')}
                            </div>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] font-black uppercase tracking-widest text-white/20">Entry Fee</span>
                            <div className="text-3xl font-black text-white">{currencySymbol}{calculateTotalFee(tournament.entryFee, revenueSettings)}</div>
                          </div>
                          
                          <div 
                            className="ml-auto px-12 py-6 bg-white text-black font-black uppercase tracking-widest rounded-2xl group-hover:bg-emerald-500 transition-all transform group-hover:scale-105 active:scale-95 flex items-center gap-3"
                          >
                            Join Now <ChevronRight className="w-5 h-5" />
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-12">
            <div className="flex items-center gap-4">
              <div className="w-12 h-[1px] bg-white/20" />
              <h2 className="text-xs font-black uppercase tracking-[0.3em] text-white/40">All Tournaments</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {regularTournaments.map((t, idx) => (
                <TournamentCard key={t.id} tournament={t} index={idx} currencySymbol={currencySymbol} revenueSettings={revenueSettings} />
              ))}
            </div>
          </section>

          {/* Load More Button */}
          {hasNextPage && (
            <div className="flex justify-center pt-12">
              <button
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="group relative px-12 py-5 bg-white text-black rounded-2xl font-black uppercase tracking-widest text-xs hover:scale-105 transition-all disabled:opacity-50 disabled:hover:scale-100"
              >
                <div className="flex items-center gap-3">
                  {isFetchingNextPage ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ChevronDown className="w-4 h-4 group-hover:translate-y-1 transition-transform" />
                  )}
                  <span>{isFetchingNextPage ? 'Loading...' : 'Load More Events'}</span>
                </div>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const TournamentCard: React.FC<{ tournament: Tournament; index: number; isFeatured?: boolean; currencySymbol: string; revenueSettings: any }> = ({ tournament: t, index, isFeatured, currencySymbol, revenueSettings }) => (
  <Link to={`/tournament/${t.id}`} className="flex flex-col">
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className={`group bg-[#111] border rounded-2xl overflow-hidden transition-all flex flex-col shadow-none h-full cursor-pointer ${
        isFeatured ? 'border-emerald-500/30 shadow-lg shadow-emerald-500/5' : 'border-white/5 hover:border-emerald-500/30'
      }`}
    >
      <div className="aspect-video bg-white/5 relative overflow-hidden">
        <img 
          src={`https://picsum.photos/seed/${t.id}/800/450`} 
          alt={t.name}
          className="w-full h-full object-cover opacity-50 group-hover:scale-105 transition-transform duration-500"
          referrerPolicy="no-referrer"
        />
        <div className="absolute top-4 left-4 flex gap-2">
          <div className="px-3 py-1 bg-emerald-500 text-black text-[10px] font-black rounded-full uppercase">
            {t.gameTitle}
          </div>
          <div className={`px-3 py-1 text-white text-[10px] font-black rounded-full uppercase ${
            t.status === 'upcoming' ? 'bg-blue-500' :
            t.status === 'ongoing' ? 'bg-emerald-500' :
            'bg-white/20'
          }`}>
            {t.status}
          </div>
          {t.isRecurring && (
            <div className="p-1.5 bg-black/40 backdrop-blur-md border border-white/10 rounded-full text-emerald-500" title="Recurring Tournament">
              <Repeat className="w-3 h-3" />
            </div>
          )}
        </div>
      </div>
      <div className="p-6 flex-1 flex flex-col justify-between space-y-6">
        <div className="space-y-4">
          <h3 className="text-xl font-bold tracking-tight leading-tight group-hover:text-emerald-500 transition-colors text-white">
            {t.name}
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-2 text-white/40">
              <Calendar className="w-4 h-4" />
              <span className="text-xs font-medium">{safeFormat(t.startDate, 'MMM dd, HH:mm')}</span>
            </div>
            <div className="flex items-center gap-2 text-white/40">
              <Users className="w-4 h-4" />
              <span className="text-xs font-medium">{t.maxParticipants} Slots</span>
            </div>
          </div>
        </div>
        <div className="pt-6 border-t border-white/5 flex items-center justify-between">
          <div className="flex gap-6">
            <div className="space-y-1">
              <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Prize Pool</p>
              <p className="text-lg font-black text-emerald-500">{currencySymbol}{t.prizePool}</p>
            </div>
            <div className="space-y-1">
              <p className="text-[10px] text-white/20 uppercase font-bold tracking-widest">Entry Fee</p>
              <p className="text-lg font-black text-white">{currencySymbol}{calculateTotalFee(t.entryFee, revenueSettings)}</p>
            </div>
          </div>
          <div
            className="px-6 py-3 bg-white/5 group-hover:bg-emerald-500 group-hover:text-black rounded-xl text-sm font-black transition-all text-white"
          >
            Details
          </div>
        </div>
      </div>
    </motion.div>
  </Link>
);

export default Tournaments;
