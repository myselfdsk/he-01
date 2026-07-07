import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

export type ActivityType = 
  | 'tournament_join' 
  | 'deposit_request' 
  | 'withdrawal_request' 
  | 'payment_approved' 
  | 'payment_rejected' 
  | 'withdrawal_completed' 
  | 'withdrawal_rejected'
  | 'balance_added'
  | 'profile_updated'
  | 'tournament_result_recorded'
  | 'tournament_participant_removed'
  | 'referral_bonus';

export interface AuditLog {
  id?: string;
  userId: string;
  username: string;
  type: ActivityType;
  details: string;
  amount?: number;
  metadata?: any;
  timestamp: any;
}

export const logActivity = async (
  userId: string, 
  username: string, 
  type: ActivityType, 
  details: string, 
  amount?: number, 
  metadata?: any
) => {
  try {
    await addDoc(collection(db, 'audit_logs'), {
      userId,
      username,
      type,
      details,
      amount,
      metadata,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    console.error('Error logging activity:', error);
  }
};
