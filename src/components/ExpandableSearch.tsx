import React, { useState, useRef, useEffect } from 'react';
import { Search, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ExpandableSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

const ExpandableSearch: React.FC<ExpandableSearchProps> = ({ 
  value, 
  onChange, 
  placeholder = "Search...", 
  className = "" 
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isExpanded && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isExpanded]);

  const handleToggle = () => {
    if (isExpanded && value) {
      onChange('');
    }
    setIsExpanded(!isExpanded);
  };

  return (
    <div className={`relative flex items-center justify-end ${className}`}>
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 'auto', opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder={placeholder}
              className="w-48 sm:w-64 bg-white/5 border border-white/10 rounded-xl pl-4 pr-10 py-2.5 text-sm focus:border-emerald-500/50 focus:outline-none transition-all mr-2"
            />
          </motion.div>
        )}
      </AnimatePresence>
      
      <button
        onClick={handleToggle}
        className={`p-2.5 rounded-xl border transition-all flex items-center justify-center ${
          isExpanded 
            ? 'bg-white/10 border-white/20 text-white' 
            : 'bg-white/5 border-white/10 text-white/40 hover:text-white hover:bg-white/10'
        }`}
        title={isExpanded ? "Close Search" : "Open Search"}
      >
        {isExpanded && value ? (
          <X className="w-5 h-5" />
        ) : (
          <Search className="w-5 h-5" />
        )}
      </button>
    </div>
  );
};

export default ExpandableSearch;
