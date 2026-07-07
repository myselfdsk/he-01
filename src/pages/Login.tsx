import React, { useEffect, useState, useRef } from 'react';
import { useAuth } from '../AuthContext';
import { useSettings } from '../SettingsContext';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { Trophy, Target, Users, Zap, ShieldCheck, Globe, ArrowRight, Star, Award, Gamepad2, Swords, Rocket, Mail, KeyRound } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { signInWithOtp, verifyOtp, db } from '../firebase';
import { collection, getCountFromServer, getDocs, query, limit, where, orderBy } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { useCurrency } from '../utils/currency';

const Login: React.FC = () => {
  const { user, loading } = useAuth();
  const { siteSettings } = useSettings();
  const { currencySymbol } = useCurrency();
  const location = useLocation();
  const from = (location.state as any)?.from?.pathname || "/";
  
  const [stats, setStats] = useState({
    users: 0,
    tournaments: 0,
    prizeDistributed: 0
  });
  const [displayGames, setDisplayGames] = useState<any[]>([]);

  const [currentSlide, setCurrentSlide] = useState(0);
  
  // OTP Flow State
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpTimer, setOtpTimer] = useState(0);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  const generateNonOverlappingPositions = (count: number) => {
    const positions: { top: number; left: number; w: number; h: number }[] = [];
    const sizes = ['large', 'medium', 'small'];
    const cardDims = {
      large: { w: 25, h: 45 },
      medium: { w: 20, h: 35 },
      small: { w: 15, h: 28 }
    };

    const results: { top: string; left: string; size: string }[] = [];

    for (let i = 0; i < count; i++) {
      const size = sizes[Math.floor(Math.random() * sizes.length)] as keyof typeof cardDims;
      const { w, h } = cardDims[size];
      
      let bestPos = { top: 0, left: 0 };
      let minOverlap = Infinity;
      
      for (let attempt = 0; attempt < 50; attempt++) {
        const top = Math.random() * (100 - h);
        const left = Math.random() * (100 - w);
        
        let currentOverlap = 0;
        for (const other of positions) {
          const x_overlap = Math.max(0, Math.min(left + w, other.left + other.w) - Math.max(left, other.left));
          const y_overlap = Math.max(0, Math.min(top + h, other.top + other.h) - Math.max(top, other.top));
          const overlapArea = x_overlap * y_overlap;
          
          const area = w * h;
          if (overlapArea > area * 0.1) {
            currentOverlap += overlapArea * 10;
          } else {
            currentOverlap += overlapArea;
          }
        }
        
        if (currentOverlap < minOverlap) {
          minOverlap = currentOverlap;
          bestPos = { top, left };
          if (minOverlap === 0) break;
        }
      }
      
      positions.push({ ...bestPos, w, h });
      results.push({ top: `${bestPos.top}%`, left: `${bestPos.left}%`, size });
    }
    return results;
  };

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const [usersSnap, tournamentsSnap, gamesSnap, completedSnap] = await Promise.all([
          getCountFromServer(collection(db, 'users')),
          getCountFromServer(collection(db, 'tournaments')),
          getDocs(query(collection(db, 'games'), limit(10))),
          getDocs(query(
            collection(db, 'tournaments'),
            where('status', '==', 'completed'),
            orderBy('endDate', 'desc'),
            limit(50)
          ))
        ]);
        
        const totalPrize = completedSnap.docs.reduce((sum, doc) => {
          const data = doc.data();
          return sum + (Number(data.prizePool) || 0);
        }, 0);

        setStats({
          users: usersSnap.data().count || 1250,
          tournaments: tournamentsSnap.data().count,
          prizeDistributed: totalPrize || 50000
        });

        const posConfigs = generateNonOverlappingPositions(gamesSnap.docs.length);
        const fetchedGames = gamesSnap.docs.map((doc, i) => {
          const data = doc.data();
          const config = posConfigs[i];
          
          return {
            id: doc.id,
            ...data,
            pos: { top: config.top, left: config.left },
            size: config.size
          };
        });
        setDisplayGames(fetchedGames);
      } catch (error) {
        console.error('Error fetching stats:', error);
      }
    };

    fetchStats();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % 3);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (currentSlide === 2 && displayGames.length > 0) {
      const posConfigs = generateNonOverlappingPositions(displayGames.length);
      setDisplayGames(prev => prev.map((game, i) => ({
        ...game,
        pos: { 
          top: posConfigs[i].top, 
          left: posConfigs[i].left 
        },
        size: posConfigs[i].size
      })));
    }
  }, [currentSlide, displayGames.length]);

  // OTP resend timer
  useEffect(() => {
    if (otpTimer <= 0) return;
    const interval = setInterval(() => {
      setOtpTimer((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [otpTimer]);

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);

    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    const newOtp = [...otp];
    for (let i = 0; i < pasted.length; i++) {
      newOtp[i] = pasted[i];
    }
    setOtp(newOtp);
    const nextIndex = Math.min(pasted.length, 5);
    otpRefs.current[nextIndex]?.focus();
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Please enter a valid email address.');
      return;
    }
    setSendingOtp(true);
    try {
      await signInWithOtp(email);
      toast.success('OTP sent to your email!');
      setStep('otp');
      setOtp(['', '', '', '', '', '']);
      setOtpTimer(60);
      setTimeout(() => otpRefs.current[0]?.focus(), 100);
    } catch (error: any) {
      console.error('OTP send error:', error);
      toast.error(error.message || 'Failed to send OTP. Please try again.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const otpValue = otp.join('');
    if (otpValue.length !== 6) {
      toast.error('Please enter the complete 6-digit OTP.');
      return;
    }
    setVerifyingOtp(true);
    try {
      await verifyOtp(email, otpValue);
      toast.success('Welcome to the Arena!');
    } catch (error: any) {
      console.error('OTP verify error:', error);
      const message = error.code === 'auth/invalid-otp' ? 'Invalid or expired OTP.'
        : error.code === 'auth/too-many-requests' ? 'Too many attempts. Please try again later.'
        : error.message || 'Failed to verify OTP. Please try again.';
      toast.error(message);
      setOtp(['', '', '', '', '', '']);
      otpRefs.current[0]?.focus();
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (otpTimer > 0) return;
    try {
      await signInWithOtp(email);
      toast.success('New OTP sent!');
      setOtp(['', '', '', '', '', '']);
      setOtpTimer(60);
      otpRefs.current[0]?.focus();
    } catch (error: any) {
      toast.error(error.message || 'Failed to resend OTP.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin" />
          <p className="text-white/40 font-bold uppercase tracking-widest text-[10px]">Initializing Arena...</p>
        </div>
      </div>
    );
  }

  if (user) {
    return <Navigate to={from} replace />;
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4 md:p-6 lg:p-8">
      <div className="w-full max-w-7xl bg-[#141414] rounded-[2.5rem] overflow-hidden shadow-2xl border border-white/5 flex flex-col lg:flex-row min-h-[800px]">
        {/* Left Side - Tournament Banner / Slider */}
        <div className="w-full lg:w-[55%] bg-gradient-to-br from-emerald-600 via-emerald-800 to-emerald-950 p-8 md:p-16 flex flex-col justify-between relative overflow-hidden">
          {/* Abstract Background Elements */}
          <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
            <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-emerald-400/20 rounded-full blur-[120px]" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-black/40 rounded-full blur-[100px]" />
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-10" />
          </div>

          <div className="relative z-10">
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-4 mb-12"
            >
              <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-2xl transform -rotate-6">
                {siteSettings.siteIcon ? (
                  <img src={siteSettings.siteIcon} alt="Logo" className="w-10 h-10 object-contain" />
                ) : (
                  <Trophy className="w-8 h-8 text-emerald-600" />
                )}
              </div>
              <span className="text-3xl font-black uppercase tracking-tighter text-white drop-shadow-md">
                {siteSettings.siteText}
              </span>
            </motion.div>

            <div className="relative h-[450px]">
              <AnimatePresence mode="wait">
                {currentSlide === 0 && (
                  <motion.div
                    key="slide1"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.5 }}
                    className="absolute inset-0 flex flex-col justify-center"
                  >
                    <div className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-500/10 border border-emerald-500/20 rounded-full mb-6 w-fit">
                      <Zap className="w-4 h-4 text-emerald-400 fill-emerald-400" />
                      <span className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.2em]">Monetize Your Gaming Skills</span>
                    </div>
                    <h1 className="text-5xl md:text-7xl font-black text-white leading-[0.9] mb-8 uppercase tracking-tighter">
                      Compete. <br />
                      <span className="text-emerald-300">Conquer.</span> <br />
                      Celebrate.
                    </h1>
                    <p className="text-emerald-50/70 text-xl leading-relaxed font-medium max-w-xl">
                      The premier destination for competitive gaming. Join tournaments, track your stats, and win real prizes.
                    </p>
                  </motion.div>
                )}

                {currentSlide === 1 && (
                  <motion.div
                    key="slide2"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.5 }}
                    className="absolute inset-0 flex flex-col justify-center"
                  >
                    <div className="relative h-80">
                      {/* Card 1: Live Tournament */}
                      <motion.div
                        animate={{ y: [0, -10, 0], rotate: [-4, -2, -4] }}
                        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                        className="absolute top-0 left-0 w-72 bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-6 shadow-2xl"
                      >
                        <div className="flex items-center justify-between mb-4">
                          <div className="px-3 py-1 bg-emerald-500 rounded-full text-[10px] font-black text-black uppercase tracking-widest">Live</div>
                          <div className="flex items-center gap-1 text-emerald-300">
                            <Star className="w-3 h-3 fill-current" />
                            <span className="text-[10px] font-bold uppercase">Featured</span>
                          </div>
                        </div>
                        <h3 className="text-xl font-black text-white uppercase tracking-tight mb-1">Clash Squad 4 vs 4</h3>
                        <p className="text-white/40 text-xs font-bold uppercase tracking-widest mb-4">Prize Pool: {currencySymbol}5,000</p>
                        <div className="flex -space-x-3">
                          {[1, 2, 3, 4, 5].map(i => (
                            <div key={i} className="w-10 h-10 rounded-xl border-2 border-emerald-800 bg-emerald-600 flex items-center justify-center text-xs font-black text-white shadow-lg">
                              {String.fromCharCode(64 + i)}
                            </div>
                          ))}
                          <div className="w-10 h-10 rounded-xl border-2 border-emerald-800 bg-emerald-900/50 flex items-center justify-center text-[10px] font-bold text-white/40 backdrop-blur-sm">
                            +12
                          </div>
                        </div>
                      </motion.div>

                      {/* Card 2: Stats Card */}
                      <motion.div
                        animate={{ y: [0, 10, 0], rotate: [4, 6, 4] }}
                        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
                        className="absolute bottom-0 left-[264px] w-64 bg-black/20 backdrop-blur-xl border border-white/10 rounded-[2rem] p-6 shadow-2xl"
                      >
                        <div className="flex items-center gap-4 mb-4">
                          <div className="w-12 h-12 bg-emerald-500/20 rounded-2xl flex items-center justify-center">
                            <Award className="w-7 h-7 text-emerald-400" />
                          </div>
                          <div>
                            <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">Prize Pool Distributed</div>
                            <div className="text-2xl font-black text-white">{currencySymbol}{stats.prizeDistributed.toLocaleString()}</div>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest text-white/40">
                            <span>Monthly Goal</span>
                            <span>85%</span>
                          </div>
                          <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: '85%' }}
                              transition={{ duration: 1.5, delay: 1 }}
                              className="h-full bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]" 
                            />
                          </div>
                        </div>
                      </motion.div>
                    </div>
                  </motion.div>
                )}

                {currentSlide === 2 && (
                  <motion.div
                    key="slide3"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.5 }}
                    className="absolute inset-0"
                  >
                    <h2 className="text-3xl font-black text-white uppercase tracking-tighter mb-8 relative z-10">Popular Games</h2>
                    <div className="relative w-full h-[calc(100%-5rem)]">
                      {displayGames.length > 0 ? (
                        displayGames.map((game, i) => {
                          const { pos, size } = game;

                          return (
                            <motion.div
                              key={game.id}
                              initial={{ opacity: 0, scale: 0.8, y: 20 }}
                              animate={{ 
                                opacity: 1, 
                                scale: 1,
                                y: 0,
                                translateY: [0, -20, 0],
                                rotate: [0, i % 2 === 0 ? 2 : -2, 0]
                              }}
                              transition={{ 
                                delay: i * 0.1,
                                translateY: {
                                  duration: 5 + (i % 4),
                                  repeat: Infinity,
                                  ease: "easeInOut"
                                },
                                rotate: {
                                  duration: 6 + (i % 3),
                                  repeat: Infinity,
                                  ease: "easeInOut"
                                }
                              }}
                              style={{
                                position: 'absolute',
                                ...pos,
                                zIndex: size === 'large' ? 20 : 10
                              }}
                              className={`
                                group cursor-pointer
                                ${size === 'large' ? 'w-40 h-52' : size === 'medium' ? 'w-32 h-40' : 'w-24 h-32'}
                                rounded-2xl overflow-hidden border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.5)]
                                bg-black/40 backdrop-blur-md transition-all duration-500 hover:scale-110 hover:z-50 hover:border-white/30
                              `}
                            >
                              <img 
                                src={game.image || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=400&auto=format&fit=crop'} 
                                alt={game.name}
                                className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-all duration-700 group-hover:scale-110"
                                referrerPolicy="no-referrer"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent opacity-80" />
                              <div className="absolute inset-0 flex flex-col justify-end p-3">
                                <span className={`
                                  font-black text-white uppercase tracking-tighter leading-none mb-1
                                  ${size === 'large' ? 'text-base' : size === 'medium' ? 'text-xs' : 'text-[10px]'}
                                `}>
                                  {game.name}
                                </span>
                                <div className="w-8 h-0.5 bg-orange-500 rounded-full transform origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-500" />
                              </div>
                              
                              {/* Glow effect on hover */}
                              <div className="absolute inset-0 bg-orange-500/0 group-hover:bg-orange-500/10 transition-colors duration-500" />
                            </motion.div>
                          );
                        })
                      ) : (
                        <div className="flex flex-col items-center justify-center h-full space-y-4">
                          <div className="w-12 h-12 border-4 border-orange-500/20 border-t-orange-500 rounded-full animate-spin" />
                          <p className="text-white/20 font-black uppercase tracking-widest text-xs">Discovering Games...</p>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Slider Indicators */}
            <div className="flex gap-2 mt-8">
              {[0, 1, 2].map(i => (
                <button
                  key={i}
                  onClick={() => setCurrentSlide(i)}
                  className={`h-1.5 rounded-full transition-all duration-300 ${currentSlide === i ? 'w-8 bg-emerald-400' : 'w-4 bg-white/20'}`}
                />
              ))}
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap gap-10 mt-16">
            <div className="flex flex-col group">
              <span className="text-4xl font-black text-white leading-none group-hover:text-emerald-400 transition-colors">{stats.users.toLocaleString()}+</span>
              <span className="text-[10px] font-bold text-emerald-200/40 uppercase tracking-[0.2em] mt-3 group-hover:text-emerald-200/60 transition-colors">Active Players</span>
            </div>
            <div className="w-px h-12 bg-white/10 hidden sm:block" />
            <div className="flex flex-col group">
              <span className="text-4xl font-black text-white leading-none group-hover:text-emerald-400 transition-colors">{stats.tournaments.toLocaleString()}+</span>
              <span className="text-[10px] font-bold text-emerald-200/40 uppercase tracking-[0.2em] mt-3 group-hover:text-emerald-200/60 transition-colors">Tournaments</span>
            </div>
            <div className="w-px h-12 bg-white/10 hidden sm:block" />
            <div className="flex flex-col group">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-black text-emerald-500">{currencySymbol}</span>
                <span className="text-4xl font-black text-white leading-none group-hover:text-emerald-400 transition-colors">
                  {stats.prizeDistributed >= 1000000 
                    ? `${(stats.prizeDistributed / 1000000).toFixed(1)}M+` 
                    : stats.prizeDistributed >= 1000 
                      ? `${(stats.prizeDistributed / 1000).toFixed(1)}K+` 
                      : `${stats.prizeDistributed}+`}
                </span>
              </div>
              <span className="text-[10px] font-bold text-emerald-200/40 uppercase tracking-[0.2em] mt-3 group-hover:text-emerald-200/60 transition-colors">Prize Pool Distributed</span>
            </div>
          </div>
        </div>

        {/* Right Side - Login Form */}
        <div className="w-full lg:w-[45%] p-8 md:p-12 lg:p-16 flex flex-col justify-center items-center bg-[#141414] relative">
          <div className="w-full max-w-md">
            <div className="text-center mb-10">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="w-20 h-20 bg-emerald-500/10 rounded-[2rem] flex items-center justify-center mx-auto mb-6 border border-emerald-500/20 shadow-inner"
              >
                {step === 'email' ? (
                  <Mail className="w-10 h-10 text-emerald-500" />
                ) : (
                  <KeyRound className="w-10 h-10 text-emerald-500" />
                )}
              </motion.div>
              <h2 className="text-4xl font-black text-white uppercase tracking-tighter mb-2">
                {step === 'email' ? 'Enter Arena' : 'Verify OTP'}
              </h2>
              <p className="text-white/40 font-medium text-base">
                {step === 'email' 
                  ? 'Enter your email to receive a one-time passcode.'
                  : `Enter the 6-digit code sent to ${email}`
                }
              </p>
            </div>

            <div className="space-y-5">
              <AnimatePresence mode="wait">
                {step === 'email' ? (
                  <motion.form
                    key="email-step"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    onSubmit={handleSendOtp}
                    className="space-y-5"
                  >
                    <div>
                      <input
                        type="email"
                        placeholder="Enter your email address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-5 py-4 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-white/30 font-medium text-sm focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all"
                        required
                        autoFocus
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={sendingOtp}
                      className="w-full flex items-center justify-center gap-3 py-4 bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/50 text-black font-black uppercase tracking-wider rounded-2xl transition-all active:scale-[0.98] text-sm shadow-lg shadow-emerald-500/10"
                    >
                      {sendingOtp ? (
                        <>
                          <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                          Sending OTP...
                        </>
                      ) : (
                        <>
                          <Mail className="w-4 h-4" />
                          Send OTP
                        </>
                      )}
                    </button>
                  </motion.form>
                ) : (
                  <motion.form
                    key="otp-step"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    onSubmit={handleVerifyOtp}
                    className="space-y-6"
                  >
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-3 block">
                        Enter 6-digit code
                      </label>
                      <div className="flex gap-3 justify-center" onPaste={handleOtpPaste}>
                        {otp.map((digit, index) => (
                          <input
                            key={index}
                            ref={(el) => { otpRefs.current[index] = el; }}
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            value={digit}
                            onChange={(e) => handleOtpChange(index, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(index, e)}
                            className="w-12 h-14 md:w-14 md:h-16 bg-white/5 border border-white/10 rounded-xl text-white text-center text-2xl font-black focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all"
                            autoFocus={index === 0}
                          />
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={verifyingOtp || otp.join('').length !== 6}
                      className="w-full flex items-center justify-center gap-3 py-4 bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/50 text-black font-black uppercase tracking-wider rounded-2xl transition-all active:scale-[0.98] text-sm shadow-lg shadow-emerald-500/10"
                    >
                      {verifyingOtp ? (
                        <>
                          <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                          Verifying...
                        </>
                      ) : (
                        <>
                          <KeyRound className="w-4 h-4" />
                          Verify & Sign In
                        </>
                      )}
                    </button>

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => { setStep('email'); setOtp(['', '', '', '', '', '']); }}
                        className="text-xs font-bold text-white/30 hover:text-white transition-colors uppercase tracking-widest"
                      >
                        Change Email
                      </button>
                      <button
                        type="button"
                        onClick={handleResendOtp}
                        disabled={otpTimer > 0}
                        className="text-xs font-bold text-emerald-500 hover:text-emerald-400 disabled:text-emerald-500/40 transition-colors uppercase tracking-widest"
                      >
                        {otpTimer > 0 ? `Resend in ${otpTimer}s` : 'Resend OTP'}
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              <div className="relative py-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/5"></div>
                </div>
                <div className="relative flex justify-center text-[8px] uppercase font-black tracking-[0.3em]">
                  <span className="bg-[#141414] px-6 text-white/20">Secure Arena Access</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-white/[0.03] rounded-2xl border border-white/5 flex items-center gap-4 group hover:bg-white/[0.06] hover:border-emerald-500/20 transition-all duration-500">
                  <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                    <ShieldCheck className="w-5 h-5 text-emerald-500" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-white/30 uppercase tracking-widest leading-none mb-1">Secure</span>
                    <span className="text-xs font-bold text-white uppercase tracking-tight">Verified</span>
                  </div>
                </div>
                <div className="p-4 bg-white/[0.03] rounded-2xl border border-white/5 flex items-center gap-4 group hover:bg-white/[0.06] hover:border-blue-500/20 transition-all duration-500">
                  <div className="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Globe className="w-5 h-5 text-blue-500" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-white/30 uppercase tracking-widest leading-none mb-1">Network</span>
                    <span className="text-xs font-bold text-white uppercase tracking-tight">Global</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-12 text-center">
              <div className="text-white/20 text-[10px] font-bold leading-relaxed uppercase tracking-widest">
                By entering the arena, you agree to our <br />
                <div className="mt-2 flex justify-center gap-4">
                  <Link to="/p/terms-of-service" className="text-emerald-500 hover:text-emerald-400 transition-colors">Terms</Link>
                  <span className="text-white/10">•</span>
                  <Link to="/p/privacy-policy" className="text-emerald-500 hover:text-emerald-400 transition-colors">Privacy</Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
