import { collection, addDoc, serverTimestamp, doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

export const seedInitialData = async () => {
  try {
    // 1. Seed Site Settings
    const settingsRef = doc(db, 'settings', 'site_config');
    await setDoc(settingsRef, {
      siteName: 'PlayZone',
      siteTitle: 'PlayZone - Ultimate Esports Platform',
      siteDescription: 'Join the most competitive esports community. Play, compete, and win amazing prizes.',
      siteText: 'PlayZone',
      siteIcon: 'https://cdn-icons-png.flaticon.com/512/808/808476.png',
      favicon: 'https://cdn-icons-png.flaticon.com/512/808/808476.png',
      maintenanceMode: false,
      contactEmail: 'support@playzone.com',
      socialLinks: {
        twitter: 'https://twitter.com/playzone',
        discord: 'https://discord.gg/playzone',
        instagram: 'https://instagram.com/playzone'
      },
      updatedAt: serverTimestamp()
    });

    // 2. Seed Games
    const games = [
      { name: 'Free Fire', image: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&q=80&w=800', isActive: true },
      { name: 'BGMI', image: 'https://images.unsplash.com/photo-1552820728-8b83bb6b773f?auto=format&fit=crop&q=80&w=800', isActive: true },
      { name: 'Call of Duty Mobile', image: 'https://images.unsplash.com/photo-1538481199705-c710c4e965fc?auto=format&fit=crop&q=80&w=800', isActive: true },
      { name: 'Valorant', image: 'https://images.unsplash.com/photo-1614027164847-1b2809eb7b9c?auto=format&fit=crop&q=80&w=800', isActive: true }
    ];

    for (const game of games) {
      await addDoc(collection(db, 'games'), {
        ...game,
        createdAt: serverTimestamp()
      });
    }

    // 3. Seed Organizations
    const orgs = [
      { 
        name: 'Pro Gamers League', 
        username: 'pgl',
        email: 'pgl@playzone.com',
        description: 'The premier league for professional gamers.', 
        logo: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&q=80&w=200', 
        verified: true, 
        status: 'approved',
        followersCount: 0,
        followingCount: 0,
        personalDetails: {
          fullName: 'PGL Admin',
          email: 'admin@pgl.com',
          whatsapp: '1234567890',
          pan: 'ABCDE1234F'
        },
        socials: {
          website: 'https://pgl.com'
        }
      },
      { 
        name: 'Elite Esports', 
        username: 'elite',
        email: 'elite@playzone.com',
        description: 'Home of the elite.', 
        logo: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&q=80&w=200', 
        verified: true, 
        status: 'approved',
        followersCount: 0,
        followingCount: 0,
        personalDetails: {
          fullName: 'Elite Admin',
          email: 'admin@elite.com',
          whatsapp: '0987654321',
          pan: 'FGHIJ5678K'
        },
        socials: {
          website: 'https://elite.com'
        }
      }
    ];

    const orgIds: string[] = [];
    for (const org of orgs) {
      const docRef = await addDoc(collection(db, 'organizations'), {
        ...org,
        ownerUid: 'system',
        members: ['system'],
        createdAt: new Date().toISOString()
      });
      orgIds.push(docRef.id);
    }

    // 4. Seed Tournaments
    const tournaments = [
      {
        name: 'Free Fire Pro Championship',
        description: 'The biggest Free Fire tournament of the season.',
        gameTitle: 'Free Fire',
        orgId: orgIds[0],
        prizePool: 50000,
        entryFee: 100,
        maxParticipants: 100,
        participants: [],
        status: 'upcoming',
        startDate: new Date(Date.now() + 86400000 * 2).toISOString(),
        endDate: new Date(Date.now() + 86400000 * 5).toISOString(),
        registrationStartDate: new Date().toISOString(),
        registrationDeadline: new Date(Date.now() + 86400000).toISOString(),
        isFeatured: true,
        banner: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&q=80&w=1200',
        type: 'Knockout',
        mode: 'Solo',
        createdAt: new Date().toISOString()
      },
      {
        name: 'BGMI Elite Cup',
        description: 'Compete with the best BGMI players.',
        gameTitle: 'BGMI',
        orgId: orgIds[1],
        prizePool: 25000,
        entryFee: 50,
        maxParticipants: 50,
        participants: [],
        status: 'upcoming',
        startDate: new Date(Date.now() + 86400000 * 3).toISOString(),
        endDate: new Date(Date.now() + 86400000 * 6).toISOString(),
        registrationStartDate: new Date().toISOString(),
        registrationDeadline: new Date(Date.now() + 86400000 * 2).toISOString(),
        isFeatured: true,
        banner: 'https://images.unsplash.com/photo-1552820728-8b83bb6b773f?auto=format&fit=crop&q=80&w=1200',
        type: 'Knockout',
        mode: 'Squad',
        createdAt: new Date().toISOString()
      }
    ];

    for (const tournament of tournaments) {
      await addDoc(collection(db, 'tournaments'), {
        ...tournament,
        createdAt: serverTimestamp()
      });
    }

    return true;
  } catch (error) {
    console.error('Error seeding data:', error);
    throw error;
  }
};
