export type AttachmentKind = 'image' | 'video' | 'audio' | 'file';

export type PresenceStatus = 'online' | 'busy' | 'dnd' | 'invisible';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  bannerColor?: string;
  bannerUrl?: string | null;
  customStatus?: string;
  statusEmoji?: string;
  profileTitle?: string;
  presenceStatus?: PresenceStatus;
  accentColor?: string;
  email?: string | null;
  emailVerified?: boolean;
  roleIds?: string[];
  permissions?: RolePermissions;
  online: boolean;
  lastSeenAt?: number;
  createdAt: number;
}

export type AuthProviderKind = 'password' | 'google.com';

export interface RememberedAccount {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  provider: AuthProviderKind;
  lastUsedAt: number;
}

export interface FriendRelation {
  id: string;
  status: 'pending' | 'accepted';
  direction: 'incoming' | 'outgoing' | 'accepted';
  peer: UserProfile;
  createdAt: number;
}

export interface ServerInviteCard {
  serverId: string;
  name: string;
  iconText: string;
  iconColor: string;
  avatarUrl: string | null;
  inviteCode: string;
  memberCount: number;
}

export interface Attachment {
  id: string;
  messageId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  url: string;
  createdAt: number;
}

export interface ReactionGroup {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface ReplyPreview {
  id: string;
  authorName: string;
  content: string;
  hasAttachments: boolean;
}

export interface ChatMessage {
  id: string;
  channelId: string | null;
  dmThreadId: string | null;
  userId: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  content: string;
  gifUrl?: string | null;
  invite?: ServerInviteCard | null;
  replyToId: string | null;
  replyTo: ReplyPreview | null;
  attachments: Attachment[];
  reactions: ReactionGroup[];
  createdAt: number;
  editedAt: number | null;
}

export type ChannelType = 'text' | 'media' | 'voice' | 'announcement' | 'poll' | 'forum';

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  topic: string;
  type: ChannelType;
  readOnly?: boolean;
  voiceLimit?: number | null;
  position: number;
  createdAt: number;
}

export interface PollOption {
  id: string;
  text: string;
  voteCount: number;
  voterIds: string[];
}

export interface PollItem {
  id: string;
  channelId: string;
  question: string;
  allowMultiple: boolean;
  closed: boolean;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  options: PollOption[];
  totalVotes: number;
  createdAt: number;
}

export interface ForumReply {
  id: string;
  postId: string;
  userId: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  content: string;
  createdAt: number;
}

export interface ForumPost {
  id: string;
  channelId: string;
  userId: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  title: string;
  content: string;
  tag: string;
  pinned: boolean;
  likeCount: number;
  likedByMe: boolean;
  replyCount: number;
  createdAt: number;
  updatedAt: number;
}

export type StreamSource = 'screen' | 'camera';

export interface VoiceParticipant {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  channelId: string;
  serverId: string;
  muted: boolean;
  deafened: boolean;
  serverMuted?: boolean;
  mutedBy?: string | null;
  speaking: boolean;
  isStreaming?: boolean;
  streamTitle?: string;
  streamSource?: StreamSource | null;
  streamStartedAt?: number | null;
  joinedAt: number;
}

export type NoiseSuppressionLevel = 'off' | 'balanced' | 'strong';

export type VoiceTonePreset = 'natural' | 'radio' | 'crystal' | 'deep';

export interface VoiceSettings {
  inputDeviceId: string;
  outputDeviceId: string;
  inputVolume: number; // 0..200
  outputVolume: number; // 0..100
  echoCancellation: boolean;
  noiseSuppression: boolean;
  noiseSuppressionLevel: NoiseSuppressionLevel;
  autoGainControl: boolean;
  vadSensitivity: number; // 0.005..0.08
  inputMode: 'vad' | 'ptt';
  pttKey: string;
  selfMonitor: boolean;
  selfMonitorVolume: number; // 0..100
  voiceClarity: boolean;
  voiceTonePreset: VoiceTonePreset;
}

export type SidebarLayoutMode = 'discord' | 'drawer';

export type AppLanguage = 'tr' | 'en' | 'de' | 'es' | 'fr' | 'ja';

export type KoraColorPalette = 'cobalt' | 'coral' | 'jade' | 'ruby' | 'amber';

export interface AppPreferences {
  language: AppLanguage;
  colorPalette: KoraColorPalette;
  reduceMotion: boolean;
  highContrast: boolean;
  showFloatingQuickActions: boolean;
  soundEffects: boolean;
  compactMode: boolean;
  enterToSend: boolean;
  fontSize: 'sm' | 'md' | 'lg';
  timeFormat: '24h' | '12h';
  showAvatars: boolean;
  largeMediaPreview: boolean;
  sendTypingIndicator: boolean;
  themeSurface: 'obsidian' | 'midnight' | 'charcoal';
  sidebarLayout: SidebarLayoutMode;
  dmNotifications: boolean;
  mentionSound: boolean;
  voiceJoinSound: boolean;
  autoOpenVoiceStage: boolean;
  desktopNotifications: boolean;
  messagePreviewNotification: boolean;
  showOnlineStatus: boolean;
  showStatusInServers: boolean;
  allowDmFromNonFriends: boolean;
}

export interface WebRtcSignalPayload {
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface RolePermissions {
  administrator: boolean;
  manageServer: boolean;
  manageRoles: boolean;
  manageChannels: boolean;
  kickVoice: boolean;
  muteVoice: boolean;
  banMembers: boolean;
  manageMessages: boolean;
  createInvites: boolean;
}

export interface ServerRole {
  id: string;
  serverId: string;
  name: string;
  color: string;
  position: number;
  hoist?: boolean;
  permissions?: RolePermissions;
  createdAt: number;
}

export interface ServerBan {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  reason: string;
  bannedBy: string;
  bannedByName: string;
  createdAt: number;
}

export type ServerVisibility = 'private' | 'public';

export interface ServerSummary {
  id: string;
  name: string;
  iconText: string;
  iconColor: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bannerColor?: string;
  description?: string;
  featured?: boolean;
  inviteCode: string;
  ownerId: string;
  visibility?: ServerVisibility;
  memberLimit?: number | null;
  channels: Channel[];
  roles?: ServerRole[];
  createdAt: number;
}

export interface FeaturedChannelSummary {
  id: string;
  name: string;
  type: ChannelType;
  topic: string;
  voiceLimit: number | null;
  readOnly?: boolean;
}

export interface FeaturedRoleSummary {
  id: string;
  name: string;
  color: string;
}

export interface FeaturedServerEntry {
  serverId: string;
  name: string;
  description: string;
  iconText: string;
  iconColor: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerColor: string;
  inviteCode: string;
  ownerId: string;
  memberCount: number;
  channelsSummary: FeaturedChannelSummary[];
  rolesSummary: FeaturedRoleSummary[];
  featured: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ShowcasePackageEntitlement {
  userId: string;
  packageId: string;
  active: boolean;
  unlockedAt: number;
  updatedAt: number;
}

export interface DmThread {
  id: string;
  peer: UserProfile;
  isGroup?: boolean;
  groupName?: string;
  groupAvatarColor?: string;
  createdBy?: string;
  participantIds?: string[];
  participantProfiles?: UserProfile[];
  lastMessage: {
    content: string;
    createdAt: number;
    hasAttachments: boolean;
  } | null;
  createdAt: number;
}

export interface WorkspaceSnapshot {
  user: UserProfile;
  servers: ServerSummary[];
  dmThreads: DmThread[];
  directoryUsers: UserProfile[];
  friends?: FriendRelation[];
  onlineUserIds: string[];
  voiceParticipants?: VoiceParticipant[];
}

export interface StagedUpload {
  localId: string;
  file: File;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  progress: number; // 0..100
  uploadedBytes: number;
  speedBytesPerSec: number;
  status: 'uploading' | 'ready' | 'error' | 'cancelled';
  errorMessage?: string;
  attachment?: Attachment;
  previewUrl?: string;
  abortController?: AbortController;
}

export type ServerWsEvent =
  | { type: 'presence:sync'; onlineUserIds: string[] }
  | { type: 'presence:update'; userId: string; online: boolean }
  | { type: 'message:created'; message: ChatMessage }
  | { type: 'message:updated'; message: ChatMessage }
  | {
      type: 'message:deleted';
      messageId: string;
      channelId: string | null;
      dmThreadId: string | null;
    }
  | {
      type: 'reaction:updated';
      messageId: string;
      channelId: string | null;
      dmThreadId: string | null;
      reactions: ReactionGroup[];
    }
  | { type: 'channel:created'; channel: Channel }
  | { type: 'dm:created'; dmThread: DmThread; participantIds: string[] }
  | { type: 'user:updated'; user: UserProfile }
  | { type: 'friends:refresh' }
  | { type: 'poll:created'; poll: PollItem }
  | { type: 'poll:updated'; poll: PollItem }
  | { type: 'forum:post-created'; post: ForumPost }
  | { type: 'forum:post-updated'; post: ForumPost }
  | { type: 'forum:reply-created'; reply: ForumReply; postId: string; channelId: string }
  | {
      type: 'typing:update';
      channelId: string | null;
      dmThreadId: string | null;
      userId: string;
      displayName: string;
      isTyping: boolean;
    }
  | { type: 'voice:sync'; participants: VoiceParticipant[] }
  | {
      type: 'voice:channel-update';
      channelId: string;
      serverId: string;
      participants: VoiceParticipant[];
    }
  | {
      type: 'voice:reaction';
      channelId: string;
      userId: string;
      emoji: string;
    }
  | {
      type: 'voice:signal';
      fromUserId: string;
      channelId: string;
      signal: WebRtcSignalPayload;
    }
  | {
      type: 'voice:audio';
      fromUserId: string;
      channelId: string;
      sampleRate: number;
      pcm: string;
    }
  | { type: 'voice:error'; error: string };

export interface AllowedFriendEntry {
  email: string;
  uid: string | null;
  note: string;
  addedBy: 'admin' | 'invite_code';
  inviteCode: string | null;
  createdAt: number;
}

export interface AccessInviteEntry {
  code: string;
  label: string;
  status: 'active' | 'used' | 'revoked';
  createdBy: string;
  usedByUid: string | null;
  createdAt: number;
  usedAt: number | null;
}

