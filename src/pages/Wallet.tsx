import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Wallet as WalletIcon, Plus, ArrowUpRight, QrCode, Copy, CheckCircle2, AlertCircle, History, ArrowDownLeft, Clock, Shield, Loader2, ChevronDown } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useCurrency } from '../utils/currency';
import { db } from '../firebase';
import { collection, addDoc, serverTimestamp, runTransaction, doc, onSnapshot, query, where, orderBy, limit, getDocs, startAfter, QueryDocumentSnapshot } from 'firebase/firestore';
import { logActivity } from '../services/auditService';
import toast from 'react-hot-toast';
import { safeFormat } from '../utils/date';
import { useInfiniteQuery } from '@tanstack/react-query';
import { PaymentRequest, WithdrawalRequest } from '../types';

const ITEMS_PER_PAGE = 10;

const Wallet: React.FC = () => {
  const { user, profile, wallet } = useAuth();
  const { currencySymbol, currencyCode, CurrencyIcon } = useCurrency();
  const [activeTab, setActiveTab] = useState<'add' | 'withdraw' | 'history'>('add');
  const [amount, setAmount] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [upiId, setUpiId] = useState('');
  const [loading, setLoading] = useState(false);

  const {
    data: paymentsData,
    fetchNextPage: fetchNextPayments,
    hasNextPage: hasNextPayments,
    isFetchingNextPage: isFetchingNextPayments
  } = useInfiniteQuery({
    queryKey: ['wallet-payments', user?.uid],
    queryFn: async ({ pageParam }) => {
      if (!user) return { docs: [], lastVisible: null };
      let q = query(
        collection(db, 'payment_requests'),
        where('uid', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(ITEMS_PER_PAGE)
      );
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id, type: 'deposit' } as PaymentRequest & { type: string }));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: !!user && activeTab === 'history'
  });

  const {
    data: withdrawalsData,
    fetchNextPage: fetchNextWithdrawals,
    hasNextPage: hasNextWithdrawals,
    isFetchingNextPage: isFetchingNextWithdrawals
  } = useInfiniteQuery({
    queryKey: ['wallet-withdrawals', user?.uid],
    queryFn: async ({ pageParam }) => {
      if (!user) return { docs: [], lastVisible: null };
      let q = query(
        collection(db, 'withdrawal_requests'),
        where('uid', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(ITEMS_PER_PAGE)
      );
      if (pageParam) q = query(q, startAfter(pageParam));
      const snapshot = await getDocs(q);
      const docs = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id, type: 'withdrawal' } as WithdrawalRequest & { type: string }));
      return { docs, lastVisible: snapshot.docs[snapshot.docs.length - 1] };
    },
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.docs.length < ITEMS_PER_PAGE ? undefined : lastPage.lastVisible,
    enabled: !!user && activeTab === 'history'
  });

  const transactions = [
    ...(paymentsData?.pages.flatMap(p => p.docs) || []),
    ...(withdrawalsData?.pages.flatMap(p => p.docs) || [])
  ].sort((a, b) => {
    const parseDate = (val: any) => {
      if (!val) return new Date(0);
      if (typeof val.toDate === 'function') return val.toDate();
      if (typeof val === 'string') return new Date(val);
      if (val instanceof Date) return val;
      return new Date(0);
    };
    const dateA = parseDate(a.createdAt);
    const dateB = parseDate(b.createdAt);
    return dateB.getTime() - dateA.getTime();
  });

  useEffect(() => {
    if (!user) return;
  }, [user]);

  const handleAddMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    if (!amount || !transactionId) {
      toast.error('Please fill all fields');
      return;
    }

    setLoading(true);
    try {
      await addDoc(collection(db, 'payment_requests'), {
        uid: user.uid,
        username: profile.username || 'Anonymous',
        amount: parseFloat(amount),
        transactionId,
        status: 'pending',
        createdAt: serverTimestamp(),
      });

        // Log activity
        await logActivity(
          user.uid,
          profile.username || 'Anonymous',
          'deposit_request',
          `Initiated a deposit request of ${currencyCode} ${amount}`,
          parseFloat(amount),
          { transactionId }
        );

      toast.success('Payment request submitted! Admin will verify soon.');
      setAmount('');
      setTransactionId('');
      setActiveTab('history');
    } catch (error) {
      console.error('Error submitting payment request:', error);
      toast.error('Failed to submit request');
    } finally {
      setLoading(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !wallet) return;
    if (!amount || !upiId) {
      toast.error('Please fill all fields');
      return;
    }

    const withdrawAmount = parseFloat(amount);
    if (withdrawAmount > wallet.balance) {
      toast.error('Insufficient balance');
      return;
    }

    if (withdrawAmount < 100) {
      toast.error(`Minimum withdrawal is ${currencySymbol}100`);
      return;
    }

    setLoading(true);
    try {
      await runTransaction(db, async (transaction) => {
        const walletRef = doc(db, 'wallets', user.uid);
        const walletDoc = await transaction.get(walletRef);
        
        if (!walletDoc.exists()) throw new Error('Wallet not found');
        const currentBalance = walletDoc.data().balance || 0;
        
        if (withdrawAmount > currentBalance) throw new Error('Insufficient balance');

        transaction.update(walletRef, {
          balance: currentBalance - withdrawAmount,
          lastUpdated: serverTimestamp()
        });

        const requestRef = doc(collection(db, 'withdrawal_requests'));
        transaction.set(requestRef, {
          uid: user.uid,
          username: profile.username || 'Anonymous',
          amount: withdrawAmount,
          upiId,
          status: 'pending',
          createdAt: serverTimestamp(),
        });
      });

      toast.success('Withdrawal request submitted!');

      // Log activity
      await logActivity(
        user.uid,
        profile.username || 'Anonymous',
        'withdrawal_request',
        `Initiated a withdrawal request of ${currencyCode} ${withdrawAmount}`,
        withdrawAmount,
        { upiId }
      );

      setAmount('');
      setUpiId('');
      setActiveTab('history');
    } catch (error) {
      console.error('Error submitting withdrawal request:', error);
      toast.error('Failed to submit request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-emerald-500/20 rounded-2xl flex items-center justify-center border border-emerald-500/20">
            <WalletIcon className="w-6 h-6 text-emerald-500" />
          </div>
          <div>
            <h1 className="text-3xl font-black uppercase tracking-tighter">Wallet</h1>
            <p className="text-white/40 text-sm font-medium uppercase tracking-widest">Manage your funds and transactions</p>
          </div>
        </div>
        <div className="bg-white/5 rounded-3xl p-6 border border-white/5 flex items-center gap-8">
          <div>
            <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest mb-1">Available Balance</p>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black tracking-tighter">{currencySymbol}{wallet?.balance.toLocaleString() || '0'}</span>
            </div>
          </div>
          <div className="w-[1px] h-10 bg-white/10" />
          <div className="flex gap-2">
            <button 
              onClick={() => setActiveTab('add')}
              className="p-3 bg-emerald-500 text-black rounded-xl hover:scale-105 transition-all"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Actions */}
        <div className="lg:col-span-2 space-y-8">
          <div className="flex p-2 gap-2 bg-white/5 rounded-2xl border border-white/5">
            {[
              { id: 'add', name: 'Add Money', icon: Plus },
              { id: 'withdraw', name: 'Withdraw', icon: ArrowUpRight },
              { id: 'history', name: 'History', icon: History },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                  activeTab === tab.id ? 'bg-emerald-500 text-black' : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.name}
              </button>
            ))}
          </div>

          <div className="bg-white/5 border border-white/10 rounded-[2.5rem] p-8">
            {activeTab === 'add' && (
              <form onSubmit={handleAddMoney} className="space-y-8">
                <div className="flex flex-col md:flex-row gap-8">
                  <div className="md:w-1/2 flex flex-col items-center justify-center gap-4 p-8 bg-white/5 rounded-[2rem] border border-white/5">
                    <div className="relative group">
                      <div className="absolute -inset-6 bg-emerald-500/20 blur-2xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity" />
                      <div className="relative w-56 h-56 bg-white p-4 rounded-3xl shadow-2xl">
                        <img 
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=upi://pay?pa=dheeraj.karki@superyes&pn=Dheeraj%20Karki&am=${amount || 0}&cu=${currencyCode}`} 
                          alt="Payment QR" 
                          className="w-full h-full"
                        />
                      </div>
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-black text-white uppercase tracking-tighter">Scan to pay via UPI</p>
                      <div className="flex items-center justify-center gap-2 mt-1">
                        <p className="text-[10px] font-bold text-emerald-500 uppercase tracking-[0.2em]">dheeraj.karki@superyes</p>
                        <button 
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText('dheeraj.karki@superyes');
                            toast.success('UPI ID copied!');
                          }}
                          className="p-1 hover:bg-white/10 rounded-md transition-colors"
                        >
                          <Copy className="w-3 h-3 text-emerald-500" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="md:w-1/2 space-y-6 flex flex-col justify-center">
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-white/20 mb-3 ml-1">Amount to Add ({currencySymbol})</label>
                      <div className="relative">
                        <CurrencyIcon className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-white/20" />
                        <input
                          type="number"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          placeholder="0.00"
                          className="w-full bg-white/5 border border-white/10 rounded-2xl py-5 pl-14 pr-6 text-lg font-black focus:outline-none focus:border-emerald-500/50 transition-all placeholder:text-white/5"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-white/20 mb-3 ml-1">Transaction ID / UTR</label>
                      <input
                        type="text"
                        value={transactionId}
                        onChange={(e) => setTransactionId(e.target.value)}
                        placeholder="12-digit UTR number"
                        className="w-full bg-white/5 border border-white/10 rounded-2xl py-5 px-6 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all placeholder:text-white/5"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-black uppercase tracking-widest rounded-2xl transition-all shadow-xl shadow-emerald-500/20 mt-4"
                    >
                      {loading ? 'Submitting...' : 'Submit Request'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {activeTab === 'withdraw' && (
              <form onSubmit={handleWithdraw} className="max-w-md mx-auto space-y-6 py-8">
                <div className="p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl flex gap-3">
                  <AlertCircle className="w-5 h-5 text-emerald-500 shrink-0" />
                  <p className="text-[10px] font-medium text-emerald-500/80 leading-relaxed">
                    Withdrawals are processed within 24 hours. Minimum withdrawal amount is {currencySymbol}100.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-white/20 mb-2 ml-1">Amount ({currencySymbol})</label>
                    <div className="relative">
                      <CurrencyIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                      <input
                        type="number"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 pl-12 pr-4 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-white/20 mb-2 ml-1">UPI ID</label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="username@upi"
                      className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 px-4 text-sm font-bold focus:outline-none focus:border-emerald-500/50 transition-all"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-black uppercase tracking-widest rounded-2xl transition-all shadow-lg shadow-emerald-500/20"
                >
                  {loading ? 'Processing...' : 'Request Withdrawal'}
                </button>
              </form>
            )}

            {activeTab === 'history' && (
              <div className="space-y-4">
                {transactions.length === 0 ? (
                  <div className="py-20 text-center">
                    <History className="w-12 h-12 text-white/5 mx-auto mb-4" />
                    <p className="text-sm font-bold text-white/20 uppercase tracking-widest">No transactions yet</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {transactions.map((t) => (
                      <div key={`${t.type}-${t.id}`} className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5">
                        <div className="flex items-center gap-4">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                            t.type === 'deposit' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'
                          }`}>
                            {t.type === 'deposit' ? <ArrowDownLeft className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                          </div>
                          <div>
                            <p className="text-sm font-bold uppercase tracking-tight">
                              {t.type === 'deposit' ? 'Deposit' : 'Withdrawal'}
                            </p>
                            <p className="text-[10px] text-white/40 font-bold uppercase tracking-widest">
                              {t.createdAt ? safeFormat(t.createdAt.toDate ? t.createdAt.toDate() : t.createdAt, 'MMM dd, yyyy HH:mm') : 'Pending...'}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className={`text-sm font-black ${
                            t.type === 'deposit' ? 'text-emerald-500' : 'text-red-500'
                          }`}>
                            {t.type === 'deposit' ? '+' : '-'}{currencySymbol}{t.amount.toLocaleString()}
                          </p>
                          <div className="flex items-center gap-1 justify-end">
                            {t.status === 'pending' ? (
                              <Clock className="w-3 h-3 text-orange-500" />
                            ) : t.status === 'approved' || t.status === 'completed' ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <AlertCircle className="w-3 h-3 text-red-500" />
                            )}
                            <span className={`text-[10px] font-black uppercase tracking-widest ${
                              t.status === 'pending' ? 'text-orange-500' :
                              t.status === 'approved' || t.status === 'completed' ? 'text-emerald-500' :
                              'text-red-500'
                            }`}>
                              {t.status}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Load More Button */}
                {(hasNextPayments || hasNextWithdrawals) && (
                  <div className="flex justify-center pt-8">
                    <button
                      onClick={() => {
                        if (hasNextPayments) fetchNextPayments();
                        if (hasNextWithdrawals) fetchNextWithdrawals();
                      }}
                      disabled={isFetchingNextPayments || isFetchingNextWithdrawals}
                      className="px-8 py-3 bg-white/5 hover:bg-white/10 text-white text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/10 transition-all disabled:opacity-50 flex items-center gap-2"
                    >
                      {(isFetchingNextPayments || isFetchingNextWithdrawals) ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <History className="w-3 h-3" />
                      )}
                      {(isFetchingNextPayments || isFetchingNextWithdrawals) ? 'Loading...' : 'Load More History'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Info */}
        <div className="space-y-8">
          <div className="bg-white/5 border border-white/10 rounded-[2.5rem] p-8 space-y-6">
            <h3 className="text-lg font-bold uppercase tracking-tight">Wallet Info</h3>
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-tight">Instant Deposits</p>
                  <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">Via UPI QR Scan</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                  <Clock className="w-4 h-4 text-orange-500" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-tight">24h Withdrawals</p>
                  <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">Processed daily</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                  <Shield className="w-4 h-4 text-blue-500" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-tight">Secure Payments</p>
                  <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">End-to-end encrypted</p>
                </div>
              </div>
            </div>
          </div>

          <div className="p-8 bg-gradient-to-br from-emerald-500/10 to-transparent border border-emerald-500/10 rounded-[2.5rem]">
            <h3 className="text-lg font-bold uppercase tracking-tight text-emerald-500">Need Help?</h3>
            <p className="text-xs text-emerald-500/60 font-medium mt-2 leading-relaxed">
              If you have any issues with your transactions, please contact our support team with your transaction ID.
            </p>
            <button className="mt-6 w-full py-4 bg-white/10 hover:bg-white/20 text-white text-[10px] font-black uppercase tracking-widest rounded-2xl transition-all">
              Contact Support
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Wallet;
