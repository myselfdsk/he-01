import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const QuotaBanner: React.FC = () => {
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const handleQuotaError = (event: any) => {
      setMessage(event.detail.message);
      setShow(true);
    };

    window.addEventListener('firestore-quota-exceeded', handleQuotaError);
    return () => window.removeEventListener('firestore-quota-exceeded', handleQuotaError);
  }, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: -100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -100, opacity: 0 }}
          className="fixed top-0 left-0 right-0 z-[9999] p-4"
        >
          <div className="max-w-4xl mx-auto bg-red-500 text-white p-4 rounded-2xl shadow-2xl flex items-center justify-between gap-4 border border-red-400">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <p className="font-black uppercase tracking-tighter text-sm">Database Quota Exceeded</p>
                <p className="text-xs font-medium opacity-90">{message}</p>
              </div>
            </div>
            <button 
              onClick={() => setShow(false)}
              className="p-2 hover:bg-white/10 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default QuotaBanner;
