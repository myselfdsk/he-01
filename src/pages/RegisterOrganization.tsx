import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../AuthContext';
import { db } from '../firebase';
import { collection, addDoc, query, where, getDocs, serverTimestamp } from 'firebase/firestore';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { 
  Building2, 
  User, 
  Share2, 
  CheckCircle2, 
  ArrowRight, 
  ArrowLeft, 
  Plus, 
  Trash2,
  Globe,
  Youtube,
  Instagram,
  Upload,
  X
} from 'lucide-react';
import toast from 'react-hot-toast';

const STEPS = [
  { id: 1, title: 'Organization Details', icon: Building2 },
  { id: 2, title: 'Personal Details', icon: User },
  { id: 3, title: 'Socials', icon: Share2 },
  { id: 4, title: 'Done', icon: CheckCircle2 },
];

const SOCIAL_PLATFORMS = [
  { id: 'website', label: 'Website', icon: Globe },
  { id: 'youtube', label: 'YouTube', icon: Youtube },
  { id: 'instagram', label: 'Instagram', icon: Instagram },
  { id: 'twitter', label: 'Twitter', icon: Share2 },
  { id: 'facebook', label: 'Facebook', icon: Share2 },
  { id: 'discord', label: 'Discord', icon: Share2 },
];

const RegisterOrganization: React.FC = () => {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    logo: '',
    email: '',
    description: '',
    personalFullName: profile?.fullName || '',
    personalEmail: profile?.email || '',
    whatsapp: '',
    pan: '',
    socials: {
      website: '',
      youtube: '',
      instagram: '',
      others: [] as { platform: string; url: string }[]
    }
  });

  useEffect(() => {
    if (profile) {
      setFormData(prev => ({
        ...prev,
        personalFullName: prev.personalFullName || profile.fullName || '',
        personalEmail: prev.personalEmail || profile.email || '',
      }));
    }
  }, [profile]);

  const handleNext = async () => {
    if (currentStep === 1) {
      if (!formData.name || !formData.username || !formData.email) {
        toast.error('Please fill in all required fields');
        return;
      }
      
      // Check username uniqueness
      setLoading(true);
      try {
        const q = query(collection(db, 'organizations'), where('username', '==', formData.username.toLowerCase()));
        const snap = await getDocs(q);
        if (!snap.empty) {
          toast.error('Username is already taken');
          setLoading(false);
          return;
        }
      } catch (error) {
        console.error('Error checking username:', error);
        try {
          handleFirestoreError(error, OperationType.GET, 'organizations');
        } catch (err: any) {
          toast.error('Error checking username uniqueness: ' + (error instanceof Error ? error.message : 'Unknown error'));
        }
        setLoading(false);
        return;
      }
      setLoading(false);
    }

    if (currentStep === 2) {
      if (!formData.personalFullName || !formData.personalEmail || !formData.whatsapp || !formData.pan) {
        toast.error('Please fill in all required fields');
        return;
      }
    }

    setCurrentStep(prev => prev + 1);
  };

  const handleBack = () => {
    setCurrentStep(prev => prev - 1);
  };

  const handleSubmit = async () => {
    if (!user) return;
    setLoading(true);

    try {
      const orgData = {
        name: formData.name,
        username: formData.username.toLowerCase(),
        logo: formData.logo,
        description: formData.description,
        email: formData.email,
        ownerUid: user.uid,
        members: [user.uid],
        followersCount: 0,
        followingCount: 0,
        verified: false,
        status: 'pending',
        personalDetails: {
          fullName: formData.personalFullName,
          email: formData.personalEmail,
          whatsapp: formData.whatsapp,
          pan: formData.pan
        },
        socials: formData.socials,
        createdAt: new Date().toISOString()
      };

      await addDoc(collection(db, 'organizations'), orgData);
      setCurrentStep(4);
    } catch (error) {
      console.error('Error registering organization:', error);
      try {
        handleFirestoreError(error, OperationType.CREATE, 'organizations');
      } catch (err: any) {
        toast.error('Failed to register organization: ' + (error instanceof Error ? error.message : 'Unknown error'));
      }
    } finally {
      setLoading(false);
    }
  };

  const addSocial = (platform: string) => {
    setFormData(prev => ({
      ...prev,
      socials: {
        ...prev.socials,
        others: [...prev.socials.others, { platform, url: '' }]
      }
    }));
  };

  const removeSocial = (index: number) => {
    setFormData(prev => ({
      ...prev,
      socials: {
        ...prev.socials,
        others: prev.socials.others.filter((_, i) => i !== index)
      }
    }));
  };

  const updateSocialUrl = (index: number, url: string) => {
    const newOthers = [...formData.socials.others];
    newOthers[index].url = url;
    setFormData(prev => ({
      ...prev,
      socials: {
        ...prev.socials,
        others: newOthers
      }
    }));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Check file size before processing
      if (file.size > 5 * 1024 * 1024) {
        toast.error('File is too large. Max 5MB allowed.');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const img = new Image();
        img.onload = () => {
          // Create canvas for resizing
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 400;
          const MAX_HEIGHT = 400;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            // Get compressed base64 string
            const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
            setFormData(prev => ({ ...prev, logo: compressedBase64 }));
          }
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="min-h-screen pt-24 pb-12 px-4">
      <div className="max-w-3xl mx-auto">
        {/* Progress Header */}
        <div className="mb-12">
          <h1 className="text-4xl font-black tracking-tighter mb-8 text-center">REGISTER ORGANIZATION</h1>
          <div className="flex items-center justify-between relative">
            <div className="absolute top-1/2 left-0 w-full h-0.5 bg-white/10 -translate-y-1/2 z-0" />
            {STEPS.map((step) => {
              const Icon = step.icon;
              const isActive = currentStep === step.id;
              const isCompleted = currentStep > step.id;

              return (
                <div key={step.id} className="relative z-10 flex flex-col items-center">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-500 ${
                    isActive ? 'bg-emerald-500 text-black shadow-[0_0_20px_rgba(16,185,129,0.4)]' :
                    isCompleted ? 'bg-emerald-500/20 text-emerald-500 border-2 border-emerald-500/50' :
                    'bg-zinc-900 text-white/40 border-2 border-white/10'
                  }`}>
                    <Icon size={24} />
                  </div>
                  <span className={`mt-3 text-xs font-bold uppercase tracking-widest ${
                    isActive ? 'text-emerald-500' : 'text-white/40'
                  }`}>
                    {step.title}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Form Content */}
        <div className="bg-zinc-900/50 border border-white/10 rounded-3xl p-8 md:p-12 backdrop-blur-xl">
          <AnimatePresence mode="wait">
            {currentStep === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">Organization Name</label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                      placeholder="e.g. PlayZone Esports"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">Username</label>
                    <input
                      type="text"
                      value={formData.username}
                      onChange={(e) => setFormData({ ...formData, username: e.target.value.replace(/\s+/g, '').toLowerCase() })}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                      placeholder="e.g. playzone_org"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">Organization Logo</label>
                  <div className="flex items-center gap-6">
                    <div className="w-24 h-24 rounded-3xl bg-white/5 border-2 border-dashed border-white/10 flex items-center justify-center overflow-hidden group relative">
                      {formData.logo ? (
                        <>
                          <img src={formData.logo} alt="Logo Preview" className="w-full h-full object-cover" />
                          <button 
                            onClick={() => setFormData({ ...formData, logo: '' })}
                            className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white"
                          >
                            <X size={20} />
                          </button>
                        </>
                      ) : (
                        <Upload className="text-white/20" />
                      )}
                    </div>
                    <div className="flex-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                        id="logo-upload"
                      />
                      <label 
                        htmlFor="logo-upload"
                        className="inline-flex items-center gap-2 px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl cursor-pointer transition-colors text-sm font-bold"
                      >
                        <Upload size={18} />
                        Browse Logo
                      </label>
                      <p className="mt-2 text-xs text-white/40">Recommended: Square image, max 2MB</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">Email Address</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                    placeholder="org@example.com"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">Description</label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors h-32 resize-none"
                    placeholder="Tell us about your organization..."
                  />
                </div>

                <div className="pt-6">
                  <button
                    onClick={handleNext}
                    disabled={loading}
                    className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black uppercase tracking-widest rounded-2xl transition-all flex items-center justify-center gap-2 group"
                  >
                    {loading ? 'Checking...' : 'Continue to Step 2'}
                    <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </motion.div>
            )}

            {currentStep === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">Your Full Name</label>
                  <input
                    type="text"
                    value={formData.personalFullName}
                    onChange={(e) => setFormData({ ...formData, personalFullName: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">Personal Email Address</label>
                  <input
                    type="email"
                    value={formData.personalEmail}
                    onChange={(e) => setFormData({ ...formData, personalEmail: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">WhatsApp Number</label>
                    <input
                      type="tel"
                      value={formData.whatsapp}
                      onChange={(e) => setFormData({ ...formData, whatsapp: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                      placeholder="+91 00000 00000"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1">PAN Number</label>
                    <input
                      type="text"
                      value={formData.pan}
                      onChange={(e) => setFormData({ ...formData, pan: e.target.value.toUpperCase() })}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                      placeholder="ABCDE1234F"
                    />
                  </div>
                </div>

                <div className="pt-6 flex gap-4">
                  <button
                    onClick={handleBack}
                    className="flex-1 py-4 bg-white/5 hover:bg-white/10 text-white font-black uppercase tracking-widest rounded-2xl transition-all flex items-center justify-center gap-2"
                  >
                    <ArrowLeft size={20} />
                    Back
                  </button>
                  <button
                    onClick={handleNext}
                    className="flex-[2] py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase tracking-widest rounded-2xl transition-all flex items-center justify-center gap-2 group"
                  >
                    Continue to Step 3
                    <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </motion.div>
            )}

            {currentStep === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                      <Globe size={14} /> Website
                    </label>
                    <input
                      type="url"
                      value={formData.socials.website}
                      onChange={(e) => setFormData({ 
                        ...formData, 
                        socials: { ...formData.socials, website: e.target.value } 
                      })}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                      placeholder="https://yourwebsite.com"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                      <Youtube size={14} /> YouTube
                    </label>
                    <input
                      type="url"
                      value={formData.socials.youtube}
                      onChange={(e) => setFormData({ 
                        ...formData, 
                        socials: { ...formData.socials, youtube: e.target.value } 
                      })}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                      placeholder="https://youtube.com/@channel"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1 flex items-center gap-2">
                      <Instagram size={14} /> Instagram
                    </label>
                    <input
                      type="url"
                      value={formData.socials.instagram}
                      onChange={(e) => setFormData({ 
                        ...formData, 
                        socials: { ...formData.socials, instagram: e.target.value } 
                      })}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                      placeholder="https://instagram.com/handle"
                    />
                  </div>

                  {formData.socials.others.map((social, index) => (
                    <div key={index} className="space-y-2">
                      <label className="text-xs font-bold uppercase tracking-widest text-white/40 ml-1 flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <Share2 size={14} /> {social.platform}
                        </span>
                        <button onClick={() => removeSocial(index)} className="text-red-500 hover:text-red-400">
                          <Trash2 size={14} />
                        </button>
                      </label>
                      <input
                        type="url"
                        value={social.url}
                        onChange={(e) => updateSocialUrl(index, e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-colors"
                        placeholder={`https://${social.platform.toLowerCase()}.com/handle`}
                      />
                    </div>
                  ))}
                </div>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-white/10"></div>
                  </div>
                  <div className="relative flex justify-center">
                    <span className="bg-zinc-900 px-4 text-xs font-bold uppercase tracking-widest text-white/20">Add More Socials</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {SOCIAL_PLATFORMS.filter(p => 
                    !['website', 'youtube', 'instagram'].includes(p.id) && 
                    !formData.socials.others.find(o => o.platform === p.label)
                  ).map(platform => (
                    <button
                      key={platform.id}
                      onClick={() => addSocial(platform.label)}
                      className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-xs font-bold transition-colors"
                    >
                      <Plus size={14} />
                      {platform.label}
                    </button>
                  ))}
                </div>

                <div className="pt-6 flex gap-4">
                  <button
                    onClick={handleBack}
                    className="flex-1 py-4 bg-white/5 hover:bg-white/10 text-white font-black uppercase tracking-widest rounded-2xl transition-all flex items-center justify-center gap-2"
                  >
                    <ArrowLeft size={20} />
                    Back
                  </button>
                  <button
                    onClick={handleSubmit}
                    disabled={loading}
                    className="flex-[2] py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black uppercase tracking-widest rounded-2xl transition-all flex items-center justify-center gap-2 group"
                  >
                    {loading ? 'Submitting...' : 'Submit & Continue'}
                    <CheckCircle2 size={20} className="group-hover:scale-110 transition-transform" />
                  </button>
                </div>
              </motion.div>
            )}

            {currentStep === 4 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center py-12 space-y-8"
              >
                <div className="w-24 h-24 bg-emerald-500 text-black rounded-full flex items-center justify-center mx-auto shadow-[0_0_40px_rgba(16,185,129,0.4)]">
                  <CheckCircle2 size={48} />
                </div>
                
                <div className="space-y-4">
                  <h2 className="text-4xl font-black tracking-tighter uppercase">Congratulations!</h2>
                  <p className="text-xl text-white/60 font-medium max-w-md mx-auto">
                    Thank you for registering your organization. Your application is now under process.
                  </p>
                  <div className="p-6 bg-emerald-500/10 border border-emerald-500/20 rounded-3xl inline-block">
                    <p className="text-emerald-500 font-bold">
                      You will be contacted by the PlayZone team on WhatsApp soon.
                    </p>
                  </div>
                </div>

                <div className="pt-8">
                  <button
                    onClick={() => navigate('/organizations')}
                    className="px-12 py-4 bg-white text-black font-black uppercase tracking-widest rounded-2xl hover:bg-emerald-500 transition-all"
                  >
                    Go to Organizations
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

export default RegisterOrganization;
