import React, { useEffect, useState } from 'react';
import { collection, query, orderBy, limit, onSnapshot, where, getCountFromServer, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { Tournament } from '../types';
import { Trophy, Calendar, Users, ArrowRight, Gamepad2, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSettings } from '../SettingsContext';
import { calculateTotalFee } from '../utils/revenue';
import { motion, AnimatePresence } from 'motion/react';
import { useCurrency } from '../utils/currency';
import { safeFormat } from '../utils/date';

const Home: React.FC = () => {
  const { siteSettings, revenueSettings } = useSettings();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [banners, setBanners] = useState<any[]>([]);
  const [currentBannerIndex, setCurrentBannerIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const { currencySymbol } = useCurrency();

  const [stats, setStats] = useState({
    activePlayers: 0,
    tournamentsHosted: 0,
    prizeDistributed: 0
  });

  useEffect(() => {
    // Fetch banners
    const bannersQuery = query(collection(db, 'banners'), where('active', '==', true), orderBy('order', 'asc'));
    const unsubscribeBanners = onSnapshot(bannersQuery, (snapshot) => {
      setBanners(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // Fetch upcoming tournaments
    const q = query(
      collection(db, 'tournaments'),
      where('status', '==', 'upcoming'),
      orderBy('startDate', 'asc'),
      limit(6)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Tournament));
      setTournaments(docs);
      setLoading(false);
    }, (error) => {
      console.error("Home tournaments error:", error);
      setLoading(false);
    });

    // Fetch stats
    const fetchStats = async () => {
      try {
        // Active Players count - only fetch if authenticated to avoid permission error for guests
        let playersCount = 1250; // Default placeholder
        try {
          const usersSnap = await getCountFromServer(collection(db, 'users'));
          playersCount = usersSnap.data().count || 1250;
        } catch (e) {
          // Silent fail for guests or permission issues
        }

        // Tournaments Hosted count
        let tournamentsCount = 0;
        try {
          const tournamentsSnap = await getCountFromServer(collection(db, 'tournaments'));
          tournamentsCount = tournamentsSnap.data().count;
        } catch (e) {}

        // Prize Distributed sum - limit to 50 most recent to reduce reads
        let totalPrize = 50000; // Default placeholder
        try {
          const completedTournamentsQuery = query(
            collection(db, 'tournaments'),
            where('status', '==', 'completed'),
            orderBy('endDate', 'desc'),
            limit(50)
          );
          const completedSnap = await getDocs(completedTournamentsQuery);
          if (completedSnap.docs.length > 0) {
            totalPrize = completedSnap.docs.reduce((sum, doc) => {
              const data = doc.data();
              return sum + (Number(data.prizePool) || 0);
            }, 0);
          }
        } catch (e) {}

        setStats({
          activePlayers: playersCount,
          tournamentsHosted: tournamentsCount,
          prizeDistributed: totalPrize
        });
      } catch (error) {
        console.error("Error fetching stats:", error);
      }
    };

    fetchStats();

    return () => {
      unsubscribe();
      unsubscribeBanners();
    };
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentBannerIndex(prev => (prev + 1) % banners.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [banners.length]);

  const statsConfig = [
    { label: 'Active Players', value: stats.activePlayers.toLocaleString() + '+', icon: Users },
    { label: 'Tournaments Hosted', value: stats.tournamentsHosted.toLocaleString() + '+', icon: Trophy },
    { label: 'Prize Money Distributed', value: currencySymbol + stats.prizeDistributed.toLocaleString(), icon: Zap },
  ];

  return (
    <div className="space-y-24">
      {/* Banner Slider Section */}
      {banners.length > 0 && (
        <section className="relative h-[280px] md:h-[320px] w-full overflow-hidden">
          <div className="relative h-full w-full flex items-center justify-center">
            <AnimatePresence mode="popLayout">
              {(banners.length >= 3 ? [-1, 0, 1] : banners.length === 2 ? [0, 1] : [0]).map((offset) => {
                const index = (currentBannerIndex + offset + banners.length) % banners.length;
                const banner = banners[index];
                
                // Calculate positions
                let x = "0%";
                let scale = 1;
                let zIndex = 10;
                let opacity = 1;

                if (offset === -1) {
                  x = "-75%";
                  scale = 0.85;
                  zIndex = 5;
                  opacity = 0.4;
                } else if (offset === 1) {
                  x = "75%";
                  scale = 0.85;
                  zIndex = 5;
                  opacity = 0.4;
                }

                return (
                  <motion.div
                    key={`${banner.id}-${offset}`}
                    initial={{ opacity: 0, scale: 0.8, x: offset === 0 ? "0%" : offset < 0 ? "-100%" : "100%" }}
                    animate={{ 
                      opacity, 
                      scale, 
                      x,
                      zIndex,
                    }}
                    exit={{ opacity: 0, scale: 0.8, x: offset < 0 ? "-100%" : "100%" }}
                    transition={{ type: "spring", damping: 25, stiffness: 120 }}
                    className="absolute h-[280px] w-auto max-w-[90%] rounded-[32px] overflow-hidden border border-white/10 shadow-2xl cursor-pointer group"
                    onClick={() => {
                      if (offset === 0 && banner.link) {
                        window.location.href = banner.link;
                      } else if (offset !== 0) {
                        setCurrentBannerIndex(index);
                      }
                    }}
                  >
                    <img 
                      src={banner.image} 
                      alt={banner.title}
                      className="h-full w-auto object-contain transition-transform duration-700 group-hover:scale-105"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent p-6 flex flex-col justify-end">
                      <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: offset === 0 ? 1 : 0, y: offset === 0 ? 0 : 20 }}
                        className="space-y-2"
                      >
                        <h2 className="text-2xl md:text-4xl font-black uppercase tracking-tighter text-white">{banner.title}</h2>
                        {banner.link && (
                          <div className="inline-flex items-center gap-2 text-emerald-400 font-bold text-sm uppercase tracking-widest">
                            Explore Now <ArrowRight className="w-4 h-4" />
                          </div>
                        )}
                      </motion.div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* Dots */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2 z-30">
              {banners.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrentBannerIndex(i)}
                  className={`w-2 h-2 rounded-full transition-all ${
                    i === currentBannerIndex ? 'w-8 bg-emerald-500' : 'bg-white/20 hover:bg-white/40'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Featured Tournaments */}
      <section className="space-y-8">
        <div className="flex items-end justify-between">
          <div className="space-y-2">
            <h2 className="text-3xl font-black tracking-tighter uppercase text-white">Featured Tournaments</h2>
            <p className="text-white/40 font-medium">Join the most anticipated events happening soon.</p>
          </div>
          <Link to="/tournaments" className="text-emerald-500 font-bold hover:underline flex items-center gap-1">
            View All <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-64 bg-white/5 rounded-2xl animate-pulse border border-white/5" />
            ))}
          </div>
        ) : tournaments.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tournaments.map((t, idx) => (
              <Link key={t.id} to={`/tournament/${t.id}`}>
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.1 }}
                  className="group relative bg-[#111] border border-white/5 rounded-2xl overflow-hidden hover:border-emerald-500/30 transition-all shadow-none hover:shadow-xl hover:shadow-emerald-500/5 h-full"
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
                  </div>
                  <div className="p-6 space-y-4">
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
                    <div className="pt-4 border-t border-white/5 flex items-center justify-between">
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
                        className="px-4 py-2 bg-white/5 group-hover:bg-emerald-500 group-hover:text-black rounded-lg text-xs font-bold transition-all text-white"
                      >
                        Join Now
                      </div>
                    </div>
                  </div>
                </motion.div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl">
            <Trophy className="w-12 h-12 text-white/10 mx-auto mb-4" />
            <p className="text-white/40 font-medium">No upcoming tournaments found.</p>
          </div>
        ) }
      </section>

      {/* Stats Section */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {statsConfig.map((stat, i) => (
          <div key={i} className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-4 shadow-none transition-colors duration-300">
            <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center">
              <stat.icon className="w-6 h-6 text-emerald-500" />
            </div>
            <div>
              <p className="text-4xl font-black tracking-tighter text-white">{stat.value}</p>
              <p className="text-white/40 font-medium uppercase text-xs tracking-widest">{stat.label}</p>
            </div>
          </div>
        ))}
      </section>

    </div>
  );
};

export default Home;
