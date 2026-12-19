import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AudioLines,
  HeadphoneOff,
  Headphones,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Settings,
  UploadCloud,
  Volume2,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, enableNetwork } from 'firebase/firestore';
import { AuthScreen, type BlockedAccessInfo } from './components/AuthScreen';
import { ChannelSidebar } from './components/ChannelSidebar';
import { ChannelSettingsModal } from './components/ChannelSettingsModal';
import { ChatHeader } from './components/ChatHeader';
import { FeaturedServersView } from './components/FeaturedServersView';
import { FriendsModal } from './components/FriendsModal';
import { FriendsView } from './components/FriendsView';
import { ForumChannelView } from './components/ForumChannelView';
import { GoLiveModal } from './components/GoLiveModal';
import { InviteModal } from './components/InviteModal';
import { KoraBrandMark } from './components/KoraBrandMark';
import { LeftEdgePullHandle } from './components/LeftEdgePullHandle';
import { MediaLightbox } from './components/MediaLightbox';
import { MemberSidebar } from './components/MemberSidebar';
import { MessageComposer } from './components/MessageComposer';
import { MessageList } from './components/MessageList';
import { ChannelModal, ServerModal } from './components/Modals';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PollChannelView } from './components/PollChannelView';
import { BanMemberModal } from './components/BanMemberModal';
import { ProfileCardModal } from './components/ProfileCardModal';
import { QuickProfileTopDrawer } from './components/QuickProfileTopDrawer';
import { QuickSwitcherModal } from './components/QuickSwitcherModal';
import { ServerRail } from './components/ServerRail';
import { ServerSettingsModal, type ServerSettingsTab } from './components/ServerSettingsModal';
import { SettingsModal, type SettingsTabId } from './components/SettingsModal';
import { VoiceStageView } from './components/VoiceStageView';
import { nextNoiseSuppressionLevel } from './utils/voiceDsp';
import { auth, firestoreDb, resilientGetDoc } from './firebase';
import { t } from './i18n/translations';
import { useVoiceChat } from './hooks/useVoiceChat';
import type {
  AppPreferences,
  Attachment,
  Channel,
  ChannelType,
  ChatMessage,
  DmThread,
  FeaturedServerEntry,
  ForumPost,
  ForumReply,
  FriendRelation,
  PollItem,
  PresenceStatus,
  RolePermissions,
  ServerBan,
  ServerInviteCard,
  ServerSummary,
  ShowcasePackageEntitlement,
  StagedUpload,
  StreamSource,
  UserProfile,
  VoiceParticipant,
  WebRtcSignalPayload,
} from './types/chat';
import {
  ALL_ROLE_PERMISSIONS,
  buildFallbackUserProfile,
  buildProfileCacheKey,
  canModerateTargetMember,
  canUserWriteToChannel,
  clampChannelSidebarWidth,
  classifyAttachmentKind,
  DEFAULT_APP_PREFS,
  DEFAULT_PROTECTED_SERVER_ID,
  doesMessageMentionUser,
  EMPTY_ROLE_PERMISSIONS,
  formatVoiceHeaderRoomMeta,
  groupVoiceParticipantsByChannel,
  isAdminEmail,
  isSeededOrDemoMemberRecord,
  isUserEffectivelyOnline,
  isVoiceChannelFull,
  mergeServerCoMembers,
  normalizeInviteCode,
  parseCachedUserProfile,
  parseRememberedAccounts,
  parseSlashCommand,
  pickNextActiveServerId,
  PRESENCE_BLUR_OFFLINE_DELAY_MS,
  PRESENCE_HEARTBEAT_INTERVAL_MS,
  PRESENCE_IDLE_TIMEOUT_MS,
  REMEMBERED_ACCOUNTS_STORAGE_KEY,
  REMEMBER_SESSION_STORAGE_KEY,
  resolveMemberPermissions,
  sanitizeAppPreferences,
  sanitizeVoiceLimit,
  shouldHideServerMembers,
  shouldOpenPullDrawer,
  shouldRememberSession,
  SIDEBAR_DEFAULT_WIDTH,
  toggleReactionInList,
  upsertMessageIdempotent,
  upsertRememberedAccount,
  type StreamQualityPreset,
} from './utils/chatLogic';
import {
  acceptFriendInFirestore,
  activateShowcasePackageInFirestore,
  banServerMemberInFirestore,
  deleteMessageInFirestore,
  editMessageInFirestore,
  ensureCommunityFeaturedEntryInFirestore,
  ensurePresetRolesInFirestore,
  ensureUserWorkspaceBootstrap,
  joinServerByInviteCode,
  joinVoiceInFirestore,
  kickMemberFromVoiceInFirestore,
  kickServerMemberInFirestore,
  leaveVoiceInFirestore,
  lookupUserByUsernameInFirestore,
  mapPublicProfileDoc,
  purgeDemoMembersFromCommunityInFirestore,
  removeFriendInFirestore,
  sendFriendRequestInFirestore,
  sendMessageInFirestore,
  sendVoiceSignalInFirestore,
  setTypingInFirestore,
  setUserOnlineStatus,
  setVoiceServerMuteInFirestore,
  startDmWithUserInFirestore,
  subscribeChannelMessages,
  subscribeChannelPolls,
  subscribeDmMessages,
  subscribeDmThreads,
  subscribeFeaturedServers,
  subscribeForumPosts,
  subscribeForumReplies,
  subscribeFriendships,
  subscribeMyVoiceSignals,
  subscribeSelfPublicProfile,
  subscribeServerBans,
  subscribeServerMembers,
  subscribeServerVoiceParticipants,
  subscribeShowcasePackage,
  subscribeTypingStatus,
  subscribeUserServers,
  toggleMessageReactionInFirestore,
  unbanServerMemberInFirestore,
  updateMyProfileInFirestore,
  updateVoiceStateInFirestore,
} from './utils/firebaseData';
import { uploadFileInChunks, type UploadScopeTarget } from './utils/uploader';

const APP_PREFS_STORAGE_KEY = 'kora_app_preferences';

function loadAppPreferences(): AppPreferences {
  try {
    const raw = window.localStorage.getItem(APP_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_PREFS;
    return sanitizeAppPreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_APP_PREFS;
  }
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [blockedAccess, setBlockedAccess] = useState<BlockedAccessInfo | null>(null);
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [rawDmThreads, setRawDmThreads] = useState<DmThread[]>([]);
  const [membersByServerMap, setMembersByServerMap] = useState<Record<string, UserProfile[]>>({});
  const [rawFriends, setRawFriends] = useState<FriendRelation[]>([]);
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
  );
  const [isWindowFocused, setIsWindowFocused] = useState<boolean>(() =>
    typeof document !== 'undefined' && typeof document.hasFocus === 'function'
      ? document.hasFocus()
      : true,
  );
  const [isUserIdle, setIsUserIdle] = useState(false);
  const [presenceClockMs, setPresenceClockMs] = useState(() => Date.now());

  const [activeMode, setActiveMode] = useState<'dm' | 'server' | 'explore'>('server');
  const [dmSubView, setDmSubView] = useState<'friends' | 'thread'>('thread');
  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [activeDmThreadId, setActiveDmThreadId] = useState<string | null>(null);
  const [featuredServers, setFeaturedServers] = useState<FeaturedServerEntry[]>([]);
  const [showcasePackage, setShowcasePackage] = useState<ShowcasePackageEntitlement | null>(null);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [showMemberSidebar, setShowMemberSidebar] = useState(true);
  const [mobileMembersOpen, setMobileMembersOpen] = useState(false);
  const [leftPanelOpen, setLeftPanelOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('kora_left_panel_open') === 'true';
    } catch {
      return false;
    }
  });
  const [channelSidebarWidth, setChannelSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('kora_channel_sidebar_width'));
      if (saved > 0) return clampChannelSidebarWidth(saved).width;
    } catch {
      // Ignore storage errors
    }
    return SIDEBAR_DEFAULT_WIDTH;
  });
  const [pullOffset, setPullOffset] = useState<number | null>(null);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const [appPreferences, setAppPreferences] = useState<AppPreferences>(loadAppPreferences);
  const updateAppPreferences = useCallback((partial: Partial<AppPreferences>) => {
    setAppPreferences((prev) => {
      const next = sanitizeAppPreferences({ ...prev, ...partial });
      try {
        window.localStorage.setItem(APP_PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.koraPalette = appPreferences.colorPalette;
    document.documentElement.lang = appPreferences.language;
    document.documentElement.dataset.reduceMotion = appPreferences.reduceMotion ? 'true' : 'false';
    document.documentElement.dataset.highContrast = appPreferences.highContrast ? 'true' : 'false';
  }, [
    appPreferences.colorPalette,
    appPreferences.language,
    appPreferences.reduceMotion,
    appPreferences.highContrast,
  ]);

  const updateLeftPanelOpen = useCallback((open: boolean) => {
    setLeftPanelOpen(open);
    try {
      window.localStorage.setItem('kora_left_panel_open', open ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const [rawMessages, setRawMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [pollsByChannel, setPollsByChannel] = useState<Record<string, PollItem[]>>({});
  const [pollsLoading, setPollsLoading] = useState(false);
  const [forumPostsByChannel, setForumPostsByChannel] = useState<Record<string, ForumPost[]>>({});
  const [forumRepliesByPost, setForumRepliesByPost] = useState<Record<string, ForumReply[]>>({});
  const [activeForumPostId, setActiveForumPostId] = useState<string | null>(null);
  const [forumLoading, setForumLoading] = useState(false);

  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [stagedUploads, setStagedUploads] = useState<StagedUpload[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [typingMap, setTypingMap] = useState<Map<string, string>>(new Map());

  const [lightboxItem, setLightboxItem] = useState<{
    attachment: Attachment;
    authorName: string;
    createdAt: number;
  } | null>(null);

  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [pendingUrlInviteCode, setPendingUrlInviteCode] = useState('');
  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [channelModalDefaultType, setChannelModalDefaultType] = useState<ChannelType>('text');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('profile');
  const [quickProfileOpen, setQuickProfileOpen] = useState(false);
  const [serverSettingsId, setServerSettingsId] = useState<string | null>(null);
  const [serverSettingsInitialTab, setServerSettingsInitialTab] =
    useState<ServerSettingsTab>('overview');
  const [channelSettingsTarget, setChannelSettingsTarget] = useState<{
    serverId: string;
    channelId: string;
  } | null>(null);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [profileCardUser, setProfileCardUser] = useState<UserProfile | null>(null);
  const [bansByServer, setBansByServer] = useState<Record<string, ServerBan[]>>({});
  const [banTarget, setBanTarget] = useState<{
    serverId: string;
    serverName: string;
    user: UserProfile;
  } | null>(null);

  const [voiceParticipantsByChannel, setVoiceParticipantsByChannel] = useState<
    Record<string, VoiceParticipant[]>
  >({});
  const [voiceErrorBanner, setVoiceErrorBanner] = useState<string | null>(null);
  const [voiceStageOpen, setVoiceStageOpen] = useState(false);
  const [goLiveModalOpen, setGoLiveModalOpen] = useState(false);

  const voiceSignalHandlerRef = useRef<
    ((payload: { fromUserId: string; channelId: string; signal: WebRtcSignalPayload }) => void) | null
  >(null);

  const currentUserRef = useRef<UserProfile | null>(null);
  currentUserRef.current = currentUser;
  const serversRef = useRef<ServerSummary[]>([]);
  serversRef.current = servers;
  const activeServerIdRef = useRef<string | null>(null);
  activeServerIdRef.current = activeServerId;
  const appPrefsRef = useRef<AppPreferences>(appPreferences);
  appPrefsRef.current = appPreferences;
  const activeVoiceChannelRef = useRef<{ id: string; serverId: string } | null>(null);
  const voiceParticipantsByServerRef = useRef<Map<string, VoiceParticipant[]>>(new Map());
  const prevVoicePeerIdsRef = useRef<Set<string>>(new Set());
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const messageStreamPrimedRef = useRef(false);
  const purgedDemoCommunitiesRef = useRef(false);
  const seededPresetRolesRef = useRef<Set<string>>(new Set());
  const wasInActiveVoiceRef = useRef<string | null>(null);

  const activeTargetRef = useRef<{
    mode: 'dm' | 'server' | 'explore';
    channelId: string | null;
    dmThreadId: string | null;
  }>({
    mode: 'server',
    channelId: null,
    dmThreadId: null,
  });

  activeTargetRef.current = {
    mode: activeMode,
    channelId: activeChannelId,
    dmThreadId: activeDmThreadId,
  };

  const cleanMembersByServerMap = useMemo(() => {
    const next: Record<string, UserProfile[]> = {};
    for (const [srvId, list] of Object.entries(membersByServerMap)) {
      if (srvId === DEFAULT_PROTECTED_SERVER_ID) {
        next[srvId] = list.filter(
          (m) => m.id === currentUser?.id || !isSeededOrDemoMemberRecord(m),
        );
      } else {
        next[srvId] = list;
      }
    }
    return next;
  }, [membersByServerMap, currentUser?.id]);

  const coMembers = useMemo(
    () => (currentUser ? mergeServerCoMembers(currentUser.id, cleanMembersByServerMap) : []),
    [currentUser?.id, cleanMembersByServerMap],
  );

  const rawServerMembers = useMemo(
    () => (activeServerId ? (cleanMembersByServerMap[activeServerId] ?? []) : []),
    [cleanMembersByServerMap, activeServerId],
  );

  const shouldShowSelfOnline = Boolean(
    currentUser &&
      browserOnline &&
      isTabVisible &&
      isWindowFocused &&
      !isUserIdle &&
      appPreferences.showOnlineStatus &&
      currentUser.presenceStatus !== 'invisible',
  );

  const directoryById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    if (currentUser) map.set(currentUser.id, currentUser);
    for (const u of coMembers) map.set(u.id, u);
    return map;
  }, [currentUser, coMembers]);
  const directoryByIdRef = useRef<Map<string, UserProfile>>(directoryById);
  directoryByIdRef.current = directoryById;

  const onlineUserIds = useMemo(() => {
    const ids = new Set<string>();
    if (shouldShowSelfOnline && currentUser) {
      ids.add(currentUser.id);
    }
    for (const u of coMembers) {
      if (isUserEffectivelyOnline(u, presenceClockMs)) ids.add(u.id);
    }
    for (const f of rawFriends) {
      if (!directoryById.has(f.peer.id) && isUserEffectivelyOnline(f.peer, presenceClockMs)) {
        ids.add(f.peer.id);
      }
    }
    for (const d of rawDmThreads) {
      if (!directoryById.has(d.peer.id) && isUserEffectivelyOnline(d.peer, presenceClockMs)) {
        ids.add(d.peer.id);
      }
    }
    return ids;
  }, [
    shouldShowSelfOnline,
    currentUser?.id,
    coMembers,
    rawFriends,
    rawDmThreads,
    directoryById,
    presenceClockMs,
  ]);

  const dmThreads = useMemo(
    () =>
      rawDmThreads.map((t) => {
        const freshPeer = directoryById.get(t.peer.id);
        return {
          ...t,
          peer: {
            ...(freshPeer ?? t.peer),
            online: onlineUserIds.has(t.peer.id),
          },
        };
      }),
    [rawDmThreads, directoryById, onlineUserIds],
  );

  const friends = useMemo(
    () =>
      rawFriends.map((f) => {
        const freshPeer = directoryById.get(f.peer.id);
        return {
          ...f,
          peer: {
            ...(freshPeer ?? f.peer),
            online: onlineUserIds.has(f.peer.id),
          },
        };
      }),
    [rawFriends, directoryById, onlineUserIds],
  );

  const serverMembers = useMemo(
    () =>
      rawServerMembers.map((m) => {
        const fresh = directoryById.get(m.id);
        const base = fresh ?? m;
        const hideMyStatus =
          m.id === currentUser?.id && !appPreferences.showStatusInServers;
        return {
          ...base,
          ...(hideMyStatus ? { customStatus: '', statusEmoji: '' } : {}),
          roleIds: m.roleIds ?? [],
          online: onlineUserIds.has(m.id),
        };
      }),
    [rawServerMembers, directoryById, onlineUserIds, currentUser?.id, appPreferences.showStatusInServers],
  );

  const coMembersWithPresence = useMemo(
    () =>
      coMembers.map((u) => ({
        ...u,
        online: onlineUserIds.has(u.id),
      })),
    [coMembers, onlineUserIds],
  );

  const messages = useMemo(() => {
    const base =
      activeMode === 'server' && activeServerId === DEFAULT_PROTECTED_SERVER_ID
        ? rawMessages.filter(
            (m) =>
              m.userId === currentUser?.id ||
              !isSeededOrDemoMemberRecord({
                id: m.userId,
                username: m.author.username,
                displayName: m.author.displayName,
              }),
          )
        : rawMessages;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.author.displayName.toLowerCase().includes(q) ||
        m.attachments.some((a) => a.fileName.toLowerCase().includes(q)),
    );
  }, [rawMessages, searchQuery, activeMode, activeServerId, currentUser?.id]);

  const playUiCue = useCallback((kind: 'voice_join' | 'voice_leave' | 'dm' | 'mention') => {
    const prefs = appPrefsRef.current;
    if (!prefs.soundEffects) return;
    if ((kind === 'voice_join' || kind === 'voice_leave') && !prefs.voiceJoinSound) return;
    if (kind === 'dm' && !prefs.dmNotifications) return;
    if (kind === 'mention' && !prefs.mentionSound) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const now = ctx.currentTime;
      if (kind === 'voice_join') {
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
      } else if (kind === 'voice_leave') {
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.exponentialRampToValueAtTime(392.0, now + 0.12);
      } else {
        osc.frequency.setValueAtTime(587.33, now);
      }
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 250);
    } catch {
      // Ignore blocked audio cue
    }
  }, []);

  const openSettingsModal = useCallback((tab: SettingsTabId = 'profile') => {
    setSettingsInitialTab(tab);
    setSettingsModalOpen(true);
  }, []);

  // Track browser online status, foreground visibility/focus, and active interaction
  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let idleTimer: number | null = null;
    let blurTimer: number | null = null;
    let lastMouseMark = 0;

    const scheduleIdleTimer = () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        setIsUserIdle(true);
      }, PRESENCE_IDLE_TIMEOUT_MS);
    };

    const markUserActive = () => {
      setIsUserIdle(false);
      scheduleIdleTimer();
    };

    const onMouseMove = () => {
      const now = Date.now();
      if (now - lastMouseMark < 4000) return;
      lastMouseMark = now;
      markUserActive();
    };

    const onVisibilityChange = () => {
      const visible = document.visibilityState === 'visible';
      setIsTabVisible(visible);
      if (visible) {
        if (typeof document.hasFocus === 'function') {
          setIsWindowFocused(document.hasFocus());
        }
        markUserActive();
      } else if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const onWindowFocus = () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
      setIsWindowFocused(true);
      setIsTabVisible(document.visibilityState === 'visible');
      markUserActive();
    };

    const onWindowBlur = () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (typeof document.hasFocus === 'function' && !document.hasFocus()) {
          setIsWindowFocused(false);
        }
      }, PRESENCE_BLUR_OFFLINE_DELAY_MS);
    };

    scheduleIdleTimer();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('pointerdown', markUserActive, { passive: true });
    window.addEventListener('keydown', markUserActive, { passive: true });
    window.addEventListener('wheel', markUserActive, { passive: true });
    window.addEventListener('touchstart', markUserActive, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    const clockInterval = window.setInterval(() => {
      setPresenceClockMs(Date.now());
    }, 20_000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('pointerdown', markUserActive);
      window.removeEventListener('keydown', markUserActive);
      window.removeEventListener('wheel', markUserActive);
      window.removeEventListener('touchstart', markUserActive);
      window.removeEventListener('mousemove', onMouseMove);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      window.clearInterval(clockInterval);
    };
  }, []);

  const pendingBootstrapUidRef = useRef<string | null>(null);

  // Listen to Firebase Auth state on startup (and parse ?invite=CODE)
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const urlInvite = normalizeInviteCode(params.get('invite') || '');
    if (urlInvite) {
      setPendingUrlInviteCode(urlInvite);
    }

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (cancelled) return;
      if (!fbUser) {
        pendingBootstrapUidRef.current = null;
        setBlockedAccess(null);
        setCurrentUser(null);
        setAuthChecked(true);
        return;
      }

      setBlockedAccess(null);
      const cacheKey = buildProfileCacheKey(fbUser.uid);
      let cachedProfile: UserProfile | null = null;
      try {
        cachedProfile = parseCachedUserProfile(window.localStorage.getItem(cacheKey), fbUser.uid);
      } catch {
        cachedProfile = null;
      }

      if (currentUserRef.current?.id === fbUser.uid) {
        setAuthChecked(true);
        return;
      }

      if (cachedProfile) {
        setCurrentUser({
          ...cachedProfile,
          email: fbUser.email ?? cachedProfile.email ?? null,
          emailVerified: fbUser.emailVerified,
        });
        setAuthChecked(true);
        if (urlInvite) {
          setServerModalOpen(true);
        }
        void ensureUserWorkspaceBootstrap(fbUser)
          .then((freshProfile) => {
            if (cancelled) return;
            pendingBootstrapUidRef.current = null;
            setCurrentUser(freshProfile);
            try {
              window.localStorage.setItem(cacheKey, JSON.stringify(freshProfile));
            } catch {
              // Ignore quota errors
            }
          })
          .catch((err) => {
            pendingBootstrapUidRef.current = fbUser.uid;
            console.warn('Arka plan profil eşitlemesi ertelendi:', err);
          });
        return;
      }

      try {
        const profile = await ensureUserWorkspaceBootstrap(fbUser);
        if (cancelled) return;
        pendingBootstrapUidRef.current = null;
        setCurrentUser(profile);
        try {
          window.localStorage.setItem(cacheKey, JSON.stringify(profile));
        } catch {
          // Ignore quota errors
        }
        if (urlInvite) {
          setServerModalOpen(true);
        }
      } catch (err) {
        pendingBootstrapUidRef.current = fbUser.uid;
        console.warn('Profil önyüklemesi arka plana alındı:', err);
        if (!cancelled) {
          const fallbackProfile = buildFallbackUserProfile({
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName,
            photoURL: fbUser.photoURL,
            emailVerified: fbUser.emailVerified,
          });
          setCurrentUser(fallbackProfile);
          try {
            window.localStorage.setItem(cacheKey, JSON.stringify(fallbackProfile));
          } catch {
            // Ignore storage errors
          }
          if (urlInvite) {
            setServerModalOpen(true);
          }
        }
      } finally {
        if (!cancelled) {
          setAuthChecked(true);
        }
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Re-sync deferred profile bootstrap automatically when browser returns online
  useEffect(() => {
    if (!browserOnline) return;
    const fbUser = auth.currentUser;
    if (!fbUser || pendingBootstrapUidRef.current !== fbUser.uid) return;
    let cancelled = false;
    void enableNetwork(firestoreDb)
      .catch(() => {})
      .then(() => ensureUserWorkspaceBootstrap(fbUser))
      .then((freshProfile) => {
        if (cancelled) return;
        pendingBootstrapUidRef.current = null;
        setCurrentUser(freshProfile);
        try {
          window.localStorage.setItem(
            buildProfileCacheKey(fbUser.uid),
            JSON.stringify(freshProfile),
          );
        } catch {
          // Ignore quota errors
        }
      })
      .catch(() => {
        // Keep deferred until next online transition
      });
    return () => {
      cancelled = true;
    };
  }, [browserOnline]);

  // Best-effort offline presence update on tab close
  useEffect(() => {
    if (!currentUser) return;
    const uid = currentUser.id;
    const onPageHide = () => {
      void setUserOnlineStatus(
        uid,
        false,
        serversRef.current.map((s) => s.id),
      );
      const activeVoice = activeVoiceChannelRef.current;
      if (activeVoice) {
        void leaveVoiceInFirestore(uid, activeVoice.serverId);
      }
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [currentUser?.id]);

  // Keep fast-boot profile cache and remembered quick-login card synced when profile changes
  useEffect(() => {
    if (!currentUser) return;
    try {
      window.localStorage.setItem(buildProfileCacheKey(currentUser.id), JSON.stringify(currentUser));
      if (!currentUser.email) return;
      const rememberPref = shouldRememberSession(
        window.localStorage.getItem(REMEMBER_SESSION_STORAGE_KEY),
      );
      if (!rememberPref) return;
      const existing = parseRememberedAccounts(
        window.localStorage.getItem(REMEMBERED_ACCOUNTS_STORAGE_KEY),
      );
      const provider = auth.currentUser?.providerData.some((p) => p.providerId === 'google.com')
        ? 'google.com'
        : 'password';
      const next = upsertRememberedAccount(existing, {
        uid: currentUser.id,
        email: currentUser.email,
        username: currentUser.username,
        displayName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
        provider,
        lastUsedAt: Date.now(),
      });
      window.localStorage.setItem(REMEMBERED_ACCOUNTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }, [currentUser]);

  // Core Firestore real-time workspace subscriptions when logged in
  useEffect(() => {
    if (!currentUser) {
      setServers([]);
      setRawDmThreads([]);
      setMembersByServerMap({});
      setRawFriends([]);
      setFeaturedServers([]);
      setShowcasePackage(null);
      setVoiceParticipantsByChannel({});
      voiceParticipantsByServerRef.current.clear();
      return;
    }

    const uid = currentUser.id;

    const unsubSelfProfile = subscribeSelfPublicProfile(uid, (selfProfile) => {
      if (selfProfile) {
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                displayName: selfProfile.displayName,
                avatarUrl: selfProfile.avatarUrl,
                bio: selfProfile.bio,
                bannerColor: selfProfile.bannerColor,
                bannerUrl: selfProfile.bannerUrl,
                customStatus: selfProfile.customStatus,
                statusEmoji: selfProfile.statusEmoji,
                profileTitle: selfProfile.profileTitle,
                presenceStatus: selfProfile.presenceStatus,
                accentColor: selfProfile.accentColor,
                online: selfProfile.online,
                lastSeenAt: selfProfile.lastSeenAt,
              }
            : prev,
        );
      }
    });

    const unsubServers = subscribeUserServers(uid, (srvs) => {
      setServers(srvs);
      const currentSrvId = activeServerIdRef.current;
      const currentTarget = activeTargetRef.current;

      if (
        activeVoiceChannelRef.current &&
        !srvs.some((s) => s.id === activeVoiceChannelRef.current?.serverId)
      ) {
        setVoiceStageOpen(false);
        leaveVoiceChannel();
      }

      if (currentSrvId && !srvs.some((s) => s.id === currentSrvId)) {
        setServerSettingsId((prev) => (prev === currentSrvId ? null : prev));
        if (srvs.length > 0) {
          const fallback = srvs[0];
          setActiveMode('server');
          setActiveServerId(fallback.id);
          const firstNonVoice =
            fallback.channels.find((c) => c.type !== 'voice') ?? fallback.channels[0];
          setActiveChannelId(firstNonVoice?.id ?? null);
          setRawMessages([]);
        } else {
          setActiveMode('dm');
          setDmSubView('friends');
          setActiveServerId(null);
          setActiveChannelId(null);
          setRawMessages([]);
        }
        return;
      }

      if (srvs.length > 0 && !currentTarget.channelId && !currentTarget.dmThreadId) {
        const firstServer = srvs[0];
        setActiveMode('server');
        setActiveServerId(firstServer.id);
        const firstNonVoice =
          firstServer.channels.find((c) => c.type !== 'voice') ?? firstServer.channels[0];
        if (firstNonVoice) {
          setActiveChannelId(firstNonVoice.id);
        }
      }
    });

    const unsubDms = subscribeDmThreads(uid, directoryByIdRef.current, (threads) => {
      setRawDmThreads(threads);
    });

    const unsubFriends = subscribeFriendships(uid, directoryByIdRef.current, (list) => {
      setRawFriends(list);
    });

    const unsubSignals = subscribeMyVoiceSignals(uid, (payload) => {
      voiceSignalHandlerRef.current?.(payload);
    });

    const unsubFeatured = subscribeFeaturedServers((list) => {
      setFeaturedServers(list);
    });

    const unsubShowcasePkg = subscribeShowcasePackage(uid, (ent) => {
      setShowcasePackage(ent);
    });

    void ensureCommunityFeaturedEntryInFirestore();

    return () => {
      unsubSelfProfile();
      unsubServers();
      unsubDms();
      unsubFriends();
      unsubSignals();
      unsubFeatured();
      unsubShowcasePkg();
    };
  }, [currentUser?.id]);

  const activeServer = useMemo(
    () => servers.find((s) => s.id === activeServerId) ?? null,
    [servers, activeServerId],
  );

  const activeChannel = useMemo(
    () => activeServer?.channels.find((c) => c.id === activeChannelId) ?? null,
    [activeServer, activeChannelId],
  );

  const activeDmThread = useMemo(
    () => dmThreads.find((d) => d.id === activeDmThreadId) ?? null,
    [dmThreads, activeDmThreadId],
  );

  const activeServerVoiceChannels = useMemo(
    () => (activeServer ? activeServer.channels.filter((c) => c.type === 'voice') : []),
    [activeServer],
  );

  // Sync active server channels if server loads asynchronously after selection
  useEffect(() => {
    if (
      activeMode === 'server' &&
      activeServer &&
      activeServer.channels.length > 0 &&
      !activeChannel
    ) {
      const firstNonVoice =
        activeServer.channels.find((c) => c.type !== 'voice') ?? activeServer.channels[0];
      if (firstNonVoice) {
        setActiveChannelId(firstNonVoice.id);
      }
    }
  }, [activeMode, activeServer, activeChannel]);

  // Subscribe to members and voice participants across all joined servers (co-members only, never global users)
  const joinedServerIdsKey = useMemo(
    () => servers.map((s) => s.id).sort().join(','),
    [servers],
  );

  // Sync user's online presence strictly based on active foreground usage + heartbeat
  useEffect(() => {
    if (!currentUser) return;
    const uid = currentUser.id;
    const ids = joinedServerIdsKey ? joinedServerIdsKey.split(',').filter(Boolean) : [];
    setPresenceClockMs(Date.now());
    void setUserOnlineStatus(uid, shouldShowSelfOnline, ids);

    if (!shouldShowSelfOnline) return;
    const heartbeat = window.setInterval(() => {
      setPresenceClockMs(Date.now());
      void setUserOnlineStatus(uid, true, ids);
    }, PRESENCE_HEARTBEAT_INTERVAL_MS);

    return () => {
      window.clearInterval(heartbeat);
    };
  }, [currentUser?.id, shouldShowSelfOnline, joinedServerIdsKey]);

  useEffect(() => {
    if (!currentUser || !joinedServerIdsKey) {
      setMembersByServerMap({});
      voiceParticipantsByServerRef.current.clear();
      setVoiceParticipantsByChannel({});
      return;
    }

    const ids = joinedServerIdsKey.split(',').filter(Boolean);
    const idSet = new Set(ids);

    setMembersByServerMap((prev) => {
      const next: Record<string, UserProfile[]> = {};
      for (const k of Object.keys(prev)) {
        if (idSet.has(k)) next[k] = prev[k];
      }
      return next;
    });

    for (const existingSrvId of [...voiceParticipantsByServerRef.current.keys()]) {
      if (!idSet.has(existingSrvId)) {
        voiceParticipantsByServerRef.current.delete(existingSrvId);
      }
    }

    const memberUnsubs = ids.map((srvId) =>
      subscribeServerMembers(srvId, (members) => {
        setMembersByServerMap((prev) => ({ ...prev, [srvId]: members }));
      }),
    );

    const voiceUnsubs = ids.map((srvId) =>
      subscribeServerVoiceParticipants(srvId, (serverId, list) => {
        voiceParticipantsByServerRef.current.set(serverId, list);
        const all: VoiceParticipant[] = [];
        for (const pList of voiceParticipantsByServerRef.current.values()) {
          all.push(...pList);
        }
        setVoiceParticipantsByChannel(groupVoiceParticipantsByChannel(all));
      }),
    );

    return () => {
      for (const unsub of memberUnsubs) unsub();
      for (const unsub of voiceUnsubs) unsub();
    };
  }, [currentUser?.id, joinedServerIdsKey]);

  // Subscribe to active channel messages, polls, forum posts, and typing indicators
  useEffect(() => {
    if (!currentUser) return;
    if (activeMode === 'explore') return;
    if (activeMode === 'server' && (!activeServerId || !activeChannelId)) return;
    if (activeMode === 'dm' && (dmSubView === 'friends' || !activeDmThreadId)) return;

    setActiveForumPostId(null);
    setTypingMap(new Map());
    seenMsgIdsRef.current.clear();
    messageStreamPrimedRef.current = false;

    if (activeMode === 'server' && activeChannel?.type === 'poll' && activeServerId && activeChannelId) {
      setPollsLoading(true);
      const unsubPolls = subscribeChannelPolls(activeServerId, activeChannelId, (polls) => {
        setPollsByChannel((prev) => ({ ...prev, [activeChannelId]: polls }));
        setPollsLoading(false);
      });
      return () => unsubPolls();
    }

    if (activeMode === 'server' && activeChannel?.type === 'forum' && activeServerId && activeChannelId) {
      setForumLoading(true);
      const unsubForum = subscribeForumPosts(
        activeServerId,
        activeChannelId,
        currentUser.id,
        (posts) => {
          setForumPostsByChannel((prev) => ({ ...prev, [activeChannelId]: posts }));
          setForumLoading(false);
        },
      );
      return () => unsubForum();
    }

    setMessagesLoading(true);
    const handleMsgSnapshot = (nextMessages: ChatMessage[]) => {
      if (!messageStreamPrimedRef.current) {
        for (const m of nextMessages) {
          seenMsgIdsRef.current.add(m.id);
        }
        messageStreamPrimedRef.current = true;
      } else {
        const myId = currentUserRef.current?.id;
        const myHandle = currentUserRef.current?.username?.toLowerCase();
        const prefs = appPrefsRef.current;
        for (const m of nextMessages) {
          if (seenMsgIdsRef.current.has(m.id)) continue;
          seenMsgIdsRef.current.add(m.id);
          if (m.userId !== myId) {
            if (m.dmThreadId) {
              playUiCue('dm');
            } else if (doesMessageMentionUser(m.content, myHandle)) {
              playUiCue('mention');
            }
            if (
              prefs.desktopNotifications &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted' &&
              typeof document !== 'undefined' &&
              document.hidden
            ) {
              try {
                const body = prefs.messagePreviewNotification
                  ? m.content.trim() || 'Bir dosya veya medya gönderdi.'
                  : 'Yeni bir mesaj gönderdi.';
                new Notification(m.author.displayName, { body });
              } catch {
                // Ignore Notification errors
              }
            }
          }
        }
      }
      setRawMessages(nextMessages);
      setMessagesLoading(false);
    };

    const unsubMsgs =
      activeMode === 'server' && activeServerId && activeChannelId
        ? subscribeChannelMessages(activeServerId, activeChannelId, handleMsgSnapshot)
        : activeMode === 'dm' && activeDmThreadId
          ? subscribeDmMessages(activeDmThreadId, handleMsgSnapshot)
          : () => {};

    const unsubTyping = subscribeTypingStatus(
      {
        mode: activeMode,
        serverId: activeServerId,
        channelId: activeChannelId,
        dmThreadId: activeDmThreadId,
      },
      currentUser.id,
      setTypingMap,
    );

    return () => {
      unsubMsgs();
      unsubTyping();
    };
  }, [
    currentUser?.id,
    activeMode,
    dmSubView,
    activeServerId,
    activeChannelId,
    activeChannel?.type,
    activeDmThreadId,
    playUiCue,
  ]);

  // Subscribe to replies of the selected forum post
  useEffect(() => {
    if (
      !currentUser ||
      activeMode !== 'server' ||
      activeChannel?.type !== 'forum' ||
      !activeServerId ||
      !activeChannelId ||
      !activeForumPostId
    ) {
      return;
    }

    return subscribeForumReplies(
      activeServerId,
      activeChannelId,
      activeForumPostId,
      (replies) => {
        setForumRepliesByPost((prev) => ({ ...prev, [activeForumPostId]: replies }));
      },
    );
  }, [
    currentUser?.id,
    activeMode,
    activeChannel?.type,
    activeServerId,
    activeChannelId,
    activeForumPostId,
  ]);

  // Voice signaling handlers backed by Firestore
  const sendVoiceJoin = useCallback(
    (channelId: string, state: { muted: boolean; deafened: boolean }) => {
      const user = currentUserRef.current;
      if (!user) return;
      const srvId =
        serversRef.current.find((s) => s.channels.some((c) => c.id === channelId))?.id ||
        activeServerIdRef.current;
      if (!srvId) return;
      void joinVoiceInFirestore({
        user,
        serverId: srvId,
        channelId,
        muted: state.muted,
        deafened: state.deafened,
      });
    },
    [],
  );

  const sendVoiceLeave = useCallback(() => {
    const uid = currentUserRef.current?.id;
    const activeVoice = activeVoiceChannelRef.current;
    if (!uid || !activeVoice) return;
    void leaveVoiceInFirestore(uid, activeVoice.serverId);
  }, []);

  const sendVoiceState = useCallback(
    (state: {
      muted?: boolean;
      deafened?: boolean;
      speaking?: boolean;
      isStreaming?: boolean;
      streamTitle?: string;
      streamSource?: StreamSource | null;
      streamStartedAt?: number | null;
    }) => {
      const uid = currentUserRef.current?.id;
      const activeVoice = activeVoiceChannelRef.current;
      if (!uid || !activeVoice) return;
      void updateVoiceStateInFirestore({
        userId: uid,
        serverId: activeVoice.serverId,
        ...state,
      });
    },
    [],
  );

  const sendVoiceSignal = useCallback(
    (toUserId: string, channelId: string, signal: WebRtcSignalPayload) => {
      const uid = currentUserRef.current?.id;
      if (!uid) return;
      void sendVoiceSignalInFirestore(uid, toUserId, channelId, signal);
    },
    [],
  );

  const realtimeConnected = Boolean(currentUser) && browserOnline;

  const {
    activeVoiceChannel,
    muted: voiceMuted,
    serverMuted: voiceServerMuted,
    deafened: voiceDeafened,
    listenOnly: voiceListenOnly,
    voiceNotice,
    audioPlaybackBlocked,
    voiceConnectionState,
    voiceTransportMode,
    voiceSettings,
    pttActive,
    isStreaming,
    streamSource,
    streamStartedAt,
    localVideoStream,
    remoteVideoStreams,
    streamError,
    localMicLevel,
    setPttActive,
    syncExternalServerMute,
    dismissVoiceNotice,
    dismissStreamError,
    unlockAudioPlayback,
    retryMicrophone,
    updateVoiceSettings,
    joinVoiceChannel,
    leaveVoiceChannel,
    startStream,
    stopStream,
    toggleMute: toggleVoiceMute,
    toggleDeafen: toggleVoiceDeafen,
    handleVoiceSignal,
  } = useVoiceChat({
    currentUserId: currentUser?.id ?? null,
    wsConnected: realtimeConnected,
    relaySupported: false,
    voiceParticipantsByChannel,
    sendVoiceJoin,
    sendVoiceLeave,
    sendVoiceState,
    sendVoiceSignal,
  });

  voiceSignalHandlerRef.current = handleVoiceSignal;
  activeVoiceChannelRef.current = activeVoiceChannel
    ? { id: activeVoiceChannel.id, serverId: activeVoiceChannel.serverId }
    : null;

  // Play join/leave sound cues when other participants join or leave active voice room
  useEffect(() => {
    if (!activeVoiceChannel || !currentUser) {
      prevVoicePeerIdsRef.current.clear();
      return;
    }
    const peers = (voiceParticipantsByChannel[activeVoiceChannel.id] ?? [])
      .filter((p) => p.userId !== currentUser.id)
      .map((p) => p.userId);
    const nextSet = new Set(peers);
    const prevSet = prevVoicePeerIdsRef.current;

    if (prevSet.size > 0 || nextSet.size > 0) {
      let joined = false;
      let left = false;
      for (const id of nextSet) {
        if (!prevSet.has(id)) joined = true;
      }
      for (const id of prevSet) {
        if (!nextSet.has(id)) left = true;
      }
      if (joined) playUiCue('voice_join');
      else if (left) playUiCue('voice_leave');
    }
    prevVoicePeerIdsRef.current = nextSet;
  }, [activeVoiceChannel?.id, currentUser?.id, voiceParticipantsByChannel, playUiCue]);

  const getPermissionsForServer = useCallback(
    (serverId: string | null): RolePermissions => {
      if (!currentUser || !serverId) return EMPTY_ROLE_PERMISSIONS;
      if (
        serverId === DEFAULT_PROTECTED_SERVER_ID &&
        isAdminEmail(currentUser.email, Boolean(currentUser.emailVerified))
      ) {
        return ALL_ROLE_PERMISSIONS;
      }
      const srv = servers.find((s) => s.id === serverId);
      if (!srv) return EMPTY_ROLE_PERMISSIONS;
      const myMember = (membersByServerMap[serverId] ?? []).find((m) => m.id === currentUser.id);
      return resolveMemberPermissions({
        memberId: currentUser.id,
        memberRoleIds: myMember?.roleIds ?? [],
        serverOwnerId: srv.ownerId,
        serverId,
        roles: srv.roles ?? [],
        memberEmail: currentUser.email,
        memberEmailVerified: Boolean(currentUser.emailVerified),
      });
    },
    [currentUser, servers, membersByServerMap],
  );

  const canModerateMemberInServer = useCallback(
    (
      serverId: string | null,
      targetUserId: string,
      action: 'kickVoice' | 'muteVoice' | 'banMembers',
    ): boolean => {
      if (!currentUser || !serverId) return false;
      const srv = servers.find((s) => s.id === serverId);
      if (!srv) return false;
      return canModerateTargetMember({
        actorId: currentUser.id,
        targetId: targetUserId,
        serverOwnerId: srv.ownerId,
        actorPerms: getPermissionsForServer(serverId),
        action,
      });
    },
    [currentUser, servers, getPermissionsForServer],
  );

  // Sync external moderator voice kick & server-mute state in real time
  useEffect(() => {
    if (!activeVoiceChannel || !currentUser) {
      wasInActiveVoiceRef.current = null;
      return;
    }
    const list = voiceParticipantsByChannel[activeVoiceChannel.id] ?? [];
    const me = list.find((p) => p.userId === currentUser.id);
    if (me) {
      wasInActiveVoiceRef.current = activeVoiceChannel.id;
      syncExternalServerMute(Boolean(me.serverMuted));
    } else if (wasInActiveVoiceRef.current === activeVoiceChannel.id) {
      wasInActiveVoiceRef.current = null;
      setVoiceStageOpen(false);
      playUiCue('voice_leave');
      leaveVoiceChannel({
        skipFirestoreDelete: true,
        reasonNotice: 'Bir yetkili tarafından ses kanalından çıkarıldınız.',
      });
    }
  }, [
    activeVoiceChannel,
    currentUser?.id,
    voiceParticipantsByChannel,
    syncExternalServerMute,
    leaveVoiceChannel,
    playUiCue,
  ]);

  // Seed default Kurucu / Admin / Yönetici / Üye roles once for owned or admin servers with no roles
  useEffect(() => {
    if (!currentUser) {
      seededPresetRolesRef.current.clear();
      return;
    }
    for (const srv of servers) {
      if ((srv.roles?.length ?? 0) > 0) continue;
      if (seededPresetRolesRef.current.has(srv.id)) continue;
      const canSeed =
        srv.ownerId === currentUser.id ||
        (srv.id === DEFAULT_PROTECTED_SERVER_ID &&
          isAdminEmail(currentUser.email, Boolean(currentUser.emailVerified)));
      if (!canSeed) continue;
      seededPresetRolesRef.current.add(srv.id);
      void ensurePresetRolesInFirestore(srv, currentUser).catch(() => {});
    }
  }, [currentUser, servers]);

  // Automatically remove leftover seeded/demo users (Deneme Kullanıcısı, Koreli, etc.) from Kora Topluluk
  useEffect(() => {
    if (!currentUser || purgedDemoCommunitiesRef.current) return;
    const koraServer = servers.find((s) => s.id === DEFAULT_PROTECTED_SERVER_ID);
    if (!koraServer) return;
    const rawList = membersByServerMap[DEFAULT_PROTECTED_SERVER_ID] ?? [];
    const hasDemo = rawList.some(
      (m) => m.id !== currentUser.id && isSeededOrDemoMemberRecord(m),
    );
    if (!hasDemo) return;
    const perms = getPermissionsForServer(DEFAULT_PROTECTED_SERVER_ID);
    if (!perms.administrator && !perms.banMembers) return;
    purgedDemoCommunitiesRef.current = true;
    void purgeDemoMembersFromCommunityInFirestore(
      DEFAULT_PROTECTED_SERVER_ID,
      rawList,
      currentUser.id,
      koraServer.channels.map((c) => c.id),
    ).catch(() => {});
  }, [currentUser, servers, membersByServerMap, getPermissionsForServer]);

  // Subscribe to server bans when ServerSettingsModal is open for a server where caller can view bans
  useEffect(() => {
    if (!currentUser || !serverSettingsId) return;
    const perms = getPermissionsForServer(serverSettingsId);
    if (!perms.administrator && !perms.banMembers && !perms.manageServer) return;
    return subscribeServerBans(serverSettingsId, (bans) => {
      setBansByServer((prev) => ({ ...prev, [serverSettingsId]: bans }));
    });
  }, [currentUser?.id, serverSettingsId, getPermissionsForServer]);

  // Push-to-Talk keyboard binding
  useEffect(() => {
    if (!activeVoiceChannel || voiceSettings.inputMode !== 'ptt') {
      setPttActive(false);
      return;
    }
    const targetCode = voiceSettings.pttKey || 'Space';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== targetCode || e.repeat) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)
      ) {
        return;
      }
      if (targetCode === 'Space') e.preventDefault();
      setPttActive(true);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== targetCode) return;
      setPttActive(false);
    };
    const handleBlur = () => setPttActive(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      setPttActive(false);
    };
  }, [activeVoiceChannel, voiceSettings.inputMode, voiceSettings.pttKey, setPttActive]);

  const totalLeftPanelWidth = channelSidebarWidth;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSwitcherOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        updateLeftPanelOpen(!leftPanelOpen);
      } else if (e.key === 'Escape' && leftPanelOpen && window.innerWidth < 768) {
        updateLeftPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [leftPanelOpen, updateLeftPanelOpen]);

  const handleStartPull = useCallback(
    (startX: number) => {
      const startTime = performance.now();
      let maxDelta = 0;

      const onPointerMove = (moveEvent: PointerEvent) => {
        const deltaX = Math.max(0, moveEvent.clientX - startX);
        if (deltaX > maxDelta) maxDelta = deltaX;
        if (deltaX > 4) {
          setPullOffset(Math.min(totalLeftPanelWidth, deltaX));
        }
      };

      const finishPull = (endClientX: number) => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        setPullOffset(null);
        const deltaX = Math.max(0, endClientX - startX);
        const elapsed = Math.max(16, performance.now() - startTime);
        const velocity = deltaX / elapsed;
        if (maxDelta > 5 && shouldOpenPullDrawer(deltaX, velocity)) {
          updateLeftPanelOpen(true);
        }
      };

      const onPointerUp = (upEvent: PointerEvent) => finishPull(upEvent.clientX);
      const onPointerCancel = (cancelEvent: PointerEvent) => finishPull(cancelEvent.clientX);

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    },
    [totalLeftPanelWidth, updateLeftPanelOpen],
  );

  const handleResizeStart = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = channelSidebarWidth;
      setIsResizingSidebar(true);

      const onPointerMove = (moveEvent: PointerEvent) => {
        const rawWidth = startWidth + (moveEvent.clientX - startX);
        const { width, shouldCollapse } = clampChannelSidebarWidth(rawWidth);
        if (shouldCollapse) {
          cleanup();
          updateLeftPanelOpen(false);
          return;
        }
        setChannelSidebarWidth(width);
        try {
          window.localStorage.setItem('kora_channel_sidebar_width', String(width));
        } catch {
          // Ignore storage errors
        }
      };

      const cleanup = () => {
        setIsResizingSidebar(false);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
    },
    [channelSidebarWidth, updateLeftPanelOpen],
  );

  const closeOnMobileViewport = () => {
    if (window.innerWidth < 768) {
      updateLeftPanelOpen(false);
    }
  };

  const resolveUserProfileById = async (userId: string): Promise<UserProfile | null> => {
    if (currentUser && userId === currentUser.id) return currentUser;
    const cached =
      directoryById.get(userId) ||
      serverMembers.find((u) => u.id === userId) ||
      friends.find((f) => f.peer.id === userId)?.peer ||
      dmThreads.find((d) => d.peer.id === userId)?.peer;
    if (cached) return cached;

    try {
      const snap = await resilientGetDoc(doc(firestoreDb, 'public_profiles', userId));
      if (snap.exists()) {
        return mapPublicProfileDoc(snap.data() as Record<string, unknown>, currentUser?.id);
      }
    } catch {
      // Ignore fetch error
    }
    return null;
  };

  const buildInviteCard = (inviteCode: string): ServerInviteCard | null => {
    const clean = normalizeInviteCode(inviteCode);
    const matched =
      servers.find((s) => normalizeInviteCode(s.inviteCode) === clean) ?? activeServer;
    if (!matched) return null;
    const memberCount =
      matched.id === activeServer?.id ? Math.max(1, serverMembers.length) : 1;
    return {
      serverId: matched.id,
      name: matched.name,
      iconText: matched.iconText,
      iconColor: matched.iconColor,
      avatarUrl: matched.avatarUrl,
      inviteCode: matched.inviteCode || clean,
      memberCount,
    };
  };

  const handleSelectServer = (serverId: string) => {
    const srv = servers.find((s) => s.id === serverId);
    setActiveMode('server');
    setVoiceStageOpen(false);
    setActiveServerId(serverId);
    setActiveDmThreadId(null);
    setReplyTo(null);
    setTypingMap(new Map());
    if (srv && srv.channels.length > 0) {
      const firstCh = srv.channels.find((c) => c.type !== 'voice') ?? srv.channels[0];
      setActiveChannelId(firstCh.id);
    } else {
      setActiveChannelId(null);
    }
  };

  const handleServerDeleted = (deletedServerId: string) => {
    if (activeVoiceChannelRef.current?.serverId === deletedServerId) {
      setVoiceStageOpen(false);
      leaveVoiceChannel();
    }

    setServerSettingsId((prev) => (prev === deletedServerId ? null : prev));
    setChannelSettingsTarget((prev) => (prev?.serverId === deletedServerId ? null : prev));

    const nextServerId = pickNextActiveServerId(serversRef.current, deletedServerId);
    const nextServer = nextServerId
      ? serversRef.current.find((s) => s.id === nextServerId) ?? null
      : null;

    setServers((prev) => prev.filter((s) => s.id !== deletedServerId));

    if (activeServerIdRef.current === deletedServerId) {
      setInviteModalOpen(false);
      setChannelModalOpen(false);
      setReplyTo(null);
      setTypingMap(new Map());
      setRawMessages([]);

      if (nextServer) {
        setActiveMode('server');
        setVoiceStageOpen(false);
        setActiveServerId(nextServer.id);
        setActiveDmThreadId(null);
        const firstCh =
          nextServer.channels.find((c) => c.type !== 'voice') ?? nextServer.channels[0];
        if (firstCh) {
          setActiveChannelId(firstCh.id);
        } else {
          setActiveChannelId(null);
        }
      } else {
        setActiveMode('dm');
        setDmSubView('friends');
        setVoiceStageOpen(false);
        setActiveServerId(null);
        setActiveChannelId(null);
      }
    }
  };

  const handleSelectChannel = (channel: Channel) => {
    setActiveMode('server');
    setVoiceStageOpen(false);
    setActiveChannelId(channel.id);
    setActiveDmThreadId(null);
    setReplyTo(null);
    setTypingMap(new Map());
    closeOnMobileViewport();
  };

  const checkVoiceRoomCapacity = (channel: Channel): boolean => {
    const count = (voiceParticipantsByChannel[channel.id] ?? []).length;
    const alreadyInChannel = activeVoiceChannelRef.current?.id === channel.id;
    const limit = sanitizeVoiceLimit(channel.voiceLimit);
    if (isVoiceChannelFull(count, limit, alreadyInChannel)) {
      setVoiceErrorBanner(
        `"${channel.name}" ses odası dolu (${count}/${limit} kişi). Başka bir odaya geçin veya kanal limitini artırın.`,
      );
      return false;
    }
    return true;
  };

  const handleJoinVoiceChannelUi = (channel: Channel) => {
    if (!activeServer) return;
    if (activeVoiceChannel?.id === channel.id) {
      setVoiceStageOpen(true);
      closeOnMobileViewport();
      return;
    }
    if (!checkVoiceRoomCapacity(channel)) return;
    setVoiceErrorBanner(null);
    playUiCue('voice_join');
    void joinVoiceChannel(channel, activeServer.name);
    if (appPreferences.autoOpenVoiceStage) {
      setVoiceStageOpen(true);
    }
    closeOnMobileViewport();
  };

  const handleLeaveVoiceChannelUi = () => {
    playUiCue('voice_leave');
    setVoiceStageOpen(false);
    leaveVoiceChannel();
  };

  const handleOpenGoLive = useCallback(() => {
    dismissStreamError();
    setGoLiveModalOpen(true);
  }, [dismissStreamError]);

  const handleWatchStreamChannel = (channel: Channel) => {
    const srv = servers.find((s) => s.id === channel.serverId) ?? activeServer;
    if (!srv) return;
    if (activeVoiceChannel?.id !== channel.id) {
      if (!checkVoiceRoomCapacity(channel)) return;
      setVoiceErrorBanner(null);
      playUiCue('voice_join');
      void joinVoiceChannel(channel, srv.name);
    }
    setVoiceStageOpen(true);
    closeOnMobileViewport();
  };

  const handleStartBroadcast = async (options: {
    channelId: string;
    source: StreamSource;
    quality: StreamQualityPreset;
    includeSystemAudio: boolean;
  }): Promise<boolean> => {
    const targetServer =
      servers.find((s) => s.channels.some((c) => c.id === options.channelId)) ?? activeServer;
    const targetChannel = targetServer?.channels.find((c) => c.id === options.channelId);
    if (!targetServer || !targetChannel) return false;
    if (!checkVoiceRoomCapacity(targetChannel)) return false;

    const ok = await startStream({
      source: options.source,
      title: options.source === 'camera' ? 'Kamera' : 'Ekran Paylaşımı',
      quality: options.quality,
      includeSystemAudio: options.includeSystemAudio,
      ensureJoined: async () => {
        if (activeVoiceChannelRef.current?.id === targetChannel.id) {
          return true;
        }
        playUiCue('voice_join');
        return joinVoiceChannel(targetChannel, targetServer.name);
      },
    });
    if (!ok) return false;

    setVoiceStageOpen(true);
    return true;
  };

  const handleSelectExplore = () => {
    setActiveMode('explore');
    setVoiceStageOpen(false);
    setReplyTo(null);
    setTypingMap(new Map());
    closeOnMobileViewport();
  };

  const handleJoinFeaturedServer = async (entry: FeaturedServerEntry) => {
    if (!currentUser) return;
    const existing = servers.find((s) => s.id === entry.serverId);
    if (existing) {
      handleSelectServer(existing.id);
      return;
    }
    const joined = await joinServerByInviteCode(currentUser, entry.inviteCode);
    setServers((prev) => (prev.some((s) => s.id === joined.id) ? prev : [...prev, joined]));
    setActiveMode('server');
    setVoiceStageOpen(false);
    setActiveServerId(joined.id);
    if (joined.channels.length > 0) {
      const firstNonVoice = joined.channels.find((c) => c.type !== 'voice') ?? joined.channels[0];
      setActiveChannelId(firstNonVoice.id);
    } else {
      setActiveChannelId(null);
    }
  };

  const handleActivateShowcasePackage = async () => {
    if (!currentUser) return;
    const ent = await activateShowcasePackageInFirestore(currentUser.id);
    setShowcasePackage(ent);
  };

  const handleSelectDmHome = () => {
    setActiveMode('dm');
    setVoiceStageOpen(false);
    setReplyTo(null);
    setTypingMap(new Map());
    if (activeDmThreadId) {
      setDmSubView('thread');
    } else if (dmThreads.length > 0) {
      setActiveDmThreadId(dmThreads[0].id);
      setDmSubView('thread');
    } else {
      setDmSubView('friends');
    }
  };

  const handleSelectFriendsView = () => {
    setActiveMode('dm');
    setDmSubView('friends');
    setVoiceStageOpen(false);
    setReplyTo(null);
    setTypingMap(new Map());
    closeOnMobileViewport();
  };

  const handleSelectDmThread = (dmId: string) => {
    setActiveMode('dm');
    setDmSubView('thread');
    setVoiceStageOpen(false);
    setActiveDmThreadId(dmId);
    setReplyTo(null);
    setTypingMap(new Map());
    closeOnMobileViewport();
  };

  const handleStartDmWithUser = async (userId: string) => {
    if (!currentUser) return;
    const target = await resolveUserProfileById(userId);
    if (!target) return;
    const thread = await startDmWithUserInFirestore(currentUser, target);
    setRawDmThreads((prev) => {
      if (prev.some((d) => d.id === thread.id)) return prev;
      return [thread, ...prev];
    });
    setActiveMode('dm');
    setDmSubView('thread');
    setVoiceStageOpen(false);
    setActiveDmThreadId(thread.id);
    closeOnMobileViewport();
  };

  const handleStartDmByUsername = async (rawUsername: string) => {
    if (!currentUser) return;
    const found = await lookupUserByUsernameInFirestore(rawUsername, currentUser.id);
    if (!found) {
      throw new Error('Bu kullanıcı adına sahip bir hesap bulunamadı.');
    }
    if (found.id === currentUser.id) {
      throw new Error('Kendinizle direkt mesaj başlatamazsınız.');
    }
    await handleStartDmWithUser(found.id);
  };

  const handleLoadForumReplies = useCallback((postId: string) => {
    setActiveForumPostId(postId);
  }, []);

  const handleOpenProfileById = (userId: string) => {
    if (currentUser && userId === currentUser.id) {
      setProfileCardUser(currentUser);
      return;
    }
    const found =
      serverMembers.find((u) => u.id === userId) ||
      coMembers.find((u) => u.id === userId) ||
      friends.find((f) => f.peer.id === userId)?.peer ||
      dmThreads.find((d) => d.peer.id === userId)?.peer;

    if (found) {
      setProfileCardUser({
        ...found,
        online: onlineUserIds.has(found.id),
      });
      return;
    }

    const msgAuthor = rawMessages.find((m) => m.author.id === userId)?.author;
    if (msgAuthor) {
      setProfileCardUser({
        id: msgAuthor.id,
        username: msgAuthor.username,
        displayName: msgAuthor.displayName,
        avatarUrl: msgAuthor.avatarUrl,
        bio: '',
        online: onlineUserIds.has(msgAuthor.id),
        createdAt: Date.now(),
      });
    }
  };

  const handleSendFriendRequest = async (input: { username?: string; userId?: string }) => {
    if (!currentUser) return;
    await sendFriendRequestInFirestore(currentUser.id, input);
  };

  const handleAcceptFriend = async (relationId: string) => {
    await acceptFriendInFirestore(relationId);
  };

  const handleRemoveFriend = async (relationId: string) => {
    await removeFriendInFirestore(relationId);
  };

  const handleSendInviteToUser = async (userId: string, inviteCode: string) => {
    if (!currentUser) return;
    const target = await resolveUserProfileById(userId);
    if (!target) throw new Error('Kullanıcı bulunamadı.');
    const dmThread = await startDmWithUserInFirestore(currentUser, target);
    setRawDmThreads((prev) => {
      if (prev.some((d) => d.id === dmThread.id)) return prev;
      return [dmThread, ...prev];
    });
    const inviteCard = buildInviteCard(inviteCode);
    await sendMessageInFirestore({
      author: currentUser,
      dmThreadId: dmThread.id,
      content: inviteCard ? '' : `Sunucu davet kodu: ${normalizeInviteCode(inviteCode)}`,
      invite: inviteCard,
    });
  };

  const handleSendInviteToCurrentChat = async (inviteCode: string) => {
    if (!currentUser) return;
    const isServerChat = activeMode === 'server' && Boolean(activeServerId && activeChannelId);
    const isDmChat = activeMode === 'dm' && Boolean(activeDmThreadId);
    if (!isServerChat && !isDmChat) return;

    const inviteCard = buildInviteCard(inviteCode);
    const sent = await sendMessageInFirestore({
      author: currentUser,
      serverId: isServerChat ? activeServerId : null,
      channelId: isServerChat ? activeChannelId : null,
      dmThreadId: isDmChat ? activeDmThreadId : null,
      content: inviteCard ? '' : `Sunucu davet kodu: ${normalizeInviteCode(inviteCode)}`,
      invite: inviteCard,
    });
    setRawMessages((prev) => upsertMessageIdempotent(prev, sent));
  };

  const handleJoinInviteFromMessage = async (inviteCode: string, serverId: string) => {
    if (!currentUser) return;
    const existing = servers.find((s) => s.id === serverId);
    if (existing) {
      handleSelectServer(existing.id);
      return;
    }
    const joined = await joinServerByInviteCode(currentUser, inviteCode);
    setServers((prev) => (prev.some((s) => s.id === joined.id) ? prev : [...prev, joined]));
    setActiveMode('server');
    setActiveServerId(joined.id);
    if (joined.channels.length > 0) {
      const firstNonVoice =
        joined.channels.find((c) => c.type !== 'voice') ?? joined.channels[0];
      setActiveChannelId(firstNonVoice.id);
    } else {
      setActiveChannelId(null);
    }
  };

  const handleFilesSelected = (files: FileList | File[]) => {
    if (!currentUser) return;
    const scope: UploadScopeTarget | null =
      activeMode === 'server' && activeServerId
        ? { type: 'server', id: activeServerId, uploaderId: currentUser.id }
        : activeMode === 'dm' && activeDmThreadId
          ? { type: 'dm', id: activeDmThreadId, uploaderId: currentUser.id }
          : null;
    if (!scope) return;

    const arr = Array.from(files);
    for (const file of arr) {
      const localId = `up_${crypto.randomUUID()}`;
      const kind = classifyAttachmentKind(file.type, file.name);
      const previewUrl = kind === 'image' ? URL.createObjectURL(file) : undefined;
      const abortController = new AbortController();

      const initial: StagedUpload = {
        localId,
        file,
        fileName: file.name || 'dosya',
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        kind,
        progress: 0,
        uploadedBytes: 0,
        speedBytesPerSec: 0,
        status: 'uploading',
        previewUrl,
        abortController,
      };

      setStagedUploads((prev) => [...prev, initial]);

      uploadFileInChunks(
        file,
        (info) => {
          setStagedUploads((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    progress: info.progress,
                    uploadedBytes: info.uploadedBytes,
                    speedBytesPerSec: info.speedBytesPerSec,
                  }
                : item,
            ),
          );
        },
        abortController.signal,
        scope,
      )
        .then((attachment) => {
          setStagedUploads((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? { ...item, status: 'ready', progress: 100, attachment }
                : item,
            ),
          );
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setStagedUploads((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    status: 'error',
                    errorMessage: err instanceof Error ? err.message : 'Yükleme başarısız',
                  }
                : item,
            ),
          );
        });
    }
  };

  const handleRemoveUpload = (localId: string) => {
    setStagedUploads((prev) => {
      const target = prev.find((u) => u.localId === localId);
      if (target) {
        target.abortController?.abort();
        if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((u) => u.localId !== localId);
    });
  };

  const handleSendMessage = async (content: string) => {
    if (!currentUser) return;
    const isServerChat = activeMode === 'server' && Boolean(activeServerId && activeChannelId);
    const isDmChat = activeMode === 'dm' && Boolean(activeDmThreadId);
    if (!isServerChat && !isDmChat) return;

    const readyAttachments = stagedUploads
      .filter((u) => u.status === 'ready' && u.attachment)
      .map((u) => u.attachment!);

    let outboundContent = content;
    let autoReactions: string[] | undefined;

    if (content.trim().startsWith('/') && readyAttachments.length === 0) {
      const parsedCmd = parseSlashCommand(content);
      if (parsedCmd?.kind === 'error') {
        throw new Error(parsedCmd.message);
      }
      if (parsedCmd?.kind === 'invite') {
        if (!isServerChat || !activeServer) {
          throw new Error('/davet komutu yalnızca bir sunucu kanalında kullanılabilir.');
        }
        await handleSendInviteToCurrentChat(activeServer.inviteCode);
        return;
      }
      if (parsedCmd?.kind === 'message') {
        outboundContent = parsedCmd.content;
        autoReactions = parsedCmd.autoReactions;
      }
    }

    const sent = await sendMessageInFirestore({
      author: currentUser,
      serverId: isServerChat ? activeServerId : null,
      channelId: isServerChat ? activeChannelId : null,
      dmThreadId: isDmChat ? activeDmThreadId : null,
      content: outboundContent,
      replyTo,
      attachments: readyAttachments,
    });

    setRawMessages((prev) => upsertMessageIdempotent(prev, sent));
    setReplyTo(null);
    setStagedUploads((prev) => {
      for (const u of prev) {
        if (u.previewUrl) URL.revokeObjectURL(u.previewUrl);
      }
      return [];
    });

    if (autoReactions && autoReactions.length > 0) {
      for (const emoji of autoReactions) {
        void toggleMessageReactionInFirestore({
          userId: currentUser.id,
          messageId: sent.id,
          emoji,
          serverId: isServerChat ? activeServerId : null,
          channelId: isServerChat ? activeChannelId : null,
          dmThreadId: isDmChat ? activeDmThreadId : null,
        });
      }
    }
  };

  const handleSendGif = async (gifUrl: string) => {
    if (!currentUser) return;
    const isServerChat = activeMode === 'server' && Boolean(activeServerId && activeChannelId);
    const isDmChat = activeMode === 'dm' && Boolean(activeDmThreadId);
    if (!isServerChat && !isDmChat) return;

    const sent = await sendMessageInFirestore({
      author: currentUser,
      serverId: isServerChat ? activeServerId : null,
      channelId: isServerChat ? activeChannelId : null,
      dmThreadId: isDmChat ? activeDmThreadId : null,
      content: '',
      gifUrl,
      replyTo,
    });
    setRawMessages((prev) => upsertMessageIdempotent(prev, sent));
    setReplyTo(null);
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!currentUser) return;
    const isServerChat = activeMode === 'server' && Boolean(activeServerId && activeChannelId);
    const isDmChat = activeMode === 'dm' && Boolean(activeDmThreadId);
    if (!isServerChat && !isDmChat) return;

    const uid = currentUser.id;
    const prevMessages = rawMessages;
    setRawMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, reactions: toggleReactionInList(m.reactions, emoji, uid, 25) }
          : m,
      ),
    );

    try {
      await toggleMessageReactionInFirestore({
        userId: uid,
        messageId,
        emoji,
        serverId: isServerChat ? activeServerId : null,
        channelId: isServerChat ? activeChannelId : null,
        dmThreadId: isDmChat ? activeDmThreadId : null,
      });
    } catch {
      setRawMessages(prevMessages);
      setVoiceErrorBanner('Tepki kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.');
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    const isServerChat = activeMode === 'server' && Boolean(activeServerId && activeChannelId);
    const isDmChat = activeMode === 'dm' && Boolean(activeDmThreadId);
    if (!isServerChat && !isDmChat) return;

    await editMessageInFirestore({
      messageId,
      content,
      serverId: isServerChat ? activeServerId : null,
      channelId: isServerChat ? activeChannelId : null,
      dmThreadId: isDmChat ? activeDmThreadId : null,
    });
  };

  const handleDeleteMessage = async (messageId: string) => {
    const isServerChat = activeMode === 'server' && Boolean(activeServerId && activeChannelId);
    const isDmChat = activeMode === 'dm' && Boolean(activeDmThreadId);
    if (!isServerChat && !isDmChat) return;

    try {
      await deleteMessageInFirestore({
        messageId,
        serverId: isServerChat ? activeServerId : null,
        channelId: isServerChat ? activeChannelId : null,
        dmThreadId: isDmChat ? activeDmThreadId : null,
      });
      setRawMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch {
      setVoiceErrorBanner('Bu mesajı silme yetkiniz yok veya mesaj zaten kaldırılmış.');
    }
  };

  const handleKickFromVoice = useCallback(
    async (serverId: string, targetUserId: string) => {
      if (!currentUser) return;
      if (!canModerateMemberInServer(serverId, targetUserId, 'kickVoice')) {
        setVoiceErrorBanner('Bu üyeyi sesten atma yetkiniz yok.');
        return;
      }
      try {
        await kickMemberFromVoiceInFirestore(serverId, targetUserId);
      } catch (err) {
        setVoiceErrorBanner(
          err instanceof Error ? err.message : 'Üye ses kanalından çıkarılamadı.',
        );
      }
    },
    [currentUser, canModerateMemberInServer],
  );

  const handleToggleVoiceServerMute = useCallback(
    async (serverId: string, targetUserId: string, nextServerMuted: boolean) => {
      if (!currentUser) return;
      if (!canModerateMemberInServer(serverId, targetUserId, 'muteVoice')) {
        setVoiceErrorBanner('Bu üyeyi seste susturma yetkiniz yok.');
        return;
      }
      try {
        await setVoiceServerMuteInFirestore(serverId, targetUserId, nextServerMuted, currentUser.id);
      } catch (err) {
        setVoiceErrorBanner(
          err instanceof Error ? err.message : 'Sunucu susturma durumu güncellenemedi.',
        );
      }
    },
    [currentUser, canModerateMemberInServer],
  );

  const handleKickFromServer = useCallback(
    async (serverId: string, targetUserId: string) => {
      if (!currentUser) return;
      if (!canModerateMemberInServer(serverId, targetUserId, 'banMembers')) {
        setVoiceErrorBanner('Bu üyeyi sunucudan atma yetkiniz yok.');
        return;
      }
      try {
        await kickServerMemberInFirestore(serverId, targetUserId);
        setProfileCardUser((prev) => (prev?.id === targetUserId ? null : prev));
      } catch (err) {
        setVoiceErrorBanner(err instanceof Error ? err.message : 'Üye sunucudan atılamadı.');
      }
    },
    [currentUser, canModerateMemberInServer],
  );

  const handleOpenBanModal = useCallback(
    (serverId: string, targetUser: UserProfile) => {
      if (!canModerateMemberInServer(serverId, targetUser.id, 'banMembers')) {
        setVoiceErrorBanner('Bu üyeyi yasaklama yetkiniz yok.');
        return;
      }
      const srv = servers.find((s) => s.id === serverId);
      setBanTarget({
        serverId,
        serverName: srv?.name ?? 'Sunucu',
        user: targetUser,
      });
    },
    [canModerateMemberInServer, servers],
  );

  const handleConfirmBanMember = useCallback(
    async (targetUser: UserProfile, reason: string) => {
      if (!currentUser || !banTarget) return;
      await banServerMemberInFirestore(banTarget.serverId, targetUser, currentUser, reason);
      setMembersByServerMap((prev) => ({
        ...prev,
        [banTarget.serverId]: (prev[banTarget.serverId] ?? []).filter(
          (m) => m.id !== targetUser.id,
        ),
      }));
      setProfileCardUser((prev) => (prev?.id === targetUser.id ? null : prev));
    },
    [currentUser, banTarget],
  );

  const handleUnbanMember = useCallback(
    async (serverId: string, targetUserId: string) => {
      try {
        await unbanServerMemberInFirestore(serverId, targetUserId);
      } catch (err) {
        setVoiceErrorBanner(err instanceof Error ? err.message : 'Yasak kaldırılamadı.');
      }
    },
    [],
  );

  const handleCleanupCommunityDemoMembers = useCallback(async () => {
    if (!currentUser) return { removedMembers: 0, removedMessages: 0 };
    const koraServer = servers.find((s) => s.id === DEFAULT_PROTECTED_SERVER_ID);
    const rawList = membersByServerMap[DEFAULT_PROTECTED_SERVER_ID] ?? [];
    return purgeDemoMembersFromCommunityInFirestore(
      DEFAULT_PROTECTED_SERVER_ID,
      rawList,
      currentUser.id,
      koraServer ? koraServer.channels.map((c) => c.id) : undefined,
    );
  }, [currentUser, servers, membersByServerMap]);

  const handleLogout = async () => {
    const uid = currentUser?.id;
    const activeVoice = activeVoiceChannelRef.current;
    leaveVoiceChannel();
    if (uid && activeVoice) {
      await leaveVoiceInFirestore(uid, activeVoice.serverId).catch(() => {});
    }
    if (uid) {
      try {
        window.localStorage.removeItem(buildProfileCacheKey(uid));
      } catch {
        // Ignore storage errors
      }
      await setUserOnlineStatus(
        uid,
        false,
        serversRef.current.map((s) => s.id),
      ).catch(() => {});
    }
    await signOut(auth).catch(() => {});
    setCurrentUser(null);
    setServers([]);
    setRawDmThreads([]);
    setMembersByServerMap({});
    setRawFriends([]);
    setRawMessages([]);
    setActiveServerId(null);
    setActiveChannelId(null);
    setActiveDmThreadId(null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  const activeServerPermissions = useMemo(
    () => getPermissionsForServer(activeServerId),
    [getPermissionsForServer, activeServerId],
  );

  const activeVoicePermissions = useMemo(
    () => getPermissionsForServer(activeVoiceChannel?.serverId ?? null),
    [getPermissionsForServer, activeVoiceChannel?.serverId],
  );

  const settingsServerPermissions = useMemo(
    () => getPermissionsForServer(serverSettingsId),
    [getPermissionsForServer, serverSettingsId],
  );

  const voiceParticipantIdsByServer = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    for (const participants of Object.values(voiceParticipantsByChannel)) {
      for (const p of participants) {
        if (!map[p.serverId]) map[p.serverId] = new Set<string>();
        map[p.serverId].add(p.userId);
      }
    }
    return map;
  }, [voiceParticipantsByChannel]);

  if (!authChecked) {
    return (
      <div
        data-testid="kora-splash-screen"
        className="min-h-screen w-full bg-[var(--kora-canvas)] kora-studio-grid relative overflow-hidden flex items-center justify-center p-6 select-none"
      >
        <div className="relative flex flex-col items-center gap-4 text-center">
          <KoraBrandMark size="xl" className="animate-pulse" />
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold tracking-tight text-white">
              {t(appPreferences.language, 'appName')}
            </h1>
            <p className="text-xs text-zinc-400">{t(appPreferences.language, 'splashSubtitle')}</p>
          </div>
          <div className="w-44 h-1 rounded-full bg-white/[0.08] overflow-hidden">
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[var(--kora-accent)] to-[var(--kora-secondary)] animate-[pulse_1.1s_ease-in-out_infinite]" />
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        blockedAccess={blockedAccess}
        language={appPreferences.language}
        colorPalette={appPreferences.colorPalette}
        onSelectLanguage={(language) => updateAppPreferences({ language })}
        onSelectPalette={(colorPalette) => updateAppPreferences({ colorPalette })}
        onAccessCleared={() => setBlockedAccess(null)}
        onAuthenticated={(user) => {
          setBlockedAccess(null);
          setCurrentUser(user);
          if (pendingUrlInviteCode) {
            setServerModalOpen(true);
          }
        }}
      />
    );
  }

  const hasActiveConversation =
    (activeMode === 'server' && Boolean(activeChannel)) ||
    (activeMode === 'dm' && dmSubView === 'thread' && Boolean(activeDmThread));

  const isSpecialChannel =
    activeMode === 'server' &&
    (activeChannel?.type === 'poll' || activeChannel?.type === 'forum');

  const composerPlaceholder =
    activeMode === 'server' && activeChannel
      ? t(appPreferences.language, 'composerServerPlaceholder', { name: activeChannel.name })
      : activeDmThread
        ? t(appPreferences.language, 'composerDmPlaceholder', {
            name: activeDmThread.peer.displayName,
          })
        : t(appPreferences.language, 'composerSelectRoomPlaceholder');

  const voiceStatusLabel =
    voiceConnectionState === 'reconnecting'
      ? 'Yeniden bağlanıyor...'
      : voiceConnectionState === 'connecting'
        ? 'Bağlanıyor...'
        : 'Ses Bağlı';

  const rootSurfaceClass =
    appPreferences.themeSurface === 'midnight'
      ? 'bg-[var(--kora-rail)]'
      : appPreferences.themeSurface === 'charcoal'
        ? 'bg-[var(--kora-surface)]'
        : 'bg-[var(--kora-canvas)]';

  const effectiveVoiceStageOpen = Boolean(activeVoiceChannel && voiceStageOpen);

  const canManageActiveServerRoles = Boolean(
    activeServer &&
      currentUser &&
      (activeServerPermissions.administrator || activeServerPermissions.manageRoles),
  );

  const isDiscordLayout = appPreferences.sidebarLayout === 'discord';
  const hideMembersForCommunity = shouldHideServerMembers(
    activeMode === 'server' ? 'server' : 'dm',
    activeServer?.id,
  );
  const canManageActiveChannels = Boolean(
    activeServer &&
      (activeServerPermissions.administrator || activeServerPermissions.manageChannels),
  );
  const composerWriteCheck =
    activeMode === 'server'
      ? canUserWriteToChannel(
          activeChannel,
          activeServerPermissions,
          activeServerPermissions.administrator,
        )
      : { allowed: true, reason: null };

  const channelSettingsServer = channelSettingsTarget
    ? servers.find((s) => s.id === channelSettingsTarget.serverId) ?? null
    : null;
  const channelSettingsChannel = channelSettingsTarget
    ? channelSettingsServer?.channels.find((c) => c.id === channelSettingsTarget.channelId) ?? null
    : null;
  const canManageChannelSettingsTarget = Boolean(
    channelSettingsServer &&
      (getPermissionsForServer(channelSettingsServer.id).administrator ||
        getPermissionsForServer(channelSettingsServer.id).manageChannels),
  );

  const sharedSidebarProps = {
    currentUser,
    wsConnected: realtimeConnected,
    servers,
    activeMode,
    dmSubView,
    activeServer,
    activeServerId,
    activeChannelId,
    activeDmThreadId,
    dmThreads,
    friends,
    directoryUsers: coMembersWithPresence,
    voiceParticipantsByChannel,
    activeVoiceChannel,
    voiceMuted,
    voiceServerMuted,
    voiceDeafened,
    voiceListenOnly,
    isStreaming,
    canKickVoice: activeServerPermissions.administrator || activeServerPermissions.kickVoice,
    canMuteVoice: activeServerPermissions.administrator || activeServerPermissions.muteVoice,
    canManageChannels: canManageActiveChannels,
    selfMonitor: voiceSettings.selfMonitor,
    localMicLevel,
    onToggleSelfMonitor: () =>
      void updateVoiceSettings({ selfMonitor: !voiceSettings.selfMonitor }),
    canModerateVoiceUser: (srvId: string, uid: string) =>
      canModerateMemberInServer(srvId, uid, 'kickVoice') ||
      canModerateMemberInServer(srvId, uid, 'muteVoice'),
    onKickFromVoice: (srvId: string, uid: string) => void handleKickFromVoice(srvId, uid),
    onToggleVoiceServerMute: (srvId: string, uid: string, nextMuted: boolean) =>
      void handleToggleVoiceServerMute(srvId, uid, nextMuted),
    width: channelSidebarWidth,
    onSelectDmHome: handleSelectDmHome,
    onSelectExplore: handleSelectExplore,
    onSelectFriendsView: handleSelectFriendsView,
    onSelectServer: handleSelectServer,
    onOpenServerModal: () => setServerModalOpen(true),
    onOpenInviteModal: () => setInviteModalOpen(true),
    onOpenFriendsModal: () => setFriendsModalOpen(true),
    onSelectChannel: handleSelectChannel,
    onOpenChannelSettings: (ch: Channel) =>
      setChannelSettingsTarget({ serverId: ch.serverId, channelId: ch.id }),
    onJoinVoiceChannel: handleJoinVoiceChannelUi,
    onOpenVoiceStage: () => setVoiceStageOpen(true),
    onOpenGoLive: handleOpenGoLive,
    onStopStream: stopStream,
    onWatchStream: handleWatchStreamChannel,
    onLeaveVoiceChannel: handleLeaveVoiceChannelUi,
    onToggleVoiceMute: toggleVoiceMute,
    onToggleVoiceDeafen: toggleVoiceDeafen,
    onSelectDmThread: handleSelectDmThread,
    onStartDmWithUser: (uid: string) => void handleStartDmWithUser(uid),
    onStartDmByUsername: handleStartDmByUsername,
    onOpenCreateChannel: (defaultType: ChannelType = 'text') => {
      setChannelModalDefaultType(defaultType);
      setChannelModalOpen(true);
    },
    onOpenServerSettings: (srvId: string) => {
      setServerSettingsInitialTab('overview');
      setServerSettingsId(srvId);
    },
    onOpenQuickProfile: () => setQuickProfileOpen(true),
    onOpenSettingsModal: openSettingsModal,
    language: appPreferences.language,
    colorPalette: appPreferences.colorPalette,
    showFloatingQuickActions: appPreferences.showFloatingQuickActions,
    onSelectPalette: (colorPalette: AppPreferences['colorPalette']) =>
      updateAppPreferences({ colorPalette }),
    onSelectLanguage: (language: AppPreferences['language']) => updateAppPreferences({ language }),
    onChangePresence: async (presenceStatus: PresenceStatus) => {
      const updated = await updateMyProfileInFirestore(
        currentUser,
        {
          displayName: currentUser.displayName,
          bio: currentUser.bio,
          avatarUrl: currentUser.avatarUrl,
          bannerColor: currentUser.bannerColor,
          bannerUrl: currentUser.bannerUrl,
          customStatus: currentUser.customStatus,
          statusEmoji: currentUser.statusEmoji,
          profileTitle: currentUser.profileTitle,
          presenceStatus,
          accentColor: currentUser.accentColor,
        },
        servers.map((s) => s.id),
      );
      setCurrentUser(updated);
    },
  };

  return (
    <div
      className={`h-screen w-full ${rootSurfaceClass} text-zinc-100 flex overflow-hidden relative`}
      onDragOver={(e) => {
        e.preventDefault();
        if (hasActiveConversation && !effectiveVoiceStageOpen && !isSpecialChannel) {
          setIsDraggingOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* Drag-and-drop overlay */}
      {isDraggingOver && (
        <div className="fixed inset-0 z-40 bg-[var(--kora-canvas)]/88 border-2 border-dashed border-[var(--kora-accent)] m-3 rounded-2xl flex flex-col items-center justify-center pointer-events-none">
          <UploadCloud className="w-12 h-12 text-[var(--kora-accent)] mb-3" />
          <p className="font-display text-xl font-bold text-white">
            Dosya veya Görselleri Buraya Bırakın
          </p>
          <p className="text-sm text-zinc-300 mt-1">
            Görseller otomatik sıkıştırılır; dosyalar doğrudan bulut sohbetine eklenir.
          </p>
        </div>
      )}

      {/* Discord-style permanent desktop vertical server rail + docked channel panel */}
      {isDiscordLayout && (
        <div className="hidden md:flex h-full shrink-0">
          <ServerRail
            orientation="vertical"
            servers={servers}
            activeMode={activeMode}
            activeServerId={activeServerId}
            onSelectDmHome={handleSelectDmHome}
            onSelectExplore={handleSelectExplore}
            onSelectServer={handleSelectServer}
            onOpenServerModal={() => setServerModalOpen(true)}
            onOpenServerSettings={(srvId) => {
              setServerSettingsInitialTab('overview');
              setServerSettingsId(srvId);
            }}
          />
          <ChannelSidebar
            {...sharedSidebarProps}
            hideServerRail
            isResizing={isResizingSidebar}
            onResizeStart={handleResizeStart}
          />
        </div>
      )}

      {/* Collapsed Left-Edge Cursor Pull Rail (desktop in drawer mode, mobile always) */}
      {!leftPanelOpen && (
        <div className={isDiscordLayout ? 'md:hidden h-full shrink-0 flex' : 'h-full shrink-0 flex'}>
          <LeftEdgePullHandle
            activeMode={activeMode}
            activeServer={activeServer}
            wsConnected={realtimeConnected}
            isDragging={pullOffset !== null}
            onStartPull={handleStartPull}
            onClickOpen={() => updateLeftPanelOpen(true)}
          />
        </div>
      )}

      {/* Live cursor-pull preview overlay while dragging from left edge */}
      {!leftPanelOpen && pullOffset !== null && pullOffset > 4 && (
        <div className={`fixed inset-0 z-40 pointer-events-none ${isDiscordLayout ? 'md:hidden' : ''}`}>
          <div
            className="absolute inset-0 bg-black transition-opacity duration-75"
            style={{ opacity: Math.min(0.5, (pullOffset / totalLeftPanelWidth) * 0.5) }}
          />
          <div
            className="relative flex h-full shadow-2xl"
            style={{
              width: `${totalLeftPanelWidth}px`,
              transform: `translateX(${pullOffset - totalLeftPanelWidth}px)`,
            }}
          >
            <ChannelSidebar {...sharedSidebarProps} />
          </div>
        </div>
      )}

      {/* Unified Kora Workspace Drawer (desktop in drawer mode, mobile slide-out always) */}
      {leftPanelOpen && (
        <div className={isDiscordLayout ? 'md:hidden' : 'contents'}>
          <div className="fixed inset-y-0 left-0 z-40 md:static md:z-auto flex h-full shrink-0 bg-[#15171C] shadow-2xl md:shadow-none">
            <ChannelSidebar
              {...sharedSidebarProps}
              isResizing={isResizingSidebar}
              onResizeStart={handleResizeStart}
              onCollapsePanel={() => updateLeftPanelOpen(false)}
            />
          </div>
          <button
            type="button"
            aria-label="Menüyü kapat"
            onClick={() => updateLeftPanelOpen(false)}
            className="fixed inset-0 z-30 bg-black/60 md:hidden"
          />
        </div>
      )}

      {/* Main Chat Viewport */}
      <main className={`flex-1 min-w-0 flex flex-col h-full ${rootSurfaceClass}`}>
        <ChatHeader
          activeMode={activeMode}
          dmSubView={dmSubView}
          channel={activeChannel}
          dmThread={activeDmThread}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          showMemberSidebar={showMemberSidebar}
          onToggleMemberSidebar={() => {
            if (window.innerWidth >= 1024) setShowMemberSidebar((v) => !v);
            else setMobileMembersOpen((v) => !v);
          }}
          hideMemberToggle={hideMembersForCommunity}
          leftPanelOpen={leftPanelOpen}
          onToggleLeftPanel={() => updateLeftPanelOpen(!leftPanelOpen)}
          discordDockedDesktop={isDiscordLayout}
          canManageChannels={canManageActiveChannels}
          onOpenChannelSettings={
            activeChannel
              ? () =>
                  setChannelSettingsTarget({
                    serverId: activeChannel.serverId,
                    channelId: activeChannel.id,
                  })
              : undefined
          }
          onOpenQuickSwitcher={() => setQuickSwitcherOpen(true)}
          activeVoiceChannel={activeVoiceChannel}
          voiceStageOpen={effectiveVoiceStageOpen}
          onOpenVoiceStage={() => setVoiceStageOpen(true)}
          currentUser={currentUser}
          wsConnected={realtimeConnected}
          language={appPreferences.language}
          colorPalette={appPreferences.colorPalette}
          showFloatingQuickActions={appPreferences.showFloatingQuickActions}
          voiceMuted={voiceMuted}
          voiceDeafened={voiceDeafened}
          onToggleVoiceMute={toggleVoiceMute}
          onToggleVoiceDeafen={toggleVoiceDeafen}
          onSelectPalette={sharedSidebarProps.onSelectPalette}
          onSelectLanguage={sharedSidebarProps.onSelectLanguage}
          onChangePresence={sharedSidebarProps.onChangePresence}
          onOpenQuickProfile={() => setQuickProfileOpen(true)}
          onOpenSettingsModal={openSettingsModal}
        />

        {!effectiveVoiceStageOpen && (activeVoiceChannel || voiceNotice || voiceErrorBanner) && (
          <div className="px-3 sm:px-4 py-2 bg-[var(--kora-header)]/95 backdrop-blur-md border-b border-[var(--kora-secondary)]/25 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
              {activeVoiceChannel && (
                <>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--kora-secondary)] min-w-0">
                    <AudioLines className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{activeVoiceChannel.name}</span>
                  </span>
                  <span className="hidden sm:inline text-zinc-600 shrink-0" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[11px] font-medium text-[var(--kora-secondary)] shrink-0 whitespace-nowrap">
                    {voiceStatusLabel}
                  </span>
                  <span className="hidden sm:inline text-zinc-600 shrink-0" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[11px] sm:text-xs text-zinc-400 font-mono-nums shrink-0 whitespace-nowrap">
                    {formatVoiceHeaderRoomMeta(
                      voiceParticipantsByChannel[activeVoiceChannel.id]?.length ?? 1,
                      activeVoiceChannel.voiceLimit,
                    )}
                  </span>
                </>
              )}
              {(voiceErrorBanner || voiceNotice) && (
                <span
                  className="text-xs text-amber-200 truncate"
                  title={voiceErrorBanner || voiceNotice || ''}
                >
                  {voiceErrorBanner || voiceNotice}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {audioPlaybackBlocked && activeVoiceChannel && (
                <button
                  type="button"
                  onClick={() => void unlockAudioPlayback()}
                  className="px-2.5 py-1 rounded-lg bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Sesi Etkinleştir</span>
                </button>
              )}

              {voiceListenOnly && activeVoiceChannel && (
                <button
                  type="button"
                  onClick={() => void retryMicrophone()}
                  className="px-2.5 py-1 rounded-lg bg-[var(--kora-secondary)] hover:opacity-90 text-[#04141c] text-xs font-bold flex items-center gap-1 whitespace-nowrap transition-opacity cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5 shrink-0" />
                  <span>Mikrofonu Bağla</span>
                </button>
              )}

              {activeVoiceChannel && (
                <>
                  <button
                    type="button"
                    data-testid="voice-bar-self-monitor-btn"
                    onClick={() =>
                      void updateVoiceSettings({ selfMonitor: !voiceSettings.selfMonitor })
                    }
                    aria-pressed={voiceSettings.selfMonitor}
                    title="Kendi sesini kulaklıktan canlı duy"
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      voiceSettings.selfMonitor
                        ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                        : 'bg-[var(--kora-elevated)] text-zinc-200 hover:bg-white/[0.1]'
                    }`}
                  >
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden md:inline">
                      {voiceSettings.selfMonitor ? 'Sesimi Duy: Açık' : 'Sesimi Duy'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="voice-bar-screen-share-btn"
                    onClick={() => (isStreaming ? stopStream() : handleOpenGoLive())}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      isStreaming
                        ? 'bg-rose-500 text-white hover:bg-rose-400'
                        : 'bg-[var(--kora-secondary-soft)] text-[var(--kora-secondary)] hover:opacity-90 border border-[var(--kora-secondary)]/35'
                    }`}
                  >
                    {isStreaming ? (
                      <MonitorOff className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <MonitorUp className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="hidden sm:inline">
                      {isStreaming ? 'Paylaşımı Durdur' : 'Ekran Paylaş'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleVoiceMute}
                    aria-label={
                      voiceServerMuted
                        ? 'Yetkili tarafından seste susturuldunuz'
                        : voiceMuted
                          ? 'Mikrofonu aç'
                          : 'Mikrofonu kapat'
                    }
                    title={voiceServerMuted ? 'Yetkili tarafından seste susturuldunuz' : undefined}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      voiceServerMuted
                        ? 'bg-rose-500/25 text-rose-200 cursor-not-allowed'
                        : voiceMuted
                          ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                          : 'bg-[var(--kora-elevated)] text-zinc-200 hover:bg-white/[0.1]'
                    }`}
                  >
                    {voiceMuted || voiceServerMuted ? (
                      <MicOff className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Mic className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="hidden sm:inline">
                      {voiceServerMuted ? 'Yetkili Susturdu' : voiceMuted ? 'Sessiz' : 'Mikrofon'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleVoiceDeafen}
                    aria-label={voiceDeafened ? 'Kulaklığı aç' : 'Kulaklığı kapat'}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      voiceDeafened
                        ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : 'bg-[var(--kora-elevated)] text-zinc-200 hover:bg-white/[0.1]'
                    }`}
                  >
                    {voiceDeafened ? (
                      <HeadphoneOff className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Headphones className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="hidden sm:inline">
                      {voiceDeafened ? 'Sağır' : 'Kulaklık'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openSettingsModal('voice')}
                    aria-label="Ses ayarlarını aç"
                    title="Ses ayarları"
                    className="p-1.5 rounded-lg bg-[var(--kora-elevated)] hover:bg-white/[0.1] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleLeaveVoiceChannelUi}
                    aria-label="Sesli sohbetten çık"
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-medium text-rose-200 flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <PhoneOff className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Ayrıl</span>
                  </button>
                </>
              )}

              {(voiceErrorBanner || voiceNotice) && (
                <button
                  type="button"
                  onClick={() => {
                    setVoiceErrorBanner(null);
                    dismissVoiceNotice();
                  }}
                  aria-label="Bildirimi kapat"
                  className="p-1 rounded text-zinc-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {effectiveVoiceStageOpen && activeVoiceChannel ? (
          <VoiceStageView
            channel={activeVoiceChannel}
            participants={voiceParticipantsByChannel[activeVoiceChannel.id] ?? []}
            currentUserId={currentUser.id}
            muted={voiceMuted}
            serverMuted={voiceServerMuted}
            deafened={voiceDeafened}
            listenOnly={voiceListenOnly}
            inputMode={voiceSettings.inputMode}
            pttKey={voiceSettings.pttKey}
            pttActive={pttActive}
            connectionState={voiceConnectionState}
            transportMode={voiceTransportMode}
            audioPlaybackBlocked={audioPlaybackBlocked}
            isStreaming={isStreaming}
            streamSource={streamSource}
            streamStartedAt={streamStartedAt}
            localVideoStream={localVideoStream}
            remoteVideoStreams={remoteVideoStreams}
            streamError={streamError}
            voiceNotice={voiceNotice}
            onDismissVoiceNotice={dismissVoiceNotice}
            canKickVoice={activeVoicePermissions.administrator || activeVoicePermissions.kickVoice}
            canMuteVoice={activeVoicePermissions.administrator || activeVoicePermissions.muteVoice}
            canBanMembers={activeVoicePermissions.administrator || activeVoicePermissions.banMembers}
            selfMonitor={voiceSettings.selfMonitor}
            noiseSuppressionLevel={voiceSettings.noiseSuppressionLevel}
            localMicLevel={localMicLevel}
            onToggleSelfMonitor={() =>
              void updateVoiceSettings({ selfMonitor: !voiceSettings.selfMonitor })
            }
            onCycleNoiseSuppression={() =>
              void updateVoiceSettings({
                noiseSuppressionLevel: nextNoiseSuppressionLevel(
                  voiceSettings.noiseSuppressionLevel,
                ),
              })
            }
            canModerateUser={(uid) =>
              canModerateMemberInServer(activeVoiceChannel.serverId, uid, 'kickVoice') ||
              canModerateMemberInServer(activeVoiceChannel.serverId, uid, 'muteVoice') ||
              canModerateMemberInServer(activeVoiceChannel.serverId, uid, 'banMembers')
            }
            onKickParticipant={(uid) => void handleKickFromVoice(activeVoiceChannel.serverId, uid)}
            onToggleParticipantMute={(uid, nextMuted) =>
              void handleToggleVoiceServerMute(activeVoiceChannel.serverId, uid, nextMuted)
            }
            onBanParticipant={(uid) => {
              const target =
                directoryById.get(uid) ??
                (cleanMembersByServerMap[activeVoiceChannel.serverId] ?? []).find(
                  (m) => m.id === uid,
                );
              if (target) handleOpenBanModal(activeVoiceChannel.serverId, target);
            }}
            onDismissStreamError={dismissStreamError}
            onOpenGoLive={handleOpenGoLive}
            onStopStream={stopStream}
            onUnlockAudio={() => void unlockAudioPlayback()}
            onRetryMicrophone={() => void retryMicrophone()}
            onToggleMute={toggleVoiceMute}
            onToggleDeafen={toggleVoiceDeafen}
            onLeave={handleLeaveVoiceChannelUi}
            onBackToChat={() => setVoiceStageOpen(false)}
            onOpenVoiceSettings={() => openSettingsModal('voice')}
            onOpenProfile={handleOpenProfileById}
            directoryUsers={[currentUser, ...coMembersWithPresence]}
          />
        ) : activeMode === 'explore' ? (
          <FeaturedServersView
            featuredServers={featuredServers}
            joinedServers={servers}
            showcasePackage={showcasePackage}
            onJoinFeaturedServer={handleJoinFeaturedServer}
            onOpenJoinedServer={handleSelectServer}
            onActivateShowcasePackage={handleActivateShowcasePackage}
            onOpenCreateServer={() => setServerModalOpen(true)}
          />
        ) : activeMode === 'dm' && dmSubView === 'friends' ? (
          <FriendsView
            friends={friends}
            directoryUsers={coMembersWithPresence}
            currentUserId={currentUser.id}
            activeServer={activeServer}
            onSendFriendRequest={handleSendFriendRequest}
            onAcceptFriend={handleAcceptFriend}
            onRemoveFriend={handleRemoveFriend}
            onStartDm={(uid) => void handleStartDmWithUser(uid)}
            onOpenProfile={(u) => setProfileCardUser(u)}
            onInviteToServer={handleSendInviteToUser}
          />
        ) : !hasActiveConversation ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <h2 className="font-display text-xl font-bold text-white">
              {activeMode === 'dm'
                ? t(appPreferences.language, 'startDmHeading')
                : t(appPreferences.language, 'selectRoomHeading')}
            </h2>
            <p className="text-sm text-zinc-400 mt-1.5 max-w-md">
              {activeMode === 'dm'
                ? t(appPreferences.language, 'startDmDesc')
                : t(appPreferences.language, 'selectRoomDesc')}
            </p>
          </div>
        ) : activeMode === 'server' && activeChannel?.type === 'poll' ? (
          <PollChannelView
            channel={activeChannel}
            polls={pollsByChannel[activeChannel.id] ?? []}
            loading={pollsLoading}
            currentUser={currentUser}
            timeFormat={appPreferences.timeFormat}
            onPollCreated={(poll) =>
              setPollsByChannel((prev) => {
                const list = prev[poll.channelId] ?? [];
                if (list.some((p) => p.id === poll.id)) return prev;
                return { ...prev, [poll.channelId]: [poll, ...list] };
              })
            }
            onPollUpdated={(poll) =>
              setPollsByChannel((prev) => ({
                ...prev,
                [poll.channelId]: (prev[poll.channelId] ?? []).map((p) =>
                  p.id === poll.id ? poll : p,
                ),
              }))
            }
            onOpenProfile={handleOpenProfileById}
          />
        ) : activeMode === 'server' && activeChannel?.type === 'forum' ? (
          <ForumChannelView
            channel={activeChannel}
            currentUser={currentUser}
            posts={forumPostsByChannel[activeChannel.id] ?? []}
            repliesByPost={forumRepliesByPost}
            loading={forumLoading}
            timeFormat={appPreferences.timeFormat}
            onPostCreated={(post) =>
              setForumPostsByChannel((prev) => {
                const list = prev[post.channelId] ?? [];
                if (list.some((p) => p.id === post.id)) return prev;
                return { ...prev, [post.channelId]: [post, ...list] };
              })
            }
            onPostUpdated={(post) =>
              setForumPostsByChannel((prev) => ({
                ...prev,
                [post.channelId]: (prev[post.channelId] ?? []).map((p) =>
                  p.id === post.id ? post : p,
                ),
              }))
            }
            onReplyCreated={(postId, reply, updatedPost) => {
              setForumRepliesByPost((prev) => {
                const list = prev[postId] ?? [];
                if (list.some((r) => r.id === reply.id)) return prev;
                return { ...prev, [postId]: [...list, reply] };
              });
              if (updatedPost) {
                setForumPostsByChannel((prev) => ({
                  ...prev,
                  [updatedPost.channelId]: (prev[updatedPost.channelId] ?? []).map((p) =>
                    p.id === updatedPost.id ? updatedPost : p,
                  ),
                }));
              }
            }}
            onLoadReplies={handleLoadForumReplies}
            onOpenProfile={handleOpenProfileById}
          />
        ) : (
          <>
            <MessageList
              messages={messages}
              currentUserId={currentUser.id}
              servers={servers}
              loading={messagesLoading}
              emptyTitle={
                activeMode === 'server' && activeChannel
                  ? t(appPreferences.language, 'emptyRoomTitle', { name: activeChannel.name })
                  : t(appPreferences.language, 'emptyDmTitle', {
                      name: activeDmThread?.peer.displayName ?? '',
                    })
              }
              emptySubtitle={t(appPreferences.language, 'emptyChatSubtitle')}
              typingUsers={[...typingMap.values()]}
              compactMode={appPreferences.compactMode}
              channelType={activeMode === 'server' ? activeChannel?.type : 'text'}
              fontSize={appPreferences.fontSize}
              timeFormat={appPreferences.timeFormat}
              showAvatars={appPreferences.showAvatars}
              largeMediaPreview={appPreferences.largeMediaPreview}
              canModerateMessages={
                activeMode === 'server'
                  ? activeServerPermissions.administrator || activeServerPermissions.manageMessages
                  : false
              }
              language={appPreferences.language}
              onReply={(msg) => setReplyTo(msg)}
              onToggleReaction={handleToggleReaction}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onOpenLightbox={(attachment, authorName, createdAt) =>
                setLightboxItem({ attachment, authorName, createdAt })
              }
              onOpenProfile={handleOpenProfileById}
              onJoinInvite={(inviteCode, serverId) =>
                void handleJoinInviteFromMessage(inviteCode, serverId)
              }
            />

            <MessageComposer
              placeholder={composerPlaceholder}
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              stagedUploads={stagedUploads}
              onFilesSelected={handleFilesSelected}
              onRemoveUpload={handleRemoveUpload}
              onSendMessage={handleSendMessage}
              onSendGif={handleSendGif}
              enterToSend={appPreferences.enterToSend}
              activeMode={activeMode === 'server' ? 'server' : 'dm'}
              disabledReason={composerWriteCheck.allowed ? null : composerWriteCheck.reason}
              language={appPreferences.language}
              mentionMembers={
                activeMode === 'server'
                  ? serverMembers.filter((m) => m.id !== currentUser.id)
                  : activeDmThread
                    ? [activeDmThread.peer]
                    : []
              }
              mentionRoles={activeMode === 'server' ? (activeServer?.roles ?? []) : []}
              onTypingChange={(isTyping) => {
                if (!appPreferences.sendTypingIndicator && isTyping) return;
                void setTypingInFirestore({
                  user: currentUser,
                  serverId: activeMode === 'server' ? activeServerId : null,
                  channelId: activeMode === 'server' ? activeChannelId : null,
                  dmThreadId: activeMode === 'dm' ? activeDmThreadId : null,
                  isTyping,
                });
              }}
            />
          </>
        )}
      </main>

      {/* Right Member / Info Sidebar (Hidden only for Kora Topluluk server) */}
      {!hideMembersForCommunity &&
        showMemberSidebar &&
        hasActiveConversation &&
        !effectiveVoiceStageOpen && (
          <MemberSidebar
            activeMode={activeMode === 'server' ? 'server' : 'dm'}
            members={serverMembers}
            serverRoles={activeServer?.roles ?? []}
            canManageRoles={canManageActiveServerRoles}
            canKickVoice={activeServerPermissions.administrator || activeServerPermissions.kickVoice}
            canBanMembers={activeServerPermissions.administrator || activeServerPermissions.banMembers}
            canModerateUser={(uid) =>
              Boolean(
                activeServerId &&
                  (canModerateMemberInServer(activeServerId, uid, 'kickVoice') ||
                    canModerateMemberInServer(activeServerId, uid, 'banMembers')),
              )
            }
            voiceParticipantIds={
              activeServerId ? voiceParticipantIdsByServer[activeServerId] : undefined
            }
            onKickFromVoice={(uid) => {
              if (activeServerId) void handleKickFromVoice(activeServerId, uid);
            }}
            onRequestBan={(u) => {
              if (activeServerId) handleOpenBanModal(activeServerId, u);
            }}
            onOpenRolesModal={() => {
              if (activeServerId) {
                setServerSettingsInitialTab('roles');
                setServerSettingsId(activeServerId);
              }
            }}
            currentUserId={currentUser.id}
            dmThread={activeDmThread}
            messages={messages}
            onStartDm={(uid) => void handleStartDmWithUser(uid)}
            onOpenProfile={(u) => setProfileCardUser(u)}
            onOpenAttachment={(attachment, authorName, createdAt) =>
              setLightboxItem({ attachment, authorName, createdAt })
            }
            language={appPreferences.language}
          />
        )}

      {!hideMembersForCommunity &&
        mobileMembersOpen &&
        hasActiveConversation &&
        !effectiveVoiceStageOpen && (
          <>
            <button
              type="button"
              aria-label="Üye panelini kapat"
              onClick={() => setMobileMembersOpen(false)}
              className="fixed inset-0 z-30 bg-black/60 lg:hidden"
            />
            <MemberSidebar
              activeMode={activeMode === 'server' ? 'server' : 'dm'}
              members={serverMembers}
              serverRoles={activeServer?.roles ?? []}
              canManageRoles={canManageActiveServerRoles}
              canKickVoice={activeServerPermissions.administrator || activeServerPermissions.kickVoice}
              canBanMembers={
                activeServerPermissions.administrator || activeServerPermissions.banMembers
              }
              canModerateUser={(uid) =>
                Boolean(
                  activeServerId &&
                    (canModerateMemberInServer(activeServerId, uid, 'kickVoice') ||
                      canModerateMemberInServer(activeServerId, uid, 'banMembers')),
                )
              }
              voiceParticipantIds={
                activeServerId ? voiceParticipantIdsByServer[activeServerId] : undefined
              }
              onKickFromVoice={(uid) => {
                if (activeServerId) void handleKickFromVoice(activeServerId, uid);
              }}
              onRequestBan={(u) => {
                if (activeServerId) handleOpenBanModal(activeServerId, u);
              }}
              onOpenRolesModal={() => {
                if (activeServerId) {
                  setMobileMembersOpen(false);
                  setServerSettingsInitialTab('roles');
                  setServerSettingsId(activeServerId);
                }
              }}
              currentUserId={currentUser.id}
              dmThread={activeDmThread}
              messages={messages}
              onStartDm={(uid) => void handleStartDmWithUser(uid)}
              onOpenProfile={(u) => setProfileCardUser(u)}
              onOpenAttachment={(attachment, authorName, createdAt) =>
                setLightboxItem({ attachment, authorName, createdAt })
              }
              isMobileDrawer
              onCloseMobile={() => setMobileMembersOpen(false)}
              language={appPreferences.language}
            />
          </>
        )}

      {/* Lightbox & Modals */}
      <MediaLightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />

      <ServerModal
        open={serverModalOpen}
        currentUser={currentUser}
        initialInviteCode={pendingUrlInviteCode}
        onOpenExplore={handleSelectExplore}
        onClose={() => {
          setServerModalOpen(false);
          setPendingUrlInviteCode('');
        }}
        onServerAdded={(srv) => {
          setServers((prev) => (prev.some((s) => s.id === srv.id) ? prev : [...prev, srv]));
          setActiveMode('server');
          setVoiceStageOpen(false);
          setActiveServerId(srv.id);
          const firstNonVoice = srv.channels.find((c) => c.type !== 'voice') ?? srv.channels[0];
          if (firstNonVoice) {
            setActiveChannelId(firstNonVoice.id);
          } else {
            setActiveChannelId(null);
          }
          setPendingUrlInviteCode('');
        }}
      />

      <ChannelModal
        open={channelModalOpen}
        serverId={activeServerId}
        existingChannelCount={activeServer?.channels.length ?? 0}
        defaultType={channelModalDefaultType}
        onClose={() => setChannelModalOpen(false)}
        onChannelCreated={(ch) => {
          setServers((prev) =>
            prev.map((s) =>
              s.id === ch.serverId && !s.channels.some((c) => c.id === ch.id)
                ? { ...s, channels: [...s.channels, ch] }
                : s,
            ),
          );
          if (ch.type === 'voice') {
            const srv = servers.find((s) => s.id === ch.serverId);
            playUiCue('voice_join');
            void joinVoiceChannel(ch, srv?.name || activeServer?.name || 'Sunucu');
            if (appPreferences.autoOpenVoiceStage) {
              setVoiceStageOpen(true);
            }
          } else {
            setVoiceStageOpen(false);
            setActiveChannelId(ch.id);
          }
        }}
      />

      <ChannelSettingsModal
        open={Boolean(channelSettingsTarget && channelSettingsChannel)}
        channel={channelSettingsChannel}
        serverName={channelSettingsServer?.name}
        totalChannelCount={channelSettingsServer?.channels.length ?? 0}
        canManageChannels={canManageChannelSettingsTarget}
        onClose={() => setChannelSettingsTarget(null)}
        onChannelUpdated={(channelId, patch) => {
          setServers((prev) =>
            prev.map((srv) =>
              srv.id === channelSettingsTarget?.serverId
                ? {
                    ...srv,
                    channels: srv.channels.map((c) => (c.id === channelId ? { ...c, ...patch } : c)),
                  }
                : srv,
            ),
          );
        }}
        onChannelDeleted={(channelId) => {
          const targetSrvId = channelSettingsTarget?.serverId;
          setChannelSettingsTarget(null);
          setServers((prev) =>
            prev.map((srv) => {
              if (srv.id !== targetSrvId) return srv;
              const remaining = srv.channels.filter((c) => c.id !== channelId);
              if (activeChannelId === channelId) {
                const nextCh = remaining.find((c) => c.type !== 'voice') ?? remaining[0] ?? null;
                setActiveChannelId(nextCh?.id ?? null);
              }
              return { ...srv, channels: remaining };
            }),
          );
        }}
      />

      <QuickProfileTopDrawer
        open={quickProfileOpen}
        user={currentUser}
        joinedServerIds={servers.map((s) => s.id)}
        language={appPreferences.language}
        onClose={() => setQuickProfileOpen(false)}
        onUserUpdated={(updated) => setCurrentUser(updated)}
        onOpenFullSettings={() => openSettingsModal('profile')}
        onLogout={handleLogout}
      />

      <ServerSettingsModal
        open={Boolean(serverSettingsId)}
        server={servers.find((s) => s.id === serverSettingsId) ?? null}
        members={
          serverSettingsId
            ? (cleanMembersByServerMap[serverSettingsId] ?? []).map((u) => ({
                ...u,
                online: onlineUserIds.has(u.id),
              }))
            : []
        }
        currentUser={currentUser}
        actorPermissions={settingsServerPermissions}
        bannedMembers={serverSettingsId ? (bansByServer[serverSettingsId] ?? []) : []}
        voiceParticipantIds={
          serverSettingsId ? voiceParticipantIdsByServer[serverSettingsId] : undefined
        }
        initialTab={serverSettingsInitialTab}
        onClose={() => setServerSettingsId(null)}
        onServerUpdated={(srvId, patch) => {
          setServers((prev) =>
            prev.map((s) => (s.id === srvId ? { ...s, ...patch } : s)),
          );
        }}
        onServerDeleted={handleServerDeleted}
        onOpenCreateChannel={(defaultType = 'text') => {
          if (serverSettingsId && serverSettingsId !== activeServerId) {
            handleSelectServer(serverSettingsId);
          }
          setChannelModalDefaultType(defaultType);
          setChannelModalOpen(true);
        }}
        onOpenChannelSettings={(ch) =>
          setChannelSettingsTarget({ serverId: ch.serverId, channelId: ch.id })
        }
        onSendInviteToCurrentChat={
          hasActiveConversation ? handleSendInviteToCurrentChat : undefined
        }
        onKickFromVoice={(uid) =>
          serverSettingsId ? handleKickFromVoice(serverSettingsId, uid) : undefined
        }
        onKickFromServer={(uid) =>
          serverSettingsId ? handleKickFromServer(serverSettingsId, uid) : undefined
        }
        onRequestBan={(u) => {
          if (serverSettingsId) handleOpenBanModal(serverSettingsId, u);
        }}
        onUnbanMember={(uid) =>
          serverSettingsId ? handleUnbanMember(serverSettingsId, uid) : undefined
        }
        onCleanupDemoMembers={
          serverSettingsId === DEFAULT_PROTECTED_SERVER_ID
            ? handleCleanupCommunityDemoMembers
            : undefined
        }
      />

      <SettingsModal
        open={settingsModalOpen}
        initialTab={settingsInitialTab}
        user={currentUser}
        joinedServerIds={servers.map((s) => s.id)}
        voiceSettings={voiceSettings}
        appPreferences={appPreferences}
        onClose={() => setSettingsModalOpen(false)}
        onUserUpdated={(updated) => setCurrentUser(updated)}
        onUpdateVoiceSettings={updateVoiceSettings}
        onUpdateAppPreferences={updateAppPreferences}
        onLogout={handleLogout}
      />

      <InviteModal
        open={inviteModalOpen}
        server={activeServer}
        friends={friends}
        dmThreads={dmThreads}
        onClose={() => setInviteModalOpen(false)}
        onSendInviteToUser={handleSendInviteToUser}
        onSendInviteToCurrentChat={
          hasActiveConversation ? handleSendInviteToCurrentChat : undefined
        }
      />

      <FriendsModal
        open={friendsModalOpen}
        friends={friends}
        directoryUsers={coMembersWithPresence}
        currentUserId={currentUser.id}
        activeServer={activeServer}
        onClose={() => setFriendsModalOpen(false)}
        onSendFriendRequest={handleSendFriendRequest}
        onAcceptFriend={handleAcceptFriend}
        onRemoveFriend={handleRemoveFriend}
        onStartDm={(uid) => void handleStartDmWithUser(uid)}
        onOpenProfile={(u) => setProfileCardUser(u)}
        onInviteToServer={handleSendInviteToUser}
      />

      <ProfileCardModal
        profile={profileCardUser}
        serverRoles={activeMode === 'server' ? (activeServer?.roles ?? []) : []}
        currentUserId={currentUser.id}
        friends={friends}
        language={appPreferences.language}
        voiceParticipant={
          activeMode === 'server' && activeServerId && profileCardUser
            ? (Object.values(voiceParticipantsByChannel)
                .flat()
                .find(
                  (p) => p.serverId === activeServerId && p.userId === profileCardUser.id,
                ) ?? null)
            : null
        }
        canModerate={Boolean(
          activeMode === 'server' &&
            activeServerId &&
            profileCardUser &&
            (canModerateMemberInServer(activeServerId, profileCardUser.id, 'kickVoice') ||
              canModerateMemberInServer(activeServerId, profileCardUser.id, 'muteVoice') ||
              canModerateMemberInServer(activeServerId, profileCardUser.id, 'banMembers')),
        )}
        canKickVoice={
          activeMode === 'server' &&
          (activeServerPermissions.administrator || activeServerPermissions.kickVoice)
        }
        canMuteVoice={
          activeMode === 'server' &&
          (activeServerPermissions.administrator || activeServerPermissions.muteVoice)
        }
        canBanMembers={
          activeMode === 'server' &&
          (activeServerPermissions.administrator || activeServerPermissions.banMembers)
        }
        onKickFromVoice={(uid) =>
          activeServerId ? handleKickFromVoice(activeServerId, uid) : undefined
        }
        onToggleVoiceServerMute={(uid, nextMuted) =>
          activeServerId ? handleToggleVoiceServerMute(activeServerId, uid, nextMuted) : undefined
        }
        onKickFromServer={(uid) =>
          activeServerId ? handleKickFromServer(activeServerId, uid) : undefined
        }
        onRequestBan={(u) => {
          if (activeServerId) handleOpenBanModal(activeServerId, u);
        }}
        onClose={() => setProfileCardUser(null)}
        onStartDm={(uid) => void handleStartDmWithUser(uid)}
        onEditOwnProfile={() => openSettingsModal('profile')}
        onSendFriendRequest={(userId) => handleSendFriendRequest({ userId })}
        onAcceptFriend={handleAcceptFriend}
      />

      <BanMemberModal
        open={Boolean(banTarget)}
        serverName={banTarget?.serverName ?? ''}
        targetUser={banTarget?.user ?? null}
        onClose={() => setBanTarget(null)}
        onConfirmBan={handleConfirmBanMember}
      />

      <GoLiveModal
        open={goLiveModalOpen}
        serverName={activeServer?.name ?? activeVoiceChannel?.serverName ?? 'Kora Sunucu'}
        voiceChannels={activeServerVoiceChannels}
        activeVoiceChannelId={activeVoiceChannel?.id ?? null}
        activeVoiceChannelName={activeVoiceChannel?.name}
        error={streamError}
        onClearError={dismissStreamError}
        onClose={() => setGoLiveModalOpen(false)}
        onStartBroadcast={handleStartBroadcast}
      />

      <QuickSwitcherModal
        open={quickSwitcherOpen}
        servers={servers}
        dmThreads={dmThreads}
        onClose={() => setQuickSwitcherOpen(false)}
        onSelectExplore={handleSelectExplore}
        onSelectFriends={handleSelectFriendsView}
        onSelectServer={handleSelectServer}
        onSelectChannel={(srvId, ch) => {
          setActiveMode('server');
          setVoiceStageOpen(false);
          setActiveServerId(srvId);
          setActiveChannelId(ch.id);
          setActiveDmThreadId(null);
        }}
        onJoinVoiceChannel={(srvId, ch) => {
          const srv = servers.find((s) => s.id === srvId);
          setActiveMode('server');
          setActiveServerId(srvId);
          if (!checkVoiceRoomCapacity(ch)) return;
          setVoiceErrorBanner(null);
          playUiCue('voice_join');
          void joinVoiceChannel(ch, srv?.name || 'Sunucu');
          setVoiceStageOpen(true);
        }}
        onSelectDmThread={handleSelectDmThread}
        onOpenSettings={(tab) => openSettingsModal(tab || 'profile')}
      />

      <OfflineIndicator />
    </div>
  );
}
