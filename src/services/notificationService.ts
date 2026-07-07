import { 
  collection, 
  addDoc, 
  serverTimestamp, 
  query, 
  where, 
  getDocs 
} from 'firebase/firestore';
import { db } from '../firebase';
import { Notification } from '../types';

export const sendNotification = async (
  uid: string,
  title: string,
  message: string,
  type: Notification['type'] = 'info',
  data?: Notification['data']
) => {
  try {
    const docRef = await addDoc(collection(db, 'notifications'), {
      uid,
      title,
      message,
      type,
      data: data || {},
      status: 'unread',
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    console.error('Error creating notification:', error);
  }
};

export const notifyFollowersOfNewTournament = async (orgId: string, orgName: string, tournamentId: string, tournamentName: string) => {
  try {
    // Get all followers of the organization
    const q = query(collection(db, 'follows'), where('followingOrgId', '==', orgId), where('type', '==', 'organization'));
    const snapshot = await getDocs(q);
    
    const followerUids = snapshot.docs.map(doc => doc.data().followerUid);
    
    if (followerUids.length === 0) return;

    // Create notifications for each follower
    // Note: In a real app, this should be a background task/Cloud Function
    // For this environment, we'll do it in chunks to avoid hitting limits if there are many followers
    const batchSize = 50;
    for (let i = 0; i < followerUids.length; i += batchSize) {
      const chunk = followerUids.slice(i, i + batchSize);
      await Promise.all(chunk.map(uid => 
        sendNotification(
          uid,
          'New Tournament Created',
          `${orgName} has created a new tournament: ${tournamentName}`,
          'info',
          {
            tournamentId,
            tournamentName,
            orgId
          }
        )
      ));
    }
  } catch (error) {
    console.error('Error notifying followers:', error);
  }
};
