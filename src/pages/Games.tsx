import React, { useState, useEffect } from 'react';
import { Search, Gamepad2 } from 'lucide-react';
import ExpandableSearch from '../components/ExpandableSearch';
import { collection, onSnapshot, query, orderBy, limit, getDocs, startAfter, QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { Game } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Loader2, ChevronDown } from 'lucide-react';

const ITEMS_PER_PAGE = 18;

const Games: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');

  const {
    data: gamesData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading
  } = useInfiniteQuery({
    queryKey: ['all-games'],
    queryFn: async ({ pageParam }) => {
      let q = query(collection(db, 'games'), orderBy('name', 'asc'), limit(ITEMS_PER_PAGE));
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Game[];
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
  });

  const games = gamesData?.pages.flatMap(page => page.docs) || [];

  const filteredGames = games.filter(game =>
    game.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-5xl font-black tracking-tighter">Games</h1>
          <ExpandableSearch 
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search for game..."
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-6">
          {[...Array(12)].map((_, i) => (
            <div key={i} className="space-y-3 animate-pulse">
              <div className="aspect-[3/4] bg-white/5 rounded-xl" />
              <div className="h-4 bg-white/5 rounded w-3/4" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-6">
            <AnimatePresence mode="popLayout">
              {filteredGames.map((game) => (
                <motion.div
                  key={game.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                >
                  {game.isActive !== false ? (
                    <Link to={`/game/${game.id}`} className="group block">
                      <div className="aspect-[3/4] rounded-xl overflow-hidden border border-white/5 group-hover:border-emerald-500/30 transition-all relative">
                        <img
                          src={game.image}
                          alt={game.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                      <p className="mt-3 text-sm font-medium text-white/60 group-hover:text-white transition-colors truncate">
                        {game.name}
                      </p>
                    </Link>
                  ) : (
                    <div className="group block opacity-40 cursor-not-allowed">
                      <div className="aspect-[3/4] rounded-xl overflow-hidden border border-white/5 grayscale relative">
                        <img
                          src={game.image}
                          alt={game.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                          <span className="text-[10px] font-black uppercase tracking-widest bg-black/60 px-3 py-1 rounded-full border border-white/10">Disabled</span>
                        </div>
                      </div>
                      <p className="mt-3 text-sm font-medium text-white/40 truncate">
                        {game.name}
                      </p>
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>

            {filteredGames.length === 0 && (
              <div className="col-span-full py-20 text-center">
                <Gamepad2 className="w-12 h-12 text-white/10 mx-auto mb-4" />
                <p className="text-white/40">No games found matching your search.</p>
              </div>
            )}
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
                {isFetchingNextPage ? 'Loading...' : 'Load More Games'}
              </button>
            </div>
          )}
        </>
      )}
    </motion.div>
  );
};

export default Games;
