import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link, useSearchParams, useNavigate } from 'react-router-dom';
import { doc, onSnapshot, collection, query, where, orderBy, addDoc, serverTimestamp, updateDoc, arrayUnion, getDoc, arrayRemove, getDocs, runTransaction, deleteField, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { Tournament, ChatMessage, Match, UserProfile, Organization, GameAccount, Game, Team, TeamParticipant } from '../types';
import { useAuth } from '../AuthContext';
import { Trophy, Calendar, Users, MessageSquare, Send, Shield, Info, Share2, Gamepad2, CheckCircle2, Building2, UserMinus, User, Play, CheckCircle, Repeat, AlertCircle, Wallet as WalletIcon, X, Link as LinkIcon, DollarSign } from 'lucide-react';
import LinkGameAccountModal from '../components/LinkGameAccountModal';
import { logActivity } from '../services/auditService';
import { sendNotification } from '../services/notificationService';
import { useCurrency } from '../utils/currency';
import { useSettings } from '../SettingsContext';
import { calculateTotalFee, calculatePlatformFee } from '../utils/revenue';
import { safeFormat, getCurrentQuarter } from '../utils/date';
import { motion, AnimatePresence } from 'motion/react';
import { format, addHours, addDays, nextDay, parseISO, isAfter } from 'date-fns';
import toast from 'react-hot-toast';

const TournamentDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { user, profile, isSuperAdmin, wallet } = useAuth();
  const { currencySymbol } = useCurrency();
  const { revenueSettings } = useSettings();
  const navigate = useNavigate();

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [participantProfiles, setParticipantProfiles] = useState<UserProfile[]>([]);
  const [participantGameAccounts, setParticipantGameAccounts] = useState<Record<string, GameAccount>>({});
  const [gameAccount, setGameAccount] = useState<GameAccount | null>(null);
  const [currentGame, setCurrentGame] = useState<Game | null>(null);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [activeTab, setActiveTab] = useState<'info' | 'bracket' | 'chat' | 'participants' | 'results'>(
    (searchParams.get('tab') as any) || 'info'
  );
  const [isInsufficientBalanceModalOpen, setIsInsufficientBalanceModalOpen] = useState(false);
  const [isRegisterConfirmModalOpen, setIsRegisterConfirmModalOpen] = useState(false);
  const [isRemoveParticipantConfirmModalOpen, setIsRemoveParticipantConfirmModalOpen] = useState(false);
  const [participantToRemove, setParticipantToRemove] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [isRecordingResults, setIsRecordingResults] = useState(searchParams.get('action') === 'record');
  const [matchResults, setMatchResults] = useState<Record<string, { kills: number, position: number }>>({});
  const [savingResults, setSavingResults] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [isResetMatchConfirmOpen, setIsResetMatchConfirmOpen] = useState(false);
  const [matchIdToReset, setMatchIdToReset] = useState<string | null>(null);
  const [isClearSeedsConfirmOpen, setIsClearSeedsConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [userTeams, setUserTeams] = useState<Team[]>([]);
  
  // Custom Label Settlement State
  const [isSettlingLabel, setIsSettlingLabel] = useState(false);
  const [selectedLabelToSettle, setSelectedLabelToSettle] = useState<{ label: string, amount: number } | null>(null);
  const [settlementRecipientUid, setSettlementRecipientUid] = useState<string>('');
  const [isSettling, setIsSettling] = useState(false);

  const [isTeamSelectModalOpen, setIsTeamSelectModalOpen] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [teamMemberProfiles, setTeamMemberProfiles] = useState<UserProfile[]>([]);
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>({});
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isRecordingResults && matches.length > 0 && !selectedMatchId) {
      // Only auto-select if we are in the results tab or have the action=record param
      if (activeTab === 'results' || searchParams.get('action') === 'record') {
        setSelectedMatchId(matches[0].id);
        // Initialize matchResults if they exist
        if (matches[0].results) {
          const results: Record<string, { kills: number, position: number }> = {};
          matches[0].results.forEach(r => {
            results[r.uid] = { kills: r.kills, position: r.position };
          });
          setMatchResults(results);
        }
      }
    }
  }, [isRecordingResults, matches, selectedMatchId, activeTab, searchParams]);

  const calculatePoints = (kills: number, position: number) => {
    const killPoints = kills * 1;
    const positionPointsMap: Record<number, number> = {
      1: 12, 2: 9, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1
    };
    const positionPoints = positionPointsMap[position] || 0;
    return killPoints + positionPoints;
  };

  const handleStartMatch = async (matchId: string | null) => {
    if (!id || !matchId || !isSuperAdmin) return;
    try {
      await updateDoc(doc(db, 'matches', matchId), {
        status: 'ongoing',
        updatedAt: serverTimestamp()
      });
      toast.success('Match started!');
    } catch (error) {
      console.error('Error starting match:', error);
      toast.error('Failed to start match');
    }
  };

  const canSubmit = () => {
    const matchId = selectedMatchId || matches[0]?.id;
    const match = matches.find(m => m.id === matchId);
    if (!match) return false;

    const isSolo = tournament?.mode === 'Solo';
    const participantIds = isSolo 
      ? (match.participants || [match.player1Uid, match.player2Uid].filter(Boolean))
      : (match.teamParticipants || [match.team1Id, match.team2Id].filter(Boolean));
      
    if (participantIds.length === 0) return false;
    
    return participantIds.every(id => {
      const result = matchResults[id as string];
      
      const kills = result ? Number(result.kills || 0) : 0;
      const position = result ? Number(result.position || 0) : 0;
      
      return !isNaN(kills) && !isNaN(position) && position > 0;
    });
  };

  const handleSaveResults = async (matchId: string) => {
    if (!id || !tournament || !isSuperAdmin || savingResults) return;
    if (!matchId) {
      toast.error('No match ID provided');
      return;
    }

    setSavingResults(true);
    try {
      const isSolo = tournament.mode === 'Solo';
      interface LocalResult {
        uid: string;
        teamId?: string;
        kills: number;
        position: number;
        points: number;
      }

      const results: LocalResult[] = Object.entries(matchResults).map(([id, data]) => ({
        uid: isSolo ? id : id, // Use id as uid even for teams for uniqueness in the array if needed, but results schema says uid is string
        ...(isSolo ? {} : { teamId: id }),
        kills: Number(data.kills || 0),
        position: Number(data.position || 0),
        points: calculatePoints(Number(data.kills || 0), Number(data.position || 0))
      }));

      // Find winner based on position, then points
      const winner = [...results].sort((a, b) => a.position - b.position || b.points - a.points)[0];

      await runTransaction(db, async (transaction) => {
        // 1. Collect all references
        const matchRef = doc(db, 'matches', matchId);
        const tournamentRef = doc(db, 'tournaments', id);
        
        // 2. Perform all reads first
        const matchSnap = await transaction.get(matchRef);
        if (!matchSnap.exists()) {
          throw new Error('Match document not found');
        }

        const tournamentSnap = await transaction.get(tournamentRef);
        if (!tournamentSnap.exists()) {
          throw new Error('Tournament document not found');
        }
        const currentTournament = tournamentSnap.data() as Tournament;

        // If tournament is already completed, don't payout again
        if (currentTournament.status === 'completed') {
          throw new Error('Tournament is already completed. Payouts have already been processed.');
        }

        // Get all user docs (for solo) or team member docs (for teams)
        let participantUids: string[] = [];
        if (isSolo) {
          participantUids = results.map(r => r.uid);
        } else {
          // For teams, get all members of participating teams
          results.forEach(r => {
            const team = currentTournament.teamParticipants?.find(tp => tp.teamId === r.teamId);
            if (team) {
              participantUids.push(...team.members);
            }
          });
        }

        const userSnaps = await Promise.all(
          participantUids.map(uid => transaction.get(doc(db, 'users', uid)))
        );

        // 3. Determine if this match completes the tournament
        let isTournamentCompleting = false;
        let finalWinnerId = null;
        let finalResults = results;

        if (currentTournament.type === 'Knockout') {
          const currentMatch = matchSnap.data() as Match;
          const totalRounds = Math.ceil(Math.log2((isSolo ? currentTournament.participants : currentTournament.teamParticipants)?.length || 0));
          const matchNumber = currentMatch.matchNumber ?? parseInt(matchId.split('_m').pop() || '');
          
          if (!isNaN(matchNumber) && currentMatch.round === totalRounds) {
            isTournamentCompleting = true;
            finalWinnerId = isSolo ? winner?.uid : winner?.teamId;
            // In knockout final, we have 1st and 2nd
            const loser = results.find(r => (isSolo ? r.uid !== winner?.uid : r.teamId !== winner?.teamId));
            finalResults = [
              { ...winner, position: 1 } as LocalResult,
              ...(loser ? [{ ...loser, position: 2 } as LocalResult] : [])
            ];
          }
        } else if (currentTournament.type === 'Battle Royale') {
          isTournamentCompleting = true;
          finalWinnerId = isSolo ? winner?.uid : winner?.teamId;
          finalResults = results;
        }

        // 4. Perform all reads for payouts if tournament is completing
        let walletSnaps: any[] = [];
        if (isTournamentCompleting) {
          // For teams, we payout to ALL members of the team
          let payoutUids: string[] = [];
          if (isSolo) {
            payoutUids = finalResults.map(r => r.uid);
          } else {
            finalResults.forEach(r => {
              const team = currentTournament.teamParticipants?.find(tp => tp.teamId === r.teamId);
              if (team) {
                payoutUids.push(...team.members);
              }
            });
          }

          walletSnaps = await Promise.all(
            payoutUids.map(uid => transaction.get(doc(db, 'wallets', uid)))
          );
        }

        // 5. Perform all writes
        transaction.update(matchRef, {
          results,
          status: 'verified',
          ...(isSolo ? { winnerUid: winner?.uid || null } : { winnerTeamId: winner?.teamId || null }),
          updatedAt: serverTimestamp()
        });

        // Award points for match win (1 point)
        if (winner) {
          const winnerUids = isSolo ? [winner.uid] : (currentTournament.teamParticipants?.find(tp => tp.teamId === winner.teamId)?.members || []);
          
          for (const wUid of winnerUids) {
            const winnerRef = doc(db, 'users', wUid);
            const winnerDoc = userSnaps.find(s => s.id === wUid);
            if (winnerDoc?.exists()) {
              const winnerData = winnerDoc.data() as UserProfile;
              const currentPoints = winnerData.points || 0;
              const currentQuarter = getCurrentQuarter();
              const quarterlyPoints = winnerData.quarterlyPoints || {};
              const currentQuarterPoints = quarterlyPoints[currentQuarter] || 0;

              transaction.update(winnerRef, {
                points: currentPoints + 1,
                [`quarterlyPoints.${currentQuarter}`]: currentQuarterPoints + 1
              });

              // Send notification to match winner
              const matchWinnerNotifRef = doc(collection(db, 'notifications'));
              transaction.set(matchWinnerNotifRef, {
                uid: wUid,
                title: 'Match Won!',
                message: `Congratulations! Your ${isSolo ? '' : 'team '}won your match in ${currentTournament.name}.`,
                type: 'match_win',
                status: 'unread',
                data: { tournamentId: id, matchId },
                createdAt: serverTimestamp()
              });
            }
          }
        }

        // Handle advancing winner for Knockout tournaments
        if (currentTournament.type === 'Knockout' && winner && !isTournamentCompleting) {
          const currentMatch = matchSnap.data() as Match;
          const matchNumber = currentMatch.matchNumber ?? parseInt(matchId.split('_m').pop() || '');
          
          if (!isNaN(matchNumber)) {
            const nextRound = currentMatch.round + 1;
            const nextMatchNumber = Math.floor((matchNumber - 1) / 2) + 1;
            const nextMatchId = `${id}_r${nextRound}_m${nextMatchNumber}`;
            const nextMatchRef = doc(db, 'matches', nextMatchId);
            
            const isParticipant1 = (matchNumber - 1) % 2 === 0;
            transaction.update(nextMatchRef, {
              [isParticipant1 ? (isSolo ? 'player1Uid' : 'team1Id') : (isSolo ? 'player2Uid' : 'team2Id')]: isSolo ? winner.uid : winner.teamId,
              updatedAt: serverTimestamp()
            });
          }
        }

        if (isTournamentCompleting) {
          transaction.update(tournamentRef, { 
            status: 'completed',
            ...(isSolo ? { winnerUid: finalWinnerId || null } : { winnerTeamId: finalWinnerId || null }),
            updatedAt: serverTimestamp()
          });

          // Award points for tournament win (5 points)
          if (finalWinnerId) {
            const winnerUids = isSolo ? [finalWinnerId] : (currentTournament.teamParticipants?.find(tp => tp.teamId === finalWinnerId)?.members || []);
            
            for (const wUid of winnerUids) {
              const winnerRef = doc(db, 'users', wUid);
              const winnerDoc = userSnaps.find(s => s.id === wUid);
              if (winnerDoc?.exists()) {
                const winnerData = winnerDoc.data() as UserProfile;
                const currentPoints = winnerData.points || 0;
                const currentQuarter = getCurrentQuarter();
                const quarterlyPoints = winnerData.quarterlyPoints || {};
                const currentQuarterPoints = quarterlyPoints[currentQuarter] || 0;

                transaction.update(winnerRef, {
                  points: currentPoints + 5,
                  [`quarterlyPoints.${currentQuarter}`]: currentQuarterPoints + 5
                });

                // Send notification to tournament winner
                const tournamentWinnerNotifRef = doc(collection(db, 'notifications'));
                transaction.set(tournamentWinnerNotifRef, {
                  uid: wUid,
                  title: 'Tournament Victory!',
                  message: `Amazing! You are the champion of ${currentTournament.name}!`,
                  type: 'tournament_win',
                  status: 'unread',
                  data: { tournamentId: id },
                  createdAt: serverTimestamp()
                });
              }
            }
          }
        }

        // Update user stats for everyone in this match
        userSnaps.forEach((userDoc) => {
          if (userDoc.exists()) {
            const userData = userDoc.data() as UserProfile;
            const uUid = userDoc.id;
            
            // Find which result this user belongs to
            let userResult;
            if (isSolo) {
              userResult = results.find(r => r.uid === uUid);
            } else {
              const teamId = currentTournament.teamParticipants?.find(tp => tp.members.includes(uUid))?.teamId;
              userResult = results.find(r => r.teamId === teamId);
            }

            if (userResult) {
              const isWinner = isSolo ? (userResult.uid === winner?.uid) : (userResult.teamId === winner?.teamId);
              const newWins = (userData.wins || 0) + (isWinner ? 1 : 0);
              const newTotal = (userData.totalMatches || 0) + 1;

              transaction.update(userDoc.ref, {
                totalMatches: newTotal,
                wins: newWins,
                losses: (userData.losses || 0) + (isWinner ? 0 : 1),
                winRate: (newWins / newTotal) * 100,
                lastUpdated: serverTimestamp()
              });
            }
          }
        });

        // Update team stats (for team tournaments)
        if (!isSolo) {
          const teamIds = results.map(r => r.teamId).filter(Boolean) as string[];
          const teamSnaps = await Promise.all(
            teamIds.map(tId => transaction.get(doc(db, 'teams', tId)))
          );

          teamSnaps.forEach((teamSnap) => {
            if (teamSnap.exists()) {
              const teamData = teamSnap.data() as Team;
              const tId = teamSnap.id;
              const teamResult = results.find(r => r.teamId === tId);

              if (teamResult) {
                const isWinner = teamResult.teamId === winner?.teamId;
                const newWins = (teamData.wins || 0) + (isWinner ? 1 : 0);
                const newTotal = (teamData.totalMatches || 0) + 1;

                transaction.update(teamSnap.ref, {
                  totalMatches: newTotal,
                  wins: newWins,
                  losses: (teamData.losses || 0) + (isWinner ? 0 : 1),
                  winRate: (newWins / newTotal) * 100,
                  lastUpdated: serverTimestamp()
                });
              }
            }
          });
        }

        // 6. Payout logic - ONLY if tournament is completing
        if (isTournamentCompleting) {
          // For teams, we split the prize among members
          finalResults.forEach((result) => {
            let totalPrizeAmount = 0;
            
            // Calculate prize based on position
            if (currentTournament.prizeType === 'Winner Takes All') {
              if (result.position === 1) totalPrizeAmount = currentTournament.prizePool;
            } else if (currentTournament.prizeType === 'Top-N Preset') {
              const pool = currentTournament.prizePool;
              if (currentTournament.prizePreset === 'Top 2') {
                if (result.position === 1) totalPrizeAmount = pool * 0.7;
                else if (result.position === 2) totalPrizeAmount = pool * 0.3;
              } else if (currentTournament.prizePreset === 'Top 3') {
                if (result.position === 1) totalPrizeAmount = pool * 0.5;
                else if (result.position === 2) totalPrizeAmount = pool * 0.3;
                else if (result.position === 3) totalPrizeAmount = pool * 0.2;
              } else if (currentTournament.prizePreset === 'Top 5') {
                if (result.position === 1) totalPrizeAmount = pool * 0.4;
                else if (result.position === 2) totalPrizeAmount = pool * 0.25;
                else if (result.position === 3) totalPrizeAmount = pool * 0.15;
                else if (result.position === 4) totalPrizeAmount = pool * 0.1;
                else if (result.position === 5) totalPrizeAmount = pool * 0.1;
              }
            } else if (currentTournament.prizeType === 'Custom' && currentTournament.customPrizes) {
              const customPrize = currentTournament.customPrizes[result.position - 1];
              if (customPrize) totalPrizeAmount = customPrize.amount;
            }

            // Add performance based prizes (per kill)
            if (currentTournament.perKillAmount) {
              totalPrizeAmount += (result.kills || 0) * currentTournament.perKillAmount;
            }

            if (totalPrizeAmount > 0) {
              const payoutUids = isSolo ? [result.uid] : (currentTournament.teamParticipants?.find(tp => tp.teamId === result.teamId)?.members || []);
              const prizePerMember = totalPrizeAmount / payoutUids.length;

              payoutUids.forEach(pUid => {
                const walletRef = doc(db, 'wallets', pUid);
                const walletSnap = walletSnaps.find(s => s.id === pUid);
                
                if (walletSnap && walletSnap.exists()) {
                  transaction.update(walletRef, {
                    balance: (walletSnap.data().balance || 0) + prizePerMember,
                    lastUpdated: serverTimestamp()
                  });
                } else {
                  transaction.set(walletRef, {
                    uid: pUid,
                    balance: prizePerMember,
                    lastUpdated: serverTimestamp()
                  });
                }

                // Create audit log for payout
                const userDoc = userSnaps.find(s => s.id === pUid);
                const username = userDoc?.exists() ? (userDoc.data() as UserProfile).username : 'Player';
                
                const payoutLogRef = doc(collection(db, 'audit_logs'));
                transaction.set(payoutLogRef, {
                  userId: pUid,
                  username,
                  type: 'balance_added',
                  details: `Tournament prize payout: ${currentTournament.name} (Position: ${result.position})`,
                  amount: prizePerMember,
                  metadata: { tournamentId: id, position: result.position, kills: result.kills },
                  timestamp: serverTimestamp(),
                  adminUid: user?.uid
                });

                // Send notification to user about payout
                const payoutNotifRef = doc(collection(db, 'notifications'));
                transaction.set(payoutNotifRef, {
                  uid: pUid,
                  title: 'Tournament Prize Received',
                  message: `You received ${currencySymbol}${prizePerMember.toLocaleString()} for your performance in "${currentTournament.name}".`,
                  type: 'payment_success',
                  status: 'unread',
                  data: { tournamentId: id, amount: prizePerMember, position: result.position },
                  createdAt: serverTimestamp()
                });
              });
            }
          });
        }
      });

      toast.success('Results saved and payouts completed!');
      setIsRecordingResults(false);
      setSelectedMatchId(null);
    } catch (error: any) {
      console.error('Detailed error saving results:', error);
      toast.error(`Failed to record results: ${error.message || 'Unknown error'}`);
    } finally {
      setSavingResults(false);
    }
  };

  const handleResetMatch = async (matchId: string) => {
    if (!id || !tournament || !isSuperAdmin || savingResults) return;
    if (!matchId) return;

    setSavingResults(true);
    try {
      await runTransaction(db, async (transaction) => {
        const matchRef = doc(db, 'matches', matchId);
        const matchSnap = await transaction.get(matchRef);
        if (!matchSnap.exists()) throw new Error('Match not found');
        const matchData = matchSnap.data() as Match;

        // Reset current match
        transaction.update(matchRef, {
          status: 'ongoing',
          results: deleteField(),
          winnerUid: deleteField(),
          winnerTeamId: deleteField(),
          updatedAt: serverTimestamp()
        });

        // If knockout, clear from next round
        if (tournament.type === 'Knockout') {
          const maxEntries = tournament.maxParticipants || 8;
          const bracketSize = Math.pow(2, Math.ceil(Math.log2(maxEntries)));
          const totalRounds = Math.log2(bracketSize);
          
          if (matchData.round < totalRounds) {
            const nextRound = matchData.round + 1;
            const nextMatchNumber = Math.floor(((matchData.matchNumber || 1) - 1) / 2) + 1;
            const nextMatchId = `${id}_r${nextRound}_m${nextMatchNumber}`;
            const nextMatchRef = doc(db, 'matches', nextMatchId);
            
            const isParticipant1 = ((matchData.matchNumber || 1) - 1) % 2 === 0;
            const fieldToClear = isParticipant1 
              ? (tournament.mode === 'Solo' ? 'player1Uid' : 'team1Id')
              : (tournament.mode === 'Solo' ? 'player2Uid' : 'team2Id');
              
            transaction.update(nextMatchRef, {
              [fieldToClear]: deleteField(),
              updatedAt: serverTimestamp()
            });
          }
        }
        
        // If tournament was completed, set it back to ongoing
        if (tournament.status === 'completed') {
          transaction.update(doc(db, 'tournaments', id), {
            status: 'ongoing',
            winnerUid: deleteField(),
            winnerTeamId: deleteField(),
            updatedAt: serverTimestamp()
          });
        }
      });

      toast.success('Match reset successfully');
      setMatchResults({});
      setSelectedMatchId(null);
    } catch (error: any) {
      console.error('Error resetting match:', error);
      toast.error(`Failed to reset match: ${error.message}`);
    } finally {
      setSavingResults(false);
    }
  };

  const handleSettleLabel = async () => {
    if (!id || !tournament || !isSuperAdmin || !selectedLabelToSettle || !settlementRecipientUid || isSettling) return;

    setIsSettling(true);
    try {
      await runTransaction(db, async (transaction) => {
        const tournamentRef = doc(db, 'tournaments', id);
        const walletRef = doc(db, 'wallets', settlementRecipientUid);
        const userRef = doc(db, 'users', settlementRecipientUid);

        // 1. Perform all reads first
        const tournamentSnap = await transaction.get(tournamentRef);
        const walletSnap = await transaction.get(walletRef);
        const userSnap = await transaction.get(userRef);

        if (!tournamentSnap.exists()) throw new Error('Tournament not found');
        
        const currentTournament = tournamentSnap.data() as Tournament;
        
        // Check if already settled
        if (currentTournament.settledLabels?.some(sl => sl.label === selectedLabelToSettle.label)) {
          throw new Error('This label has already been settled');
        }

        const amount = selectedLabelToSettle.amount;
        const username = userSnap.exists() ? (userSnap.data() as UserProfile).username : 'Player';

        // 2. Perform all writes after reads
        if (walletSnap.exists()) {
          transaction.update(walletRef, {
            balance: (walletSnap.data().balance || 0) + amount,
            lastUpdated: serverTimestamp()
          });
        } else {
          transaction.set(walletRef, {
            uid: settlementRecipientUid,
            balance: amount,
            lastUpdated: serverTimestamp()
          });
        }

        // Add to settledLabels
        const newSettledLabel = {
          label: selectedLabelToSettle.label,
          recipientUid: settlementRecipientUid,
          amount: amount,
          settledAt: new Date().toISOString()
        };

        transaction.update(tournamentRef, {
          settledLabels: arrayUnion(newSettledLabel)
        });

        // Audit log
        const auditLogRef = doc(collection(db, 'audit_logs'));
        transaction.set(auditLogRef, {
          userId: settlementRecipientUid,
          username,
          type: 'balance_added',
          details: `Tournament special award: ${selectedLabelToSettle.label} in ${currentTournament.name}`,
          amount: amount,
          metadata: { tournamentId: id, label: selectedLabelToSettle.label },
          timestamp: serverTimestamp(),
          adminUid: user?.uid
        });

        // Notification
        const notifRef = doc(collection(db, 'notifications'));
        transaction.set(notifRef, {
          uid: settlementRecipientUid,
          title: '🤑 Special Award Received!',
          message: `Congratulations! You received ${currencySymbol}${amount.toLocaleString()} for "${selectedLabelToSettle.label}" in ${currentTournament.name}.`,
          type: 'payment_success',
          status: 'unread',
          data: { tournamentId: id, amount, label: selectedLabelToSettle.label },
          createdAt: serverTimestamp()
        });
      });

      toast.success(`${selectedLabelToSettle.label} settled successfully!`);
      setIsSettlingLabel(false);
      setSelectedLabelToSettle(null);
      setSettlementRecipientUid('');
    } catch (error: any) {
      console.error('Settlement error:', error);
      toast.error(error.message || 'Failed to settle award');
    } finally {
      setIsSettling(false);
    }
  };

  const handleSeedTournament = async () => {
    if (!id || !tournament || !isSuperAdmin || seeding) return;
    
    const isSolo = tournament.mode === 'Solo';
    const participants = isSolo 
      ? [...(tournament.participants || [])]
      : [...(tournament.teamParticipants || [])];

    if (participants.length < 2) {
      toast.error(`Need at least 2 ${isSolo ? 'players' : 'teams'} to seed!`);
      return;
    }

    setSeeding(true);
    try {
      // Shuffle participants for random seeding
      const shuffled = [...participants].sort(() => Math.random() - 0.5);
      
      await runTransaction(db, async (transaction) => {
        if (tournament.type === 'Battle Royale') {
          const matchId = `${id}_r1_m1`;
          const matchData: any = {
            id: matchId,
            tournamentId: id,
            round: 1,
            matchNumber: 1,
            status: 'pending',
            createdAt: serverTimestamp(),
          };

          if (isSolo) {
            matchData.participants = tournament.participants;
          } else {
            matchData.teamParticipants = tournament.teamParticipants?.map(tp => tp.teamId);
          }

          transaction.set(doc(db, 'matches', matchId), matchData);
        } else if (tournament.type === 'Round Robin') {
          let matchCount = 1;
          for (let i = 0; i < shuffled.length; i++) {
            for (let j = i + 1; j < shuffled.length; j++) {
              const matchId = `${id}_r1_m${matchCount}`;
              const matchData: any = {
                id: matchId,
                tournamentId: id,
                round: 1,
                matchNumber: matchCount,
                status: 'pending',
                createdAt: serverTimestamp()
              };

              if (isSolo) {
                matchData.player1Uid = shuffled[i] as string;
                matchData.player2Uid = shuffled[j] as string;
              } else {
                matchData.team1Id = (shuffled[i] as TeamParticipant).teamId;
                matchData.team2Id = (shuffled[j] as TeamParticipant).teamId;
              }

              transaction.set(doc(db, 'matches', matchId), matchData);
              matchCount++;
            }
          }
        } else if (tournament.type === 'Swiss') {
          for (let i = 0; i < shuffled.length; i += 2) {
            const matchNumber = Math.floor(i / 2) + 1;
            const matchId = `${id}_r1_m${matchNumber}`;
            const matchData: any = {
              id: matchId,
              tournamentId: id,
              round: 1,
              matchNumber,
              status: 'pending',
              createdAt: serverTimestamp()
            };

            if (shuffled[i + 1]) {
              if (isSolo) {
                matchData.player1Uid = shuffled[i] as string;
                matchData.player2Uid = shuffled[i + 1] as string;
              } else {
                matchData.team1Id = (shuffled[i] as TeamParticipant).teamId;
                matchData.team2Id = (shuffled[i + 1] as TeamParticipant).teamId;
              }
            } else {
              matchData.status = 'verified';
              if (isSolo) {
                matchData.player1Uid = shuffled[i] as string;
                matchData.winnerUid = shuffled[i] as string;
              } else {
                matchData.team1Id = (shuffled[i] as TeamParticipant).teamId;
                matchData.winnerTeamId = (shuffled[i] as TeamParticipant).teamId;
              }
            }
            transaction.set(doc(db, 'matches', matchId), matchData);
          }
        } else {
          // Knockout (default)
          const maxEntries = tournament.maxParticipants || (shuffled.length > 0 ? shuffled.length : 8);
          // Calculate the smallest power of 2 that is >= maxEntries
          const bracketSize = Math.pow(2, Math.ceil(Math.log2(maxEntries)));
          const totalRounds = Math.log2(bracketSize);
          const knockoutMatches: Record<string, any> = {};
          
          // 1. Create all match objects for the entire bracket structure
          for (let r = 1; r <= totalRounds; r++) {
            const matchesInRound = bracketSize / Math.pow(2, r);
            for (let m = 1; m <= matchesInRound; m++) {
              const matchId = `${id}_r${r}_m${m}`;
              knockoutMatches[matchId] = {
                id: matchId,
                tournamentId: id,
                round: r,
                matchNumber: m,
                status: 'pending',
                createdAt: serverTimestamp()
              };
            }
          }

          // 2. Fill Round 1 with the actual participants
          const matchesInR1 = bracketSize / 2;
          for (let m = 1; m <= matchesInR1; m++) {
            const matchId = `${id}_r1_m${m}`;
            const p1Index = (m - 1) * 2;
            const p2Index = p1Index + 1;
            
            if (isSolo) {
              if (shuffled[p1Index]) knockoutMatches[matchId].player1Uid = shuffled[p1Index] as string;
              if (shuffled[p2Index]) knockoutMatches[matchId].player2Uid = shuffled[p2Index] as string;
            } else {
              if (shuffled[p1Index]) knockoutMatches[matchId].team1Id = (shuffled[p1Index] as TeamParticipant).teamId;
              if (shuffled[p2Index]) knockoutMatches[matchId].team2Id = (shuffled[p2Index] as TeamParticipant).teamId;
            }
          }

          // 3. Process byes and advancements round by round
          for (let r = 1; r <= totalRounds; r++) {
            const matchesInRound = bracketSize / Math.pow(2, r);
            for (let m = 1; m <= matchesInRound; m++) {
              const matchId = `${id}_r${r}_m${m}`;
              const match = knockoutMatches[matchId];
              
              const p1 = isSolo ? match.player1Uid : match.team1Id;
              const p2 = isSolo ? match.player2Uid : match.team2Id;
              
              // Determine if this match is a bye
              if (p1 && !p2) {
                // Only P1 exists, so P1 advances
                match.status = 'verified';
                if (isSolo) match.winnerUid = p1;
                else match.winnerTeamId = p1;
              } else if (!p1 && p2) {
                // Only P2 exists, so P2 advances
                match.status = 'verified';
                if (isSolo) match.winnerUid = p2;
                else match.winnerTeamId = p2;
              } else if (!p1 && !p2) {
                // Empty match - stays pending, but we should check if it's the final
                // If it's empty, nobody advances.
              }
              
              // Advance winner if verified and not the final round
              if (match.status === 'verified' && r < totalRounds) {
                const winnerId = isSolo ? match.winnerUid : match.winnerTeamId;
                const nextRound = r + 1;
                const nextMatchNumber = Math.floor((m - 1) / 2) + 1;
                const nextMatchId = `${id}_r${nextRound}_m${nextMatchNumber}`;
                const nextMatch = knockoutMatches[nextMatchId];
                
                if (nextMatch) {
                  const isSlot1 = (m - 1) % 2 === 0;
                  if (isSolo) {
                    if (isSlot1) nextMatch.player1Uid = winnerId;
                    else nextMatch.player2Uid = winnerId;
                  } else {
                    if (isSlot1) nextMatch.team1Id = winnerId;
                    else nextMatch.team2Id = winnerId;
                  }
                }
              }
            }
          }

          // 4. Write all matches to transaction
          Object.entries(knockoutMatches).forEach(([matchId, matchData]) => {
            transaction.set(doc(db, 'matches', matchId), matchData);
          });
        }
      });
      toast.success('Tournament seeded successfully!');
    } catch (error) {
      console.error('Seeding error:', error);
      toast.error('Failed to seed tournament');
    } finally {
      setSeeding(false);
    }
  };

  const handleClearSeeds = async () => {
    if (!id || !tournament || !isSuperAdmin || seeding) return;
    
    setSeeding(true);
    try {
      const q = query(collection(db, 'matches'), where('tournamentId', '==', id));
      const snapshot = await getDocs(q);
      
      const batch = writeBatch(db);
      snapshot.docs.forEach(doc => {
        batch.delete(doc.ref);
      });
      
      await batch.commit();
      toast.success('Seeds cleared successfully!');
    } catch (error) {
      console.error('Clear seeds error:', error);
      toast.error('Failed to clear seeds');
    } finally {
      setSeeding(false);
    }
  };

  useEffect(() => {
    if (!id) return;

    const unsubTournament = onSnapshot(doc(db, 'tournaments', id), async (docSnap) => {
      try {
        if (docSnap.exists()) {
          const tData = { id: docSnap.id, ...docSnap.data() } as Tournament;
          setTournament(tData);

          // Fetch participant profiles
          const allParticipantUids = new Set<string>();
          if (tData.participants) {
            tData.participants.forEach(uid => allParticipantUids.add(uid));
          }
          if (tData.teamParticipants) {
            tData.teamParticipants.forEach(tp => {
              tp.members.forEach(uid => allParticipantUids.add(uid));
            });
          }

          if (allParticipantUids.size > 0) {
            const profiles: UserProfile[] = [];
            const accounts: Record<string, GameAccount> = {};
            const uids = Array.from(allParticipantUids);
            
            // Fetch in batches of 30 due to Firestore 'in' query limit
            const batches = [];
            for (let i = 0; i < uids.length; i += 30) {
              batches.push(uids.slice(i, i + 30));
            }

            // First find the game ID by name to fetch game accounts
            try {
              const gamesSnap = await getDocs(query(collection(db, 'games'), where('name', '==', tData.gameTitle)));
              let gameId = '';
              if (!gamesSnap.empty) {
                gameId = gamesSnap.docs[0].id;
                setCurrentGame({ id: gamesSnap.docs[0].id, ...gamesSnap.docs[0].data() } as Game);
              }

              for (const batch of batches) {
                try {
                  const q = query(collection(db, 'users'), where('uid', 'in', batch));
                  const snap = await getDocs(q);
                  snap.forEach(doc => profiles.push(doc.data() as UserProfile));

                  if (gameId) {
                    const accQ = query(
                      collection(db, 'game_accounts'), 
                      where('gameId', '==', gameId),
                      where('uid', 'in', batch)
                    );
                    const accSnap = await getDocs(accQ);
                    accSnap.forEach(doc => {
                      const acc = { id: doc.id, ...doc.data() } as GameAccount;
                      accounts[acc.uid] = acc;
                    });
                  }
                } catch (err) {
                  console.error("Error fetching batch profiles/accounts:", err);
                }
              }
            } catch (err) {
              console.error("Error fetching game for accounts:", err);
            }
            
            // Sort profiles: for Solo, follow participants order; for Team, just keep all
            let orderedProfiles = profiles;
            if (tData.mode === 'Solo' && tData.participants) {
              orderedProfiles = tData.participants
                .map(uid => profiles.find(p => p.uid === uid))
                .filter(Boolean) as UserProfile[];
            }
            
            // Deduplicate to prevent duplicate keys in list rendering (e.g. mock-user-id)
            const seenUids = new Set<string>();
            orderedProfiles = orderedProfiles.filter(p => {
              if (seenUids.has(p.uid)) return false;
              seenUids.add(p.uid);
              return true;
            });
              
            setParticipantProfiles(orderedProfiles);
            setParticipantGameAccounts(accounts);
          } else {
            setParticipantProfiles([]);
            setParticipantGameAccounts({});
          }

          // Fetch organization details
          if (tData.orgId) {
            try {
              const orgSnap = await getDoc(doc(db, 'organizations', tData.orgId));
              if (orgSnap.exists()) {
                setOrganization({ id: orgSnap.id, ...orgSnap.data() } as Organization);
              }
            } catch (err) {
              console.error("Error fetching organization:", err);
            }
          }

          // Fetch user's game account for this game
          if (user) {
            try {
              // First find the game ID by name
              const gamesSnap = await getDocs(query(collection(db, 'games'), where('name', '==', tData.gameTitle)));
              if (!gamesSnap.empty) {
                const gameId = gamesSnap.docs[0].id;
                const accountSnap = await getDocs(query(
                  collection(db, 'game_accounts'),
                  where('uid', '==', user.uid),
                  where('gameId', '==', gameId)
                ));
                if (!accountSnap.empty) {
                  setGameAccount({ id: accountSnap.docs[0].id, ...accountSnap.docs[0].data() } as GameAccount);
                }
              }
            } catch (err) {
              console.error("Error fetching user game account:", err);
            }
          }
        }
      } catch (err) {
        console.error("Tournament snapshot error:", err);
      } finally {
        setLoading(false);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `tournaments/${id}`);
      setLoading(false);
    });

    const qMatches = query(
      collection(db, 'matches'),
      where('tournamentId', '==', id),
      orderBy('round', 'asc')
    );
    const unsubMatches = onSnapshot(qMatches, (snapshot) => {
      setMatches(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Match)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'matches');
    });

    return () => {
      unsubTournament();
      unsubMatches();
    };
  }, [id, user]);

  useEffect(() => {
    if (!id || activeTab !== 'chat') return;

    const qChat = query(
      collection(db, 'chats'),
      where('tournamentId', '==', id),
      orderBy('timestamp', 'asc')
    );
    const unsubChat = onSnapshot(qChat, (snapshot) => {
      setMessages(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ChatMessage)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'chats');
    });

    return () => unsubChat();
  }, [id, activeTab]);

  useEffect(() => {
    if (!user) {
      setUserTeams([]);
      return;
    }

    const q = query(collection(db, 'teams'), where('members', 'array-contains', user.uid));
    const unsub = onSnapshot(q, (snapshot) => {
      setUserTeams(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Team)));
    });

    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (selectedTeam) {
      const fetchProfiles = async () => {
        const profiles: UserProfile[] = [];
        const batches = [];
        for (let i = 0; i < selectedTeam.members.length; i += 30) {
          batches.push(selectedTeam.members.slice(i, i + 30));
        }
        for (const batch of batches) {
          const q = query(collection(db, 'users'), where('uid', 'in', batch));
          const snap = await getDocs(q);
          snap.forEach(doc => profiles.push(doc.data() as UserProfile));
        }
        setTeamMemberProfiles(profiles);
      };
      fetchProfiles();
    } else {
      setTeamMemberProfiles([]);
    }
  }, [selectedTeam]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newMessage.trim() || !id) return;

    try {
      await addDoc(collection(db, 'chats'), {
        tournamentId: id,
        senderUid: user.uid,
        senderName: profile?.username || 'Player',
        message: newMessage.trim(),
        timestamp: serverTimestamp(),
      });
      setNewMessage('');
    } catch (error) {
      console.error("Chat error:", error);
    }
  };

  const handleRegister = async () => {
    if (!user) {
      navigate('/login', { state: { from: { pathname: window.location.pathname } } });
      return;
    }
    if (!id || !tournament || registering) return;
    
    // Check if already registered
    const isRegistered = tournament.mode === 'Solo' 
      ? tournament.participants?.includes(user.uid)
      : tournament.teamParticipants?.some(tp => tp.members.includes(user.uid));

    if (isRegistered) {
      toast.error("You are already registered for this tournament!");
      return;
    }

    // Check for max participants
    const currentCount = tournament.mode === 'Solo' 
      ? (tournament.participants?.length || 0)
      : (tournament.teamParticipants?.length || 0);

    if (currentCount >= tournament.maxParticipants) {
      toast.error("Tournament is full!");
      return;
    }

    // Check for game account
    const gameKey = tournament.gameTitle.toLowerCase().replace(/\s/g, '');
    if ((gameKey === 'freefire' || gameKey === 'freefiremax') && !gameAccount) {
      setIsLinkModalOpen(true);
      return;
    }

    // Check for sufficient balance
    const totalFee = calculateTotalFee(tournament.entryFee, revenueSettings);
    if (!wallet || wallet.balance < totalFee) {
      setIsInsufficientBalanceModalOpen(true);
      return;
    }

    if (tournament.mode !== 'Solo') {
      if (userTeams.length === 0) {
        toast.error("You need to be in a team to join this tournament!");
        return;
      }
      setIsTeamSelectModalOpen(true);
    } else {
      setIsRegisterConfirmModalOpen(true);
    }
  };

  const confirmRegistration = async () => {
    if (!user || !id || !tournament || registering) return;
    setIsRegisterConfirmModalOpen(false);
    setIsTeamSelectModalOpen(false);
    setRegistering(true);
    try {
      const totalFee = calculateTotalFee(tournament.entryFee, revenueSettings);
      // Deduct balance
      const walletRef = doc(db, 'wallets', user.uid);
      await updateDoc(walletRef, {
        balance: wallet!.balance - totalFee,
        lastUpdated: new Date().toISOString()
      });

      // Add to participants
      const tournamentRef = doc(db, 'tournaments', id);
      if (tournament.mode === 'Solo') {
        await updateDoc(tournamentRef, {
          participants: arrayUnion(user.uid)
        });
      } else {
        const teamParticipant: TeamParticipant = {
          teamId: selectedTeam!.id,
          teamName: selectedTeam!.name,
          teamLogo: selectedTeam!.avatar,
          members: tournament.mode === 'Team' ? selectedTeam!.members : selectedMembers,
          registeredBy: user.uid,
          registeredAt: serverTimestamp(),
          paidAmount: totalFee
        };
        await updateDoc(tournamentRef, {
          teamParticipants: arrayUnion(teamParticipant)
        });
      }

      // Log activity
      await logActivity(
        user.uid,
        profile?.username || 'Player',
        'tournament_join',
        `Joined tournament "${tournament.name}"${tournament.mode !== 'Solo' ? ` with team ${selectedTeam?.name}` : ''}`,
        tournament.entryFee,
        { 
          tournamentId: id, 
          tournamentName: tournament.name, 
          ...(selectedTeam?.id ? { teamId: selectedTeam.id } : {}) 
        }
      );

      // Send notification to user
      await sendNotification(
        user.uid,
        '🎮 Tournament Joined',
        `You have successfully joined "${tournament.name}". ${currencySymbol}${tournament.entryFee.toLocaleString()} has been deducted from your wallet.`,
        'general',
        { tournamentId: id, amount: tournament.entryFee }
      );

      toast.success("Registered successfully!");
      setSelectedTeam(null);
      setSelectedMembers([]);
    } catch (error) {
      console.error("Registration error:", error);
      toast.error("Failed to register. Please try again.");
    } finally {
      setRegistering(false);
    }
  };

  const handleRemoveParticipant = (participantUid: string) => {
    if (!id || !isSuperAdmin) return;
    if (tournament?.status !== 'upcoming') {
      toast.error("Cannot remove participants after tournament has started. No refunds will be provided.");
      return;
    }
    setParticipantToRemove(participantUid);
    setIsRemoveParticipantConfirmModalOpen(true);
  };

  const confirmRemoveParticipant = async () => {
    if (!id || !isSuperAdmin || !participantToRemove) return;
    const participantUid = participantToRemove;
    setIsRemoveParticipantConfirmModalOpen(false);

    try {
      let refundedAmount = 0;
      let tournamentName = '';
      let refundRecipientUid = participantToRemove;

      await runTransaction(db, async (transaction) => {
        const tournamentRef = doc(db, 'tournaments', id);
        const tournamentDoc = await transaction.get(tournamentRef);
        
        if (!tournamentDoc.exists()) {
          throw new Error("Tournament not found");
        }

        const tournamentData = tournamentDoc.data() as Tournament;
        tournamentName = tournamentData.name;

        // If it's a team, find the registrant to refund
        if (tournamentData.mode !== 'Solo') {
          const teamParticipant = tournamentData.teamParticipants?.find(tp => tp.teamId === participantToRemove);
          if (teamParticipant) {
            refundedAmount = teamParticipant.paidAmount || calculateTotalFee(tournamentData.entryFee, revenueSettings);
            if (teamParticipant.registeredBy) {
              refundRecipientUid = teamParticipant.registeredBy;
            } else {
              // Fallback to team owner if registeredBy is missing
              const teamRef = doc(db, 'teams', participantToRemove);
              const teamSnap = await transaction.get(teamRef);
              if (teamSnap.exists()) {
                refundRecipientUid = teamSnap.data().ownerUid;
              }
            }
          } else {
            refundedAmount = calculateTotalFee(tournamentData.entryFee, revenueSettings);
          }
        } else {
          refundedAmount = calculateTotalFee(tournamentData.entryFee, revenueSettings);
        }

        // Get recipient's wallet to update balance
        const walletRef = doc(db, 'wallets', refundRecipientUid);
        const walletDoc = await transaction.get(walletRef);

        if (!walletDoc.exists()) {
          transaction.set(walletRef, {
            uid: refundRecipientUid,
            balance: refundedAmount,
            lastUpdated: new Date().toISOString()
          });
        } else {
          const currentBalance = walletDoc.data().balance || 0;
          transaction.update(walletRef, {
            balance: currentBalance + refundedAmount,
            lastUpdated: new Date().toISOString()
          });
        }

        // Remove from tournament participants
        if (tournamentData.mode === 'Solo') {
          transaction.update(tournamentRef, {
            participants: arrayRemove(participantToRemove)
          });
        } else {
          const updatedTeamParticipants = (tournamentData.teamParticipants || []).filter(tp => tp.teamId !== participantToRemove);
          transaction.update(tournamentRef, {
            teamParticipants: updatedTeamParticipants
          });
        }

        // Send notification to user about refund
        const refundNotifRef = doc(collection(db, 'notifications'));
        transaction.set(refundNotifRef, {
          uid: refundRecipientUid,
          title: 'Tournament Refund',
          message: `You have been removed from "${tournamentName}" and your entry fee of ${currencySymbol}${refundedAmount.toLocaleString()} has been refunded.`,
          type: 'general',
          status: 'unread',
          data: { tournamentId: id, amount: refundedAmount },
          createdAt: serverTimestamp()
        });
      });

      // Get participant's name for better logging
      let participantName = participantToRemove;
      if (tournament?.mode === 'Solo') {
        const participantProfile = participantProfiles.find(p => p.uid === participantToRemove);
        participantName = participantProfile?.username || participantToRemove;
      } else {
        const teamParticipant = tournament?.teamParticipants?.find(tp => tp.teamId === participantToRemove);
        participantName = teamParticipant?.teamName || participantToRemove;
      }

      // Log activity after successful transaction
      await logActivity(
        user!.uid,
        profile?.username || 'Admin',
        'tournament_participant_removed',
        `Removed ${tournament?.mode === 'Solo' ? 'participant' : 'team'} ${participantName} from tournament "${tournamentName}" and refunded ${refundedAmount}`,
        refundedAmount,
        { 
          tournamentId: id, 
          tournamentName: tournamentName,
          participantId: participantToRemove,
          participantName: participantName,
          refundedTo: refundRecipientUid
        }
      );

      toast.success('Participant removed and refunded');
    } catch (error) {
      console.error("Removal error:", error);
      toast.error('Failed to remove participant');
    } finally {
      setParticipantToRemove(null);
    }
  };

  const calculateNextStartDate = (currentStart: string, frequency: string, recurringDays?: string[]) => {
    const date = parseISO(currentStart);
    switch (frequency) {
      case '1h': return addHours(date, 1).toISOString();
      case '3h': return addHours(date, 3).toISOString();
      case '6h': return addHours(date, 6).toISOString();
      case 'daily': return addDays(date, 1).toISOString();
      case '2days': return addDays(date, 2).toISOString();
      case 'weekly':
        if (!recurringDays || recurringDays.length === 0) return addDays(date, 7).toISOString();
        // Simple logic: find the next day in the list
        const daysMap: { [key: string]: number } = { 'Sun': 0, 'Mon': 1, 'Tue': 2, 'Wed': 3, 'Thu': 4, 'Fri': 5, 'Sat': 6 };
        const targetDays = recurringDays.map(d => daysMap[d]).sort();
        const currentDay = date.getDay();
        const nextTargetDay = targetDays.find(d => d > currentDay) ?? targetDays[0];
        // This is a bit complex for a simple switch, but let's use nextDay from date-fns
        // nextDay(date, dayIndex) returns the next occurrence of that day
        return nextDay(date, nextTargetDay as any).toISOString();
      default: return addDays(date, 1).toISOString();
    }
  };

  const handleStatusChange = async (newStatus: 'ongoing' | 'completed') => {
    if (!id || !tournament || !isSuperAdmin) return;
    
    setUpdatingStatus(true);
    try {
      const tournamentRef = doc(db, 'tournaments', id);
      await updateDoc(tournamentRef, { status: newStatus });

      // Handle recurring logic
      if (newStatus === 'completed' && tournament.isRecurring && !tournament.nextOccurrenceCreated) {
        const nextStart = calculateNextStartDate(tournament.startDate, tournament.frequency || 'daily', tournament.recurringDays);
        const nextRegStart = calculateNextStartDate(tournament.registrationStartDate || tournament.startDate, tournament.frequency || 'daily', tournament.recurringDays);
        const nextRegDeadline = calculateNextStartDate(tournament.registrationDeadline || tournament.startDate, tournament.frequency || 'daily', tournament.recurringDays);
        const nextEnd = calculateNextStartDate(tournament.endDate || tournament.startDate, tournament.frequency || 'daily', tournament.recurringDays);
        
        // Create next tournament
        const { id: _, ...tournamentData } = tournament;
        await addDoc(collection(db, 'tournaments'), {
          ...tournamentData,
          name: `${tournament.name} (Next)`,
          startDate: nextStart,
          registrationStartDate: nextRegStart,
          registrationDeadline: nextRegDeadline,
          endDate: nextEnd,
          participants: [],
          status: 'upcoming',
          nextOccurrenceCreated: false,
          createdAt: new Date().toISOString(),
        });

        // Mark current as having created the next one
        await updateDoc(tournamentRef, { nextOccurrenceCreated: true });
        toast.success('Tournament completed and next occurrence scheduled!');
      } else {
        toast.success(`Tournament marked as ${newStatus}`);
      }
    } catch (error) {
      console.error("Status update error:", error);
      toast.error('Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) return <div className="py-20 text-center text-white/40">Loading tournament...</div>;
  if (!tournament) return <div className="py-20 text-center text-white/40">Tournament not found.</div>;

  const isRegistered = user ? tournament.participants?.includes(user.uid) : false;

  return (
    <div className="space-y-8">
      {/* Completion Bar */}
      {tournament.status === 'completed' && (
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-emerald-500 text-black py-4 px-8 rounded-3xl flex items-center justify-between font-black tracking-tight shadow-lg shadow-emerald-500/20"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6" />
            <span>Tournament Completed! Results are verified and prizes distributed.</span>
          </div>
        </motion.div>
      )}

      {/* Header */}
      <div className="relative h-64 md:h-80 rounded-3xl overflow-hidden border border-white/5">
        <img 
          src={tournament.banner || `https://image1.challengermode.com/85dc5d49-668b-4b8d-4dbb-08db5bcb0207_2400_600`} 
          alt={tournament.name}
          className="w-full h-full object-cover opacity-40"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] to-transparent" />
        <div className="absolute bottom-8 left-8 right-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-4">
            <div className="flex gap-2">
              <span className="px-3 py-1 bg-emerald-500 text-black text-[10px] font-black rounded-full uppercase">
                {tournament.gameTitle}
              </span>
              <span className="px-3 py-1 bg-white/10 text-white text-[10px] font-black rounded-full uppercase">
                {tournament.mode}
              </span>
              {tournament.isRecurring && (
                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-400 text-[10px] font-black rounded-full uppercase flex items-center gap-1">
                  <Repeat className="w-3 h-3" />
                  Recurring
                </span>
              )}
            </div>
            <div className="flex items-center gap-6">
              {tournament.logo && (
                <div className="w-20 h-20 md:w-24 md:h-24 bg-white/5 rounded-3xl overflow-hidden border border-white/10 flex-shrink-0">
                  <img 
                    src={tournament.logo} 
                    alt={tournament.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              <h1 className="text-4xl md:text-6xl font-black tracking-tight leading-none text-white">
                {tournament.name}
              </h1>
            </div>
          </div>
          <div className="flex gap-4">
            {isSuperAdmin && (
              <div className="flex gap-2">
                {tournament.status === 'upcoming' && (
                  <>
                    <button
                      onClick={handleSeedTournament}
                      disabled={seeding || matches.length > 0}
                      className={`px-6 py-3 text-white text-xs font-black rounded-xl transition-all flex items-center gap-2 ${
                        matches.length > 0 ? 'bg-white/10 text-white/40' : 'bg-indigo-500 hover:bg-indigo-400'
                      }`}
                    >
                      <Repeat className="w-4 h-4" />
                      {seeding ? 'Seeding...' : 'Seed Now'}
                    </button>
                    {matches.length > 0 && (
                      <button
                        onClick={() => setIsClearSeedsConfirmOpen(true)}
                        disabled={seeding}
                        className="px-6 py-3 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-xs font-black rounded-xl transition-all flex items-center gap-2 border border-red-500/20"
                      >
                        <X className="w-4 h-4" />
                        Clear Seeds
                      </button>
                    )}
                    <button
                      onClick={() => handleStatusChange('ongoing')}
                      disabled={updatingStatus || matches.length === 0}
                      className={`px-6 py-3 text-white text-xs font-black rounded-xl transition-all flex items-center gap-2 ${
                        matches.length === 0 ? 'bg-white/10 text-white/40' : 'bg-blue-500 hover:bg-blue-400'
                      }`}
                    >
                      <Play className="w-4 h-4" />
                      Start Tournament
                    </button>
                  </>
                )}
                {tournament.status === 'ongoing' && (
                  <button
                    onClick={() => handleStatusChange('completed')}
                    disabled={updatingStatus}
                    className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black rounded-xl transition-all flex items-center gap-2"
                  >
                    <CheckCircle className="w-4 h-4" />
                    Complete Tournament
                  </button>
                )}
              </div>
            )}
            <button className="p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 transition-all text-white">
              <Share2 className="w-5 h-5" />
            </button>
            <button
              onClick={handleRegister}
              disabled={registering || isRegistered || tournament.status !== 'upcoming'}
              className={`px-8 py-4 text-xs font-black rounded-xl transition-all shadow-lg flex items-center gap-2 ${
                isRegistered || tournament.status !== 'upcoming'
                  ? 'bg-white/10 text-white/40 cursor-default' 
                  : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20 active:scale-95'
              }`}
            >
              {registering ? (
                <div className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
              ) : isRegistered ? (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  Registered
                </>
              ) : tournament.status !== 'upcoming' ? (
                'Registration Closed'
              ) : (
                'Register Now'
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/5 gap-8">
        {[
          { id: 'info', label: 'Information', icon: Info },
          { id: 'participants', label: 'Participants', icon: Users },
          { id: 'bracket', label: 'Bracket', icon: Trophy },
          { id: 'results', label: 'Results', icon: CheckCircle, hide: tournament.status === 'upcoming' || tournament.status === 'cancelled' },
          { id: 'chat', label: 'Live Chat', icon: MessageSquare },
        ].filter(t => !t.hide).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-2 pb-4 text-sm font-bold uppercase tracking-wider transition-all relative ${
              activeTab === tab.id ? 'text-emerald-500' : 'text-white/40 hover:text-white'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
            {activeTab === tab.id && (
              <motion.div
                layoutId="activeTab"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500"
              />
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <AnimatePresence mode="wait">
            {activeTab === 'info' && (
              <motion.div
                key="info"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="space-y-8"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div className="p-6 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                    <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Prize Pool</p>
                    <p className="text-3xl font-black text-emerald-500">{currencySymbol}{tournament.prizePool}</p>
                  </div>
                  <div className="p-6 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                    <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Entry Fee</p>
                    <div className="space-y-1">
                      <p className="text-3xl font-black text-white">{currencySymbol}{calculateTotalFee(tournament.entryFee, revenueSettings)}</p>
                      {calculatePlatformFee(tournament.entryFee, revenueSettings) > 0 && (
                        <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">
                          Incl. {currencySymbol}{calculatePlatformFee(tournament.entryFee, revenueSettings)} Platform Fee
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="p-6 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                    <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest">Format</p>
                    <p className="text-3xl font-black text-white">{tournament.type}</p>
                  </div>
                </div>

                {/* Prize Distribution Section */}
                <div className="p-8 bg-white/5 border border-white/5 rounded-3xl space-y-6">
                  <div className="flex items-center gap-3 text-emerald-500">
                    <DollarSign className="w-5 h-5" />
                    <h4 className="text-lg font-bold uppercase tracking-tight">Prize Distribution</h4>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-4">
                      <p className="text-[10px] text-white/40 font-black uppercase tracking-widest">Model: {tournament.prizeType || 'Winner Takes All'}</p>
                      
                      {(!tournament.prizeType || tournament.prizeType === 'Winner Takes All') && (
                        <div className="flex items-center justify-between p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl">
                          <span className="font-bold text-white">Winner</span>
                          <span className="font-black text-emerald-500">100% ({currencySymbol}{tournament.prizePool})</span>
                        </div>
                      )}

                      {tournament.prizeType === 'Top-N Preset' && (
                        <div className="space-y-2">
                          <p className="text-xs font-bold text-white/60 mb-2">Preset: {tournament.prizePreset}</p>
                          {tournament.prizePreset === 'Top 2' && [
                            { rank: '1st', pct: 70 },
                            { rank: '2nd', pct: 30 }
                          ].map(p => (
                            <div key={p.rank} className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                              <span className="text-sm font-bold text-white/60">{p.rank}</span>
                              <span className="text-sm font-black text-emerald-500">{p.pct}% ({currencySymbol}{(tournament.prizePool * p.pct / 100).toFixed(0)})</span>
                            </div>
                          ))}
                          {tournament.prizePreset === 'Top 3' && [
                            { rank: '1st', pct: 50 },
                            { rank: '2nd', pct: 30 },
                            { rank: '3rd', pct: 20 }
                          ].map(p => (
                            <div key={p.rank} className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                              <span className="text-sm font-bold text-white/60">{p.rank}</span>
                              <span className="text-sm font-black text-emerald-500">{p.pct}% ({currencySymbol}{(tournament.prizePool * p.pct / 100).toFixed(0)})</span>
                            </div>
                          ))}
                          {tournament.prizePreset === 'Top 5' && [
                            { rank: '1st', pct: 40 },
                            { rank: '2nd', pct: 25 },
                            { rank: '3rd', pct: 15 },
                            { rank: '4th', pct: 10 },
                            { rank: '5th', pct: 10 }
                          ].map(p => (
                            <div key={p.rank} className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                              <span className="text-sm font-bold text-white/60">{p.rank}</span>
                              <span className="text-sm font-black text-emerald-500">{p.pct}% ({currencySymbol}{(tournament.prizePool * p.pct / 100).toFixed(0)})</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {tournament.prizeType === 'Custom' && tournament.customPrizes && (
                        <div className="space-y-2">
                          {tournament.customPrizes.map((p, i) => (
                            <div key={i} className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                              <span className="text-sm font-bold text-white/60">{p.label}</span>
                              <span className="text-sm font-black text-emerald-500">{currencySymbol}{p.amount}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {tournament.prizeType === 'Performance Based' && (
                        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-white">Per Kill Reward</span>
                            <span className="font-black text-emerald-500">{currencySymbol}{tournament.perKillAmount}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {tournament.customLabels && tournament.customLabels.length > 0 && (
                      <div className="space-y-4">
                        <p className="text-[10px] text-white/40 font-black uppercase tracking-widest">Special Awards</p>
                        <div className="space-y-2">
                          {tournament.customLabels.map((l, i) => {
                            const settled = tournament.settledLabels?.find(sl => sl.label === l.label);
                            const recipient = settled ? participantProfiles.find(p => p.uid === settled.recipientUid) : null;
                            
                            return (
                              <div key={i} className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-sm font-bold text-white/60">{l.label}</span>
                                  <span className="text-sm font-black text-emerald-500">{currencySymbol}{l.amount}</span>
                                </div>
                                {settled && (
                                  <div className="flex items-center gap-3 p-2 bg-emerald-500/5 rounded-xl border border-emerald-500/10">
                                    <div className="w-8 h-8 rounded-lg bg-white/10 overflow-hidden">
                                      {recipient?.avatar ? (
                                        <img src={recipient.avatar} alt={recipient.username} className="w-full h-full object-cover" />
                                      ) : (
                                        <User className="w-4 h-4 text-white/20 m-auto" />
                                      )}
                                    </div>
                                    <div>
                                      <p className="text-xs font-bold text-white">{recipient?.username || 'Unknown'}</p>
                                      <p className="text-[8px] text-emerald-500/60 uppercase font-black tracking-widest">Winner</p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="prose prose-invert max-w-none">
                  <h3 className="text-2xl font-bold uppercase tracking-tight text-white">Rules & Regulations</h3>
                  <p className="text-white/60 leading-relaxed">
                    Welcome to the {tournament.name}. Please ensure you follow all rules to maintain competitive integrity.
                  </p>
                  <ul className="list-disc list-inside text-white/60 space-y-2">
                    <li>Be present 15 minutes before the match start time.</li>
                    <li>Submit match proof (screenshot/video) within 10 minutes of completion.</li>
                    <li>Toxic behavior will result in immediate disqualification.</li>
                    <li>Admins have the final say in all disputes.</li>
                  </ul>
                </div>

                {tournament.announcement && (
                  <div className="p-8 bg-emerald-500/5 border border-emerald-500/10 rounded-3xl space-y-4">
                    <div className="flex items-center gap-3 text-emerald-500">
                      <AlertCircle className="w-5 h-5" />
                      <h4 className="text-lg font-bold uppercase tracking-tight">Announcement</h4>
                    </div>
                    <p className="text-white/80 leading-relaxed whitespace-pre-wrap">{tournament.announcement}</p>
                    {tournament.helpline && (
                      <div className="pt-4 border-t border-white/5 flex items-center gap-2 text-sm">
                        <span className="text-white/40 uppercase font-bold tracking-widest">Helpline:</span>
                        <span className="text-emerald-500 font-bold">{tournament.helpline}</span>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'results' && (
              <motion.div
                key="results"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="space-y-8"
              >
                {isRecordingResults ? (
                  <div className="p-8 bg-white/5 border border-white/10 rounded-3xl space-y-8">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-2xl font-bold uppercase tracking-tight text-white">Record Match Results</h3>
                        <p className="text-sm text-white/40 mt-1">Enter kills and positions for all participants</p>
                      </div>
                      <button 
                        onClick={() => setIsRecordingResults(false)}
                        className="p-2 hover:bg-white/10 rounded-xl transition-all text-white/60"
                      >
                        <X className="w-6 h-6" />
                      </button>
                    </div>

                    <div className="space-y-4">
                      {tournament.mode === 'Solo' ? (
                        (selectedMatchId ? 
                          participantProfiles.filter(p => {
                            const match = matches.find(m => m.id === selectedMatchId);
                            return match?.participants?.includes(p.uid) || match?.player1Uid === p.uid || match?.player2Uid === p.uid;
                          }) : 
                          participantProfiles
                        ).map((p) => (
                          <div key={p.uid} className="p-6 bg-white/5 border border-white/10 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                            <div className="flex items-center gap-4">
                              <div className="w-12 h-12 rounded-xl bg-white/10 overflow-hidden">
                                {p.avatar && <img src={p.avatar} alt={p.username} className="w-full h-full object-cover" />}
                              </div>
                              <div>
                                <p className="font-bold text-white">{p.username}</p>
                                <p className="text-[10px] text-white/40 uppercase font-black tracking-widest">Player</p>
                              </div>
                            </div>

                            <div className="flex items-center gap-4">
                              <div className="space-y-1">
                                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Kills</label>
                                <input 
                                  type="number" 
                                  min="0"
                                  placeholder="0"
                                  value={matchResults[p.uid]?.kills ?? ''}
                                  onChange={(e) => setMatchResults(prev => ({
                                    ...prev,
                                    [p.uid]: { ...prev[p.uid], kills: parseInt(e.target.value) || 0 }
                                  }))}
                                  className="w-24 bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:border-emerald-500/50 outline-none"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Position</label>
                                <input 
                                  type="number" 
                                  min="1"
                                  placeholder="Pos"
                                  value={matchResults[p.uid]?.position ?? ''}
                                  onChange={(e) => setMatchResults(prev => ({
                                    ...prev,
                                    [p.uid]: { ...prev[p.uid], position: parseInt(e.target.value) || 0 }
                                  }))}
                                  className="w-24 bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:border-emerald-500/50 outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        (selectedMatchId ?
                          tournament.teamParticipants?.filter(tp => {
                            const match = matches.find(m => m.id === selectedMatchId);
                            return match?.teamParticipants?.includes(tp.teamId) || match?.team1Id === tp.teamId || match?.team2Id === tp.teamId;
                          }) :
                          tournament.teamParticipants || []
                        ).map((tp) => (
                          <div key={tp.teamId} className="p-6 bg-white/5 border border-white/10 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                            <div className="flex items-center gap-4">
                              <div className="w-12 h-12 rounded-xl bg-white/10 overflow-hidden">
                                {tp.teamLogo && <img src={tp.teamLogo} alt={tp.teamName} className="w-full h-full object-cover" />}
                              </div>
                              <div>
                                <p className="font-bold text-white">{tp.teamName}</p>
                                <p className="text-[10px] text-white/40 uppercase font-black tracking-widest">Team</p>
                              </div>
                            </div>

                            <div className="flex items-center gap-4">
                              <div className="space-y-1">
                                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Kills</label>
                                <input 
                                  type="number" 
                                  min="0"
                                  placeholder="0"
                                  value={matchResults[tp.teamId]?.kills ?? ''}
                                  onChange={(e) => setMatchResults(prev => ({
                                    ...prev,
                                    [tp.teamId]: { ...prev[tp.teamId], kills: parseInt(e.target.value) || 0 }
                                  }))}
                                  className="w-24 bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:border-emerald-500/50 outline-none"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Position</label>
                                <input 
                                  type="number" 
                                  min="1"
                                  placeholder="Pos"
                                  value={matchResults[tp.teamId]?.position ?? ''}
                                  onChange={(e) => setMatchResults(prev => ({
                                    ...prev,
                                    [tp.teamId]: { ...prev[tp.teamId], position: parseInt(e.target.value) || 0 }
                                  }))}
                                  className="w-24 bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:border-emerald-500/50 outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                      <div className="flex justify-end gap-4 pt-4">
                        <button 
                          onClick={() => {
                            setIsRecordingResults(false);
                            setSelectedMatchId(null);
                          }}
                          className="px-6 py-3 bg-white/5 hover:bg-white/10 text-white text-xs font-black rounded-xl transition-all"
                        >
                          Cancel
                        </button>
                        <button 
                          onClick={() => handleSaveResults(selectedMatchId || matches[0]?.id)}
                          disabled={savingResults || !canSubmit()}
                          className={`px-8 py-3 text-xs font-black rounded-xl transition-all shadow-lg ${
                            savingResults || !canSubmit()
                              ? 'bg-white/10 text-white/20 cursor-not-allowed'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20 active:scale-95'
                          }`}
                        >
                          {savingResults ? 'Saving...' : 'Submit Results'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-8 bg-white/5 border border-white/10 rounded-3xl space-y-8">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center">
                            <Trophy className="w-6 h-6 text-emerald-500" />
                          </div>
                          <div>
                            <h3 className="text-2xl font-bold uppercase tracking-tight text-white">Match Results</h3>
                            <p className="text-sm text-white/40 mt-1">Final standings and scores</p>
                          </div>
                        </div>
                        {isSuperAdmin && tournament.status === 'ongoing' && (
                          <button 
                            onClick={() => setIsRecordingResults(true)}
                            className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black rounded-xl transition-all flex items-center gap-2"
                          >
                            <Repeat className="w-4 h-4" />
                            Update Score
                          </button>
                        )}
                      </div>

                      {matches.every(m => m.status !== 'verified') && !isSuperAdmin && (!tournament.settledLabels || tournament.settledLabels.length === 0) ? (
                        <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl space-y-4">
                          <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto">
                            <AlertCircle className="w-8 h-8 text-white/20" />
                          </div>
                          <div className="space-y-1">
                            <p className="text-white font-bold uppercase tracking-tight">Results Pending</p>
                            <p className="text-white/40 text-sm max-w-xs mx-auto">Results are not yet updated. Please wait for sometime.</p>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-6">
                          {/* Winner Announcement if tournament is completed */}
                          {tournament.status === 'completed' && (tournament.winnerUid || tournament.winnerTeamId) && (
                            <div className="p-8 bg-emerald-500/10 border border-emerald-500/20 rounded-3xl flex flex-col items-center text-center space-y-4">
                              <div className="w-20 h-20 bg-emerald-500 rounded-full flex items-center justify-center shadow-lg shadow-emerald-500/40">
                                <Trophy className="w-10 h-10 text-black" />
                              </div>
                              <div>
                                <h4 className="text-3xl font-black text-white uppercase tracking-tighter italic">Tournament Winner</h4>
                                {tournament.winnerUid ? (
                                  <Link 
                                    to={`/profile/${tournament.winnerUid}`}
                                    className="text-emerald-400 font-black text-xl uppercase mt-2 hover:text-emerald-300 transition-colors block"
                                  >
                                    {participantProfiles.find(p => p.uid === tournament.winnerUid)?.username || 'Unknown Champion'}
                                  </Link>
                                ) : (
                                  <p className="text-emerald-400 font-black text-xl uppercase mt-2">
                                    {tournament.teamParticipants?.find(tp => tp.teamId === tournament.winnerTeamId)?.teamName || 'Unknown Team'}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Special Awards Settlement Section */}
                          {tournament.customLabels && tournament.customLabels.length > 0 && (isSuperAdmin || (tournament.settledLabels && tournament.settledLabels.length > 0)) && (
                            <div className="p-8 bg-white/5 border border-white/10 rounded-3xl space-y-6">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  <Trophy className="w-5 h-5 text-emerald-500" />
                                  <h4 className="text-lg font-bold uppercase tracking-tight text-white">Special Awards</h4>
                                </div>
                                <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">
                                  {tournament.settledLabels?.length || 0} / {tournament.customLabels.length} Settled
                                </span>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {tournament.customLabels.map((label, idx) => {
                                  const settled = tournament.settledLabels?.find(sl => sl.label === label.label);
                                  if (!settled && !isSuperAdmin) return null;
                                  
                                  const recipient = settled ? participantProfiles.find(p => p.uid === settled.recipientUid) : null;

                                  return (
                                    <div key={idx} className={`p-6 rounded-2xl border transition-all ${
                                      settled ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-white/5 border-white/10'
                                    }`}>
                                      <div className="flex items-center justify-between mb-4">
                                        <div>
                                          <p className="text-sm font-black text-white uppercase tracking-tight">{label.label}</p>
                                          <p className="text-xs font-bold text-emerald-500">{currencySymbol}{label.amount.toLocaleString()}</p>
                                        </div>
                                        {settled ? (
                                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                                        ) : (
                                          isSuperAdmin && tournament.status === 'completed' && (
                                            <button
                                              onClick={() => {
                                                setSelectedLabelToSettle(label);
                                                setIsSettlingLabel(true);
                                              }}
                                              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-[10px] font-black uppercase rounded-xl transition-all"
                                            >
                                              Settle Now
                                            </button>
                                          )
                                        )}
                                      </div>

                                      {settled && (
                                        <div className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
                                          <div className="w-8 h-8 rounded-lg bg-white/10 overflow-hidden">
                                            {recipient?.avatar ? (
                                              <img src={recipient.avatar} alt={recipient.username} className="w-full h-full object-cover" />
                                            ) : (
                                              <User className="w-4 h-4 text-white/20 m-auto" />
                                            )}
                                          </div>
                                          <div>
                                            <p className="text-xs font-bold text-white">{recipient?.username || 'Unknown'}</p>
                                            <p className="text-[8px] text-white/40 uppercase tracking-widest">Recipient</p>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Match Results List */}
                          <div className="space-y-4">
                            {matches.filter(m => m.status === 'verified').map((match, index) => (
                              <div key={match.id} className="p-6 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between">
                                <div className="flex items-center gap-8">
                                  <div className="w-12 h-12 bg-white/5 rounded-xl flex items-center justify-center border border-white/10">
                                    <span className="text-xs font-black text-white/40 uppercase">M{index + 1}</span>
                                  </div>
                                  <div className="flex -space-x-4">
                                    {Array.from(new Set([match.player1Uid, match.player2Uid].filter(Boolean))).map(uid => {
                                      const p = participantProfiles.find(prof => prof.uid === uid);
                                      return (
                                        <div key={uid} className="w-12 h-12 rounded-xl border-2 border-[#0a0a0a] bg-white/10 overflow-hidden">
                                          {p?.avatar && <img src={p.avatar} alt={p.username} className="w-full h-full object-cover" />}
                                        </div>
                                      );
                                    })}
                                    {tournament.mode !== 'Solo' && [match.team1Id, match.team2Id].filter(Boolean).map(tId => {
                                      const tp = tournament.teamParticipants?.find(tp => tp.teamId === tId);
                                      return (
                                        <div key={tId} className="w-12 h-12 rounded-xl border-2 border-[#0a0a0a] bg-white/10 overflow-hidden">
                                          {tp?.teamLogo && <img src={tp.teamLogo} alt={tp.teamName} className="w-full h-full object-cover" />}
                                        </div>
                                      );
                                    })}
                                  </div>
                                  <div>
                                    <p className="text-sm font-black text-white uppercase tracking-tight">
                                      {tournament.mode === 'Solo' ? (
                                        <>
                                          {participantProfiles.find(p => p.uid === match.player1Uid)?.username || 'TBD'} vs {participantProfiles.find(p => p.uid === match.player2Uid)?.username || 'TBD'}
                                        </>
                                      ) : (
                                        <>
                                          {tournament.teamParticipants?.find(tp => tp.teamId === match.team1Id)?.teamName || 'TBD'} vs {tournament.teamParticipants?.find(tp => tp.teamId === match.team2Id)?.teamName || 'TBD'}
                                        </>
                                      )}
                                    </p>
                                    <p className="text-[10px] text-white/40 uppercase font-black tracking-widest mt-1">Match {index + 1} • Round {match.round} • Verified</p>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <p className="text-xs font-black text-emerald-500 uppercase">Match Winner</p>
                                  {match.winnerUid ? (
                                    <Link 
                                      to={`/profile/${match.winnerUid}`}
                                      className="text-sm font-bold text-white hover:text-emerald-500 transition-colors"
                                    >
                                      {participantProfiles.find(p => p.uid === match.winnerUid)?.username || '-'}
                                    </Link>
                                  ) : match.winnerTeamId ? (
                                    <p className="text-sm font-bold text-white">
                                      {tournament.teamParticipants?.find(tp => tp.teamId === match.winnerTeamId)?.teamName || '-'}
                                    </p>
                                  ) : (
                                    <p className="text-sm font-bold text-white">-</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'participants' && (
              <motion.div
                key="participants"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-2xl font-bold uppercase tracking-tight text-white">
                    {tournament.mode === 'Solo' ? 'Registered Players' : 'Registered Teams'}
                  </h3>
                  <span className="px-3 py-1 bg-white/5 border border-white/10 rounded-full text-[10px] font-black text-white/40 uppercase tracking-widest">
                    {tournament.mode === 'Solo' 
                      ? `${tournament.participants?.length || 0} Total`
                      : `${tournament.teamParticipants?.length || 0} Total`}
                  </span>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-3xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 bg-white/5">
                          <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest w-16">ID</th>
                          <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">
                            {tournament.mode === 'Solo' ? 'Player' : 'Team'}
                          </th>
                          <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">
                            {tournament.mode === 'Solo' ? 'In-Game Name' : 'Members'}
                          </th>
                          <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">
                            {tournament.mode === 'Solo' ? 'UID' : 'Status'}
                          </th>
                          {isSuperAdmin && <th className="px-6 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {tournament.mode === 'Solo' ? (
                          participantProfiles.length > 0 ? (
                            participantProfiles.map((p, index) => (
                              <tr key={p.uid} className="group hover:bg-white/[0.02] transition-colors">
                                <td className="px-6 py-4">
                                  <span className="text-xs font-black text-white/20">#{index + 1}</span>
                                </td>
                                <td className="px-6 py-4">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/10 border border-white/5">
                                      {p.avatar ? (
                                        <img src={p.avatar} alt={p.username} className="w-full h-full object-cover" />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center">
                                          <User className="w-5 h-5 text-white/20" />
                                        </div>
                                      )}
                                    </div>
                                    <span className="font-bold text-sm text-white">{p.username}</span>
                                  </div>
                                </td>
                                <td className="px-6 py-4">
                                  <span className="text-sm font-medium text-white/60">
                                    {participantGameAccounts[p.uid]?.nickname || '-'}
                                  </span>
                                </td>
                                <td className="px-6 py-4">
                                  <span className="text-xs font-mono text-white/40">
                                    {participantGameAccounts[p.uid]?.gameUid || '-'}
                                  </span>
                                </td>
                                {isSuperAdmin && (
                                  <td className="px-6 py-4 text-right">
                                    <button
                                      onClick={() => handleRemoveParticipant(p.uid)}
                                      disabled={tournament.status !== 'upcoming'}
                                      className={`p-2 rounded-lg transition-all ${
                                        tournament.status !== 'upcoming' 
                                          ? 'opacity-20 cursor-not-allowed' 
                                          : 'text-white/20 hover:text-red-500 hover:bg-red-500/10'
                                      }`}
                                      title={tournament.status !== 'upcoming' ? "Cannot remove participants after tournament starts" : "Remove Participant"}
                                    >
                                      <UserMinus className="w-4 h-4" />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={isSuperAdmin ? 5 : 4} className="py-20 text-center">
                                <Users className="w-12 h-12 text-white/10 mx-auto mb-4" />
                                <p className="text-white/40 font-medium uppercase tracking-widest text-xs">No participants registered yet.</p>
                              </td>
                            </tr>
                          )
                        ) : (
                          tournament.teamParticipants && tournament.teamParticipants.length > 0 ? (
                            tournament.teamParticipants.map((tp, index) => (
                              <React.Fragment key={tp.teamId}>
                                <tr 
                                  className="group hover:bg-white/[0.02] transition-colors cursor-pointer"
                                  onClick={() => setExpandedTeams(prev => ({ ...prev, [tp.teamId]: !prev[tp.teamId] }))}
                                >
                                  <td className="px-6 py-4">
                                    <span className="text-xs font-black text-white/20">#{index + 1}</span>
                                  </td>
                                  <td className="px-6 py-4">
                                    <div className="flex items-center gap-3">
                                      <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/10 border border-white/5">
                                        {tp.teamLogo ? (
                                          <img src={tp.teamLogo} alt={tp.teamName} className="w-full h-full object-cover" />
                                        ) : (
                                          <div className="w-full h-full flex items-center justify-center">
                                            <Users className="w-5 h-5 text-white/20" />
                                          </div>
                                        )}
                                      </div>
                                      <span className="font-bold text-sm text-white">{tp.teamName}</span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4">
                                    <span className="text-sm font-medium text-white/60">
                                      {tp.members.length} Members
                                    </span>
                                  </td>
                                  <td className="px-6 py-4">
                                    <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest bg-emerald-500/10 px-2 py-0.5 rounded-full">
                                      Registered
                                    </span>
                                  </td>
                                  {isSuperAdmin && (
                                    <td className="px-6 py-4 text-right">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleRemoveParticipant(tp.teamId);
                                        }}
                                        disabled={tournament.status !== 'upcoming'}
                                        className={`p-2 rounded-lg transition-all ${
                                          tournament.status !== 'upcoming' 
                                            ? 'opacity-20 cursor-not-allowed' 
                                            : 'text-white/20 hover:text-red-500 hover:bg-red-500/10'
                                        }`}
                                      >
                                        <UserMinus className="w-4 h-4" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                                {expandedTeams[tp.teamId] && (
                                  <tr>
                                    <td colSpan={isSuperAdmin ? 5 : 4} className="px-6 py-4 bg-white/[0.01]">
                                      <div className="rounded-2xl border border-white/5 overflow-hidden">
                                        <table className="w-full text-left">
                                          <thead className="bg-white/5">
                                            <tr>
                                              <th className="px-4 py-2 text-[8px] font-black text-white/20 uppercase tracking-widest">Player</th>
                                              <th className="px-4 py-2 text-[8px] font-black text-white/20 uppercase tracking-widest">In-Game Name</th>
                                              <th className="px-4 py-2 text-[8px] font-black text-white/20 uppercase tracking-widest">UID</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-white/5">
                                            {tp.members.map(uid => {
                                              const p = participantProfiles.find(profile => profile.uid === uid);
                                              return (
                                                <tr key={uid}>
                                                  <td className="px-4 py-3">
                                                    <div className="flex items-center gap-2">
                                                      <div className="w-6 h-6 rounded-lg bg-white/10 overflow-hidden">
                                                        {p?.avatar ? (
                                                          <img src={p.avatar} alt={p.username} className="w-full h-full object-cover" />
                                                        ) : (
                                                          <User className="w-3 h-3 text-white/20 m-auto" />
                                                        )}
                                                      </div>
                                                      <span className="text-xs font-bold text-white/60">{p?.username || 'Unknown'}</span>
                                                    </div>
                                                  </td>
                                                  <td className="px-4 py-3 text-xs text-white/40">{participantGameAccounts[uid]?.nickname || '-'}</td>
                                                  <td className="px-4 py-3 text-xs text-white/40 font-mono">{participantGameAccounts[uid]?.gameUid || '-'}</td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={isSuperAdmin ? 5 : 4} className="py-20 text-center">
                                <Users className="w-12 h-12 text-white/10 mx-auto mb-4" />
                                <p className="text-white/40 font-medium uppercase tracking-widest text-xs">No teams registered yet.</p>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'bracket' && (
              <motion.div
                key="bracket"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="space-y-8"
              >
                {matches.length > 0 ? (
                  <div className="space-y-12">
                    {tournament.type === 'Battle Royale' ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {matches.map((match) => (
                          <motion.div
                            key={match.id}
                            whileHover={{ scale: 1.01 }}
                            className={`p-6 bg-[#111] border rounded-3xl space-y-6 transition-all cursor-pointer shadow-xl ${
                              match.status === 'verified' ? 'border-emerald-500/20' : 'border-white/5 hover:border-emerald-500/40'
                            }`}
                            onClick={() => {
                              setSelectedMatchId(match.id);
                              if (isSuperAdmin && match.status !== 'verified') {
                                setActiveTab('results');
                                setIsRecordingResults(true);
                                if (match.results) {
                                  const results: Record<string, { kills: number, position: number }> = {};
                                  match.results.forEach(r => {
                                    results[r.uid] = { kills: r.kills, position: r.position };
                                  });
                                  setMatchResults(results);
                                } else {
                                  setMatchResults({});
                                }
                              }
                            }}
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <h4 className="text-sm font-black text-white uppercase tracking-tight">Battle Royale Match</h4>
                                <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest mt-1">Round {match.round}</p>
                              </div>
                              <div className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
                                match.status === 'verified' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-white/5 text-white/40'
                              }`}>
                                {match.status}
                              </div>
                            </div>

                            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2 scrollbar-hide">
                              {tournament.mode === 'Solo' ? (
                                Array.from(new Set(match.participants || tournament.participants || [])).map((uid, idx) => {
                                  const profile = participantProfiles.find(p => p.uid === uid);
                                  const result = match.results?.find(r => r.uid === uid);
                                  return (
                                    <div key={uid} className="flex items-center justify-between p-3 bg-white/5 rounded-2xl">
                                      <div className="flex items-center gap-3">
                                        <span className="text-[10px] font-black text-white/20 w-4">#{idx + 1}</span>
                                        <div className="w-8 h-8 rounded-lg bg-white/10 overflow-hidden border border-white/5">
                                          {profile?.avatar ? (
                                            <img src={profile.avatar} alt={profile.username} className="w-full h-full object-cover" />
                                          ) : (
                                            <div className="w-full h-full flex items-center justify-center">
                                              <User className="w-4 h-4 text-white/20" />
                                            </div>
                                          )}
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-white">{profile?.username || 'Unknown'}</p>
                                          <p className="text-[10px] text-white/40">{participantGameAccounts[uid]?.nickname || '-'}</p>
                                        </div>
                                      </div>
                                      {result && (
                                        <div className="text-right">
                                          <p className="text-[10px] font-black text-emerald-500">{result.points} PTS</p>
                                          <p className="text-[8px] font-bold text-white/20 uppercase tracking-widest">Pos: {result.position} | Kills: {result.kills}</p>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })
                              ) : (
                                (match.teamParticipants || tournament.teamParticipants?.map(tp => tp.teamId) || []).map((teamId, idx) => {
                                  const team = tournament.teamParticipants?.find(tp => tp.teamId === teamId);
                                  const result = match.results?.find(r => r.teamId === teamId);
                                  return (
                                    <div key={teamId} className="flex items-center justify-between p-3 bg-white/5 rounded-2xl">
                                      <div className="flex items-center gap-3">
                                        <span className="text-[10px] font-black text-white/20 w-4">#{idx + 1}</span>
                                        <div className="w-8 h-8 rounded-lg bg-white/10 overflow-hidden border border-white/5">
                                          {team?.teamLogo ? (
                                            <img src={team.teamLogo} alt={team.teamName} className="w-full h-full object-cover" />
                                          ) : (
                                            <div className="w-full h-full flex items-center justify-center">
                                              <Users className="w-4 h-4 text-white/20" />
                                            </div>
                                          )}
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-white">{team?.teamName || 'Unknown Team'}</p>
                                          <p className="text-[10px] text-white/40">{team?.members.length} Members</p>
                                        </div>
                                      </div>
                                      {result && (
                                        <div className="text-right">
                                          <p className="text-[10px] font-black text-emerald-500">{result.points} PTS</p>
                                          <p className="text-[8px] font-bold text-white/20 uppercase tracking-widest">Pos: {result.position} | Kills: {result.kills}</p>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })
                              )}
                            </div>

                            <div className="pt-4 border-t border-white/5 flex items-center justify-between">
                              <span className="text-[10px] font-bold text-white/20 uppercase tracking-widest">
                                {(match.participants || tournament.participants).length} Participants
                              </span>
                              <button className="text-[10px] font-black text-emerald-500 uppercase tracking-widest hover:underline">
                                View Details
                              </button>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    ) : (
                      /* Enhanced Bracket View for Knockout/Swiss/Round Robin */
                      <div className="flex gap-16 overflow-x-auto pb-12 scrollbar-hide">
                        {(() => {
                          const maxEntries = tournament.maxParticipants || 8;
                          const bracketSize = Math.pow(2, Math.ceil(Math.log2(maxEntries)));
                          const totalRounds = Math.ceil(Math.log2(maxEntries));
                          
                          return Array.from({ length: totalRounds }, (_, i) => i + 1).map(round => {
                            const roundMatches = matches.filter(m => m.round === round);
                            
                            // Don't skip rounds in knockout tournaments to show the full progression
                            if (roundMatches.length === 0 && tournament.type !== 'Knockout') return null;
                            
                            return (
                              <div key={round} className="flex-shrink-0 w-[320px] space-y-8 relative">
                                <div className="flex items-center justify-between px-4">
                                  <h4 className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">
                                    {tournament.type === 'Knockout' ? (
                                      (() => {
                                        const participantsInRound = bracketSize / Math.pow(2, round - 1);
                                        if (participantsInRound === 2) return 'Final';
                                        if (participantsInRound === 4) return 'Semi Final';
                                        if (participantsInRound === 8) return 'Quarter Final';
                                        return `Round of ${participantsInRound}`;
                                      })()
                                    ) : `Round ${round}`}
                                  </h4>
                                  <span className="text-[10px] font-bold text-white/20">{roundMatches.length} Matches</span>
                                </div>

                                <div className="space-y-12 relative">
                                  {roundMatches.map((match, matchIdx) => {
                                  const isSolo = tournament.mode === 'Solo';
                                  const p1 = isSolo ? participantProfiles.find(p => p.uid === match.player1Uid) : null;
                                  const p2 = isSolo ? participantProfiles.find(p => p.uid === match.player2Uid) : null;
                                  const t1 = !isSolo ? tournament.teamParticipants?.find(tp => tp.teamId === match.team1Id) : null;
                                  const t2 = !isSolo ? tournament.teamParticipants?.find(tp => tp.teamId === match.team2Id) : null;
                                  
                                  const winnerId = isSolo ? match.winnerUid : match.winnerTeamId;
                                  const participant1Id = isSolo ? match.player1Uid : match.team1Id;
                                  const participant2Id = isSolo ? match.player2Uid : match.team2Id;
                                  
                                  return (
                                    <div key={match.id} className="relative">
                                      {/* Bracket Connectors (only for Knockout) */}
                                      {tournament.type === 'Knockout' && round > 1 && (
                                        <div className="absolute -left-8 top-1/2 -translate-y-1/2 w-8 h-px bg-white/10" />
                                      )}
                                      
                                      <motion.div 
                                        whileHover={{ scale: 1.02 }}
                                        className={`group relative p-4 bg-[#111] border rounded-2xl space-y-3 transition-all cursor-pointer shadow-xl ${
                                          match.status === 'verified' ? 'border-emerald-500/20' : 'border-white/5 hover:border-emerald-500/40'
                                        }`}
                                        onClick={() => {
                                          setSelectedMatchId(match.id);
                                          if (isSuperAdmin && match.status !== 'verified') {
                                            setActiveTab('results');
                                            setIsRecordingResults(true);
                                            if (match.results) {
                                              const results: Record<string, { kills: number, position: number }> = {};
                                              match.results.forEach(r => {
                                                results[r.teamId || r.uid] = { kills: r.kills, position: r.position };
                                              });
                                              setMatchResults(results);
                                            } else {
                                              setMatchResults({});
                                            }
                                          }
                                        }}
                                      >
                                        <div className="space-y-1">
                                          {/* Participant 1 */}
                                          <div className={`flex items-center justify-between p-2.5 rounded-xl transition-colors ${winnerId === participant1Id ? 'bg-emerald-500/10' : 'bg-white/5'}`}>
                                            <div className="flex items-center gap-3">
                                              <div className="w-7 h-7 rounded-lg bg-white/10 overflow-hidden border border-white/5">
                                                {isSolo ? (
                                                  p1?.avatar ? (
                                                    <img src={p1.avatar} alt={p1.username} className="w-full h-full object-cover" />
                                                  ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                      <User className="w-4 h-4 text-white/20" />
                                                    </div>
                                                  )
                                                ) : (
                                                  t1?.teamLogo ? (
                                                    <img src={t1.teamLogo} alt={t1.teamName} className="w-full h-full object-cover" />
                                                  ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                      <Users className="w-4 h-4 text-white/20" />
                                                    </div>
                                                  )
                                                )}
                                              </div>
                                              <div>
                                                <p className={`text-xs font-black uppercase tracking-tight ${winnerId === participant1Id ? 'text-emerald-400' : 'text-white/60'}`}>
                                                  {isSolo ? (p1?.username || 'TBD') : (t1?.teamName || 'TBD')}
                                                </p>
                                                <p className="text-[8px] text-white/20">
                                                  {isSolo ? (participantGameAccounts[match.player1Uid || '']?.nickname || '-') : `${t1?.members.length || 0} Members`}
                                                </p>
                                              </div>
                                            </div>
                                            {match.status === 'verified' && (
                                              <span className="text-[10px] font-black text-white/40">
                                                {match.results?.find(r => (isSolo ? r.uid === match.player1Uid : r.teamId === match.team1Id))?.points || 0}
                                              </span>
                                            )}
                                          </div>
                                          
                                          <div className="flex items-center justify-center py-1">
                                            <div className="h-px flex-1 bg-white/5" />
                                            <span className="px-2 text-[8px] font-black text-white/10 uppercase tracking-widest">VS</span>
                                            <div className="h-px flex-1 bg-white/5" />
                                          </div>

                                          {/* Participant 2 */}
                                          <div className={`flex items-center justify-between p-2.5 rounded-xl transition-colors ${winnerId === participant2Id ? 'bg-emerald-500/10' : 'bg-white/5'}`}>
                                            <div className="flex items-center gap-3">
                                              <div className="w-7 h-7 rounded-lg bg-white/10 overflow-hidden border border-white/5">
                                                {isSolo ? (
                                                  p2?.avatar ? (
                                                    <img src={p2.avatar} alt={p2.username} className="w-full h-full object-cover" />
                                                  ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                      <User className="w-4 h-4 text-white/20" />
                                                    </div>
                                                  )
                                                ) : (
                                                  t2?.teamLogo ? (
                                                    <img src={t2.teamLogo} alt={t2.teamName} className="w-full h-full object-cover" />
                                                  ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                      <Users className="w-4 h-4 text-white/20" />
                                                    </div>
                                                  )
                                                )}
                                              </div>
                                              <div>
                                                <p className={`text-xs font-black uppercase tracking-tight ${winnerId === participant2Id ? 'text-emerald-400' : 'text-white/60'}`}>
                                                  {isSolo ? (p2?.username || 'TBD') : (t2?.teamName || 'TBD')}
                                                </p>
                                                <p className="text-[8px] text-white/20">
                                                  {isSolo ? (participantGameAccounts[match.player2Uid || '']?.nickname || '-') : `${t2?.members.length || 0} Members`}
                                                </p>
                                              </div>
                                            </div>
                                            {match.status === 'verified' && (
                                              <span className="text-[10px] font-black text-white/40">
                                                {match.results?.find(r => (isSolo ? r.uid === match.player2Uid : r.teamId === match.team2Id))?.points || 0}
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        {/* Match Info Footer */}
                                        <div className="pt-3 border-t border-white/5 flex items-center justify-between">
                                          <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full ${
                                            match.status === 'verified' ? 'bg-emerald-500/20 text-emerald-400' : 
                                            match.status === 'ongoing' ? 'bg-blue-500/20 text-blue-400' :
                                            'bg-white/10 text-white/40'
                                          }`}>
                                            {match.status}
                                          </span>
                                          {winnerId && (
                                            <div className="flex items-center gap-1">
                                              <Trophy className="w-3 h-3 text-emerald-500" />
                                              <span className="text-[8px] font-black text-emerald-500 uppercase">Winner</span>
                                            </div>
                                          )}
                                        </div>
                                      </motion.div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                  <div className="py-20 text-center border border-dashed border-white/10 rounded-3xl space-y-6">
                    <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto">
                      <Trophy className="w-10 h-10 text-white/10" />
                    </div>
                    <div className="space-y-2">
                      <p className="text-white font-bold text-xl uppercase tracking-tight">No Brackets Generated</p>
                      <p className="text-white/40 text-sm max-w-xs mx-auto">Brackets will be generated once registration closes and the tournament is seeded.</p>
                    </div>
                    {isSuperAdmin && tournament.status === 'upcoming' && (
                      <button
                        onClick={handleSeedTournament}
                        disabled={seeding}
                        className="px-8 py-4 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black rounded-2xl transition-all flex items-center gap-2 mx-auto shadow-lg shadow-emerald-500/20"
                      >
                        <Repeat className={`w-4 h-4 ${seeding ? 'animate-spin' : ''}`} />
                        {seeding ? 'Seeding...' : 'Seed Tournament Now'}
                      </button>
                    )}
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'chat' && (
              <motion.div
                key="chat"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="h-[600px] flex flex-col bg-white/5 rounded-3xl border border-white/5 overflow-hidden shadow-none"
              >
                <div className="p-4 border-b border-white/5 bg-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                    <span className="text-xs font-bold uppercase tracking-widest text-white">Tournament Chat</span>
                  </div>
                  <span className="text-[10px] text-white/40 font-medium">{messages.length} messages</span>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                  {messages.map((msg) => (
                    <div key={msg.id} className={`flex flex-col ${msg.senderUid === user?.uid ? 'items-end' : 'items-start'}`}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-bold text-white/40 uppercase">{msg.senderName}</span>
                        {msg.timestamp && (
                          <span className="text-[10px] text-white/20">
                            {safeFormat(msg.timestamp.toDate ? msg.timestamp.toDate() : msg.timestamp, 'HH:mm')}
                          </span>
                        )}
                      </div>
                      <div className={`px-4 py-2 rounded-2xl text-sm max-w-[80%] ${
                        msg.senderUid === user?.uid 
                          ? 'bg-emerald-500 text-black font-medium rounded-tr-none' 
                          : 'bg-white/10 text-white rounded-tl-none'
                      }`}>
                        {msg.message}
                      </div>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                <form onSubmit={handleSendMessage} className="p-4 bg-white/5 border-t border-white/5 flex gap-2">
                  <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder={user ? "Type a message..." : "Sign in to chat"}
                    disabled={!user}
                    className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-emerald-500/50 disabled:opacity-50 text-white"
                  />
                  <button
                    type="submit"
                    disabled={!user || !newMessage.trim()}
                    className="p-2 bg-emerald-500 text-black rounded-xl hover:bg-emerald-400 transition-all disabled:opacity-50 disabled:hover:bg-emerald-500"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Sidebar */}
        <div className="space-y-8">
          {/* Game Info Card */}
          <div className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-6 shadow-none">
            <div className="flex items-center justify-between">
              <h4 className="text-lg font-bold uppercase tracking-tight text-white">Game</h4>
              <Gamepad2 className="w-5 h-5 text-emerald-500" />
            </div>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 bg-white/10 rounded-2xl overflow-hidden border border-white/10">
                {currentGame?.image ? (
                  <img src={currentGame.image} alt={currentGame.name} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Gamepad2 className="w-8 h-8 text-white/20" />
                  </div>
                )}
              </div>
              <div>
                {currentGame?.id ? (
                  <Link to={`/games/${currentGame.id}`} className="hover:text-emerald-500 transition-colors">
                    <p className="text-sm font-bold text-white">{currentGame?.name || tournament.gameTitle}</p>
                  </Link>
                ) : (
                  <p className="text-sm font-bold text-white">{currentGame?.name || tournament.gameTitle}</p>
                )}
                <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">
                  Tournament Game
                </p>
              </div>
            </div>
          </div>

          {user && !gameAccount && (tournament.gameTitle.toLowerCase().replace(/\s/g, '') === 'freefire' || tournament.gameTitle.toLowerCase().replace(/\s/g, '') === 'freefiremax') && (
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-8 bg-emerald-500/10 border border-emerald-500/20 rounded-3xl space-y-6 shadow-xl shadow-emerald-500/5"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-emerald-500 rounded-2xl flex items-center justify-center">
                  <LinkIcon className="w-6 h-6 text-black" />
                </div>
                <div>
                  <h4 className="text-lg font-black uppercase tracking-tight text-white leading-none">Link Account</h4>
                  <p className="text-[10px] font-bold text-emerald-500/60 uppercase tracking-widest mt-1">Required for registration</p>
                </div>
              </div>
              <p className="text-xs text-white/60 leading-relaxed">
                You haven't linked your <span className="text-emerald-500 font-bold">{tournament.gameTitle}</span> account yet. Link it now to participate in this tournament.
              </p>
              <button
                onClick={() => setIsLinkModalOpen(true)}
                className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black uppercase tracking-widest rounded-2xl transition-all shadow-lg shadow-emerald-500/20"
              >
                Link Game Account
              </button>
            </motion.div>
          )}

          <div className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-6 shadow-none">
            <h4 className="text-lg font-bold uppercase tracking-tight text-white">Tournament Details</h4>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-white/40">
                  <Calendar className="w-4 h-4" />
                  <span className="text-xs font-medium">Reg. Opens</span>
                </div>
                <span className="text-xs font-bold text-white">{safeFormat(tournament.registrationStartDate, 'MMM dd, HH:mm')}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-white/40">
                  <Calendar className="w-4 h-4" />
                  <span className="text-xs font-medium">Reg. Deadline</span>
                </div>
                <span className="text-xs font-bold text-white">{safeFormat(tournament.registrationDeadline, 'MMM dd, HH:mm')}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-white/40">
                  <Calendar className="w-4 h-4" />
                  <span className="text-xs font-medium">Match Start</span>
                </div>
                <span className="text-xs font-bold text-white">{safeFormat(tournament.startDate, 'MMM dd, HH:mm')}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-white/40">
                  <Users className="w-4 h-4" />
                  <span className="text-xs font-medium">Participants</span>
                </div>
                <span className="text-xs font-bold text-white">{tournament.participants?.length || 0} / {tournament.maxParticipants}</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-white/40">
                  <Shield className="w-4 h-4" />
                  <span className="text-xs font-medium">Status</span>
                </div>
                <span className="text-xs font-bold text-emerald-500 uppercase">{tournament.status}</span>
              </div>
            </div>
          </div>

          <div className="p-8 bg-white/5 rounded-3xl border border-white/5 space-y-6 shadow-none">
            <h4 className="text-lg font-bold uppercase tracking-tight text-white">Organization</h4>
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-white/10 rounded-xl flex items-center justify-center overflow-hidden">
                {organization?.logo ? (
                  <img src={organization.logo} alt={organization.name} className="w-full h-full object-cover" />
                ) : (
                  <Building2 className="w-6 h-6 text-white/40" />
                )}
              </div>
              <div>
                <p className="text-sm font-bold text-white">{organization?.name || 'Loading...'}</p>
                <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">
                  {organization?.verified ? 'Verified Org' : 'Organization'}
                </p>
              </div>
            </div>
            {tournament.orgId && (
              <Link 
                to={`/organization/${tournament.orgId}`}
                className="block w-full py-3 bg-white/5 hover:bg-white/10 rounded-xl text-center text-xs font-bold border border-white/10 transition-all text-white"
              >
                View Profile
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Match Details Modal */}
      <AnimatePresence>
        {selectedMatchId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-2xl bg-[#0a0a0a] border border-white/10 rounded-3xl overflow-hidden shadow-2xl"
            >
              {/* Modal Header */}
              <div className="p-6 border-b border-white/10 flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold text-white uppercase tracking-tight">Match Details</h3>
                  <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mt-1">Match ID: {selectedMatchId.slice(-8)}</p>
                </div>
                <button 
                  onClick={() => {
                    setSelectedMatchId(null);
                    setIsRecordingResults(false);
                  }} 
                  className="p-2 hover:bg-white/5 rounded-xl transition-colors"
                >
                  <X className="w-6 h-6 text-white/40" />
                </button>
              </div>

              {/* Modal Content */}
              <div className="p-6">
                {/* Tabs for Match Detail */}
                <div className="flex gap-4 mb-8">
                  <button className="px-4 py-2 bg-emerald-500 text-black rounded-xl text-xs font-black uppercase">Result</button>
                </div>

                {/* Result Tab Content */}
                <div className="space-y-6">
                  {matches.find(m => m.id === selectedMatchId)?.status === 'pending' && isSuperAdmin ? (
                    <div className="py-12 text-center border border-dashed border-white/10 rounded-3xl">
                      <Play className="w-12 h-12 text-white/10 mx-auto mb-4" />
                      <p className="text-white/40 font-medium mb-6">This match hasn't started yet.</p>
                      <button 
                        onClick={() => handleStartMatch(selectedMatchId)}
                        className="px-8 py-3 bg-emerald-500 text-black rounded-xl text-xs font-black uppercase hover:bg-emerald-400 transition-all"
                      >
                        Start Match
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="max-h-[400px] overflow-y-auto space-y-4 pr-2 custom-scrollbar">
                        {tournament.mode === 'Solo' ? (
                          participantProfiles.filter(p => {
                            const match = matches.find(m => m.id === selectedMatchId);
                            return match?.participants?.includes(p.uid) || match?.player1Uid === p.uid || match?.player2Uid === p.uid;
                          }).map(p => (
                            <div key={p.uid} className="p-4 bg-white/5 border border-white/10 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-6 group hover:border-emerald-500/30 transition-all">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-lg bg-white/10 overflow-hidden border border-white/5">
                                  {p.avatar ? (
                                    <img src={p.avatar} alt={p.username} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center">
                                      <User className="w-5 h-5 text-white/20" />
                                    </div>
                                  )}
                                </div>
                                <div>
                                  <span className="font-bold text-white block">{p.username}</span>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">
                                      {participantGameAccounts[p.uid]?.nickname || 'No IGN'}
                                    </span>
                                    <span className="text-[10px] font-bold text-white/20 uppercase tracking-widest">
                                      UID: {participantGameAccounts[p.uid]?.gameUid || '-'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-4">
                                <div className="space-y-1">
                                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest block">Kills</label>
                                  {isSuperAdmin && matches.find(m => m.id === selectedMatchId)?.status !== 'verified' ? (
                                    <input 
                                      type="number" 
                                      min="0"
                                      value={matchResults[p.uid]?.kills || 0}
                                      onChange={(e) => setMatchResults(prev => ({
                                        ...prev,
                                        [p.uid]: { ...prev[p.uid], kills: parseInt(e.target.value) || 0 }
                                      }))}
                                      className="w-20 bg-black border border-white/10 rounded-lg px-3 py-2 text-white font-bold text-sm focus:border-emerald-500 outline-none transition-colors"
                                    />
                                  ) : (
                                    <div className="w-20 bg-white/5 border border-white/5 rounded-lg px-3 py-2 text-white font-bold text-sm">
                                      {matchResults[p.uid]?.kills || 0}
                                    </div>
                                  )}
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest block">Position</label>
                                  {isSuperAdmin && matches.find(m => m.id === selectedMatchId)?.status !== 'verified' ? (
                                    <select 
                                      value={matchResults[p.uid]?.position || 0}
                                      onChange={(e) => setMatchResults(prev => ({
                                        ...prev,
                                        [p.uid]: { ...prev[p.uid], position: parseInt(e.target.value) || 0 }
                                      }))}
                                      className="w-24 bg-black border border-white/10 rounded-lg px-3 py-2 text-white font-bold text-sm focus:border-emerald-500 outline-none transition-colors"
                                    >
                                      <option value="0">Select</option>
                                      {[...Array(tournament.maxParticipants || 50)].map((_, i) => (
                                        <option key={i+1} value={i+1}>{i+1}{i === 0 ? 'st' : i === 1 ? 'nd' : i === 2 ? 'rd' : 'th'}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <div className="w-24 bg-white/5 border border-white/5 rounded-lg px-3 py-2 text-white font-bold text-sm">
                                      {matchResults[p.uid]?.position ? (
                                        `${matchResults[p.uid].position}${
                                          matchResults[p.uid].position === 1 ? 'st' : 
                                          matchResults[p.uid].position === 2 ? 'nd' : 
                                          matchResults[p.uid].position === 3 ? 'rd' : 'th'
                                        }`
                                      ) : '-'}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))
                        ) : (
                          tournament.teamParticipants?.filter(tp => {
                            const match = matches.find(m => m.id === selectedMatchId);
                            return match?.teamParticipants?.includes(tp.teamId) || match?.team1Id === tp.teamId || match?.team2Id === tp.teamId;
                          }).map(tp => (
                            <div key={tp.teamId} className="p-4 bg-white/5 border border-white/10 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-6 group hover:border-emerald-500/30 transition-all">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-lg bg-white/10 overflow-hidden border border-white/5">
                                  {tp.teamLogo ? (
                                    <img src={tp.teamLogo} alt={tp.teamName} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center">
                                      <Users className="w-5 h-5 text-white/20" />
                                    </div>
                                  )}
                                </div>
                                <div>
                                  <span className="font-bold text-white block">{tp.teamName}</span>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">
                                      {tp.members.length} Members
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-4">
                                <div className="space-y-1">
                                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest block">Kills</label>
                                  {isSuperAdmin && matches.find(m => m.id === selectedMatchId)?.status !== 'verified' ? (
                                    <input 
                                      type="number" 
                                      min="0"
                                      value={matchResults[tp.teamId]?.kills || 0}
                                      onChange={(e) => setMatchResults(prev => ({
                                        ...prev,
                                        [tp.teamId]: { ...prev[tp.teamId], kills: parseInt(e.target.value) || 0 }
                                      }))}
                                      className="w-20 bg-black border border-white/10 rounded-lg px-3 py-2 text-white font-bold text-sm focus:border-emerald-500 outline-none transition-colors"
                                    />
                                  ) : (
                                    <div className="w-20 bg-white/5 border border-white/5 rounded-lg px-3 py-2 text-white font-bold text-sm">
                                      {matchResults[tp.teamId]?.kills || 0}
                                    </div>
                                  )}
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest block">Position</label>
                                  {isSuperAdmin && matches.find(m => m.id === selectedMatchId)?.status !== 'verified' ? (
                                    <select 
                                      value={matchResults[tp.teamId]?.position || 0}
                                      onChange={(e) => setMatchResults(prev => ({
                                        ...prev,
                                        [tp.teamId]: { ...prev[tp.teamId], position: parseInt(e.target.value) || 0 }
                                      }))}
                                      className="w-24 bg-black border border-white/10 rounded-lg px-3 py-2 text-white font-bold text-sm focus:border-emerald-500 outline-none transition-colors"
                                    >
                                      <option value="0">Select</option>
                                      {[...Array(tournament.maxParticipants || 50)].map((_, i) => (
                                        <option key={i+1} value={i+1}>{i+1}{i === 0 ? 'st' : i === 1 ? 'nd' : i === 2 ? 'rd' : 'th'}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <div className="w-24 bg-white/5 border border-white/5 rounded-lg px-3 py-2 text-white font-bold text-sm">
                                      {matchResults[tp.teamId]?.position ? (
                                        `${matchResults[tp.teamId].position}${
                                          matchResults[tp.teamId].position === 1 ? 'st' : 
                                          matchResults[tp.teamId].position === 2 ? 'nd' : 
                                          matchResults[tp.teamId].position === 3 ? 'rd' : 'th'
                                        }`
                                      ) : '-'}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="pt-6 border-t border-white/10 flex justify-end gap-4">
                        {(!isSuperAdmin || matches.find(m => m.id === selectedMatchId)?.status === 'verified') ? (
                          <button 
                            onClick={() => setSelectedMatchId(null)}
                            className="px-8 py-3 bg-white/5 hover:bg-white/10 text-white rounded-xl text-xs font-black uppercase transition-all"
                          >
                            Close
                          </button>
                        ) : (
                          <button 
                            onClick={() => setSelectedMatchId(null)}
                            className="px-6 py-3 border border-white/10 text-white/60 rounded-xl text-xs font-black uppercase hover:bg-white/5 transition-all"
                          >
                            Cancel
                          </button>
                        )}

                        {isSuperAdmin && matches.find(m => m.id === selectedMatchId)?.status === 'verified' && (
                          <button 
                            onClick={() => {
                              setMatchIdToReset(selectedMatchId);
                              setIsResetMatchConfirmOpen(true);
                            }}
                            disabled={savingResults}
                            className="px-6 py-3 bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/20 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-2"
                          >
                            <Repeat className="w-4 h-4" />
                            Reset Match
                          </button>
                        )}

                        {isSuperAdmin && matches.find(m => m.id === selectedMatchId)?.status !== 'verified' && (
                          <button 
                            onClick={() => handleSaveResults(selectedMatchId)}
                            disabled={savingResults || !canSubmit()}
                            className={`px-8 py-3 text-xs font-black rounded-xl transition-all shadow-lg ${
                              savingResults || !canSubmit()
                                ? 'bg-white/10 text-white/20 cursor-not-allowed'
                                : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20 active:scale-95'
                            }`}
                          >
                            {savingResults ? 'Saving...' : 'Save Results'}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Team Selection Modal */}
      <AnimatePresence>
        {isTeamSelectModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTeamSelectModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-[#1a1a1a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
            >
              <div className="p-8 space-y-8">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-2xl font-black text-white uppercase tracking-tight">
                      {selectedTeam ? (tournament?.mode === 'Team' ? 'Confirm Team' : 'Select Players') : 'Select Your Team'}
                    </h3>
                    <p className="text-xs font-bold text-white/40 uppercase tracking-widest mt-1">
                      {selectedTeam ? `${selectedTeam.name} - ${tournament?.mode} Mode` : 'Choose a team to register with'}
                    </p>
                  </div>
                  <button onClick={() => setIsTeamSelectModalOpen(false)} className="p-2 hover:bg-white/5 rounded-xl transition-colors">
                    <X className="w-6 h-6 text-white/40" />
                  </button>
                </div>

                {!selectedTeam ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                    {userTeams.map((team) => (
                      <button
                        key={team.id}
                        onClick={() => setSelectedTeam(team)}
                        className="p-6 bg-white/5 border border-white/10 rounded-2xl text-left hover:border-emerald-500/50 transition-all group"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 overflow-hidden border border-white/5">
                            {team.avatar ? (
                              <img src={team.avatar} alt={team.name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Users className="w-6 h-6 text-white/20" />
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-white group-hover:text-emerald-500 transition-colors">{team.name}</p>
                            <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest">{team.members.length} Members</p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-6">
                    {tournament?.mode === 'Team' ? (
                      <div className="p-8 bg-white/5 border border-white/10 rounded-3xl text-center space-y-4">
                        <div className="w-20 h-20 bg-emerald-500/10 rounded-3xl flex items-center justify-center mx-auto border border-emerald-500/20">
                          <Users className="w-10 h-10 text-emerald-500" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-xl font-black text-white uppercase tracking-tight">{selectedTeam.name}</p>
                          <p className="text-xs text-white/40">All {selectedTeam.members.length} members will be registered.</p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                          Select {tournament?.mode === 'Duo' ? '2' : '4'} Players from your team
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                          {teamMemberProfiles.map((p) => {
                            const isSelected = selectedMembers.includes(p.uid);
                            const maxPlayers = tournament?.mode === 'Duo' ? 2 : 4;
                            const isMaxReached = selectedMembers.length >= maxPlayers && !isSelected;

                            return (
                              <button
                                key={p.uid}
                                disabled={isMaxReached}
                                onClick={() => {
                                  if (isSelected) {
                                    setSelectedMembers(prev => prev.filter(uid => uid !== p.uid));
                                  } else {
                                    setSelectedMembers(prev => [...prev, p.uid]);
                                  }
                                }}
                                className={`p-4 rounded-2xl border transition-all text-left flex items-center justify-between group ${
                                  isSelected 
                                    ? 'bg-emerald-500/10 border-emerald-500' 
                                    : isMaxReached 
                                      ? 'bg-white/5 border-white/5 opacity-40 cursor-not-allowed'
                                      : 'bg-white/5 border-white/10 hover:border-white/20'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-white/10 overflow-hidden">
                                    {p.avatar ? (
                                      <img src={p.avatar} alt={p.username} className="w-full h-full object-cover" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center">
                                        <User className="w-4 h-4 text-white/20" />
                                      </div>
                                    )}
                                  </div>
                                  <span className={`text-sm font-bold ${isSelected ? 'text-emerald-500' : 'text-white/60'}`}>
                                    {p.username}
                                  </span>
                                </div>
                                {isSelected && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5">
                          <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">Selected</span>
                          <span className={`text-sm font-black ${selectedMembers.length === (tournament?.mode === 'Duo' ? 2 : 4) ? 'text-emerald-500' : 'text-white'}`}>
                            {selectedMembers.length} / {tournament?.mode === 'Duo' ? 2 : 4}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex gap-3">
                      <button
                        onClick={() => {
                          setSelectedTeam(null);
                          setSelectedMembers([]);
                        }}
                        className="flex-1 py-4 bg-white/5 hover:bg-white/10 text-white text-xs font-black uppercase tracking-widest rounded-2xl transition-all"
                      >
                        Back
                      </button>
                      <button
                        disabled={tournament?.mode !== 'Team' && selectedMembers.length !== (tournament?.mode === 'Duo' ? 2 : 4)}
                        onClick={() => setIsRegisterConfirmModalOpen(true)}
                        className="flex-[2] py-4 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black uppercase tracking-widest rounded-2xl transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20"
                      >
                        Continue to Payment
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Insufficient Balance Modal */}
      <AnimatePresence>
        {isInsufficientBalanceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsInsufficientBalanceModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-[#1a1a1a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl text-center"
            >
              <div className="p-8 space-y-6">
                <div className="flex items-center justify-center">
                  <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center">
                    <AlertCircle className="w-8 h-8 text-red-500" />
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-2xl font-black uppercase tracking-tight text-white">Insufficient Balance</h3>
                  <p className="text-white/40 text-sm leading-relaxed text-center">
                    You don't have enough balance to register for this tournament. Please top up your wallet to continue.
                  </p>
                </div>

                <div className="p-4 bg-white/5 rounded-2xl border border-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <WalletIcon className="w-5 h-5 text-emerald-500" />
                    <span className="text-xs font-bold uppercase tracking-widest text-white/40">Current Balance</span>
                  </div>
                  <span className="text-lg font-black text-white">{currencySymbol}{wallet?.balance.toLocaleString() || 0}</span>
                </div>

                <div className="flex flex-col gap-3">
                  <Link
                    to="/wallet"
                    className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 text-black text-center text-xs font-black uppercase tracking-widest rounded-2xl transition-all"
                  >
                    Go to Wallet
                  </Link>
                  <button
                    onClick={() => setIsInsufficientBalanceModalOpen(false)}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-white text-xs font-black uppercase tracking-widest rounded-2xl transition-all"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Registration Confirmation Modal */}
      <AnimatePresence>
        {isRegisterConfirmModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsRegisterConfirmModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-[#1a1a1a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl text-center"
            >
              <div className="p-8 space-y-6">
                <div className="flex items-center justify-center">
                  <div className="w-16 h-16 bg-emerald-500/10 rounded-2xl flex items-center justify-center">
                    <Info className="w-8 h-8 text-emerald-500" />
                  </div>
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-black text-white uppercase tracking-tight">Confirm Registration</h3>
                  <p className="text-white/40 text-sm leading-relaxed">
                    This action <span className="text-white font-bold">cannot be undone</span>.
                  </p>
                </div>
                <div className="p-4 bg-white/5 rounded-2xl border border-white/10">
                  <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-1">Entry Fee</p>
                  <p className="text-2xl font-black text-emerald-500">{currencySymbol}{calculateTotalFee(tournament.entryFee, revenueSettings)}</p>
                  {calculatePlatformFee(tournament.entryFee, revenueSettings) > 0 && (
                    <p className="text-[10px] text-white/20 font-bold uppercase tracking-widest mt-1">
                      Incl. {currencySymbol}{calculatePlatformFee(tournament.entryFee, revenueSettings)} Fee
                    </p>
                  )}
                </div>
                <p className="text-white/40 text-xs leading-relaxed">
                  The entry fee will be deducted from your wallet. We will consider this as a confirmed entry.
                </p>
                <div className="flex flex-col gap-3">
                  <button
                    onClick={confirmRegistration}
                    className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Confirm & Register
                  </button>
                  <button
                    onClick={() => setIsRegisterConfirmModalOpen(false)}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-white/60 font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Remove Participant Confirmation Modal */}
      <AnimatePresence>
        {isRemoveParticipantConfirmModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsRemoveParticipantConfirmModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-[#1a1a1a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl text-center"
            >
              <div className="p-8 space-y-6">
                <div className="flex items-center justify-center">
                  <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center">
                    <UserMinus className="w-8 h-8 text-red-500" />
                  </div>
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-black text-white uppercase tracking-tight">Remove Participant</h3>
                  <p className="text-white/40 text-sm leading-relaxed">
                    Are you sure you want to remove this participant? This will <span className="text-white font-bold">refund their entry fee</span> of {currencySymbol}{calculateTotalFee(tournament.entryFee, revenueSettings)}.
                  </p>
                </div>
                <div className="flex flex-col gap-3">
                  <button
                    onClick={confirmRemoveParticipant}
                    className="w-full py-4 bg-red-500 hover:bg-red-400 text-white font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Confirm Removal
                  </button>
                  <button
                    onClick={() => setIsRemoveParticipantConfirmModalOpen(false)}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-white/60 font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
        {/* Reset Match Confirmation Modal */}
        {isResetMatchConfirmOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0A0A0A] border border-white/10 rounded-[2.5rem] overflow-hidden shadow-2xl"
            >
              <div className="p-8 space-y-8">
                <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center">
                  <AlertCircle className="w-8 h-8 text-red-500" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-black text-white uppercase tracking-tight">Reset Match</h3>
                  <p className="text-white/40 text-sm leading-relaxed">
                    Are you sure you want to reset this match? <span className="text-white font-bold">All results will be cleared</span> and the match will be set back to ongoing.
                  </p>
                </div>
                <div className="flex flex-col gap-3">
                  <button
                    onClick={() => {
                      if (matchIdToReset) handleResetMatch(matchIdToReset);
                      setIsResetMatchConfirmOpen(false);
                      setMatchIdToReset(null);
                    }}
                    className="w-full py-4 bg-red-500 hover:bg-red-400 text-white font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Confirm Reset
                  </button>
                  <button
                    onClick={() => {
                      setIsResetMatchConfirmOpen(false);
                      setMatchIdToReset(null);
                    }}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-white/60 font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Clear Seeds Confirmation Modal */}
        {isClearSeedsConfirmOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0A0A0A] border border-white/10 rounded-[2.5rem] overflow-hidden shadow-2xl"
            >
              <div className="p-8 space-y-8">
                <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center">
                  <AlertCircle className="w-8 h-8 text-red-500" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-black text-white uppercase tracking-tight">Clear All Seeds</h3>
                  <p className="text-white/40 text-sm leading-relaxed">
                    Are you sure you want to clear all seeds? This will <span className="text-white font-bold">delete all matches</span> for this tournament.
                  </p>
                </div>
                <div className="flex flex-col gap-3">
                  <button
                    onClick={() => {
                      handleClearSeeds();
                      setIsClearSeedsConfirmOpen(false);
                    }}
                    className="w-full py-4 bg-red-500 hover:bg-red-400 text-white font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Confirm Clear
                  </button>
                  <button
                    onClick={() => setIsClearSeedsConfirmOpen(false)}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-white/60 font-black rounded-2xl transition-all uppercase text-xs tracking-widest"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Link Game Account Modal */}
      {currentGame && (
        <LinkGameAccountModal
          isOpen={isLinkModalOpen}
          onClose={() => setIsLinkModalOpen(false)}
          game={currentGame}
          onAccountLinked={(acc) => setGameAccount(acc)}
        />
      )}
      {/* Special Award Settlement Modal */}
      <AnimatePresence>
        {isSettlingLabel && selectedLabelToSettle && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isSettling) {
                  setIsSettlingLabel(false);
                  setSelectedLabelToSettle(null);
                  setSettlementRecipientUid('');
                }
              }}
              className="absolute inset-0 bg-black/90 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
            >
              <div className="p-8 space-y-8">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-2xl font-black text-white uppercase tracking-tight">Settle Award</h3>
                    <p className="text-xs font-bold text-emerald-500 uppercase tracking-widest mt-1">
                      {selectedLabelToSettle.label} • {currencySymbol}{selectedLabelToSettle.amount.toLocaleString()}
                    </p>
                  </div>
                  <button 
                    onClick={() => {
                      setIsSettlingLabel(false);
                      setSelectedLabelToSettle(null);
                      setSettlementRecipientUid('');
                    }} 
                    disabled={isSettling}
                    className="p-2 hover:bg-white/5 rounded-xl transition-colors disabled:opacity-50"
                  >
                    <X className="w-6 h-6 text-white/40" />
                  </button>
                </div>

                <div className="space-y-4">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest block">Select Recipient</label>
                  <div className="max-h-[300px] overflow-y-auto pr-2 space-y-2 custom-scrollbar">
                    {participantProfiles.map((p) => (
                      <button
                        key={p.uid}
                        onClick={() => setSettlementRecipientUid(p.uid)}
                        className={`w-full p-4 rounded-2xl border transition-all text-left flex items-center justify-between group ${
                          settlementRecipientUid === p.uid 
                            ? 'bg-emerald-500/10 border-emerald-500' 
                            : 'bg-white/5 border-white/10 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-white/10 overflow-hidden border border-white/5">
                            {p.avatar ? (
                              <img src={p.avatar} alt={p.username} className="w-full h-full object-cover" />
                            ) : (
                              <User className="w-5 h-5 text-white/20 m-auto" />
                            )}
                          </div>
                          <div>
                            <p className={`font-bold transition-colors ${settlementRecipientUid === p.uid ? 'text-emerald-500' : 'text-white'}`}>
                              {p.username}
                            </p>
                            <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest">
                              {participantGameAccounts[p.uid]?.nickname || 'No IGN'}
                            </p>
                          </div>
                        </div>
                        {settlementRecipientUid === p.uid && (
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-4">
                  <button
                    onClick={() => {
                      setIsSettlingLabel(false);
                      setSelectedLabelToSettle(null);
                      setSettlementRecipientUid('');
                    }}
                    disabled={isSettling}
                    className="flex-1 py-4 bg-white/5 hover:bg-white/10 text-white text-xs font-black uppercase rounded-2xl transition-all disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSettleLabel}
                    disabled={isSettling || !settlementRecipientUid}
                    className={`flex-1 py-4 text-xs font-black uppercase rounded-2xl transition-all shadow-lg ${
                      isSettling || !settlementRecipientUid
                        ? 'bg-white/10 text-white/20 cursor-not-allowed'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20'
                    }`}
                  >
                    {isSettling ? 'Settling...' : 'Confirm Settlement'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TournamentDetail;
