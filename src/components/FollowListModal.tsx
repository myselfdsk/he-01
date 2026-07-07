import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, User, Building2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { UserProfile, Organization } from '../types';
import { getFollowers, getFollowing } from '../services/followService';

interface FollowListModalProps {
  isOpen: boolean;
  onClose: () => void;
  id: string;
  type: 'user' | 'organization';
  mode: 'followers' | 'following';
  title: string;
}

const FollowListModal: React.FC<FollowListModalProps> = ({ isOpen, onClose, id, type, mode, title }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen, id, type, mode]);

  const loadData = async () => {
    setLoading(true);
    try {
      if (mode === 'followers') {
        const followers = await getFollowers(id, type);
        setUsers(followers);
      } else {
        const following = await getFollowing(id);
        setUsers(following.users);
        setOrganizations(following.organizations);
      }
    } catch (error) {
      console.error('Error loading follow list:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative w-full max-w-md bg-[#0a0a0a] border border-white/10 rounded-[32px] overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="p-6 border-b border-white/5 flex items-center justify-between bg-white/5">
              <h2 className="text-xl font-black uppercase tracking-tight">{title}</h2>
              <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-xl transition-all">
                <X className="w-5 h-5 text-white/40" />
              </button>
            </div>

            <div className="p-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-12 gap-4">
                  <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/20">Loading...</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {users.length === 0 && organizations.length === 0 ? (
                    <div className="text-center py-12">
                      <p className="text-sm text-white/40">No one here yet.</p>
                    </div>
                  ) : (
                    <>
                      {users.map((user) => (
                        <Link
                          key={user.uid}
                          to={`/profile/${user.uid}`}
                          onClick={onClose}
                          className="flex items-center gap-4 p-3 rounded-2xl hover:bg-white/5 transition-all group"
                        >
                          <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center overflow-hidden">
                            {user.avatar ? (
                              <img src={user.avatar} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              <User className="w-6 h-6 text-white/20" />
                            )}
                          </div>
                          <div className="flex-1">
                            <p className="text-sm font-bold group-hover:text-emerald-400 transition-colors">{user.username}</p>
                            <p className="text-[10px] text-white/40 uppercase font-black tracking-widest">{user.role}</p>
                          </div>
                        </Link>
                      ))}
                      {organizations.map((org) => (
                        <Link
                          key={org.id}
                          to={`/organization/${org.id}`}
                          onClick={onClose}
                          className="flex items-center gap-4 p-3 rounded-2xl hover:bg-white/5 transition-all group"
                        >
                          <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center overflow-hidden">
                            {org.logo ? (
                              <img src={org.logo} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              <Building2 className="w-6 h-6 text-white/20" />
                            )}
                          </div>
                          <div className="flex-1">
                            <p className="text-sm font-bold group-hover:text-emerald-400 transition-colors">{org.name}</p>
                            <p className="text-[10px] text-white/40 uppercase font-black tracking-widest">Organization</p>
                          </div>
                        </Link>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default FollowListModal;
