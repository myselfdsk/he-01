export interface UserProfile {
  uid: string;
  username: string;
  fullName?: string;
  email: string;
  phone?: string;
  dob?: string;
  gender?: string;
  avatar?: string;
  country?: string;
  bio?: string;
  role: 'user' | 'admin' | 'super_admin'; // Legacy role field
  roles: string[]; // New multi-role support
  totalMatches: number;
  wins: number;
  losses: number;
  winRate: number;
  rankingPoints: number;
  points: number;
  quarterlyPoints: { [quarter: string]: number };
  followersCount: number;
  followingCount: number;
  achievements: string[];
  referredBy?: string;
  preferences?: {
    timezone: string;
    currency: string;
    theme?: string;
  };
  usernameUpdatedAt?: string;
  createdAt: string;
}

export type PermissionAction = 'read' | 'create' | 'update' | 'delete';

export interface RolePermissions {
  [collection: string]: PermissionAction[];
}

export interface Role {
  id: string;
  name: string;
  description: string;
  permissions: RolePermissions;
  badgeUrl?: string;
  priority?: number;
  isDefault?: boolean;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  username: string;
  logo?: string;
  description?: string;
  email: string;
  ownerUid: string;
  members: string[];
  followersCount: number;
  followingCount: number;
  verified: boolean;
  status: 'pending' | 'approved' | 'rejected';
  personalDetails: {
    fullName: string;
    email: string;
    whatsapp: string;
    pan: string;
  };
  socials: {
    website?: string;
    youtube?: string;
    instagram?: string;
    others?: { platform: string; url: string }[];
  };
  createdAt: string;
}

export interface TeamParticipant {
  teamId: string;
  teamName: string;
  teamLogo?: string;
  members: string[]; // List of UIDs participating from this team
  registeredBy?: string; // UID of the user who registered the team
  registeredAt?: any;
  paidAmount?: number;
}

export interface Tournament {
  id: string;
  orgId: string;
  name: string;
  gameTitle: string;
  type: 'Knockout' | 'Round Robin' | 'Swiss' | 'Battle Royale';
  mode: 'Solo' | 'Duo' | 'Squad' | 'Team';
  entryFee: number;
  prizePool: number;
  maxParticipants: number;
  participants: string[];
  teamParticipants?: TeamParticipant[];
  startDate: string;
  endDate: string;
  registrationStartDate: string;
  registrationDeadline: string;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  winnerUid?: string;
  winnerTeamId?: string;
  bracketData?: string;
  isRecurring?: boolean;
  frequency?: string;
  recurringDays?: string[];
  nextOccurrenceCreated?: boolean;
  isFeatured?: boolean;
  description?: string;
  logo?: string;
  banner?: string;
  prizeType?: 'Winner Takes All' | 'Top-N Preset' | 'Custom' | 'Performance Based';
  prizePreset?: 'Top 2' | 'Top 3' | 'Top 5';
  customPrizes?: { label: string, amount: number }[];
  customLabels?: { label: string, amount: number }[];
  settledLabels?: { label: string, recipientUid: string, amount: number, settledAt: string }[];
  perKillAmount?: number;
  announcement?: string;
  helpline?: string;
  isPublished?: boolean;
  createdAt: string;
}

export interface Match {
  id: string;
  tournamentId: string;
  player1Uid?: string;
  player2Uid?: string;
  team1Id?: string;
  team2Id?: string;
  winnerUid?: string;
  winnerTeamId?: string;
  status: 'pending' | 'ongoing' | 'reported' | 'verified' | 'disputed';
  proofUrl?: string;
  gameMatchId?: string;
  round: number;
  matchNumber?: number;
  participants?: string[];
  teamParticipants?: string[]; // List of team IDs for Battle Royale
  results?: {
    uid: string;
    teamId?: string;
    kills: number;
    position: number;
    points: number;
  }[];
  createdAt: string;
}

export interface Game {
  id: string;
  name: string;
  image: string;
  isActive?: boolean;
  createdAt: string;
}

export interface Wallet {
  uid: string;
  balance: number;
  lastUpdated: any;
}

export interface PaymentRequest {
  id: string;
  uid: string;
  username: string;
  amount: number;
  transactionId: string;
  utr?: string;
  initiatedBy?: string;
  initiatedByName?: string;
  approvedBy?: string;
  approvedByName?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: any;
  approvedAt?: any;
}

export interface WithdrawalRequest {
  id: string;
  uid: string;
  username: string;
  amount: number;
  upiId: string;
  utr?: string;
  initiatedBy?: string;
  initiatedByName?: string;
  completedBy?: string;
  completedByName?: string;
  status: 'pending' | 'completed' | 'rejected';
  createdAt: any;
  completedAt?: any;
}

export interface GameAccount {
  id: string;
  uid: string;
  gameId: string;
  gameUid: string;
  region: string;
  nickname: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  tournamentId: string;
  senderUid: string;
  senderName: string;
  message: string;
  timestamp: any;
}

export interface Conversation {
  id: string;
  participants: string[];
  lastMessage?: string;
  lastTimestamp?: any;
  updatedAt: any;
  blockedBy?: string[];
  clearedAt?: { [uid: string]: any };
  deletedBy?: string[];
  unreadCount?: { [uid: string]: number };
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderUid: string;
  participants: string[];
  text: string;
  timestamp: any;
  type?: 'text' | 'tournament' | 'organization' | 'user';
  attachmentId?: string;
  deletedBy?: string[];
}

export interface TeamInvite {
  uid: string;
  username: string;
  invitedByUid: string;
  invitedByName: string;
  invitedAt: string;
  remindCount: number;
}

export interface TeamInviteLog {
  invitedUserUid: string;
  invitedUser: string;
  invitedByUid: string;
  invitedBy: string;
  timestamp: string;
}

export interface Team {
  id: string;
  name: string;
  ownerUid: string;
  members: string[];
  memberRoles?: { [uid: string]: string };
  avatar?: string;
  description?: string;
  inviteCode: string;
  createdAt: string;
  totalMatches?: number;
  wins?: number;
  losses?: number;
  winRate?: number;
  pendingInvites?: TeamInvite[];
  inviteLog?: TeamInviteLog[];
}

export interface Notification {
  id: string;
  uid: string;
  title: string;
  message: string;
  type: 'team_invite' | 'payment_success' | 'withdrawal_update' | 'general' | 'match_win' | 'tournament_win' | 'info' | 'warning' | 'success' | 'error';
  status: 'unread' | 'read';
  data?: {
    teamId?: string;
    inviterUid?: string;
    inviterName?: string;
    amount?: number;
    requestId?: string;
    tournamentId?: string;
    tournamentName?: string;
    orgId?: string;
    matchId?: string;
    announcementId?: string;
  };
  createdAt: any;
}

export interface Follow {
  id: string;
  followerUid: string;
  followingUid?: string; // If following a user
  followingOrgId?: string; // If following an organization
  type: 'user' | 'organization';
  createdAt: any;
}

export interface BuilderBlock {
  id: string;
  type: string;
  props: Record<string, any>;
  children: BuilderBlock[];
}

export interface PageVersion {
  id: string;
  version: number;
  blocks: BuilderBlock[];
  content: string;
  createdAt: any;
  createdBy: string;
}

export interface Page {
  id: string;
  title: string;
  slug: string;
  content: string;
  blocks?: BuilderBlock[];
  status: 'draft' | 'review' | 'published' | 'scheduled';
  featuredImage?: string;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  schedulePublishAt?: any;
  useHeader?: boolean;
  useFooter?: boolean;
  version?: number;
  versions?: PageVersion[];
  createdAt: any;
  updatedAt: any;
  lastUpdatedBy?: string;
}
