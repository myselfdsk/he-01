import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  query, 
  where, 
  getDocs, 
  runTransaction, 
  serverTimestamp,
  getDoc
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Follow, UserProfile, Organization } from '../types';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const followUser = async (followerUid: string, followingUid: string) => {
  if (followerUid === followingUid) throw new Error("You cannot follow yourself");

  const followId = `${followerUid}_${followingUid}`;
  const followRef = doc(db, 'follows', followId);
  const followerUserRef = doc(db, 'users', followerUid);
  const followingUserRef = doc(db, 'users', followingUid);

  console.log('Attempting to follow user:', { followerUid, followingUid, followId });

  try {
    await runTransaction(db, async (transaction) => {
      const followSnap = await transaction.get(followRef);
      if (followSnap.exists()) return;

      const followerSnap = await transaction.get(followerUserRef);
      const followingSnap = await transaction.get(followingUserRef);

      if (!followerSnap.exists()) {
        console.error('Follower user document not found:', followerUid);
        throw new Error('Follower user not found');
      }
      if (!followingSnap.exists()) {
        console.error('Following user document not found:', followingUid);
        throw new Error('Following user not found');
      }

      const followerData = followerSnap.data() as UserProfile;
      const followingData = followingSnap.data() as UserProfile;

      const newFollowingCount = (followerData.followingCount || 0) + 1;
      const newFollowersCount = (followingData.followersCount || 0) + 1;

      console.log('Updating user counts:', {
        followerUid,
        newFollowingCount,
        followingUid,
        newFollowersCount
      });

      transaction.set(followRef, {
        id: followId,
        followerUid,
        followingUid,
        type: 'user',
        createdAt: serverTimestamp()
      });

      transaction.update(followerUserRef, {
        followingCount: newFollowingCount
      });

      transaction.update(followingUserRef, {
        followersCount: newFollowersCount
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `follows/${followId}`);
  }
};

export const unfollowUser = async (followerUid: string, followingUid: string) => {
  const followId = `${followerUid}_${followingUid}`;
  const followRef = doc(db, 'follows', followId);
  const followerUserRef = doc(db, 'users', followerUid);
  const followingUserRef = doc(db, 'users', followingUid);

  console.log('Attempting to unfollow user:', { followerUid, followingUid, followId });

  try {
    await runTransaction(db, async (transaction) => {
      const followSnap = await transaction.get(followRef);
      if (!followSnap.exists()) return;

      const followerSnap = await transaction.get(followerUserRef);
      const followingSnap = await transaction.get(followingUserRef);

      if (!followerSnap.exists() || !followingSnap.exists()) {
        throw new Error('User not found');
      }

      const followerData = followerSnap.data() as UserProfile;
      const followingData = followingSnap.data() as UserProfile;

      transaction.delete(followRef);

      transaction.update(followerUserRef, {
        followingCount: Math.max(0, (followerData.followingCount || 0) - 1)
      });

      transaction.update(followingUserRef, {
        followersCount: Math.max(0, (followingData.followersCount || 0) - 1)
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `follows/${followId}`);
  }
};

export const followOrg = async (followerUid: string, orgId: string) => {
  const followId = `${followerUid}_${orgId}`;
  const followRef = doc(db, 'follows', followId);
  const followerUserRef = doc(db, 'users', followerUid);
  const orgRef = doc(db, 'organizations', orgId);

  console.log('Attempting to follow organization:', { followerUid, orgId, followId });

  try {
    await runTransaction(db, async (transaction) => {
      const followSnap = await transaction.get(followRef);
      if (followSnap.exists()) return;

      const followerSnap = await transaction.get(followerUserRef);
      const orgSnap = await transaction.get(orgRef);

      if (!followerSnap.exists()) {
        console.error('Follower user document not found:', followerUid);
        throw new Error('Follower user not found');
      }
      if (!orgSnap.exists()) {
        console.error('Organization document not found:', orgId);
        throw new Error('Organization not found');
      }

      const followerData = followerSnap.data() as UserProfile;
      const orgData = orgSnap.data() as Organization;

      const newFollowingCount = (followerData.followingCount || 0) + 1;
      const newFollowersCount = (orgData.followersCount || 0) + 1;

      console.log('Updating org counts:', {
        followerUid,
        newFollowingCount,
        orgId,
        newFollowersCount
      });

      transaction.set(followRef, {
        id: followId,
        followerUid,
        followingOrgId: orgId,
        type: 'organization',
        createdAt: serverTimestamp()
      });

      transaction.update(followerUserRef, {
        followingCount: newFollowingCount
      });

      transaction.update(orgRef, {
        followersCount: newFollowersCount
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `follows/${followId}`);
  }
};

export const unfollowOrg = async (followerUid: string, orgId: string) => {
  const followId = `${followerUid}_${orgId}`;
  const followRef = doc(db, 'follows', followId);
  const followerUserRef = doc(db, 'users', followerUid);
  const orgRef = doc(db, 'organizations', orgId);

  console.log('Attempting to unfollow organization:', { followerUid, orgId, followId });

  try {
    await runTransaction(db, async (transaction) => {
      const followSnap = await transaction.get(followRef);
      if (!followSnap.exists()) return;

      const followerSnap = await transaction.get(followerUserRef);
      const orgSnap = await transaction.get(orgRef);

      if (!followerSnap.exists() || !orgSnap.exists()) {
        throw new Error('User or Organization not found');
      }

      const followerData = followerSnap.data() as UserProfile;
      const orgData = orgSnap.data() as Organization;

      transaction.delete(followRef);

      transaction.update(followerUserRef, {
        followingCount: Math.max(0, (followerData.followingCount || 0) - 1)
      });

      transaction.update(orgRef, {
        followersCount: Math.max(0, (orgData.followersCount || 0) - 1)
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `follows/${followId}`);
  }
};

export const isFollowing = async (followerUid: string, followingId: string) => {
  const followId = `${followerUid}_${followingId}`;
  const followRef = doc(db, 'follows', followId);
  const followSnap = await getDoc(followRef);
  return followSnap.exists();
};

export const getFollowers = async (id: string, type: 'user' | 'organization') => {
  const field = type === 'user' ? 'followingUid' : 'followingOrgId';
  const q = query(collection(db, 'follows'), where(field, '==', id));
  const snap = await getDocs(q);
  const followerUids = Array.from(new Set(snap.docs.map(doc => (doc.data() as Follow).followerUid).filter(Boolean)));
  
  if (followerUids.length === 0) return [];

  // Fetch profiles for these Uids
  const profiles: UserProfile[] = [];
  // Firestore 'in' query limit is 10, so we might need to chunk if there are many followers
  // For simplicity here, we'll just fetch them one by one or chunk if needed.
  // Let's do a simple chunked fetch.
  for (let i = 0; i < followerUids.length; i += 10) {
    const chunk = followerUids.slice(i, i + 10);
    const usersQ = query(collection(db, 'users'), where('uid', 'in', chunk));
    const usersSnap = await getDocs(usersQ);
    profiles.push(...usersSnap.docs.map(doc => doc.data() as UserProfile));
  }
  
  // Deduplicate returned profiles by uid to be 100% safe
  const seen = new Set<string>();
  return profiles.filter(p => {
    if (seen.has(p.uid)) return false;
    seen.add(p.uid);
    return true;
  });
};

export const getFollowing = async (followerUid: string) => {
  const q = query(collection(db, 'follows'), where('followerUid', '==', followerUid));
  const snap = await getDocs(q);
  const follows = snap.docs.map(doc => doc.data() as Follow);
  
  const followingUsers: UserProfile[] = [];
  const followingOrgs: Organization[] = [];

  const userUids = Array.from(new Set(follows.filter(f => f.type === 'user').map(f => f.followingUid!).filter(Boolean)));
  const orgIds = Array.from(new Set(follows.filter(f => f.type === 'organization').map(f => f.followingOrgId!).filter(Boolean)));

  if (userUids.length > 0) {
    for (let i = 0; i < userUids.length; i += 10) {
      const chunk = userUids.slice(i, i + 10);
      const usersQ = query(collection(db, 'users'), where('uid', 'in', chunk));
      const usersSnap = await getDocs(usersQ);
      followingUsers.push(...usersSnap.docs.map(doc => doc.data() as UserProfile));
    }
  }

  if (orgIds.length > 0) {
    for (let i = 0; i < orgIds.length; i += 10) {
      const chunk = orgIds.slice(i, i + 10);
      const orgsQ = query(collection(db, 'organizations'), where('__name__', 'in', chunk));
      const orgsSnap = await getDocs(orgsQ);
      followingOrgs.push(...orgsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Organization)));
    }
  }

  // Deduplicate returned arrays to be 100% safe
  const seenUsers = new Set<string>();
  const uniqueUsers = followingUsers.filter(p => {
    if (seenUsers.has(p.uid)) return false;
    seenUsers.add(p.uid);
    return true;
  });

  const seenOrgs = new Set<string>();
  const uniqueOrgs = followingOrgs.filter(o => {
    if (seenOrgs.has(o.id)) return false;
    seenOrgs.add(o.id);
    return true;
  });

  return { users: uniqueUsers, organizations: uniqueOrgs };
};
