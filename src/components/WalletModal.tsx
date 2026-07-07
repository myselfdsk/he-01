import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Wallet, Plus, ArrowUpRight, QrCode, Copy, CheckCircle2, AlertCircle, IndianRupee } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { useCurrency } from '../utils/currency';
import { db } from '../firebase';
import { collection, addDoc, serverTimestamp, runTransaction, doc } from 'firebase/firestore';
import toast from 'react-hot-toast';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const WalletModal: React.FC<WalletModalProps> = ({ isOpen, onClose }) => {
  const { user, profile, wallet } = useAuth();
  const { currencySymbol, currencyCode } = useCurrency();
  const [activeTab, setActiveTab] = useState<'add' | 'withdraw'>('add');
  const [amount, setAmount] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [upiId, setUpiId] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAddMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    if (!amount || !transactionId) {
      toast.error('Please fill all fields');
      return;
    }

    setLoading(true);
    const path = 'payment_requests';
    try {
      await addDoc(collection(db, path), {
        uid: user.uid,
        username: profile.username || 'Anonymous',
        amount: parseFloat(amount),
        transactionId,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      toast.success('Payment request submitted! Admin will verify soon.');
      setAmount('');
      setTransactionId('');
      onClose();
    } catch (error) {
      console.error('Error submitting payment request:', error);
      const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        operation: 'create',
        path,
        uid: user.uid
      };
      toast.error(`Failed to submit: ${error instanceof Error ? error.message : 'Unknown error'}`);
      throw new Error(JSON.stringify(errInfo));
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
    const path = 'withdrawal_requests';
    try {
      await runTransaction(db, async (transaction) => {
        const walletRef = doc(db, 'wallets', user.uid);
        const walletDoc = await transaction.get(walletRef);
        
        if (!walletDoc.exists()) throw new Error('Wallet not found');
        const currentBalance = walletDoc.data().balance || 0;
        
        if (withdrawAmount > currentBalance) throw new Error('Insufficient balance');

        // Deduct balance immediately to "lock" funds
        transaction.update(walletRef, {
          balance: currentBalance - withdrawAmount,
          lastUpdated: serverTimestamp()
        });

        // Create the withdrawal request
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

      toast.success('Withdrawal request submitted! Funds have been locked.');
      setAmount('');
      setUpiId('');
      onClose();
    } catch (error) {
      console.error('Error submitting withdrawal request:', error);
      const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        operation: 'transaction',
        path,
        uid: user.uid
      };
      toast.error(`Failed to submit: ${error instanceof Error ? error.message : 'Unknown error'}`);
      throw new Error(JSON.stringify(errInfo));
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
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative w-full max-w-2xl bg-[#0f0f0f] border border-white/10 rounded-[2.5rem] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="p-8 border-b border-white/5 bg-gradient-to-br from-emerald-500/10 to-transparent">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-emerald-500/20 rounded-2xl flex items-center justify-center border border-emerald-500/20">
                    <Wallet className="w-6 h-6 text-emerald-500" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black uppercase tracking-tight">Wallet</h2>
                    <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Manage your funds</p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="p-2 hover:bg-white/5 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-white/40" />
                </button>
              </div>

              <div className="bg-white/5 rounded-3xl p-6 border border-white/5">
                <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest mb-1">Current Balance</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-black tracking-tighter">{currencySymbol}{wallet?.balance.toLocaleString() || '0'}</span>
                  <span className="text-xs font-bold text-emerald-500 uppercase tracking-widest">Available</span>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex p-2 gap-2 bg-white/5 mx-8 mt-6 rounded-2xl border border-white/5">
              <button
                onClick={() => setActiveTab('add')}
                className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                  activeTab === 'add' ? 'bg-emerald-500 text-black' : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                Add Money
              </button>
              <button
                onClick={() => setActiveTab('withdraw')}
                className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                  activeTab === 'withdraw' ? 'bg-emerald-500 text-black' : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                Withdraw
              </button>
            </div>

            {/* Content */}
            <div className="p-8">
              {activeTab === 'add' ? (
                <form onSubmit={handleAddMoney} className="space-y-8">
                  <div className="flex flex-col md:flex-row gap-8">
                    {/* Left: QR Code */}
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

                    {/* Right: Inputs */}
                    <div className="md:w-1/2 space-y-6 flex flex-col justify-center">
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-white/20 mb-3 ml-1">Amount to Add ({currencySymbol})</label>
                        <div className="relative">
                          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-white/20 font-black">{currencySymbol}</div>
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
              ) : (
                <form onSubmit={handleWithdraw} className="space-y-6">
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
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 font-black">{currencySymbol}</div>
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
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default WalletModal;
