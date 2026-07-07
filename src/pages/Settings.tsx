import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { User, Mail, Globe, Shield, Bell, Moon, Sun, Save, Camera, Pencil, Lock, X, Check } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { db } from '../firebase';
import { doc, updateDoc, getDocs, collection, query, where } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'motion/react';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import confetti from 'canvas-confetti';

const USERNAME_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

const RESERVED_USERNAMES = new Set([
  'admin', 'superadmin', 'administrator', 'moderator', 'mod', 'system', 'root',
  'support', 'help', 'info', 'official', 'staff', 'owner', 'ceo', 'founder',
  'null', 'undefined', 'nan', 'true', 'false', 'api', 'user', 'users',
  'team', 'teams', 'tournament', 'tournaments', 'game', 'games',
  'login', 'signup', 'signin', 'register', 'settings', 'profile', 'wallet',
  'notification', 'notifications', 'message', 'messages', 'dashboard',
  'health', 'payment', 'payments', 'announcement', 'announcements',
  'content', 'dispute', 'disputes', 'analytics', 'logs', 'roles',
  'security', 'www', 'http', 'https', 'mail', 'smtp', 'pop3', 'imap',
  'server', 'client', 'database', 'auth', 'storage', 'email', 'password',
  'terms', 'privacy', 'about', 'contact', 'faq', 'help', 'status',
]);

type SettingsTab = 'profile' | 'account' | 'preferences' | 'security';

const Settings: React.FC = () => {
  const { user, profile, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const { tab: urlTab } = useParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<SettingsTab>((urlTab as SettingsTab) || 'profile');
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [showUsernameLimitModal, setShowUsernameLimitModal] = useState(false);
  const [usernameEditing, setUsernameEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState('');
  const [formData, setFormData] = useState({
    username: '',
    fullName: '',
    email: '',
    phone: '',
    dob: '',
    gender: '',
    country: '',
    bio: '',
    avatar: '',
    timezone: 'IST',
    currency: 'INR',
  });

  useEffect(() => {
    if (!urlTab) {
      navigate('/settings/profile', { replace: true });
    }
  }, []);

  useEffect(() => {
    if (urlTab && urlTab !== activeTab) {
      setActiveTab(urlTab as SettingsTab);
    }
  }, [urlTab]);

  useEffect(() => {
    if (profile) {
      setFormData({
        username: (profile.username || '').toLowerCase(),
        fullName: profile.fullName || '',
        email: profile.email || '',
        phone: profile.phone || '',
        dob: profile.dob || '',
        gender: profile.gender || '',
        country: profile.country || '',
        bio: profile.bio || '',
        avatar: profile.avatar || '',
        timezone: profile.preferences?.timezone || 'IST',
        currency: profile.preferences?.currency || 'INR',
      });
    }
  }, [profile]);

  const profileFields = ['fullName', 'username', 'phone', 'dob', 'gender', 'country', 'bio', 'avatar'] as const;
  const profileWeights: Record<string, number> = { fullName: 10, username: 20, phone: 20, dob: 10, gender: 10, country: 10, bio: 10, avatar: 10 };
  const [showCelebration, setShowCelebration] = useState(false);
  const profileScore = useMemo(() => profileFields.reduce((sum, k) => sum + (formData[k] ? profileWeights[k] : 0), 0), [formData]);
  const savedScore = useMemo(() => profileFields.reduce((sum, k) => sum + (profile?.[k as keyof typeof profile] ? profileWeights[k] : 0), 0), [profile]);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    const loadingToast = toast.loading('Saving settings...');

    try {
      const usernameChanged = formData.username !== profile?.username;

      if (usernameChanged) {
        const username = formData.username.trim();

        if (!username) {
          toast.error('Username cannot be empty', { id: loadingToast });
          setSaving(false);
          return;
        }

        if (username.length < 3) {
          toast.error('Username must be at least 3 characters', { id: loadingToast });
          setSaving(false);
          return;
        }

        if (username.length > 30) {
          toast.error('Username must be 30 characters or fewer', { id: loadingToast });
          setSaving(false);
          return;
        }

        if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
          toast.error('Username can only contain letters, numbers, dots, underscores, and hyphens', { id: loadingToast });
          setSaving(false);
          return;
        }

        if (/^\d+$/.test(username)) {
          toast.error('Username cannot consist of only numbers', { id: loadingToast });
          setSaving(false);
          return;
        }

        if (/^[._-]|[._-]$/.test(username)) {
          toast.error('Username cannot start or end with a dot, underscore, or hyphen', { id: loadingToast });
          setSaving(false);
          return;
        }

        if (/[._-]{2,}/.test(username)) {
          toast.error('Username cannot contain consecutive dots, underscores, or hyphens', { id: loadingToast });
          setSaving(false);
          return;
        }

        const lower = username.toLowerCase();
        if (RESERVED_USERNAMES.has(lower)) {
          toast.error('This username is reserved and cannot be used', { id: loadingToast });
          setSaving(false);
          return;
        }

        if (!isSuperAdmin && profile?.usernameUpdatedAt) {
          const lastChange = new Date(profile.usernameUpdatedAt).getTime();
          const elapsed = Date.now() - lastChange;
          if (elapsed < USERNAME_COOLDOWN_MS) {
            const daysLeft = Math.ceil((USERNAME_COOLDOWN_MS - elapsed) / (24 * 60 * 60 * 1000));
            toast.error(`You can change your username again in ${daysLeft} days`, { id: loadingToast });
            setSaving(false);
            return;
          }
        }

        const escaped = lower.replace(/%/g, '\\%').replace(/_/g, '\\_');
        const { docs } = await getDocs(
          query(collection(db, 'users'), where('username', 'ilike', escaped))
        );
        const isTaken = docs.some(d => d.id !== user.uid);
        if (isTaken) {
          toast.error('Username is already taken by another user', { id: loadingToast });
          setSaving(false);
          return;
        }
      }

      const updateData: any = {
        username: formData.username.trim(),
        fullName: formData.fullName,
        phone: formData.phone,
        dob: formData.dob,
        gender: formData.gender,
        country: formData.country,
        bio: formData.bio,
        avatar: formData.avatar,
        preferences: {
          timezone: formData.timezone,
          currency: formData.currency,
        },
      };

      if (usernameChanged) {
        updateData.usernameUpdatedAt = new Date().toISOString();
      }

      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, updateData);
      toast.success('Settings saved successfully!', { id: loadingToast });
      if (profileScore === 100 && savedScore < 100) {
        setShowCelebration(true);
        setTimeout(() => confetti({ particleCount: 200, spread: 100, origin: { y: 0.5 } }), 100);
        setTimeout(() => confetti({ particleCount: 150, spread: 80, origin: { y: 0.4 } }), 300);
      }
    } catch (error) {
      console.error('Error saving settings:', error);
      try {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      } catch (err: any) {
        toast.error('Failed to save settings: ' + (error instanceof Error ? error.message : 'Unknown error'), { id: loadingToast });
      }
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: SettingsTab; name: string; icon: React.ElementType }[] = [
    { id: 'profile', name: 'Profile', icon: User },
    { id: 'account', name: 'Account', icon: Mail },
    { id: 'preferences', name: 'Preferences', icon: Moon },
    { id: 'security', name: 'Security', icon: Shield },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black uppercase tracking-tighter">Settings</h1>
          <p className="text-white/40 text-sm font-medium uppercase tracking-widest">Manage your account and preferences</p>
        </div>
        <button 
          onClick={handleSave}
          disabled={saving}
          className="flex items-center justify-center gap-2 px-6 py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black uppercase tracking-widest rounded-2xl transition-all active:scale-95"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      <div className="flex flex-col md:flex-row gap-8">
        <div className="w-full md:w-64 space-y-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => navigate('/settings/' + tab.id)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold uppercase tracking-tight transition-all ${
                activeTab === tab.id 
                  ? 'bg-white/10 text-white border border-white/10' 
                  : 'text-white/40 hover:text-white hover:bg-white/5'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.name}
            </button>
          ))}
        </div>
        <div className="flex-1 bg-white/5 border border-white/10 rounded-3xl">
          {(profileScore < 100 || savedScore < 100) && (
                      <div className="space-y-3 border-b border-white/10 pb-8 p-8 bg-white/5 rounded-tl-3xl rounded-tr-3xl">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold uppercase tracking-tight">Profile Completeness</h3>
                          <span className="text-lg font-black text-emerald-400">{profileScore}%</span>
                        </div>
                        <div className="w-full h-2.5 bg-white/5 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full transition-all duration-500" style={{ width: `${profileScore}%` }} />
                        </div>
                      </div>
                    )}
          <AnimatePresence mode="wait">
            {activeTab === 'profile' && (
              <motion.div
                key="profile"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-6 p-8"
              >
                
                <div className="flex items-center gap-6 pb-6 border-b border-white/5">
                  <div className="relative group">
                    <div className="w-24 h-24 rounded-3xl bg-emerald-500/10 flex items-center justify-center overflow-hidden border border-emerald-500/20">
                      {profile?.avatar ? (
                        <img src={profile.avatar} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-8 h-8 text-emerald-500" />
                      )}
                    </div>
                    <button
                      onClick={() => setAvatarModalOpen(true)}
                      className="absolute -bottom-2 -right-2 p-2 bg-emerald-500 text-black rounded-xl shadow-xl opacity-0 group-hover:opacity-100 transition-all hover:scale-110"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                  <div>
                    <h3 className="text-lg font-bold uppercase tracking-tight">Profile Picture</h3>
                    <p className="text-white/40 text-xs font-medium uppercase tracking-widest mt-1">PNG or JPG, max 1MB</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Full Name</label>
                    <input 
                      type="text"
                      value={formData.fullName}
                      onChange={(e) => setFormData(prev => ({ ...prev, fullName: e.target.value }))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all"
                      placeholder="Enter full name"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Username</label>
                    <div className="relative">
                      <input 
                        type="text"
                        value={formData.username.toLowerCase()}
                        onChange={(e) => {
                          const lower = e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '');
                          setFormData(prev => ({ ...prev, username: lower }));
                        }}
                        disabled={!usernameEditing}
                        className={`w-full bg-white/5 border border-white/10 rounded-2xl pl-4 pr-12 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all ${
                          !usernameEditing ? 'text-white/40 cursor-not-allowed' : ''
                        }`}
                        placeholder="Enter username"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (isSuperAdmin) {
                            setUsernameEditing(true);
                            return;
                          }
                          if (profile?.usernameUpdatedAt) {
                            const lastChange = new Date(profile.usernameUpdatedAt).getTime();
                            const elapsed = Date.now() - lastChange;
                            if (elapsed < USERNAME_COOLDOWN_MS) {
                              setShowUsernameLimitModal(true);
                              return;
                            }
                          }
                          setUsernameEditing(true);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                      >
                        {usernameEditing ? (
                          <Lock className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Pencil className="w-4 h-4 text-white/40 hover:text-white" />
                        )}
                      </button>
                    </div>
                    {usernameEditing && !isSuperAdmin && (
                      <p className="text-[9px] text-amber-400/60 ml-1">
                        Username changes are subject to a 30-day cooldown
                      </p>
                    )}
                    {isSuperAdmin && (
                      <p className="text-[9px] text-amber-400/60 ml-1">SuperAdmin — no change restrictions</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Email Address</label>
                    <input 
                      type="email"
                      value={formData.email}
                      disabled
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold text-white/40 cursor-not-allowed"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Phone Number</label>
                    <input 
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all"
                      placeholder="Enter phone number"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Date of Birth</label>
                    <input 
                      type="date"
                      value={formData.dob}
                      onChange={(e) => setFormData(prev => ({ ...prev, dob: e.target.value }))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Gender</label>
                    <select 
                      value={formData.gender}
                      onChange={(e) => setFormData(prev => ({ ...prev, gender: e.target.value }))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all appearance-none"
                    >
                      <option value="">Select Gender</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                      <option value="prefer-not-to-say">Prefer not to say</option>
                    </select>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Country</label>
                    <div className="relative">
                      <Globe className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                      <input 
                        type="text"
                        value={formData.country}
                        onChange={(e) => setFormData(prev => ({ ...prev, country: e.target.value }))}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl pl-12 pr-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all"
                        placeholder="e.g. India"
                      />
                    </div>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Bio</label>
                    <textarea 
                      value={formData.bio}
                      onChange={(e) => setFormData(prev => ({ ...prev, bio: e.target.value }))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all min-h-[100px] resize-none"
                      placeholder="Tell us about yourself"
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'account' && (
              <motion.div
                key="account"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8 p-8"
              >
                <div className="space-y-6">
                  <div className="p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl">
                    <p className="text-xs font-bold text-emerald-500/80 uppercase tracking-tight leading-relaxed">
                      Account email is managed through your Google login. To change your email, please use a different Google account.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Email Address</label>
                    <input 
                      type="email"
                      value={user?.email || ''}
                      disabled
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold text-white/40 cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="pt-8 border-t border-white/5">
                  <div className="bg-red-500/5 border border-red-500/10 rounded-3xl p-6 space-y-4">
                    <div className="flex items-center gap-3 text-red-500">
                      <Shield className="w-5 h-5" />
                      <h3 className="text-lg font-black uppercase tracking-tighter">Danger Zone</h3>
                    </div>
                    <p className="text-white/40 text-sm font-medium leading-relaxed">
                      Once you deactivate your account, there is no going back. Please be certain.
                    </p>
                    <button 
                      onClick={() => setShowDeactivateModal(true)}
                      className="px-6 py-3 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white font-black uppercase tracking-widest rounded-2xl transition-all active:scale-95 text-xs"
                    >
                      Deactivate Account
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
            {activeTab === 'preferences' && (
              <motion.div
                key="preferences"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8 p-8"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Timezone</label>
                    <select 
                      value={formData.timezone}
                      onChange={(e) => setFormData(prev => ({ ...prev, timezone: e.target.value }))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all appearance-none"
                    >
                      <option value="UTC">UTC (Universal Time)</option>
                      <option value="IST">IST (India Standard Time)</option>
                      <option value="EST">EST (Eastern Standard Time)</option>
                      <option value="PST">PST (Pacific Standard Time)</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/20 uppercase tracking-widest ml-1">Currency</label>
                    <select 
                      value={formData.currency}
                      onChange={(e) => setFormData(prev => ({ ...prev, currency: e.target.value }))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all appearance-none"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="INR">INR (₹)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                </div>

                <div className="pt-6 border-t border-white/5 space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-tight">Notifications</h3>
                  <div className="space-y-3">
                    {[
                      { id: 'email-notif', label: 'Email Notifications', desc: 'Receive updates about your matches via email' },
                      { id: 'push-notif', label: 'Push Notifications', desc: 'Get real-time alerts on your device' },
                      { id: 'marketing-notif', label: 'Marketing Emails', desc: 'Stay updated with new features and offers' }
                    ].map((item) => (
                      <div key={item.id} className="flex items-center justify-between p-4 bg-white/5 border border-white/10 rounded-2xl">
                        <div>
                          <p className="text-sm font-bold">{item.label}</p>
                          <p className="text-[10px] text-white/40 font-medium uppercase tracking-widest mt-0.5">{item.desc}</p>
                        </div>
                        <div className="w-10 h-5 bg-emerald-500/20 rounded-full relative cursor-pointer">
                          <div className="absolute right-1 top-1 w-3 h-3 bg-emerald-500 rounded-full" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'security' && (
              <motion.div
                key="security"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8 p-8"
              >
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-6 bg-white/5 border border-white/10 rounded-3xl">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20">
                        <Shield className="w-6 h-6 text-emerald-500" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold uppercase tracking-tight">Two-Factor Authentication</h3>
                        <p className="text-[10px] text-white/40 font-medium uppercase tracking-widest mt-0.5">Add an extra layer of security to your account</p>
                      </div>
                    </div>
                    <button className="px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-500 hover:text-black text-[10px] font-black uppercase tracking-widest rounded-xl transition-all">
                      Enable
                    </button>
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-tight px-1">Login History</h3>
                    <div className="space-y-2">
                      {[
                        { device: 'Chrome on Windows', location: 'Mumbai, India', time: '2 hours ago', current: true },
                        { device: 'Safari on iPhone', location: 'Mumbai, India', time: 'Yesterday', current: false }
                      ].map((session, idx) => (
                        <div key={idx} className="flex items-center justify-between p-4 bg-white/5 border border-white/10 rounded-2xl">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center">
                              <Globe className="w-4 h-4 text-white/40" />
                            </div>
                            <div>
                              <p className="text-xs font-bold">{session.device} {session.current && <span className="text-[10px] text-emerald-500 ml-2 uppercase tracking-widest">Current Session</span>}</p>
                              <p className="text-[10px] text-white/40 font-medium uppercase tracking-widest mt-0.5">{session.location} &bull; {session.time}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Username Change Limit Modal */}
      <AnimatePresence>
        {showUsernameLimitModal && profile?.usernameUpdatedAt && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowUsernameLimitModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-zinc-900 border border-white/10 rounded-[32px] p-8 overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-amber-500" />
              
              <div className="space-y-6">
                <div className="w-16 h-16 bg-amber-500/10 rounded-2xl flex items-center justify-center mx-auto">
                  <Lock className="w-8 h-8 text-amber-500" />
                </div>
                
                <div className="text-center space-y-2">
                  <h3 className="text-2xl font-black uppercase tracking-tighter">Username Change Limit Reached</h3>
                  <p className="text-white/40 text-sm font-medium leading-relaxed">
                    You already changed your username on{' '}
                    <span className="text-white font-bold">{new Date(profile.usernameUpdatedAt).toLocaleDateString()}</span>.
                    Your next username change will be available on{' '}
                    <span className="text-white font-bold">
                      {new Date(new Date(profile.usernameUpdatedAt).getTime() + USERNAME_COOLDOWN_MS).toLocaleDateString()}
                    </span>.
                  </p>
                </div>

                <button
                  onClick={() => setShowUsernameLimitModal(false)}
                  className="w-full py-4 bg-white/5 hover:bg-white/10 text-white font-black uppercase tracking-widest rounded-2xl transition-all active:scale-95"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDeactivateModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDeactivateModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-zinc-900 border border-white/10 rounded-[32px] p-8 overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-red-500" />
              
              <div className="space-y-6">
                <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center mx-auto">
                  <Shield className="w-8 h-8 text-red-500" />
                </div>
                
                <div className="text-center space-y-2">
                  <h3 className="text-2xl font-black uppercase tracking-tighter">Deactivate Account?</h3>
                  <p className="text-white/40 text-sm font-medium leading-relaxed">
                    This action <span className="text-red-500 font-bold">cannot be undone</span>. Once you deactivate, everything will be gone forever. Are you absolutely sure?
                  </p>
                </div>

                <div className="flex flex-col gap-3">
                  <button
                    onClick={() => {
                      toast.error('Account deactivation is currently disabled for safety.');
                      setShowDeactivateModal(false);
                    }}
                    className="w-full py-4 bg-red-500 hover:bg-red-400 text-white font-black uppercase tracking-widest rounded-2xl transition-all active:scale-95"
                  >
                    Yes, Deactivate My Account
                  </button>
                  <button
                    onClick={() => setShowDeactivateModal(false)}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-white/60 font-black uppercase tracking-widest rounded-2xl transition-all"
                  >
                    No, Keep My Account
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Avatar Picker Modal */}
      <AnimatePresence>
        {avatarModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAvatarModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-zinc-900 border border-white/10 rounded-[32px] p-6 overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500" />

              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-black uppercase tracking-tighter">Choose Avatar</h3>
                  <button onClick={() => setAvatarModalOpen(false)} className="p-2 rounded-xl hover:bg-white/10 transition-colors">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {(() => {
                  const maleSeeds = ['alex', 'jordan', 'sam', 'morgan', 'casey', 'riley', 'jayden', 'avery', 'dakota', 'quinn', 'blake', 'cameron', 'drew', 'emerson', 'finley', 'harper'];
                  const femaleSeeds = ['emma', 'olivia', 'ava', 'sophia', 'isabella', 'mia', 'charlotte', 'amelia', 'harper', 'evelyn', 'aria', 'ella', 'grace', 'lily', 'sienna', 'aubrey'];
                  const gender = formData.gender;
                  const seeds = gender === 'male' ? maleSeeds : gender === 'female' ? femaleSeeds : [...maleSeeds, ...femaleSeeds].sort(() => Math.random() - 0.5).slice(0, 16);
                  const baseUrl = 'https://api.dicebear.com/9.x/avataaars/svg';
                  return (
                    <div className="grid grid-cols-4 gap-3 max-h-[400px] overflow-y-auto pr-2 scrollbar-hide">
                      {seeds.map(seed => {
                        const url = `${baseUrl}?seed=${seed}`;
                        const isSelected = formData.avatar === url;
                        return (
                          <button
                            key={seed}
                            onClick={() => setFormData(prev => ({ ...prev, avatar: url }))}
                            className={`relative aspect-square rounded-2xl overflow-hidden border-2 transition-all hover:scale-105 active:scale-95 ${
                              isSelected ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-white/10'
                            }`}
                          >
                            <img src={url} alt={seed} className="w-full h-full object-cover bg-white/5" />
                            {isSelected && (
                              <div className="absolute top-1 right-1 w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center">
                                <Check className="w-3 h-3 text-black" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

                <button
                  onClick={() => { setAvatarModalOpen(false); toast.success('Avatar selected! Save changes to apply.'); }}
                  className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-widest rounded-2xl transition-all active:scale-95"
                >
                  Confirm
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Celebration Modal */}
      <AnimatePresence>
        {showCelebration && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 40 }}
              className="relative w-full max-w-md bg-zinc-900 border border-white/10 rounded-[32px] p-8 overflow-hidden text-center"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500 via-yellow-400 to-emerald-500" />

              <div className="space-y-6">
                <div className="w-24 h-24 rounded-3xl bg-emerald-500/10 mx-auto flex items-center justify-center overflow-hidden border-2 border-emerald-500/30 ring-4 ring-emerald-500/10">
                  {formData.avatar ? (
                    <img src={formData.avatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-10 h-10 text-emerald-500" />
                  )}
                </div>

                <div className="space-y-2">
                  <h2 className="text-3xl font-black uppercase tracking-tighter">
                    {'Hurray' + (formData.fullName ? ' ' + formData.fullName : '') + '!'}
                  </h2>
                  <p className="text-emerald-400/80 text-lg font-bold">You've completed your profile!</p>
                  <p className="text-white/40 text-sm font-medium">Your profile is now 100% complete. Ready to compete?</p>
                </div>

                <button
                  onClick={() => { setShowCelebration(false); navigate('/tournaments'); }}
                  className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-widest rounded-2xl transition-all active:scale-95 text-sm"
                >
                  Explore Tournaments
                </button>
                <button
                  onClick={() => setShowCelebration(false)}
                  className="w-full py-3 bg-white/5 hover:bg-white/10 text-white/60 font-black uppercase tracking-widest rounded-2xl transition-all text-xs"
                >
                  Later
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Settings;
