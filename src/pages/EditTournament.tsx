import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { doc, getDoc, updateDoc, collection, getDocs, query, orderBy } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../AuthContext';
import { Trophy, Gamepad2, Calendar, Users, DollarSign, Info, Plus, Building2, ArrowLeft, Clock, Repeat, AlertCircle, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import { Game, Organization, Tournament } from '../types';
import { useCurrency } from '../utils/currency';

import { notifyFollowersOfNewTournament } from '../services/notificationService';

const EditTournament: React.FC = () => {
  const { user, isSuperAdmin } = useAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [games, setGames] = useState<Game[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const { currencySymbol } = useCurrency();
  const [activeTab, setActiveTab] = useState('info');
  const [originalIsPublished, setOriginalIsPublished] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    gameTitle: '',
    orgId: '',
    type: 'Knockout',
    mode: 'Solo',
    description: '',
    logo: '',
    banner: '',
    prizeType: 'Winner Takes All' as 'Winner Takes All' | 'Top-N Preset' | 'Custom' | 'Performance Based',
    prizePreset: 'Top 2' as 'Top 2' | 'Top 3' | 'Top 5',
    customPrizes: [] as { label: string, amount: number }[],
    customLabels: [] as { label: string, amount: number }[],
    perKillAmount: 0,
    announcement: '',
    helpline: '',
    entryFee: 0,
    prizePool: 0,
    maxParticipants: 16,
    startDate: '',
    endDate: '',
    registrationStartDate: '',
    registrationDeadline: '',
    isRecurring: false,
    frequency: 'none',
    recurringDays: [] as string[],
    isPublished: false,
  });

  const tabs = [
    { id: 'info', label: 'Tournament Info', icon: Info },
    { id: 'appearance', label: 'Appearance', icon: Building2 },
    { id: 'prizes', label: 'Prizes', icon: DollarSign },
    { id: 'announcement', label: 'Announcement', icon: AlertCircle },
    { id: 'schedule', label: 'Schedule', icon: Calendar },
  ];

  useEffect(() => {
    const fetchData = async () => {
      if (!id) return;
      try {
        const [gamesSnap, orgsSnap, tournamentSnap] = await Promise.all([
          getDocs(query(collection(db, 'games'), orderBy('name', 'asc'))),
          getDocs(query(collection(db, 'organizations'), orderBy('name', 'asc'))),
          getDoc(doc(db, 'tournaments', id))
        ]);

        setGames(gamesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Game)).filter(g => g.isActive !== false));
        setOrganizations(orgsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Organization)));

        if (tournamentSnap.exists()) {
          const data = tournamentSnap.data() as Tournament;
          setOriginalIsPublished(data.isPublished || false);
          setFormData({
            name: data.name || '',
            gameTitle: data.gameTitle || '',
            orgId: data.orgId || '',
            type: data.type || 'Knockout',
            mode: data.mode || 'Solo',
            description: data.description || '',
            logo: data.logo || '',
            banner: data.banner || '',
            prizeType: data.prizeType || 'Winner Takes All',
            prizePreset: data.prizePreset || 'Top 2',
            customPrizes: data.customPrizes || [],
            customLabels: data.customLabels || [],
            perKillAmount: data.perKillAmount || 0,
            announcement: data.announcement || '',
            helpline: data.helpline || '',
            entryFee: data.entryFee || 0,
            prizePool: data.prizePool || 0,
            maxParticipants: data.maxParticipants || 16,
            startDate: data.startDate || '',
            endDate: data.endDate || '',
            registrationStartDate: data.registrationStartDate || '',
            registrationDeadline: data.registrationDeadline || '',
            isRecurring: data.isRecurring || false,
            frequency: data.frequency || 'none',
            recurringDays: data.recurringDays || [],
            isPublished: data.isPublished || false,
          });
        } else {
          toast.error("Tournament not found");
          navigate('/admin');
        }
      } catch (error) {
        console.error("Error fetching data:", error);
        toast.error("Failed to load tournament data");
      } finally {
        setFetching(false);
      }
    };
    fetchData();
  }, [id, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isSuperAdmin) {
      toast.error("Unauthorized access");
      return;
    }

    if (!id) return;

    if (!formData.name) {
      toast.error("Tournament name is required");
      setActiveTab('info');
      return;
    }

    setLoading(true);
    try {
      const sanitizedData: any = { ...formData };
      for (const field of ['startDate', 'endDate', 'registrationStartDate', 'registrationDeadline']) {
        if (!sanitizedData[field]) sanitizedData[field] = null;
      }
      await updateDoc(doc(db, 'tournaments', id), {
        ...sanitizedData,
        updatedAt: new Date().toISOString(),
      });

      // Notify followers if it was just published
      if (formData.isPublished && !originalIsPublished) {
        const org = organizations.find(o => o.id === formData.orgId);
        if (org) {
          await notifyFollowersOfNewTournament(org.id, org.name, id, formData.name);
        }
      }

      toast.success("Tournament updated successfully!");
      navigate(`/tournament/${id}`);
    } catch (error) {
      console.error("Update tournament error:", error);
      toast.error("Failed to update tournament");
    } finally {
      setLoading(false);
    }
  };

  const addCustomPrize = () => {
    const nextRank = formData.customPrizes.length + 1;
    setFormData({
      ...formData,
      customPrizes: [...formData.customPrizes, { label: `${nextRank}${getOrdinal(nextRank)}`, amount: 0 }]
    });
  };

  const getOrdinal = (n: number) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
  };

  const addCustomLabel = () => {
    setFormData({
      ...formData,
      customLabels: [...formData.customLabels, { label: '', amount: 0 }]
    });
  };

  if (fetching) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-12 pb-20">
      <div className="flex items-center gap-6">
        <button
          onClick={() => navigate(-1)}
          className="p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition-all group"
        >
          <ArrowLeft className="w-6 h-6 group-hover:-translate-x-1 transition-transform text-white" />
        </button>
        <div className="space-y-1">
          <h1 className="text-5xl font-black tracking-tighter uppercase leading-none text-white">Edit Tournament</h1>
          <p className="text-white/40 font-medium">Update tournament details and settings.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Sidebar */}
        <div className="lg:col-span-1 space-y-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`w-full flex items-center gap-4 px-6 py-4 rounded-2xl transition-all font-bold uppercase tracking-tight text-sm ${
                activeTab === tab.id 
                  ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20' 
                  : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white'
              }`}
            >
              <tab.icon className="w-5 h-5" />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="lg:col-span-3 space-y-8">
          <AnimatePresence mode="wait">
            {activeTab === 'info' && (
              <motion.section
                key="info"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-8"
              >
                <div className="flex items-center gap-4 text-emerald-500">
                  <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center">
                    <Info className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-bold uppercase tracking-tight">Basic Information</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Tournament Name</label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. Summer Championship 2026"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Game Title</label>
                    <select
                      value={formData.gameTitle}
                      onChange={(e) => setFormData({ ...formData, gameTitle: e.target.value })}
                      className="w-full bg-neutral-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all appearance-none text-white"
                    >
                      <option value="">Select a game</option>
                      {games.map(game => (
                        <option key={game.id} value={game.name}>{game.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Organizer</label>
                    <select
                      value={formData.orgId}
                      onChange={(e) => setFormData({ ...formData, orgId: e.target.value })}
                      className="w-full bg-neutral-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all appearance-none text-white"
                    >
                      <option value="">Select an organizer</option>
                      {organizations.map(org => (
                        <option key={org.id} value={org.id}>{org.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Tournament Type</label>
                    <select
                      value={formData.type}
                      onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                      className="w-full bg-neutral-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all appearance-none text-white"
                    >
                      <option value="Knockout">Knockout</option>
                      <option value="Round Robin">Round Robin</option>
                      <option value="Swiss">Swiss</option>
                      <option value="Battle Royale">Battle Royale</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Mode</label>
                    <select
                      value={formData.mode}
                      onChange={(e) => setFormData({ ...formData, mode: e.target.value as any })}
                      className="w-full bg-neutral-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all appearance-none text-white"
                    >
                      <option value="Solo">Solo</option>
                      <option value="Duo">Duo</option>
                      <option value="Squad">Squad</option>
                      <option value="Team">Team</option>
                    </select>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Description</label>
                    <textarea
                      rows={4}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Describe your tournament rules, format, etc."
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white resize-none"
                    />
                  </div>
                </div>
              </motion.section>
            )}

            {activeTab === 'appearance' && (
              <motion.section
                key="appearance"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-8"
              >
                <div className="flex items-center gap-4 text-emerald-500">
                  <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-bold uppercase tracking-tight">Appearance</h2>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Tournament Logo URL</label>
                    <input
                      type="text"
                      value={formData.logo}
                      onChange={(e) => setFormData({ ...formData, logo: e.target.value })}
                      placeholder="https://example.com/logo.png"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Tournament Banner URL</label>
                    <input
                      type="text"
                      value={formData.banner}
                      onChange={(e) => setFormData({ ...formData, banner: e.target.value })}
                      placeholder="https://example.com/banner.png"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
                    <div className="space-y-2">
                      <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Logo Preview</p>
                      <div className="w-32 h-32 rounded-2xl bg-white/5 border border-white/10 overflow-hidden flex items-center justify-center">
                        {formData.logo ? (
                          <img src={formData.logo} alt="Logo" className="w-full h-full object-cover" />
                        ) : (
                          <Trophy className="w-8 h-8 text-white/10" />
                        )}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Banner Preview</p>
                      <div className="w-full h-32 rounded-2xl bg-white/5 border border-white/10 overflow-hidden flex items-center justify-center">
                        {formData.banner ? (
                          <img src={formData.banner} alt="Banner" className="w-full h-full object-cover" />
                        ) : (
                          <Gamepad2 className="w-8 h-8 text-white/10" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.section>
            )}

            {activeTab === 'prizes' && (
              <motion.section
                key="prizes"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-8"
              >
                <div className="flex items-center gap-4 text-emerald-500">
                  <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center">
                    <DollarSign className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-bold uppercase tracking-tight">Prize Distribution</h2>
                </div>

                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Total Prize Pool ({currencySymbol})</label>
                      <input
                        type="number"
                        value={formData.prizePool}
                        onChange={(e) => setFormData({ ...formData, prizePool: Number(e.target.value) })}
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Entry Fee ({currencySymbol})</label>
                      <input
                        type="number"
                        value={formData.entryFee}
                        onChange={(e) => setFormData({ ...formData, entryFee: Number(e.target.value) })}
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-4">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Prize Model</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {[
                        'Winner Takes All',
                        'Top-N Preset',
                        'Custom',
                        'Performance Based'
                      ].map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setFormData({ ...formData, prizeType: type as any })}
                          className={`p-4 rounded-2xl border transition-all text-left space-y-1 ${
                            formData.prizeType === type 
                              ? 'bg-emerald-500/10 border-emerald-500 text-emerald-500' 
                              : 'bg-white/5 border-white/10 text-white/40 hover:border-white/20'
                          }`}
                        >
                          <p className="font-bold uppercase tracking-tight text-sm">{type}</p>
                          <p className="text-[10px] opacity-60">
                            {type === 'Winner Takes All' && 'Winner gets 100% of the prize pool'}
                            {type === 'Top-N Preset' && 'Percentage based split for top players'}
                            {type === 'Custom' && 'Set specific amounts for each rank'}
                            {type === 'Performance Based' && 'Reward per kill + custom labels'}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {formData.prizeType === 'Top-N Preset' && (
                    <div className="p-6 bg-white/5 rounded-2xl border border-white/10 space-y-4">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Select Preset</label>
                      <div className="flex flex-wrap gap-3">
                        {[
                          { id: 'Top 2', label: 'Top 2 (70/30)' },
                          { id: 'Top 3', label: 'Top 3 (50/30/20)' },
                          { id: 'Top 5', label: 'Top 5 (40/25/15/10/10)' }
                        ].map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setFormData({ ...formData, prizePreset: preset.id as any })}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                              formData.prizePreset === preset.id 
                                ? 'bg-emerald-500 text-black' 
                                : 'bg-white/10 text-white/60 hover:bg-white/20'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {formData.prizeType === 'Custom' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Rank Prizes</label>
                        <button 
                          type="button"
                          onClick={addCustomPrize}
                          className="text-emerald-500 hover:text-emerald-400 text-xs font-bold flex items-center gap-1"
                        >
                          <Plus className="w-4 h-4" /> Add Rank
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {formData.customPrizes.map((prize, index) => (
                          <div key={index} className="flex items-center gap-3">
                            <div className="w-12 h-12 bg-white/5 border border-white/10 rounded-xl flex items-center justify-center text-xs font-black text-white/40">
                              {prize.label}
                            </div>
                            <div className="flex-1 relative">
                              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 text-sm">{currencySymbol}</span>
                              <input
                                type="number"
                                value={prize.amount}
                                onChange={(e) => {
                                  const newPrizes = [...formData.customPrizes];
                                  newPrizes[index].amount = Number(e.target.value);
                                  setFormData({ ...formData, customPrizes: newPrizes });
                                }}
                                className="w-full bg-white/5 border border-white/10 rounded-xl pl-8 pr-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {formData.prizeType === 'Performance Based' && (
                    <div className="space-y-4">
                      <div className="p-6 bg-white/5 rounded-2xl border border-white/10 space-y-4">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Reward Per Kill ({currencySymbol})</label>
                        <input
                          type="number"
                          value={formData.perKillAmount}
                          onChange={(e) => setFormData({ ...formData, perKillAmount: Number(e.target.value) })}
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                        />
                      </div>
                    </div>
                  )}

                  <div className="pt-6 border-t border-white/5 space-y-4">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Custom Labels (MVP, Best Sniper, etc.)</label>
                      <button 
                        type="button"
                        onClick={addCustomLabel}
                        className="text-emerald-500 hover:text-emerald-400 text-xs font-bold flex items-center gap-1"
                      >
                        <Plus className="w-4 h-4" /> Add Label
                      </button>
                    </div>
                    <div className="space-y-3">
                      {formData.customLabels.map((label, index) => (
                        <div key={index} className="flex items-center gap-4">
                          <input
                            type="text"
                            placeholder="Label (e.g. MVP)"
                            value={label.label}
                            onChange={(e) => {
                              const newLabels = [...formData.customLabels];
                              newLabels[index].label = e.target.value;
                              setFormData({ ...formData, customLabels: newLabels });
                            }}
                            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                          />
                          <div className="w-32 relative">
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 text-sm">{currencySymbol}</span>
                            <input
                              type="number"
                              value={label.amount}
                              onChange={(e) => {
                                const newLabels = [...formData.customLabels];
                                newLabels[index].amount = Number(e.target.value);
                                setFormData({ ...formData, customLabels: newLabels });
                              }}
                              className="w-full bg-white/5 border border-white/10 rounded-xl pl-8 pr-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                            />
                          </div>
                          <button 
                            type="button"
                            onClick={() => {
                              const newLabels = formData.customLabels.filter((_, i) => i !== index);
                              setFormData({ ...formData, customLabels: newLabels });
                            }}
                            className="p-3 text-white/20 hover:text-red-500 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.section>
            )}

            {activeTab === 'announcement' && (
              <motion.section
                key="announcement"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-8"
              >
                <div className="flex items-center gap-4 text-emerald-500">
                  <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-bold uppercase tracking-tight">Announcement</h2>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Announcement Message</label>
                    <textarea
                      rows={6}
                      value={formData.announcement}
                      onChange={(e) => setFormData({ ...formData, announcement: e.target.value })}
                      placeholder="Important updates or messages for participants..."
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white resize-none"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Helpline Number</label>
                    <input
                      type="text"
                      value={formData.helpline}
                      onChange={(e) => setFormData({ ...formData, helpline: e.target.value })}
                      placeholder="e.g. +91 98765 43210"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                </div>
              </motion.section>
            )}

            {activeTab === 'schedule' && (
              <motion.section
                key="schedule"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-8"
              >
                <div className="flex items-center gap-4 text-emerald-500">
                  <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-bold uppercase tracking-tight">Schedule</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Registration Start Date</label>
                    <input
                      type="datetime-local"
                      value={formData.registrationStartDate}
                      onChange={(e) => setFormData({ ...formData, registrationStartDate: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Registration End Date</label>
                    <input
                      type="datetime-local"
                      value={formData.registrationDeadline}
                      onChange={(e) => setFormData({ ...formData, registrationDeadline: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Match Start Time</label>
                    <input
                      type="datetime-local"
                      value={formData.startDate}
                      onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Tournament End Date</label>
                    <input
                      type="datetime-local"
                      value={formData.endDate}
                      onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Max Participants</label>
                    <input
                      type="number"
                      value={formData.maxParticipants}
                      onChange={(e) => setFormData({ ...formData, maxParticipants: Number(e.target.value) })}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all text-white"
                    />
                  </div>
                </div>

                <div className="pt-6 border-t border-white/5 space-y-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-emerald-500/10 rounded-lg flex items-center justify-center text-emerald-500">
                        <Repeat className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold uppercase tracking-tight text-white">Recurring Tournament</p>
                        <p className="text-[10px] text-white/40 font-medium uppercase">Automatically schedule future events</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, isRecurring: !formData.isRecurring })}
                      className={`w-12 h-6 rounded-full transition-all relative ${formData.isRecurring ? 'bg-emerald-500' : 'bg-white/10'}`}
                    >
                      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${formData.isRecurring ? 'left-7' : 'left-1'}`} />
                    </button>
                  </div>

                  {formData.isRecurring && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 bg-white/5 rounded-2xl border border-white/10">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Frequency</label>
                        <select
                          value={formData.frequency}
                          onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
                          className="w-full bg-neutral-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-all appearance-none text-white"
                        >
                          <option value="none">Select frequency</option>
                          <option value="1h">Every 1 Hour</option>
                          <option value="3h">Every 3 Hours</option>
                          <option value="6h">Every 6 Hours</option>
                          <option value="daily">Daily</option>
                          <option value="2days">Every 2 Days</option>
                          <option value="weekly">Weekly (Specific Days)</option>
                        </select>
                      </div>

                      {formData.frequency === 'weekly' && (
                        <div className="space-y-2">
                          <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Repeat On</label>
                          <div className="flex flex-wrap gap-2">
                            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                              <button
                                key={day}
                                type="button"
                                onClick={() => {
                                  const days = formData.recurringDays.includes(day)
                                    ? formData.recurringDays.filter(d => d !== day)
                                    : [...formData.recurringDays, day];
                                  setFormData({ ...formData, recurringDays: days });
                                }}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all ${
                                  formData.recurringDays.includes(day)
                                    ? 'bg-emerald-500 text-black'
                                    : 'bg-white/5 text-white/40 hover:bg-white/10'
                                }`}
                              >
                                {day}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          <div className="flex justify-end gap-4 pt-8 border-t border-white/5">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="px-8 py-4 bg-white/5 text-white font-black rounded-xl border border-white/10 hover:bg-white/10 transition-all uppercase tracking-tight text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="px-12 py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-xl transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50 uppercase tracking-tight text-sm"
            >
              {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EditTournament;
