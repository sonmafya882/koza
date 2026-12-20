import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { MessageSquare, Phone, PhoneOff, UploadCloud, Users, Volume2, X } from 'lucide-react';
import { AuthScreen, type BlockedAccessInfo } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { ChatHeader } from './components/ChatHeader';
import { CreateGroupModal } from './components/CreateGroupModal';
import { DmHubSidebar } from './components/DmHubSidebar';
import { FriendsModal } from './components/FriendsModal';
import { FriendsView } from './components/FriendsView';
import { GoLiveModal } from './components/GoLiveModal';
import { GroupMembersModal } from './components/GroupMembersModal';
import { KoraBrandMark } from './components/KoraBrandMark';
import { MediaLightbox } from './components/MediaLightbox';
import { MessageComposer } from './components/MessageComposer';
import { MessageList } from './components/MessageList';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ProfileCardModal } from './components/ProfileCardModal';
import { SettingsModal, type SettingsTabId } from './components/SettingsModal';
import { VoiceStageView } from './components/VoiceStageView';
import { auth } from './firebase';
import { useVoiceChat } from './hooks/useVoiceChat';
import {
  playMessageChime,
  playVoiceCallChime,
  showDesktopNotification,
  startIncomingCallRingtone,
} from './utils/notificationSounds';
import type {
  AppPreferences,
  Attachment,
  Channel,
  ChatMessage,
  DmThread,
  FriendRelation,
  StagedUpload,
  StreamSource,
  UserProfile,
  VoiceParticipant,
  VoiceTonePreset,
} from './types/chat';
import {
  classifyAttachmentKind,
  DEFAULT_APP_PREFS,
  isUserEffectivelyOnline,
  PRESENCE_BLUR_OFFLINE_DELAY_MS,
  PRESENCE_HEARTBEAT_INTERVAL_MS,
  PRESENCE_IDLE_TIMEOUT_MS,
  sanitizeAppPreferences,
  type StreamQualityPreset,
} from './utils/chatLogic';
import {
  acceptFriendInFirestore,
  addGroupDmMembersInFirestore,
  createGroupDmThreadInFirestore,
  deleteMessageInFirestore,
  editMessageInFirestore,
  ensureUserWorkspaceBootstrap,
  joinDmVoiceInFirestore,
  leaveDmVoiceInFirestore,
  leaveGroupDmThreadInFirestore,
  lookupUserByUsernameInFirestore,
  removeFriendInFirestore,
  sendFriendRequestInFirestore,
  sendMessageInFirestore,
  sendVoiceSignalInFirestore,
  setTypingInFirestore,
  setUserOnlineStatus,
  startDmWithUserInFirestore,
  subscribeDmMessages,
  subscribeDmThreads,
  subscribeDmVoiceParticipants,
  subscribeFriendships,
  subscribeMyVoiceSignals,
  subscribeSelfPublicProfile,
  subscribeTypingStatus,
  toggleMessageReactionInFirestore,
  updateDmVoiceStateInFirestore,
  updateGroupDmNameInFirestore,
} from './utils/firebaseData';
import { uploadFileInChunks } from './utils/uploader';
import { nextNoiseSuppressionLevel, nextVoiceTonePreset } from './utils/voiceDsp';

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

  const [rawDmThreads, setRawDmThreads] = useState<DmThread[]>([]);
  const [rawFriends, setRawFriends] = useState<FriendRelation[]>([]);
  const [voiceByThread, setVoiceByThread] = useState<Record<string, VoiceParticipant[]>>({});

  const [dmSubView, setDmSubView] = useState<'friends' | 'thread'>('friends');
  const [activeDmThreadId, setActiveDmThreadId] = useState<string | null>(null);
  const [voiceStageOpen, setVoiceStageOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [typingUsersMap, setTypingUsersMap] = useState<Map<string, string>>(new Map());
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [stagedUploads, setStagedUploads] = useState<StagedUpload[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [incomingCallAlert, setIncomingCallAlert] = useState<{
    threadId: string;
    title: string;
    callerName: string;
    avatarUrl: string | null;
  } | null>(null);
  const [messageAlert, setMessageAlert] = useState<{
    threadId: string;
    title: string;
    body: string;
    avatarUrl: string | null;
  } | null>(null);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('voice');
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupMembersOpen, setGroupMembersOpen] = useState(false);
  const [goLiveModalOpen, setGoLiveModalOpen] = useState(false);
  const [profileCardUserId, setProfileCardUserId] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<{
    attachment: Attachment;
    authorName: string;
    createdAt: number;
  } | null>(null);

  // Presence state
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

  // Preferences & Theme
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

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!messageAlert) return;
    const timer = window.setTimeout(() => setMessageAlert(null), 4800);
    return () => window.clearTimeout(timer);
  }, [messageAlert]);

  // Keep refs fresh for callbacks
  const currentUserRef = useRef<UserProfile | null>(null);
  currentUserRef.current = currentUser;
  const activeVoiceThreadIdRef = useRef<string | null>(null);
  const directoryByIdRef = useRef<Map<string, UserProfile>>(new Map());

  // Voice chat wiring scoped to DM / Group thread IDs
  const sendVoiceJoin = useCallback((threadId: string, state: { muted: boolean; deafened: boolean }) => {
    const me = currentUserRef.current;
    if (!me) return;
    activeVoiceThreadIdRef.current = threadId;
    void joinDmVoiceInFirestore({
      user: me,
      threadId,
      muted: state.muted,
      deafened: state.deafened,
    });
  }, []);

  const sendVoiceLeave = useCallback(() => {
    const me = currentUserRef.current;
    const threadId = activeVoiceThreadIdRef.current;
    activeVoiceThreadIdRef.current = null;
    if (!me || !threadId) return;
    void leaveDmVoiceInFirestore(me.id, threadId);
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
      const me = currentUserRef.current;
      const threadId = activeVoiceThreadIdRef.current;
      if (!me || !threadId) return;
      void updateDmVoiceStateInFirestore({
        userId: me.id,
        threadId,
        ...state,
      });
    },
    [],
  );

  const sendVoiceSignal = useCallback(
    (toUserId: string, threadId: string, signal: Parameters<typeof sendVoiceSignalInFirestore>[3]) => {
      const me = currentUserRef.current;
      if (!me) return;
      void sendVoiceSignalInFirestore(me.id, toUserId, threadId, signal);
    },
    [],
  );

  const voice = useVoiceChat({
    currentUserId: currentUser?.id ?? null,
    wsConnected: browserOnline,
    relaySupported: false,
    voiceParticipantsByChannel: voiceByThread,
    sendVoiceJoin,
    sendVoiceLeave,
    sendVoiceState,
    sendVoiceSignal,
  });

  // Ensure activeVoiceThreadIdRef mirrors activeVoiceChannel
  useEffect(() => {
    activeVoiceThreadIdRef.current = voice.activeVoiceChannel?.id ?? null;
  }, [voice.activeVoiceChannel?.id]);

  const handleVoiceSignalRef = useRef(voice.handleVoiceSignal);
  handleVoiceSignalRef.current = voice.handleVoiceSignal;

  // Enrich directory users, friends & threads with live effective online presence
  const directoryUsers = useMemo<UserProfile[]>(() => {
    const map = new Map<string, UserProfile>();
    if (currentUser) map.set(currentUser.id, currentUser);
    for (const rel of rawFriends) {
      map.set(rel.peer.id, rel.peer);
    }
    for (const thread of rawDmThreads) {
      if (thread.isGroup) {
        for (const p of thread.participantProfiles || []) {
          map.set(p.id, p);
        }
      } else {
        map.set(thread.peer.id, thread.peer);
      }
    }
    return [...map.values()];
  }, [currentUser, rawFriends, rawDmThreads]);

  const effectiveOnlineIds = useMemo(() => {
    const set = new Set<string>();
    if (currentUser) set.add(currentUser.id);
    for (const u of directoryUsers) {
      if (isUserEffectivelyOnline(u, presenceClockMs)) {
        set.add(u.id);
      }
    }
    return set;
  }, [currentUser, directoryUsers, presenceClockMs]);

  const friends = useMemo<FriendRelation[]>(
    () =>
      rawFriends.map((rel) => ({
        ...rel,
        peer: {
          ...rel.peer,
          online: effectiveOnlineIds.has(rel.peer.id),
        },
      })),
    [rawFriends, effectiveOnlineIds],
  );

  const dmThreads = useMemo<DmThread[]>(
    () =>
      rawDmThreads.map((thread) =>
        thread.isGroup
          ? {
              ...thread,
              participantProfiles: (thread.participantProfiles || []).map((p) => ({
                ...p,
                online: effectiveOnlineIds.has(p.id),
              })),
            }
          : {
              ...thread,
              peer: {
                ...thread.peer,
                online: effectiveOnlineIds.has(thread.peer.id),
              },
            },
      ),
    [rawDmThreads, effectiveOnlineIds],
  );

  useEffect(() => {
    const map = new Map<string, UserProfile>();
    for (const u of directoryUsers) map.set(u.id, u);
    directoryByIdRef.current = map;
  }, [directoryUsers]);

  const activeDmThread = useMemo(
    () => dmThreads.find((t) => t.id === activeDmThreadId) ?? null,
    [dmThreads, activeDmThreadId],
  );

  const profileCardUser = useMemo(() => {
    if (!profileCardUserId) return null;
    if (currentUser?.id === profileCardUserId) return currentUser;
    const found = directoryUsers.find((u) => u.id === profileCardUserId);
    if (!found) return null;
    return { ...found, online: effectiveOnlineIds.has(found.id) };
  }, [profileCardUserId, currentUser, directoryUsers, effectiveOnlineIds]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setAuthChecked(true);
        setRawDmThreads([]);
        setRawFriends([]);
        setVoiceByThread({});
        setActiveDmThreadId(null);
        setDmSubView('friends');
        setVoiceStageOpen(false);
        return;
      }
      try {
        const profile = await ensureUserWorkspaceBootstrap(fbUser);
        setCurrentUser(profile);
        setBlockedAccess(null);
      } catch (err) {
        console.error('Bootstrap error:', err);
        setBlockedAccess({
          email: fbUser.email || '',
          displayName: fbUser.displayName || undefined,
        });
      } finally {
        setAuthChecked(true);
      }
    });
    return () => unsub();
  }, []);

  // Online/offline presence listeners & heartbeat
  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    const handleVisibility = () => setIsTabVisible(document.visibilityState === 'visible');
    const handleFocus = () => setIsWindowFocused(true);
    const handleBlur = () => {
      window.setTimeout(() => {
        if (!document.hasFocus()) setIsWindowFocused(false);
      }, PRESENCE_BLUR_OFFLINE_DELAY_MS);
    };

    let idleTimer: number | null = null;
    const resetIdle = () => {
      setIsUserIdle(false);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => setIsUserIdle(true), PRESENCE_IDLE_TIMEOUT_MS);
    };
    resetIdle();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pointerdown', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle, { passive: true });

    const clock = window.setInterval(() => setPresenceClockMs(Date.now()), 20_000);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      window.clearInterval(clock);
    };
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    const shouldBeOnline =
      browserOnline &&
      isTabVisible &&
      (isWindowFocused || !isUserIdle) &&
      currentUser.presenceStatus !== 'invisible' &&
      appPreferences.showOnlineStatus;

    void setUserOnlineStatus(currentUser.id, shouldBeOnline, []);
    if (!shouldBeOnline) return;
    const hb = window.setInterval(() => {
      void setUserOnlineStatus(currentUser.id, true, []);
    }, PRESENCE_HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(hb);
  }, [
    currentUser?.id,
    currentUser?.presenceStatus,
    browserOnline,
    isTabVisible,
    isWindowFocused,
    isUserIdle,
    appPreferences.showOnlineStatus,
  ]);

  // Core Firestore subscriptions (Self Profile, Friends, DM/Group Threads, WebRTC Voice Signals)
  useEffect(() => {
    if (!currentUser?.id) return;
    const uid = currentUser.id;
    const unsubSelf = subscribeSelfPublicProfile(uid, (profile) => {
      if (!profile) return;
      setCurrentUser((prev) =>
        prev
          ? { ...prev, ...profile, email: prev.email, emailVerified: prev.emailVerified }
          : profile,
      );
    });
    const unsubFriends = subscribeFriendships(uid, directoryByIdRef.current, (list) => {
      setRawFriends(list);
    });
    const unsubDms = subscribeDmThreads(uid, directoryByIdRef.current, (threads) => {
      setRawDmThreads(threads);
    });
    const unsubSignals = subscribeMyVoiceSignals(uid, (payload) => {
      void handleVoiceSignalRef.current(payload);
    });

    return () => {
      unsubSelf();
      unsubFriends();
      unsubDms();
      unsubSignals();
    };
  }, [currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Subscribe to voice_participants for EVERY DM/Group thread the user belongs to
  const threadIdsKey = useMemo(
    () =>
      rawDmThreads
        .map((t) => t.id)
        .sort()
        .join(','),
    [rawDmThreads],
  );

  useEffect(() => {
    if (!currentUser?.id || !threadIdsKey) {
      setVoiceByThread({});
      return;
    }
    const ids = threadIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((tid) =>
      subscribeDmVoiceParticipants(tid, (threadId, participants) => {
        setVoiceByThread((prev) => ({
          ...prev,
          [threadId]: participants,
        }));
      }),
    );
    return () => {
      for (const u of unsubs) u();
    };
  }, [currentUser?.id, threadIdsKey]);

  // Subscribe to messages & typing for the active DM / Group thread
  useEffect(() => {
    if (!currentUser?.id || dmSubView !== 'thread' || !activeDmThreadId) {
      setMessages([]);
      setTypingUsersMap(new Map());
      return;
    }
    setMessagesLoading(true);
    const unsubMsgs = subscribeDmMessages(activeDmThreadId, (list) => {
      setMessages(list);
      setMessagesLoading(false);
    });
    const unsubTyping = subscribeTypingStatus(
      { mode: 'dm', dmThreadId: activeDmThreadId },
      currentUser.id,
      (map) => setTypingUsersMap(map),
    );
    return () => {
      unsubMsgs();
      unsubTyping();
    };
  }, [currentUser?.id, dmSubView, activeDmThreadId]);

  // Notification tracking refs so initial Firestore hydration never triggers alerts
  const seenThreadLastMsgRef = useRef<Map<string, number> | null>(null);
  const lastSentByMeAtRef = useRef<Map<string, number>>(new Map());
  const lastNotifiedThreadAtRef = useRef<Map<string, number>>(new Map());
  const seenActiveMsgIdsRef = useRef<{ threadId: string; ids: Set<string> } | null>(null);
  const prevVoiceCountsRef = useRef<Map<string, number> | null>(null);
  const incomingRingStopRef = useRef<(() => void) | null>(null);
  const baseTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title : 'Kora Sohbet',
  );

  const stopIncomingRing = useCallback(() => {
    if (incomingRingStopRef.current) {
      incomingRingStopRef.current();
      incomingRingStopRef.current = null;
    }
  }, []);

  const dismissIncomingCall = useCallback(() => {
    stopIncomingRing();
    setIncomingCallAlert(null);
  }, [stopIncomingRing]);

  useEffect(() => () => stopIncomingRing(), [stopIncomingRing]);

  // Restore document title when tab regains focus and there is no active incoming call
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (incomingCallAlert) {
      document.title = `📞 ${incomingCallAlert.callerName} seni arıyor... — Kora Sohbet`;
      return;
    }
    if (isTabVisible && isWindowFocused) {
      document.title = baseTitleRef.current;
    }
  }, [incomingCallAlert, isTabVisible, isWindowFocused]);

  // Clear incoming call alert automatically if caller hangs up or user joins the call
  useEffect(() => {
    if (!incomingCallAlert) return;
    const activeCount = voiceByThread[incomingCallAlert.threadId]?.length ?? 0;
    const joinedSame = voice.activeVoiceChannel?.id === incomingCallAlert.threadId;
    if (activeCount === 0 || joinedSame) {
      dismissIncomingCall();
    }
  }, [incomingCallAlert, voiceByThread, voice.activeVoiceChannel?.id, dismissIncomingCall]);

  // Incoming voice call ringtone + in-app banner + desktop notification
  useEffect(() => {
    if (!currentUser?.id) {
      prevVoiceCountsRef.current = null;
      dismissIncomingCall();
      return;
    }
    const keys = Object.keys(voiceByThread);
    if (prevVoiceCountsRef.current === null) {
      const init = new Map<string, number>();
      for (const tid of keys) init.set(tid, voiceByThread[tid]?.length ?? 0);
      prevVoiceCountsRef.current = init;
      return;
    }
    const prev = prevVoiceCountsRef.current;
    for (const tid of keys) {
      const list = voiceByThread[tid] ?? [];
      const prevCount = prev.get(tid) ?? 0;
      prev.set(tid, list.length);
      if (prevCount === 0 && list.length > 0 && voice.activeVoiceChannel?.id !== tid) {
        const caller = list.find((p) => p.userId !== currentUser.id);
        if (!caller) continue;
        const thread = rawDmThreads.find((t) => t.id === tid);
        const title = thread?.isGroup
          ? thread.groupName || 'Grup Sohbeti'
          : caller.displayName;
        stopIncomingRing();
        if (appPreferences.voiceJoinSound) {
          incomingRingStopRef.current = startIncomingCallRingtone();
        }
        setIncomingCallAlert({
          threadId: tid,
          title,
          callerName: caller.displayName,
          avatarUrl: thread?.isGroup ? null : caller.avatarUrl ?? null,
        });
        if (appPreferences.desktopNotifications) {
          showDesktopNotification(title, `${caller.displayName} seni arıyor...`, {
            tag: `kora-call-${tid}`,
            onClick: () => {
              dismissIncomingCall();
              if (thread) void handleJoinThreadVoice(thread);
            },
          });
        }
      }
    }
  }, [
    currentUser?.id,
    voiceByThread,
    voice.activeVoiceChannel?.id,
    rawDmThreads,
    appPreferences.voiceJoinSound,
    appPreferences.desktopNotifications,
    stopIncomingRing,
    dismissIncomingCall,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // Incoming background DM / Group notifications (fires when another thread gets a message)
  useEffect(() => {
    if (!currentUser?.id) {
      seenThreadLastMsgRef.current = null;
      return;
    }
    if (seenThreadLastMsgRef.current === null) {
      const init = new Map<string, number>();
      for (const th of rawDmThreads) {
        init.set(th.id, th.lastMessage?.createdAt ?? 0);
      }
      seenThreadLastMsgRef.current = init;
      return;
    }
    const prevMap = seenThreadLastMsgRef.current;
    for (const th of rawDmThreads) {
      const nextTs = th.lastMessage?.createdAt ?? 0;
      const prevTs = prevMap.get(th.id) ?? 0;
      if (nextTs > prevTs && nextTs > 0) {
        prevMap.set(th.id, nextTs);
        const myLastSend = lastSentByMeAtRef.current.get(th.id) ?? 0;
        const likelyMine =
          Math.abs(Date.now() - myLastSend) < 5000 || Math.abs(nextTs - myLastSend) < 5000;
        const isOpenThread = dmSubView === 'thread' && activeDmThreadId === th.id && !voiceStageOpen;
        if (!likelyMine && !isOpenThread && appPreferences.dmNotifications) {
          const title = th.isGroup ? th.groupName || 'Grup Sohbeti' : th.peer.displayName;
          const body = appPreferences.messagePreviewNotification
            ? th.lastMessage?.content || (th.lastMessage?.hasAttachments ? 'Bir ek gönderdi.' : 'Yeni mesaj')
            : 'Yeni bir mesajın var.';
          lastNotifiedThreadAtRef.current.set(th.id, Date.now());
          setMessageAlert({
            threadId: th.id,
            title,
            body,
            avatarUrl: th.isGroup ? null : th.peer.avatarUrl ?? null,
          });
          if (!isTabVisible || !isWindowFocused) {
            document.title = `💬 ${title} — Kora Sohbet`;
          }
          if (appPreferences.soundEffects) {
            playMessageChime();
          }
          if (appPreferences.desktopNotifications) {
            showDesktopNotification(title, body, {
              tag: `kora-dm-${th.id}`,
              onClick: () => {
                setMessageAlert(null);
                setActiveDmThreadId(th.id);
                setDmSubView('thread');
                setVoiceStageOpen(false);
              },
            });
          }
        }
      }
    }
  }, [
    currentUser?.id,
    rawDmThreads,
    dmSubView,
    activeDmThreadId,
    voiceStageOpen,
    isTabVisible,
    isWindowFocused,
    appPreferences.dmNotifications,
    appPreferences.soundEffects,
    appPreferences.desktopNotifications,
    appPreferences.messagePreviewNotification,
  ]);

  // Incoming active-thread notifications (fires only when tab unfocused or voice stage covers chat)
  useEffect(() => {
    if (!currentUser?.id || dmSubView !== 'thread' || !activeDmThreadId || messagesLoading) {
      return;
    }
    if (!seenActiveMsgIdsRef.current || seenActiveMsgIdsRef.current.threadId !== activeDmThreadId) {
      seenActiveMsgIdsRef.current = {
        threadId: activeDmThreadId,
        ids: new Set(messages.map((m) => m.id)),
      };
      return;
    }
    const seen = seenActiveMsgIdsRef.current.ids;
    const newlyArrived = messages.filter((m) => !seen.has(m.id));
    if (newlyArrived.length === 0) return;
    for (const m of newlyArrived) seen.add(m.id);

    const latestOther = [...newlyArrived].reverse().find((m) => m.author.id !== currentUser.id);
    if (!latestOther || !appPreferences.dmNotifications) return;

    const shouldNotify = !isTabVisible || !isWindowFocused || voiceStageOpen;
    if (!shouldNotify) return;

    // Avoid duplicate alerts when background thread listener just fired
    const lastNotified = lastNotifiedThreadAtRef.current.get(activeDmThreadId) ?? 0;
    if (Date.now() - lastNotified < 1500) return;
    lastNotifiedThreadAtRef.current.set(activeDmThreadId, Date.now());

    const body = appPreferences.messagePreviewNotification
      ? latestOther.content || 'Yeni bir ek gönderdi.'
      : 'Yeni bir mesajın var.';
    if (voiceStageOpen) {
      setMessageAlert({
        threadId: activeDmThreadId,
        title: latestOther.author.displayName,
        body,
        avatarUrl: latestOther.author.avatarUrl ?? null,
      });
    }
    if (!isTabVisible || !isWindowFocused) {
      document.title = `💬 ${latestOther.author.displayName} — Kora Sohbet`;
    }
    if (appPreferences.soundEffects) {
      playMessageChime();
    }
    if (appPreferences.desktopNotifications) {
      showDesktopNotification(latestOther.author.displayName, body, {
        tag: `kora-dm-${activeDmThreadId}`,
        onClick: () => {
          setMessageAlert(null);
          setVoiceStageOpen(false);
        },
      });
    }
  }, [
    currentUser?.id,
    dmSubView,
    activeDmThreadId,
    messages,
    messagesLoading,
    isTabVisible,
    isWindowFocused,
    voiceStageOpen,
    appPreferences.dmNotifications,
    appPreferences.soundEffects,
    appPreferences.desktopNotifications,
    appPreferences.messagePreviewNotification,
  ]);

  // Push-to-Talk keyboard shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        voice.activeVoiceChannel &&
        voice.voiceSettings.inputMode === 'ptt' &&
        e.code === voice.voiceSettings.pttKey
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        voice.setPttActive(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (voice.voiceSettings.inputMode === 'ptt' && e.code === voice.voiceSettings.pttKey) {
        voice.setPttActive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [voice]);

  // Filter messages when searching
  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.author.displayName.toLowerCase().includes(q) ||
        m.attachments.some((a) => a.fileName.toLowerCase().includes(q)),
    );
  }, [messages, searchQuery]);

  // Handlers
  const handleSelectFriends = useCallback(() => {
    setDmSubView('friends');
    setVoiceStageOpen(false);
    setSearchQuery('');
    setReplyTo(null);
  }, []);

  const handleSelectDmThread = useCallback((threadId: string) => {
    setActiveDmThreadId(threadId);
    setDmSubView('thread');
    setVoiceStageOpen(false);
    setSearchQuery('');
    setReplyTo(null);
  }, []);

  const handleJoinThreadVoice = useCallback(
    async (thread: DmThread) => {
      const label = thread.isGroup
        ? thread.groupName || 'Grup Sohbeti'
        : thread.peer.displayName;
      setActiveDmThreadId(thread.id);
      setDmSubView('thread');

      if (voice.activeVoiceChannel?.id === thread.id) {
        setVoiceStageOpen(true);
        return;
      }

      const syntheticChannel: Channel = {
        id: thread.id,
        serverId: thread.id,
        name: label,
        topic: thread.isGroup ? 'Grup Sesli Sohbeti' : 'Birebir Sesli Görüşme',
        type: 'voice',
        position: 0,
        createdAt: thread.createdAt,
      };
      const joined = await voice.joinVoiceChannel(
        syntheticChannel,
        thread.isGroup ? 'Grup Sohbeti' : 'Direkt Arama',
      );
      if (joined) {
        if (appPreferences.voiceJoinSound) {
          playVoiceCallChime('join');
        }
        if (appPreferences.autoOpenVoiceStage) {
          setVoiceStageOpen(true);
        }
      }
    },
    [voice, appPreferences.voiceJoinSound, appPreferences.autoOpenVoiceStage],
  );

  const handleStartDmWithUser = useCallback(
    async (userId: string) => {
      if (!currentUser || userId === currentUser.id) return;
      const target =
        directoryUsers.find((u) => u.id === userId) ||
        friends.find((f) => f.peer.id === userId)?.peer;
      if (!target) {
        showToast('Kullanıcı bilgisi bulunamadı.');
        return;
      }
      try {
        const thread = await startDmWithUserInFirestore(currentUser, target);
        setActiveDmThreadId(thread.id);
        setDmSubView('thread');
        setVoiceStageOpen(false);
        setFriendsModalOpen(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Sohbet başlatılamadı.');
      }
    },
    [currentUser, directoryUsers, friends, showToast],
  );

  const handleStartVoiceCallWithUser = useCallback(
    async (userId: string) => {
      if (!currentUser || userId === currentUser.id) return;
      const target =
        directoryUsers.find((u) => u.id === userId) ||
        friends.find((f) => f.peer.id === userId)?.peer;
      if (!target) return;
      try {
        const thread = await startDmWithUserInFirestore(currentUser, target);
        await handleJoinThreadVoice(thread);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Sesli arama başlatılamadı.');
      }
    },
    [currentUser, directoryUsers, friends, handleJoinThreadVoice, showToast],
  );

  const handleStartDmByUsername = useCallback(
    async (rawHandle: string) => {
      if (!currentUser) return;
      const clean = rawHandle.trim().replace(/^@/, '');
      if (clean.length < 3) return;
      try {
        const found = await lookupUserByUsernameInFirestore(clean, currentUser.id);
        if (!found) {
          showToast(`@${clean} kullanıcısı bulunamadı.`);
          return;
        }
        if (found.id === currentUser.id) {
          showToast('Kendinle sohbet başlatamazsın.');
          return;
        }
        const thread = await startDmWithUserInFirestore(currentUser, found);
        setActiveDmThreadId(thread.id);
        setDmSubView('thread');
        setVoiceStageOpen(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Sohbet açılamadı.');
      }
    },
    [currentUser, showToast],
  );

  const handleCreateGroup = useCallback(
    async (input: { groupName: string; groupAvatarColor: string; members: UserProfile[] }) => {
      if (!currentUser) return;
      const thread = await createGroupDmThreadInFirestore({
        creator: currentUser,
        members: input.members,
        groupName: input.groupName,
        groupAvatarColor: input.groupAvatarColor,
      });
      setActiveDmThreadId(thread.id);
      setDmSubView('thread');
      setVoiceStageOpen(false);
      showToast(`"${thread.groupName}" grubu kuruldu.`);
    },
    [currentUser, showToast],
  );

  const handleRenameGroup = useCallback(
    async (threadId: string, name: string) => {
      await updateGroupDmNameInFirestore(threadId, name);
      showToast('Grup adı güncellendi.');
    },
    [showToast],
  );

  const handleAddGroupMembers = useCallback(
    async (threadId: string, memberIds: string[]) => {
      const thread = rawDmThreads.find((t) => t.id === threadId);
      if (!thread) return;
      await addGroupDmMembersInFirestore(threadId, thread.participantIds || [], memberIds);
      showToast('Arkadaş gruba eklendi.');
    },
    [rawDmThreads, showToast],
  );

  const handleLeaveGroup = useCallback(
    async (threadId: string) => {
      if (!currentUser) return;
      const thread = rawDmThreads.find((t) => t.id === threadId);
      if (!thread) return;
      if (voice.activeVoiceChannel?.id === threadId) {
        voice.leaveVoiceChannel();
        setVoiceStageOpen(false);
      }
      await leaveGroupDmThreadInFirestore(threadId, thread.participantIds || [], currentUser.id);
      if (activeDmThreadId === threadId) {
        setActiveDmThreadId(null);
        setDmSubView('friends');
      }
      showToast('Gruptan ayrıldın.');
    },
    [currentUser, rawDmThreads, activeDmThreadId, voice, showToast],
  );

  const handleSendFriendRequest = useCallback(
    async (input: { username?: string; userId?: string }) => {
      if (!currentUser) return;
      await sendFriendRequestInFirestore(currentUser.id, input);
    },
    [currentUser],
  );

  const handleAcceptFriend = useCallback(
    async (relationId: string) => {
      try {
        await acceptFriendInFirestore(relationId);
        showToast('Arkadaşlık isteği kabul edildi.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Arkadaşlık isteği kabul edilemedi.';
        showToast(msg.startsWith('{') ? 'Arkadaşlık isteği kabul edilemedi.' : msg);
      }
    },
    [showToast],
  );

  const handleRemoveFriend = useCallback(
    async (relationId: string) => {
      try {
        await removeFriendInFirestore(relationId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Arkadaşlık işlemi başarısız oldu.';
        showToast(msg.startsWith('{') ? 'Arkadaşlık işlemi başarısız oldu.' : msg);
      }
    },
    [showToast],
  );

  // File uploads scoped to DM / Group thread
  const handleFilesSelected = useCallback(
    (fileList: FileList | File[]) => {
      if (!currentUser || !activeDmThreadId) return;
      const files = Array.from(fileList);
      for (const file of files) {
        const localId = `up_${crypto.randomUUID()}`;
        const kind = classifyAttachmentKind(file.type, file.name);
        const previewUrl =
          kind === 'image' || kind === 'video' ? URL.createObjectURL(file) : undefined;
        const abortController = new AbortController();
        const staged: StagedUpload = {
          localId,
          file,
          fileName: file.name,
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
        setStagedUploads((prev) => [...prev, staged]);

        void uploadFileInChunks(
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
          { type: 'dm', id: activeDmThreadId, uploaderId: currentUser.id },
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
            setStagedUploads((prev) =>
              prev.map((item) =>
                item.localId === localId
                  ? {
                      ...item,
                      status: 'error',
                      errorMessage: err instanceof Error ? err.message : 'Yükleme hatası',
                    }
                  : item,
              ),
            );
          });
      }
    },
    [currentUser, activeDmThreadId],
  );

  const handleRemoveUpload = useCallback((localId: string) => {
    setStagedUploads((prev) => {
      const target = prev.find((u) => u.localId === localId);
      if (target) {
        target.abortController?.abort();
        if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((u) => u.localId !== localId);
    });
  }, []);

  const handleSendMessage = useCallback(
    async (content: string) => {
      if (!currentUser || !activeDmThreadId) return;
      const readyAttachments = stagedUploads
        .filter((u) => u.status === 'ready' && u.attachment)
        .map((u) => u.attachment as Attachment);
      if (!content.trim() && readyAttachments.length === 0) return;

      lastSentByMeAtRef.current.set(activeDmThreadId, Date.now());
      await sendMessageInFirestore({
        author: currentUser,
        dmThreadId: activeDmThreadId,
        content,
        replyTo,
        attachments: readyAttachments,
      });
      setReplyTo(null);
      setStagedUploads((prev) => {
        for (const u of prev) {
          if (u.previewUrl) URL.revokeObjectURL(u.previewUrl);
        }
        return [];
      });
    },
    [currentUser, activeDmThreadId, stagedUploads, replyTo],
  );

  const handleTypingChange = useCallback(
    (isTyping: boolean) => {
      if (!currentUser || !activeDmThreadId || !appPreferences.sendTypingIndicator) return;
      void setTypingInFirestore({
        user: currentUser,
        dmThreadId: activeDmThreadId,
        isTyping,
      });
    },
    [currentUser, activeDmThreadId, appPreferences.sendTypingIndicator],
  );

  const handleToggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      if (!currentUser || !activeDmThreadId) return;
      void toggleMessageReactionInFirestore({
        userId: currentUser.id,
        messageId,
        emoji,
        dmThreadId: activeDmThreadId,
      });
    },
    [currentUser, activeDmThreadId],
  );

  const handleEditMessage = useCallback(
    async (messageId: string, content: string) => {
      if (!activeDmThreadId) return;
      await editMessageInFirestore({
        messageId,
        content,
        dmThreadId: activeDmThreadId,
      });
    },
    [activeDmThreadId],
  );

  const handleDeleteMessage = useCallback(
    async (messageId: string) => {
      if (!activeDmThreadId) return;
      await deleteMessageInFirestore({
        messageId,
        dmThreadId: activeDmThreadId,
      });
    },
    [activeDmThreadId],
  );

  const handleLogout = useCallback(async () => {
    voice.leaveVoiceChannel();
    if (currentUser?.id) {
      await setUserOnlineStatus(currentUser.id, false, []);
    }
    await signOut(auth);
  }, [currentUser?.id, voice]);

  const handleOpenSettings = useCallback((tab: SettingsTabId = 'voice') => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  }, []);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (dmSubView === 'thread' && activeDmThreadId && e.dataTransfer?.files?.length) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  if (!authChecked) {
    return (
      <div className="h-[100dvh] w-full bg-[var(--kora-canvas)] flex flex-col items-center justify-center gap-3 text-white">
        <KoraBrandMark size="lg" />
        <p className="text-xs text-zinc-400">Kora Sohbet hazırlanıyor...</p>
      </div>
    );
  }

  if (!currentUser || blockedAccess) {
    return (
      <AuthScreen
        blockedAccess={blockedAccess}
        language={appPreferences.language}
        colorPalette={appPreferences.colorPalette}
        onSelectLanguage={(lang) => updateAppPreferences({ language: lang })}
        onSelectPalette={(colorPalette) => updateAppPreferences({ colorPalette })}
        onAccessCleared={() => setBlockedAccess(null)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setBlockedAccess(null);
        }}
      />
    );
  }

  const activeThreadCallParticipants = activeDmThread
    ? (voiceByThread[activeDmThread.id] ?? [])
    : [];
  const voiceStageParticipants = voice.activeVoiceChannel
    ? (voiceByThread[voice.activeVoiceChannel.id] ?? [])
    : [];

  return (
    <div
      className="h-[100dvh] w-full bg-[var(--kora-canvas)] text-white flex overflow-hidden relative"
      onDragOver={(e) => {
        if (dmSubView === 'thread' && activeDmThreadId) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <OfflineIndicator />

      {/* Drag & drop overlay */}
      {isDragOver && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="px-8 py-6 rounded-2xl border-2 border-dashed border-[var(--kora-accent)] bg-[var(--kora-surface)] text-center space-y-2">
            <UploadCloud className="w-10 h-10 text-[var(--kora-accent)] mx-auto" />
            <div className="text-sm font-bold text-white">Dosyayı sohbete bırak</div>
          </div>
        </div>
      )}

      {/* Redesigned DM-First Sidebar */}
      <DmHubSidebar
        currentUser={currentUser}
        dmThreads={dmThreads}
        friends={friends}
        onlineUserIds={effectiveOnlineIds}
        activeDmThreadId={activeDmThreadId}
        friendsViewActive={dmSubView === 'friends'}
        voiceStageActive={voiceStageOpen}
        voiceParticipantsByChannel={voiceByThread}
        activeVoiceChannel={voice.activeVoiceChannel}
        voiceConnectionState={voice.voiceConnectionState}
        muted={voice.muted}
        deafened={voice.deafened}
        selfMonitor={voice.voiceSettings.selfMonitor}
        voiceTonePreset={voice.voiceSettings.voiceTonePreset}
        localMicLevel={voice.localMicLevel}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectFriends={handleSelectFriends}
        onSelectDmThread={handleSelectDmThread}
        onJoinThreadVoice={(t) => void handleJoinThreadVoice(t)}
        onOpenCreateGroup={() => setCreateGroupOpen(true)}
        onOpenAddFriend={() => setFriendsModalOpen(true)}
        onStartDmByUsername={handleStartDmByUsername}
        onOpenVoiceStage={() => setVoiceStageOpen(true)}
        onToggleMute={voice.toggleMute}
        onToggleDeafen={voice.toggleDeafen}
        onToggleSelfMonitor={() =>
          void voice.updateVoiceSettings({ selfMonitor: !voice.voiceSettings.selfMonitor })
        }
        onCycleVoiceTone={() =>
          void voice.updateVoiceSettings({
            voiceTonePreset: nextVoiceTonePreset(voice.voiceSettings.voiceTonePreset),
          })
        }
        onLeaveVoice={() => {
          if (appPreferences.voiceJoinSound) {
            playVoiceCallChime('leave');
          }
          voice.leaveVoiceChannel();
          setVoiceStageOpen(false);
        }}
        onOpenSettings={handleOpenSettings}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--kora-canvas)]">
        <ChatHeader
          dmSubView={dmSubView}
          dmThread={activeDmThread}
          activeCallCount={activeThreadCallParticipants.length}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          onToggleMobileMenu={() => setMobileMenuOpen(true)}
          onStartVoiceCall={(thread) => void handleJoinThreadVoice(thread)}
          onOpenGroupMembers={() => setGroupMembersOpen(true)}
          activeVoiceChannel={voice.activeVoiceChannel}
          voiceStageOpen={voiceStageOpen}
          onOpenVoiceStage={() => setVoiceStageOpen(true)}
          language={appPreferences.language}
        />

        {/* Voice Stage takes center stage when open */}
        {voiceStageOpen && voice.activeVoiceChannel ? (
          <VoiceStageView
            channel={voice.activeVoiceChannel}
            participants={voiceStageParticipants}
            currentUserId={currentUser.id}
            muted={voice.muted}
            serverMuted={voice.serverMuted}
            deafened={voice.deafened}
            listenOnly={voice.listenOnly}
            inputMode={voice.voiceSettings.inputMode}
            pttKey={voice.voiceSettings.pttKey}
            pttActive={voice.pttActive}
            connectionState={voice.voiceConnectionState}
            transportMode={voice.voiceTransportMode}
            audioPlaybackBlocked={voice.audioPlaybackBlocked}
            isStreaming={voice.isStreaming}
            streamSource={voice.streamSource}
            streamStartedAt={voice.streamStartedAt}
            localVideoStream={voice.localVideoStream}
            remoteVideoStreams={voice.remoteVideoStreams}
            streamError={voice.streamError}
            voiceNotice={voice.voiceNotice}
            selfMonitor={voice.voiceSettings.selfMonitor}
            noiseSuppressionLevel={voice.voiceSettings.noiseSuppressionLevel}
            voiceTonePreset={voice.voiceSettings.voiceTonePreset}
            localMicLevel={voice.localMicLevel}
            onToggleSelfMonitor={() =>
              void voice.updateVoiceSettings({ selfMonitor: !voice.voiceSettings.selfMonitor })
            }
            onCycleNoiseSuppression={() =>
              void voice.updateVoiceSettings({
                noiseSuppressionLevel: nextNoiseSuppressionLevel(
                  voice.voiceSettings.noiseSuppressionLevel,
                ),
              })
            }
            onSelectVoiceTonePreset={(preset: VoiceTonePreset) =>
              void voice.updateVoiceSettings({ voiceTonePreset: preset })
            }
            onDismissStreamError={voice.dismissStreamError}
            onDismissVoiceNotice={voice.dismissVoiceNotice}
            onOpenGoLive={() => setGoLiveModalOpen(true)}
            onStopStream={voice.stopStream}
            onUnlockAudio={() => void voice.unlockAudioPlayback()}
            onReconnect={voice.reconnectPeers}
            onRetryMicrophone={() => void voice.retryMicrophone()}
            onToggleMute={voice.toggleMute}
            onToggleDeafen={voice.toggleDeafen}
            onLeave={() => {
              if (appPreferences.voiceJoinSound) {
                playVoiceCallChime('leave');
              }
              voice.leaveVoiceChannel();
              setVoiceStageOpen(false);
            }}
            onBackToChat={() => setVoiceStageOpen(false)}
            onOpenVoiceSettings={() => handleOpenSettings('voice')}
            onOpenProfile={(uid) => setProfileCardUserId(uid)}
            playCallRingtone={appPreferences.voiceJoinSound}
            directoryUsers={directoryUsers}
          />
        ) : dmSubView === 'friends' || !activeDmThread ? (
          <FriendsView
            friends={friends}
            directoryUsers={directoryUsers}
            currentUserId={currentUser.id}
            onSendFriendRequest={handleSendFriendRequest}
            onAcceptFriend={handleAcceptFriend}
            onRemoveFriend={handleRemoveFriend}
            onStartDm={(uid) => void handleStartDmWithUser(uid)}
            onStartVoiceCall={(uid) => void handleStartVoiceCallWithUser(uid)}
            onOpenCreateGroup={() => setCreateGroupOpen(true)}
            onOpenProfile={(user) => setProfileCardUserId(user.id)}
          />
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Live Active Call Banner inside DM/Group chat */}
            {activeThreadCallParticipants.length > 0 &&
              voice.activeVoiceChannel?.id !== activeDmThread.id && (
                <div className="px-4 py-2.5 bg-[var(--kora-secondary-soft)]/80 border-b border-[var(--kora-secondary)]/35 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                  <div className="flex items-center gap-2.5 text-xs">
                    <Volume2 className="w-4 h-4 text-[var(--kora-secondary)] animate-pulse shrink-0" />
                    <span className="font-semibold text-white">
                      Sesli görüşme devam ediyor ({activeThreadCallParticipants.length} kişi)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleJoinThreadVoice(activeDmThread)}
                    className="px-3.5 py-1.5 rounded-xl bg-[var(--kora-secondary)] hover:opacity-90 text-[var(--kora-secondary-fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Sese Katıl</span>
                  </button>
                </div>
              )}

            <MessageList
              messages={visibleMessages}
              currentUserId={currentUser.id}
              loading={messagesLoading}
              emptyTitle={
                activeDmThread.isGroup
                  ? `${activeDmThread.groupName || 'Grup Sohbeti'} hazır!`
                  : `${activeDmThread.peer.displayName} ile ilk mesajını yaz`
              }
              emptySubtitle={
                activeDmThread.isGroup
                  ? 'Mesajlaş, dosya paylaş veya sağ üstteki arama tuşuyla birlikte sese gir.'
                  : 'Anlık mesajlaş, fotoğraf paylaş veya tek tıkla sesli görüşme başlat.'
              }
              typingUsers={[...typingUsersMap.values()]}
              compactMode={appPreferences.compactMode}
              fontSize={appPreferences.fontSize}
              timeFormat={appPreferences.timeFormat}
              showAvatars={appPreferences.showAvatars}
              largeMediaPreview={appPreferences.largeMediaPreview}
              language={appPreferences.language}
              onReply={(msg) => setReplyTo(msg)}
              onToggleReaction={handleToggleReaction}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onOpenLightbox={(attachment, authorName, createdAt) =>
                setLightboxItem({ attachment, authorName, createdAt })
              }
              onOpenProfile={(uid) => setProfileCardUserId(uid)}
            />

            <MessageComposer
              placeholder={
                activeDmThread.isGroup
                  ? `${activeDmThread.groupName || 'Grup'} sohbetine mesaj yaz...`
                  : `@${activeDmThread.peer.username} kullanıcısına mesaj yaz...`
              }
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              stagedUploads={stagedUploads}
              onFilesSelected={handleFilesSelected}
              onRemoveUpload={handleRemoveUpload}
              onSendMessage={handleSendMessage}
              onTypingChange={handleTypingChange}
              enterToSend={appPreferences.enterToSend}
              language={appPreferences.language}
            />
          </div>
        )}
      </main>

      {/* Modals */}
      <CreateGroupModal
        open={createGroupOpen}
        friends={friends}
        onClose={() => setCreateGroupOpen(false)}
        onCreateGroup={handleCreateGroup}
        onOpenAddFriend={() => setFriendsModalOpen(true)}
      />

      <GroupMembersModal
        open={groupMembersOpen}
        thread={activeDmThread}
        currentUserId={currentUser.id}
        friends={friends}
        onlineUserIds={effectiveOnlineIds}
        onClose={() => setGroupMembersOpen(false)}
        onRenameGroup={handleRenameGroup}
        onAddMembers={handleAddGroupMembers}
        onLeaveGroup={handleLeaveGroup}
        onOpenProfile={(uid) => setProfileCardUserId(uid)}
        onStartVoiceCall={(thread) => void handleJoinThreadVoice(thread)}
      />

      <FriendsModal
        open={friendsModalOpen}
        friends={friends}
        directoryUsers={directoryUsers}
        currentUserId={currentUser.id}
        activeServer={null}
        onClose={() => setFriendsModalOpen(false)}
        onSendFriendRequest={handleSendFriendRequest}
        onAcceptFriend={handleAcceptFriend}
        onRemoveFriend={handleRemoveFriend}
        onStartDm={(uid) => void handleStartDmWithUser(uid)}
        onOpenProfile={(user) => {
          setFriendsModalOpen(false);
          setProfileCardUserId(user.id);
        }}
      />

      <ProfileCardModal
        profile={profileCardUser}
        currentUserId={currentUser.id}
        friends={friends}
        language={appPreferences.language}
        onClose={() => setProfileCardUserId(null)}
        onStartDm={(uid) => {
          setProfileCardUserId(null);
          void handleStartDmWithUser(uid);
        }}
        onEditOwnProfile={() => {
          setProfileCardUserId(null);
          handleOpenSettings('profile');
        }}
        onSendFriendRequest={(uid) => handleSendFriendRequest({ userId: uid })}
        onAcceptFriend={handleAcceptFriend}
      />

      <GoLiveModal
        open={goLiveModalOpen}
        serverName={voice.activeVoiceChannel?.name || 'Sesli Sohbet'}
        voiceChannels={[]}
        activeVoiceChannelId={voice.activeVoiceChannel?.id ?? null}
        activeVoiceChannelName={voice.activeVoiceChannel?.name}
        error={voice.streamError}
        onClearError={voice.dismissStreamError}
        onClose={() => setGoLiveModalOpen(false)}
        onStartBroadcast={async ({ source, quality, includeSystemAudio }) => {
          const ok = await voice.startStream({
            source,
            quality: quality as StreamQualityPreset,
            includeSystemAudio,
          });
          if (ok) setGoLiveModalOpen(false);
          return ok;
        }}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        user={currentUser}
        joinedServerIds={[]}
        voiceSettings={voice.voiceSettings}
        appPreferences={appPreferences}
        onClose={() => setSettingsOpen(false)}
        onUserUpdated={(updated) => setCurrentUser(updated)}
        onUpdateVoiceSettings={(partial) => voice.updateVoiceSettings(partial)}
        onUpdateAppPreferences={updateAppPreferences}
        onLogout={handleLogout}
      />

      <MediaLightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />

      {/* Incoming Voice Call Notification Banner */}
      {incomingCallAlert && (
        <div
          role="alertdialog"
          aria-label="Gelen Arama"
          className="fixed top-4 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-5 z-[60] w-[calc(100vw-2rem)] sm:w-[340px] p-3.5 rounded-2xl bg-[var(--kora-elevated)] border border-[#2EC486]/50 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.75)] flex items-center gap-3 backdrop-blur-xl"
        >
          <div className="relative shrink-0">
            <Avatar
              name={incomingCallAlert.callerName}
              avatarUrl={incomingCallAlert.avatarUrl}
              size="md"
              online
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#2EC486] border-2 border-[var(--kora-elevated)] animate-pulse" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">
              {incomingCallAlert.title}
            </div>
            <div className="text-[11px] text-[#5CE0A8] font-medium truncate">
              {incomingCallAlert.callerName} seni arıyor...
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const thread = rawDmThreads.find((t) => t.id === incomingCallAlert.threadId);
                dismissIncomingCall();
                if (thread) void handleJoinThreadVoice(thread);
              }}
              aria-label="Aramaya Katıl"
              title="Aramaya Katıl"
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#2EC486] hover:bg-[#38d594] text-[#08120D] transition-colors cursor-pointer"
            >
              <Phone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={dismissIncomingCall}
              aria-label="Bildirimi Kapat"
              title="Kapat"
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Clickable Incoming Message Notification */}
      {messageAlert && !incomingCallAlert && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-5 z-[55] w-[calc(100vw-2rem)] sm:w-[320px] p-3 rounded-2xl bg-[var(--kora-elevated)] border border-[var(--kora-accent)]/40 shadow-[0_18px_45px_-12px_rgba(0,0,0,0.75)] flex items-center gap-2.5 backdrop-blur-xl"
        >
          <button
            type="button"
            onClick={() => {
              const targetId = messageAlert.threadId;
              setMessageAlert(null);
              setActiveDmThreadId(targetId);
              setDmSubView('thread');
              setVoiceStageOpen(false);
            }}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <Avatar
              name={messageAlert.title}
              avatarUrl={messageAlert.avatarUrl}
              size="sm"
              online
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <MessageSquare className="w-3 h-3 text-[var(--kora-accent)] shrink-0" />
                <span className="text-xs font-bold text-white truncate">
                  {messageAlert.title}
                </span>
              </div>
              <div className="text-[11px] text-zinc-300 truncate mt-0.5">
                {messageAlert.body}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMessageAlert(null)}
            aria-label="Bildirimi Kapat"
            className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/5 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Subtle Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-accent)]/45 shadow-2xl text-xs font-semibold text-white flex items-center gap-2.5"
        >
          <Users className="w-4 h-4 text-[var(--kora-accent)] shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
