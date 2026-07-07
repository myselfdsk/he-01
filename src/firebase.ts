import { initializeApp } from './lib/app';
import { getAuth, signOut, signInWithOtp as signInWithOtp_, verifyOtp as verifyOtp_ } from './lib/auth';
import { getFirestore, doc, getDocFromServer } from './lib/firestore';
import './lib/client';

const app = initializeApp();
export const db = getFirestore(app);

export const auth = getAuth(app);

export const logout = () => signOut(auth);
export const signInWithOtp = (email: string) => signInWithOtp_(auth, email);
export const verifyOtp = (email: string, token: string) => verifyOtp_(auth, email, token);
