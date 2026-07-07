import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, orderBy, where, limit, getDocs, startAfter, QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { Organization } from '../types';
import { Users, Shield, Trophy, ExternalLink, Plus, Search, Clock, AlertCircle, Loader2, ChevronDown } from 'lucide-react';
import ExpandableSearch from '../components/ExpandableSearch';
import { motion } from 'motion/react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

const ITEMS_PER_PAGE = 12;

const Organizations: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');

  const {
    data: approvedOrgsData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading: isLoadingApproved
  } = useInfiniteQuery({
    queryKey: ['approved-organizations'],
    queryFn: async ({ pageParam }) => {
      let q = query(
        collection(db, 'organizations'),
        where('status', '==', 'approved'),
        limit(ITEMS_PER_PAGE)
      );
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Organization));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
  });

  const { data: ownOrgs = [], isLoading: isLoadingOwn } = useQuery({
    queryKey: ['own-organizations', user?.uid],
    queryFn: async () => {
      if (!user) return [];
      const q = query(
        collection(db, 'organizations'),
        where('ownerUid', '==', user.uid)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Organization));
    },
    enabled: !!user
  });

  const isLoading = isLoadingApproved || isLoadingOwn;

  const approvedOrgs = approvedOrgsData?.pages.flatMap(page => page.docs) || [];
  
  // Combine and remove duplicates
  const combinedOrgs = Array.from(new Map([...approvedOrgs, ...ownOrgs].map(item => [item.id, item])).values())
    .sort((a, b) => {
      const dateA = a.createdAt ? (typeof a.createdAt === 'string' ? new Date(a.createdAt).getTime() : ((a.createdAt as any).seconds * 1000)) : 0;
      const dateB = b.createdAt ? (typeof b.createdAt === 'string' ? new Date(b.createdAt).getTime() : ((b.createdAt as any).seconds * 1000)) : 0;
      return dateB - dateA;
    });

  const filteredOrgs = combinedOrgs.filter(org => 
    org.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    org.description?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const hasOrg = user && ownOrgs.length > 0;

  return (
    <div className="space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-5xl font-black tracking-tighter">Organizations</h1>
          <p className="text-white/40 font-medium">The communities driving the competitive scene.</p>
        </div>
        <div className="flex items-center gap-4">
          <ExpandableSearch 
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search organizations..."
          />
          {!hasOrg && (
            <button 
              onClick={() => {
                if (!user) {
                  navigate('/login', { state: { from: { pathname: location.pathname } } });
                } else {
                  navigate('/register-organization');
                }
              }}
              className="px-8 py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-xl transition-all flex items-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
            >
              <Plus className="w-5 h-5" />
              Register
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-64 bg-white/5 rounded-3xl animate-pulse border border-white/5" />
          ))}
        </div>
      ) : filteredOrgs.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredOrgs.map((org, idx) => (
            <motion.div
              key={org.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: idx * 0.1 }}
              className={`p-8 bg-white/5 rounded-[32px] border transition-all group relative overflow-hidden ${
                org.status === 'pending' ? 'border-yellow-500/20 bg-yellow-500/5' :
                org.status === 'rejected' ? 'border-red-500/20 bg-red-500/5' :
                'border-white/5 hover:border-emerald-500/30'
              }`}
            >
              <div className="flex items-start justify-between mb-6">
                <div className="w-16 h-16 bg-white/10 rounded-2xl flex items-center justify-center overflow-hidden">
                  {org.logo ? (
                    <img src={org.logo} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Shield className="w-8 h-8 text-white/20" />
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  {org.verified && (
                    <div className="px-3 py-1 bg-emerald-500/10 text-emerald-500 text-[10px] font-black rounded-full uppercase tracking-widest border border-emerald-500/20">
                      Verified
                    </div>
                  )}
                  {org.status === 'pending' && (
                    <div className="px-3 py-1 bg-yellow-500/10 text-yellow-500 text-[10px] font-black rounded-full uppercase tracking-widest border border-yellow-500/20 flex items-center gap-1">
                      <Clock size={10} />
                      Pending Approval
                    </div>
                  )}
                  {org.status === 'rejected' && (
                    <div className="px-3 py-1 bg-red-500/10 text-red-500 text-[10px] font-black rounded-full uppercase tracking-widest border border-red-500/20 flex items-center gap-1">
                      <AlertCircle size={10} />
                      Rejected
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-4">
                <Link to={org.status === 'approved' ? `/organization/${org.id}` : '#'}>
                  <h3 className={`text-2xl font-black tracking-tight transition-colors ${
                    org.status === 'approved' ? 'group-hover:text-emerald-400' : 'cursor-default'
                  }`}>
                    {org.name}
                  </h3>
                </Link>
                <p className="text-sm text-white/40 line-clamp-2 font-medium leading-relaxed">
                  {org.description || "Leading the way in competitive gaming and community events."}
                </p>
                <div className="pt-6 border-t border-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-4 text-white/20">
                    <div className="flex items-center gap-1">
                      <Users className="w-4 h-4" />
                      <span className="text-xs font-bold">{org.members.length}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Trophy className="w-4 h-4" />
                      <span className="text-xs font-bold">0</span>
                    </div>
                  </div>
                  {org.status === 'approved' && (
                    <Link to={`/organization/${org.id}`} className="p-2 bg-white/5 hover:bg-white/10 rounded-lg transition-all">
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="py-32 text-center border border-dashed border-white/10 rounded-[40px]">
          <Users className="w-16 h-16 text-white/10 mx-auto mb-6" />
          <h3 className="text-xl font-bold uppercase tracking-tight">No organizations yet</h3>
          <p className="text-white/40 mt-2">Be the first to register your organization.</p>
        </div>
      )}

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
            {isFetchingNextPage ? 'Loading...' : 'Load More Organizations'}
          </button>
        </div>
      )}
    </div>
  );
};

export default Organizations;
