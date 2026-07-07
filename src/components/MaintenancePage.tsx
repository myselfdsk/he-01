import React from 'react';
import { motion } from 'motion/react';
import { Monitor, ShieldAlert, Clock, Globe } from 'lucide-react';
import { useSettings } from '../SettingsContext';

const MaintenancePage: React.FC = () => {
  const { siteSettings } = useSettings();

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {/* Atmospheric Background */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-emerald-500/10 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-blue-500/10 blur-[120px] rounded-full animate-pulse delay-700" />
      </div>

      <div className="relative z-10 max-w-2xl w-full text-center space-y-12">
        {/* Logo/Icon */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex justify-center"
        >
          <div className="relative">
            <div className="absolute inset-0 bg-emerald-500/20 blur-2xl rounded-full" />
            <div className="relative w-24 h-24 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-center backdrop-blur-xl">
              {siteSettings.siteIcon ? (
                <img src={siteSettings.siteIcon} alt="Logo" className="w-16 h-16 object-contain" />
              ) : (
                <Monitor className="w-12 h-12 text-emerald-500" />
              )}
            </div>
          </div>
        </motion.div>

        {/* Main Content */}
        <div className="space-y-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <h1 className="text-6xl md:text-8xl font-black uppercase tracking-tighter leading-none">
              Under<br />
              <span className="text-emerald-500">Maintenance</span>
            </h1>
          </motion.div>

          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-lg text-white/40 font-medium max-w-md mx-auto leading-relaxed"
          >
            We're currently upgrading {siteSettings.siteText} to bring you an even better experience. We'll be back online shortly.
          </motion.p>
        </div>

        {/* Status Cards */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div className="p-6 bg-white/5 border border-white/10 rounded-3xl space-y-3 backdrop-blur-sm">
            <Clock className="w-6 h-6 text-emerald-500 mx-auto" />
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/20">Estimated Time</p>
              <p className="text-sm font-bold">~ 2 Hours</p>
            </div>
          </div>
          <div className="p-6 bg-white/5 border border-white/10 rounded-3xl space-y-3 backdrop-blur-sm">
            <ShieldAlert className="w-6 h-6 text-emerald-500 mx-auto" />
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/20">System Status</p>
              <p className="text-sm font-bold">Upgrading</p>
            </div>
          </div>
          <div className="p-6 bg-white/5 border border-white/10 rounded-3xl space-y-3 backdrop-blur-sm">
            <Globe className="w-6 h-6 text-emerald-500 mx-auto" />
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/20">Region</p>
              <p className="text-sm font-bold">Global</p>
            </div>
          </div>
        </motion.div>

        {/* Footer */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="pt-12"
        >
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/20">
            &copy; {new Date().getFullYear()} {siteSettings.siteText} &bull; All Systems Operational
          </p>
        </motion.div>
      </div>

      {/* Decorative Elements */}
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
      <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
    </div>
  );
};

export default MaintenancePage;
