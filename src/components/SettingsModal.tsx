import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AudioLines,
  Bell,
  Calendar,
  Check,
  Copy,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getLanguageOption, getStatusLabel, LANGUAGE_OPTIONS, t } from '../i18n/translations';
import type {
  AccessInviteEntry,
  AllowedFriendEntry,
  AppPreferences,
  PresenceStatus,
  UserProfile,
  VoiceSettings,
} from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import {
  computeSelfMonitorGain,
  formatMemberSinceDate,
  hasProfileDraftChanges,
  isAdminEmail,
  KORA_COLOR_PALETTES,
  STUDIO_ACCENT_COLORS,
  STUDIO_BANNER_COLORS,
} from '../utils/chatLogic';
import {
  buildVoiceAudioConstraints,
  computeByteTimeDomainRms,
  createAdaptiveNoiseGateState,
  createWarmSaturationCurve,
  getNoiseSuppressionProfile,
  getVoiceTonePresetDef,
  isMobileVoiceDevice,
  NOISE_SUPPRESSION_LEVELS,
  stepAdaptiveNoiseGate,
  VOICE_TONE_PRESETS,
} from '../utils/voiceDsp';
import {
  addAllowedFriendEmail,
  createAccessInviteCode,
  deleteAccessInviteCode,
  removeAllowedFriendEmail,
  revokeAccessInviteCode,
  subscribeAccessInvites,
  subscribeAllowedFriends,
  updateMyProfileInFirestore,
} from '../utils/firebaseData';
import {
  getBrowserNotificationPermission,
  playMessageChime,
  requestBrowserNotificationPermission,
  showDesktopNotification,
  type BrowserNotificationPermission,
} from '../utils/notificationSounds';
import { uploadProfileImageDataUrl } from '../utils/uploader';
import { Avatar } from './Avatar';

export type SettingsTabId =
  | 'profile'
  | 'voice'
  | 'appearance'
  | 'language'
  | 'notifications'
  | 'privacy'
  | 'access'
  | 'account';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTabId;
  user: UserProfile;
  joinedServerIds?: string[];
  voiceSettings: VoiceSettings;
  appPreferences: AppPreferences;
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onUpdateVoiceSettings: (partial: Partial<VoiceSettings>) => Promise<void> | void;
  onUpdateAppPreferences: (partial: Partial<AppPreferences>) => void;
  onLogout: () => Promise<void> | void;
}

const STATUS_EMOJIS = ['', '🎧', '🎮', '💻', '☕', '🔥', '✨'] as const;

const PRESENCE_OPTIONS: Array<{ value: PresenceStatus; dot: string }> = [
  { value: 'online', dot: 'bg-emerald-400' },
  { value: 'busy', dot: 'bg-amber-400' },
  { value: 'dnd', dot: 'bg-rose-500' },
  { value: 'invisible', dot: 'bg-zinc-500' },
];

function KoraSwitch({
  checked,
  onChange,
  ariaLabel,
  tone = 'accent',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  tone?: 'accent' | 'secondary';
}) {
  const activeBg =
    tone === 'secondary' ? 'bg-[var(--kora-secondary)]' : 'bg-[var(--kora-accent)]';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)] ${
        checked ? activeBg : 'bg-zinc-700/90'
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function SettingsModal({
  open,
  initialTab = 'profile',
  user,
  joinedServerIds = [],
  voiceSettings,
  appPreferences,
  onClose,
  onUserUpdated,
  onUpdateVoiceSettings,
  onUpdateAppPreferences,
  onLogout,
}: SettingsModalProps) {
  const lang = appPreferences.language;
  const locale = getLanguageOption(lang).locale;
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [navSearch, setNavSearch] = useState('');

  // Profile form state
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [bannerColor, setBannerColor] = useState(user.bannerColor || '#171A21');
  const [bannerUrl, setBannerUrl] = useState<string | null>(user.bannerUrl ?? null);
  const [customStatus, setCustomStatus] = useState(user.customStatus || '');
  const [statusEmoji, setStatusEmoji] = useState(user.statusEmoji || '');
  const [profileTitle, setProfileTitle] = useState(user.profileTitle || '');
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>(
    user.presenceStatus || 'online',
  );
  const [accentColor, setAccentColor] = useState(user.accentColor || '#E8A33D');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Audio device, mic permission & test state
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [micPermission, setMicPermission] = useState<'unknown' | 'granted' | 'denied' | 'prompt'>('unknown');
  const [scanningDevices, setScanningDevices] = useState(false);
  const [testingSpeaker, setTestingSpeaker] = useState(false);
  const [testingMic, setTestingMic] = useState(false);
  const [selfMonitor, setSelfMonitor] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [testGateOpen, setTestGateOpen] = useState(false);
  const [micTestError, setMicTestError] = useState<string | null>(null);
  const testCtxRef = useRef<AudioContext | null>(null);
  const testStreamRef = useRef<MediaStream | null>(null);
  const testTimerRef = useRef<number | null>(null);
  const monitorGainRef = useRef<GainNode | null>(null);
  const voiceSettingsLiveRef = useRef<VoiceSettings>(voiceSettings);
  voiceSettingsLiveRef.current = voiceSettings;
  const isMobileMic = useMemo(() => isMobileVoiceDevice(), []);

  const [notifPermission, setNotifPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission(),
  );
  const [notifTestStatus, setNotifTestStatus] = useState<string | null>(null);

  const isAdmin = isAdminEmail(user.email, Boolean(user.emailVerified));
  const [allowedFriends, setAllowedFriends] = useState<AllowedFriendEntry[]>([]);
  const [accessInvites, setAccessInvites] = useState<AccessInviteEntry[]>([]);
  const [friendEmailInput, setFriendEmailInput] = useState('');
  const [friendNoteInput, setFriendNoteInput] = useState('');
  const [inviteLabelInput, setInviteLabelInput] = useState('');
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessMsg, setAccessMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedInviteCode, setCopiedInviteCode] = useState<string | null>(null);

  const wasOpenRef = useRef(false);

  const resetProfileDraft = useCallback(() => {
    setDisplayName(user.displayName);
    setBio(user.bio);
    setAvatarUrl(user.avatarUrl);
    setBannerColor(user.bannerColor || '#171A21');
    setBannerUrl(user.bannerUrl ?? null);
    setCustomStatus(user.customStatus || '');
    setStatusEmoji(user.statusEmoji || '');
    setProfileTitle(user.profileTitle || '');
    setPresenceStatus(user.presenceStatus || 'online');
    setAccentColor(user.accentColor || '#E8A33D');
    setProfileMsg(null);
  }, [user]);

  const isProfileDirty = useMemo(
    () =>
      hasProfileDraftChanges(user, {
        displayName,
        bio,
        avatarUrl,
        bannerColor,
        bannerUrl,
        customStatus,
        statusEmoji,
        profileTitle,
        presenceStatus,
        accentColor,
      }),
    [
      user,
      displayName,
      bio,
      avatarUrl,
      bannerColor,
      bannerUrl,
      customStatus,
      statusEmoji,
      profileTitle,
      presenceStatus,
      accentColor,
    ],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      setNotifPermission(getBrowserNotificationPermission());
      setNotifTestStatus(null);
    }
  }, [open]);

  const handleRequestNotifPermission = async () => {
    const next = await requestBrowserNotificationPermission();
    setNotifPermission(next);
    if (next === 'granted') {
      onUpdateAppPreferences({ desktopNotifications: true });
      setNotifTestStatus('Tarayıcı bildirim izni verildi.');
    } else if (next === 'denied') {
      onUpdateAppPreferences({ desktopNotifications: false });
      setNotifTestStatus('Bildirim izni tarayıcı ayarlarından engellendi.');
    }
  };

  const handleTestNotification = () => {
    if (appPreferences.soundEffects) {
      playMessageChime();
    }
    const perm = getBrowserNotificationPermission();
    setNotifPermission(perm);
    if (appPreferences.desktopNotifications && perm === 'granted') {
      const sent = showDesktopNotification(
        'Kora Sohbet',
        appPreferences.messagePreviewNotification
          ? 'Test bildirimi başarıyla ulaştı!'
          : 'Yeni bir bildirimin var.',
        { tag: 'kora-test-notif' },
      );
      setNotifTestStatus(
        sent ? 'Ses çalındı ve test bildirimi gönderildi.' : 'Bildirim sesi çalındı.',
      );
    } else if (appPreferences.soundEffects) {
      setNotifTestStatus(
        perm === 'granted'
          ? 'Bildirim sesi çalındı. Masaüstü bildirimi kapalı olduğu için pencere gösterilmedi.'
          : 'Bildirim sesi çalındı. Masaüstü penceresi için tarayıcı izni verebilirsin.',
      );
    } else {
      setNotifTestStatus('Bildirim sesleri kapalı. Test için üstteki ses ayarını açabilirsin.');
    }
  };

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      setInputDevices(inputs);
      setOutputDevices(outputs);
      if (inputs.some((d) => Boolean(d.label))) {
        setMicPermission('granted');
      }
    } catch {
      // ignore enumeration errors
    }
  }, []);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setTab(initialTab);
      setNavSearch('');
      resetProfileDraft();
      setMicTestError(null);
    }
    wasOpenRef.current = open;
  }, [open, initialTab, resetProfileDraft]);

  useEffect(() => {
    if (!open || tab !== 'voice') return;
    void refreshDevices();
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          setMicPermission(status.state);
          status.onchange = () => setMicPermission(status.state);
        })
        .catch(() => {});
    }
  }, [open, tab, refreshDevices]);

  const stopMicTest = () => {
    if (testTimerRef.current !== null) {
      window.clearInterval(testTimerRef.current);
      testTimerRef.current = null;
    }
    if (testStreamRef.current) {
      for (const track of testStreamRef.current.getTracks()) track.stop();
      testStreamRef.current = null;
    }
    if (testCtxRef.current) {
      testCtxRef.current.close().catch(() => {});
      testCtxRef.current = null;
    }
    monitorGainRef.current = null;
    setTestingMic(false);
    setMicLevel(0);
  };

  useEffect(() => {
    if (!open || tab !== 'voice') {
      stopMicTest();
    }
    return () => {
      stopMicTest();
    };
  }, [open, tab]);

  useEffect(() => {
    if (monitorGainRef.current) {
      if (selfMonitor && testCtxRef.current?.state === 'suspended') {
        void testCtxRef.current.resume().catch(() => {});
      }
      monitorGainRef.current.gain.value = computeSelfMonitorGain(
        voiceSettings.selfMonitorVolume,
        selfMonitor,
      );
    }
    const track = testStreamRef.current?.getAudioTracks()[0];
    if (track && typeof track.applyConstraints === 'function') {
      void track
        .applyConstraints({
          echoCancellation: selfMonitor ? false : voiceSettings.echoCancellation,
        })
        .catch(() => {});
    }
  }, [selfMonitor, voiceSettings.selfMonitorVolume, voiceSettings.echoCancellation]);

  useEffect(() => {
    if (!open || tab !== 'access' || !isAdmin) return;
    const unsubFriends = subscribeAllowedFriends(setAllowedFriends);
    const unsubInvites = subscribeAccessInvites(setAccessInvites);
    return () => {
      unsubFriends();
      unsubInvites();
    };
  }, [open, tab, isAdmin]);

  const handleAddFriendEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || accessBusy) return;
    setAccessMsg(null);
    setAccessBusy(true);
    try {
      await addAllowedFriendEmail(friendEmailInput, friendNoteInput);
      setFriendEmailInput('');
      setFriendNoteInput('');
      setAccessMsg({ type: 'ok', text: 'Arkadaş e-postası izin listesine eklendi.' });
    } catch (err) {
      setAccessMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'E-posta eklenemedi.',
      });
    } finally {
      setAccessBusy(false);
    }
  };

  const handleRemoveFriendEmail = async (email: string) => {
    if (!isAdmin || accessBusy) return;
    setAccessMsg(null);
    setAccessBusy(true);
    try {
      await removeAllowedFriendEmail(email);
      setAccessMsg({ type: 'ok', text: `${email} erişim listesinden kaldırıldı.` });
    } catch (err) {
      setAccessMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kayıt kaldırılamadı.',
      });
    } finally {
      setAccessBusy(false);
    }
  };

  const handleCreateInviteCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || accessBusy) return;
    setAccessMsg(null);
    setAccessBusy(true);
    try {
      const created = await createAccessInviteCode(user.id, inviteLabelInput);
      setInviteLabelInput('');
      setAccessMsg({
        type: 'ok',
        text: `Tek kullanımlık davet kodu oluşturuldu: ${created.code}`,
      });
    } catch (err) {
      setAccessMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Davet kodu oluşturulamadı.',
      });
    } finally {
      setAccessBusy(false);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedInviteCode(code);
      window.setTimeout(() => setCopiedInviteCode((prev) => (prev === code ? null : prev)), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const resolvedBannerSrc = useResolvedFileUrl(bannerUrl);

  const navGroups = useMemo(() => {
    const groups: Array<{
      id: string;
      title: string;
      items: Array<{
        id: SettingsTabId;
        label: string;
        keywords: string;
        icon: typeof UserIcon;
        tone: 'accent' | 'secondary' | 'danger';
      }>;
    }> = [
      {
        id: 'user',
        title: t(lang, 'settingsGroupUser'),
        items: [
          {
            id: 'profile',
            label: t(lang, 'tabProfile'),
            keywords: 'profil avatar banner durum bio name',
            icon: UserIcon,
            tone: 'accent',
          },
          {
            id: 'voice',
            label: t(lang, 'tabVoice'),
            keywords: 'ses mikrofon hoparlör audio mic speaker ptt vad',
            icon: Mic,
            tone: 'secondary',
          },
        ],
      },
      {
        id: 'app',
        title: t(lang, 'settingsGroupApp'),
        items: [
          {
            id: 'appearance',
            label: t(lang, 'tabAppearance'),
            keywords: 'tema renk palet görünüm layout discord font',
            icon: Sliders,
            tone: 'accent',
          },
          {
            id: 'language',
            label: t(lang, 'tabLanguage'),
            keywords: 'dil bölge saat language english deutsch español français日本語',
            icon: Globe,
            tone: 'accent',
          },
          {
            id: 'notifications',
            label: t(lang, 'tabNotifications'),
            keywords: 'bildirim ses uyarı dm mention',
            icon: Bell,
            tone: 'accent',
          },
          {
            id: 'privacy',
            label: t(lang, 'tabPrivacy'),
            keywords: 'gizlilik durum yazıyor dm',
            icon: Shield,
            tone: 'secondary',
          },
        ],
      },
      {
        id: 'session',
        title: t(lang, 'settingsGroupSession'),
        items: [
          ...(isAdmin
            ? [
                {
                  id: 'access' as const,
                  label: t(lang, 'tabAccess'),
                  keywords: 'özel erişim davet arkadaş allowlist',
                  icon: Lock,
                  tone: 'secondary' as const,
                },
              ]
            : []),
          {
            id: 'account',
            label: t(lang, 'tabAccount'),
            keywords: 'hesap çıkış oturum logout email',
            icon: ShieldCheck,
            tone: 'danger',
          },
        ],
      },
    ];

    const q = navSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [lang, isAdmin, navSearch]);

  if (!open) return null;

  const handleGrantAndScanDevices = async () => {
    setMicTestError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicTestError('Bu tarayıcı mikrofon erişimini desteklemiyor.');
      return;
    }
    setScanningDevices(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      setMicPermission('granted');
      await refreshDevices();
    } catch {
      setMicPermission('denied');
      setMicTestError('Mikrofon erişim izni reddedildi veya bağlı mikrofon bulunamadı.');
    } finally {
      setScanningDevices(false);
    }
  };

  const handlePlaySpeakerTest = async () => {
    setMicTestError(null);
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      setMicTestError('Tarayıcı ses oynatmayı desteklemiyor.');
      return;
    }
    setTestingSpeaker(true);
    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      const dest = ctx.createMediaStreamDestination();
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0.05, voiceSettings.outputVolume / 100) * 0.25;
      gain.connect(dest);

      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.14;
        env.gain.setValueAtTime(0.001, start);
        env.gain.exponentialRampToValueAtTime(1, start + 0.03);
        env.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        osc.connect(env);
        env.connect(gain);
        osc.start(start);
        osc.stop(start + 0.3);
      });

      const audioEl = new Audio();
      audioEl.srcObject = dest.stream;
      const sinkCapable = audioEl as HTMLAudioElement & {
        setSinkId?: (id: string) => Promise<void>;
      };
      if (
        voiceSettings.outputDeviceId !== 'default' &&
        typeof sinkCapable.setSinkId === 'function'
      ) {
        await sinkCapable.setSinkId(voiceSettings.outputDeviceId).catch(() => {});
      }
      await audioEl.play().catch(() => {});
      window.setTimeout(() => {
        audioEl.pause();
        ctx.close().catch(() => {});
        setTestingSpeaker(false);
      }, 750);
    } catch {
      setTestingSpeaker(false);
    }
  };

  const startMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      setTestGateOpen(false);
      return;
    }
    setMicTestError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicTestError('Tarayıcı mikrofon testini desteklemiyor.');
      return;
    }
    try {
      const mobile = isMobileVoiceDevice();
      const effectiveEcho = selfMonitor ? false : voiceSettings.echoCancellation;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: buildVoiceAudioConstraints(
            {
              inputDeviceId: voiceSettings.inputDeviceId,
              echoCancellation: effectiveEcho,
              noiseSuppression: voiceSettings.noiseSuppression,
              autoGainControl: voiceSettings.autoGainControl,
              mobile,
            },
            false,
          ),
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: buildVoiceAudioConstraints(
            {
              inputDeviceId: voiceSettings.inputDeviceId,
              echoCancellation: effectiveEcho,
              noiseSuppression: voiceSettings.noiseSuppression,
              autoGainControl: voiceSettings.autoGainControl,
              mobile,
            },
            true,
          ),
        });
      }
      testStreamRef.current = stream;
      setMicPermission('granted');
      void refreshDevices();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      testCtxRef.current = ctx;

      const initProfile = getNoiseSuppressionProfile(
        voiceSettingsLiveRef.current.noiseSuppressionLevel,
        mobile,
      );
      const initTone = getVoiceTonePresetDef(voiceSettingsLiveRef.current.voiceTonePreset);
      const source = ctx.createMediaStreamSource(stream);
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = voiceSettings.voiceClarity ? initProfile.highpassHz : 40;
      const mudCut = ctx.createBiquadFilter();
      mudCut.type = 'peaking';
      mudCut.frequency.value = initProfile.mudCutHz;
      mudCut.Q.value = 1.0;
      mudCut.gain.value = voiceSettings.voiceClarity
        ? initProfile.mudCutDb + initTone.mudCutDbOffset
        : initTone.mudCutDbOffset;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = Math.max(
        initProfile.lowpassHz,
        initTone.id === 'crystal' ? 11000 : initTone.id === 'radio' ? 9200 : initProfile.lowpassHz,
      );
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = initProfile.presenceHz;
      presence.Q.value = 1.05;
      presence.gain.value = voiceSettings.voiceClarity
        ? initProfile.presenceDb + initTone.presenceDbOffset
        : initTone.presenceDbOffset;

      const detectorBandpass = ctx.createBiquadFilter();
      detectorBandpass.type = 'bandpass';
      detectorBandpass.frequency.value = 1100;
      detectorBandpass.Q.value = 0.65;
      const detectorAnalyser = ctx.createAnalyser();
      detectorAnalyser.fftSize = 256;

      const gateGain = ctx.createGain();
      gateGain.gain.value = initProfile.gateEnabled ? 0 : 1;
      const gateState = createAdaptiveNoiseGateState(mobile ? 0.008 : 0.005);

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = initTone.lowShelfHz;
      lowShelf.gain.value = initTone.lowShelfDb;

      const warmthShaper = ctx.createWaveShaper();
      warmthShaper.curve = createWarmSaturationCurve(initTone.warmDrive);
      warmthShaper.oversample = '2x';

      const airShelf = ctx.createBiquadFilter();
      airShelf.type = 'highshelf';
      airShelf.frequency.value = initTone.airShelfHz;
      airShelf.gain.value = initTone.airShelfDb;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = Math.max(
        -40,
        Math.min(-6, initProfile.compressorThreshold + initTone.compressorThresholdOffset),
      );
      compressor.knee.value = initTone.compressorKnee;
      compressor.ratio.value = initTone.compressorRatio;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;

      const toneTrim = ctx.createGain();
      toneTrim.gain.value = initTone.outputTrim;

      const gain = ctx.createGain();
      gain.gain.value = voiceSettings.inputVolume / 100;
      const postAnalyser = ctx.createAnalyser();
      postAnalyser.fftSize = 256;

      const monitorGain = ctx.createGain();
      monitorGain.gain.value = computeSelfMonitorGain(
        voiceSettings.selfMonitorVolume,
        selfMonitor,
      );
      monitorGainRef.current = monitorGain;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 10;

      source.connect(highpass);
      highpass.connect(mudCut);
      mudCut.connect(lowpass);
      lowpass.connect(presence);
      presence.connect(detectorBandpass);
      detectorBandpass.connect(detectorAnalyser);
      presence.connect(gateGain);
      gateGain.connect(lowShelf);
      lowShelf.connect(warmthShaper);
      warmthShaper.connect(airShelf);
      airShelf.connect(compressor);
      compressor.connect(toneTrim);
      toneTrim.connect(gain);
      gain.connect(postAnalyser);
      gain.connect(monitorGain);
      monitorGain.connect(limiter);
      limiter.connect(ctx.destination);

      const detectData = new Uint8Array(detectorAnalyser.fftSize);
      const postData = new Uint8Array(postAnalyser.fftSize);
      let meterTick = 0;
      let lastToneId = initTone.id;
      setTestingMic(true);
      testTimerRef.current = window.setInterval(() => {
        const cur = voiceSettingsLiveRef.current;
        const prof = getNoiseSuppressionProfile(cur.noiseSuppressionLevel, mobile);
        const curTone = getVoiceTonePresetDef(cur.voiceTonePreset);
        highpass.frequency.value = cur.voiceClarity ? prof.highpassHz : Math.min(80, prof.highpassHz);
        mudCut.gain.value = cur.voiceClarity ? prof.mudCutDb + curTone.mudCutDbOffset : curTone.mudCutDbOffset;
        lowpass.frequency.value = Math.max(
          prof.lowpassHz,
          curTone.id === 'crystal' ? 11000 : curTone.id === 'radio' ? 9200 : prof.lowpassHz,
        );
        presence.gain.value = cur.voiceClarity ? prof.presenceDb + curTone.presenceDbOffset : curTone.presenceDbOffset;
        lowShelf.frequency.value = curTone.lowShelfHz;
        lowShelf.gain.value = curTone.lowShelfDb;
        airShelf.frequency.value = curTone.airShelfHz;
        airShelf.gain.value = curTone.airShelfDb;
        if (lastToneId !== curTone.id) {
          lastToneId = curTone.id;
          warmthShaper.curve = createWarmSaturationCurve(curTone.warmDrive);
        }
        compressor.threshold.value = Math.max(
          -40,
          Math.min(-6, prof.compressorThreshold + curTone.compressorThresholdOffset),
        );
        compressor.knee.value = curTone.compressorKnee;
        compressor.ratio.value = curTone.compressorRatio;
        toneTrim.gain.value = curTone.outputTrim;
        gain.gain.value = cur.inputVolume / 100;

        detectorAnalyser.getByteTimeDomainData(detectData);
        const speechRms = computeByteTimeDomainRms(detectData);
        const res = stepAdaptiveNoiseGate(
          gateState,
          speechRms,
          prof,
          cur.vadSensitivity || 0.026,
          25,
        );
        try {
          gateGain.gain.setTargetAtTime(
            res.targetGain,
            ctx.currentTime,
            res.isOpen ? prof.attackSec : prof.releaseSec,
          );
        } catch {
          gateGain.gain.value = res.targetGain;
        }

        meterTick += 1;
        if (meterTick % 2 === 0) {
          setTestGateOpen(res.isOpen && prof.gateEnabled ? true : !prof.gateEnabled && res.isSpeaking);
          if (!res.isOpen && prof.gateEnabled) {
            setMicLevel(0);
          } else {
            postAnalyser.getByteTimeDomainData(postData);
            setMicLevel(Math.min(100, Math.round(computeByteTimeDomainRms(postData) * 350)));
          }
        }
      }, 25);
    } catch {
      setMicTestError('Mikrofona erişilemedi. İzinleri kontrol edin.');
      setTestGateOpen(false);
      stopMicTest();
    }
  };

  const handleAvatarFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setProfileMsg(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'avatar');
      setAvatarUrl(dataUrl);
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Profil görseli yüklenemedi.',
      });
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleBannerFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setProfileMsg(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'banner');
      setBannerUrl(dataUrl);
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kapak görseli yüklenemedi.',
      });
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
    }
  };

  const submitProfileSave = async () => {
    setProfileMsg(null);
    if (displayName.trim().length < 2) {
      setProfileMsg({ type: 'err', text: 'Görünen ad en az 2 karakter olmalıdır.' });
      return;
    }
    setSaving(true);
    try {
      const updated = await updateMyProfileInFirestore(
        user,
        {
          displayName: displayName.trim(),
          bio: bio.trim(),
          avatarUrl,
          bannerColor,
          bannerUrl,
          customStatus: customStatus.trim(),
          statusEmoji: statusEmoji.trim(),
          profileTitle: profileTitle.trim(),
          presenceStatus,
          accentColor,
        },
        joinedServerIds,
      );
      onUserUpdated(updated);
      setProfileMsg({ type: 'ok', text: 'Profiliniz kaydedildi ve güncellendi.' });
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Profil güncellenemedi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    await submitProfileSave();
  };

  const allFlatItems = navGroups.flatMap((g) => g.items);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'settingsTitle')}
      data-testid="settings-fullscreen-modal"
      initial={{ opacity: 0, scale: 0.99 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 bg-[var(--kora-canvas)] flex flex-col md:flex-row overflow-hidden"
    >
      {/* Settings Left Navigation */}
      <aside className="w-full md:w-68 shrink-0 bg-[var(--kora-rail)] border-b md:border-b-0 md:border-r border-[var(--kora-hairline)] p-3 md:p-4 flex flex-col gap-3 overflow-hidden">
        <div className="hidden md:flex items-center justify-between gap-2 px-2 pt-1">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-white truncate">
              {t(lang, 'settingsTitle')}
            </h2>
            <p className="text-xs text-zinc-400 truncate mt-0.5">@{user.username}</p>
          </div>
          <span
            className="w-3 h-3 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
            aria-hidden="true"
          />
        </div>

        {/* Desktop Search Box */}
        <div className="hidden md:block relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder={t(lang, 'settingsSearchPlaceholder')}
            aria-label={t(lang, 'settingsSearchPlaceholder')}
            className="w-full pl-8 pr-7 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
          />
          {navSearch && (
            <button
              type="button"
              onClick={() => setNavSearch('')}
              aria-label="Aramayı temizle"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Mobile Horizontal Tabs */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto no-scrollbar">
          {allFlatItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const activeClass =
              item.tone === 'danger'
                ? 'bg-rose-500/15 text-rose-200 ring-1 ring-rose-500/35'
                : item.tone === 'secondary'
                  ? 'bg-[var(--kora-secondary-soft)] text-white ring-1 ring-[var(--kora-secondary)]/45'
                  : 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]';
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`settings-tab-mobile-${item.id}`}
                onClick={() => setTab(item.id)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? activeClass : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Desktop Categorized Sidebar */}
        <nav className="hidden md:flex flex-col gap-4 overflow-y-auto pr-1 flex-1">
          {navGroups.length === 0 ? (
            <div className="px-2.5 py-4 text-xs text-zinc-500 text-center">
              {t(lang, 'settingsNoResults')}
            </div>
          ) : (
            navGroups.map((group, gIdx) => (
              <div
                key={group.id}
                className={gIdx > 0 ? 'pt-3 border-t border-[var(--kora-hairline)] space-y-1' : 'space-y-1'}
              >
                <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  const activeClass =
                    item.tone === 'danger'
                      ? 'bg-rose-500/15 text-rose-200 ring-1 ring-rose-500/35'
                      : item.tone === 'secondary'
                        ? 'bg-[var(--kora-secondary-soft)] text-white ring-1 ring-[var(--kora-secondary)]/40'
                        : 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]';
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      data-testid={`settings-tab-${item.id}`}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setTab(item.id)}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap transition-all cursor-pointer ${
                        active
                          ? activeClass
                          : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            ))
          )}
        </nav>
      </aside>

      {/* Settings Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--kora-surface)] relative">
        <div className="px-5 sm:px-8 py-3.5 border-b border-[var(--kora-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--kora-header)]">
          <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
            {tab === 'profile'
              ? t(lang, 'headerProfile')
              : tab === 'voice'
                ? t(lang, 'headerVoice')
                : tab === 'appearance'
                  ? t(lang, 'headerAppearance')
                  : tab === 'language'
                    ? t(lang, 'headerLanguage')
                    : tab === 'notifications'
                      ? t(lang, 'headerNotifications')
                      : tab === 'privacy'
                        ? t(lang, 'headerPrivacy')
                        : tab === 'access'
                          ? t(lang, 'headerAccess')
                          : t(lang, 'headerAccount')}
          </h3>
          <div className="flex items-center gap-2 shrink-0">
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded-md bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-[10px] font-mono-nums text-zinc-400">
              ESC
            </kbd>
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={onClose}
              aria-label={t(lang, 'closeBtn')}
              className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-zinc-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">{t(lang, 'closeBtn')}</span>
            </motion.button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-10 pb-24">
          <div className="max-w-5xl mx-auto space-y-5">
            {tab === 'profile' && (
              <form onSubmit={handleSaveProfile} className="space-y-5">
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  {/* Left: Profile Editor Controls */}
                  <div className="xl:col-span-7 space-y-4">
                    {/* Media Upload Bar */}
                    <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <label className="px-3 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingAvatar ? '...' : t(lang, 'profileAvatarChange')}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleAvatarFile}
                            className="hidden"
                          />
                        </label>
                        {avatarUrl && (
                          <button
                            type="button"
                            onClick={() => setAvatarUrl(null)}
                            className="px-3 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-200 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            {t(lang, 'profileAvatarRemove')}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="px-3 py-2 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors">
                          <Upload className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                          <span>
                            {uploadingBanner ? '...' : t(lang, 'profileBannerUpload')}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleBannerFile}
                            className="hidden"
                          />
                        </label>
                        {bannerUrl && (
                          <button
                            type="button"
                            onClick={() => setBannerUrl(null)}
                            className="px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer"
                          >
                            {t(lang, 'profileBannerRemove')}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Solid Banner Color & Accent Color */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-3.5 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2.5">
                        <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                          <Palette className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                          <span>Düz Kapak Rengi</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {STUDIO_BANNER_COLORS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                setBannerColor(preset.color);
                                setBannerUrl(null);
                              }}
                              className={`px-2 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                                bannerColor === preset.color && !bannerUrl
                                  ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white'
                                  : 'border-[var(--kora-hairline)] bg-[var(--kora-elevated)] text-zinc-300 hover:border-white/25'
                              }`}
                            >
                              <span
                                className="w-3 h-3 rounded"
                                style={{ backgroundColor: preset.color }}
                              />
                              <span>{preset.label}</span>
                            </button>
                          ))}
                          <label className="px-2 py-1.5 rounded-xl border border-[var(--kora-hairline)] bg-[var(--kora-elevated)] text-[11px] text-zinc-300 flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="color"
                              value={bannerColor}
                              onChange={(e) => {
                                setBannerColor(e.target.value);
                                setBannerUrl(null);
                              }}
                              aria-label="Özel düz kapak rengi"
                              className="w-3.5 h-3.5 bg-transparent border-0 cursor-pointer"
                            />
                            <span>Özel</span>
                          </label>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2.5">
                        <span className="block text-xs font-semibold text-zinc-200">
                          Profil Vurgu Rengi
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {STUDIO_ACCENT_COLORS.map((item) => (
                            <button
                              key={item.color}
                              type="button"
                              onClick={() => setAccentColor(item.color)}
                              aria-label={`Vurgu rengi seç: ${item.label}`}
                              title={item.label}
                              style={{ backgroundColor: item.color }}
                              className={`w-7 h-7 rounded-lg transition-transform cursor-pointer ${
                                accentColor === item.color
                                  ? 'ring-2 ring-white scale-110'
                                  : 'opacity-80 hover:opacity-100'
                              }`}
                            />
                          ))}
                          <input
                            type="color"
                            value={accentColor}
                            onChange={(e) => setAccentColor(e.target.value)}
                            aria-label="Özel vurgu rengi"
                            className="w-7 h-7 rounded-lg bg-transparent cursor-pointer border border-white/15"
                          />
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Avatar çerçevesi, durum ve ünvan etiketinde kullanılır.
                        </p>
                      </div>
                    </div>

                    {/* Presence Status */}
                    <div className="p-3.5 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)]">
                      <span className="block text-xs font-semibold text-zinc-200 mb-2">
                        {t(lang, 'floatingStatusTitle')}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {PRESENCE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setPresenceStatus(opt.value)}
                            className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                              presenceStatus === opt.value
                                ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white'
                                : 'border-[var(--kora-hairline)] bg-[var(--kora-elevated)]/60 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dot}`} />
                            <span>{getStatusLabel(lang, opt.value)}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Form Inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="set-prof-name"
                          className="block text-xs font-medium text-zinc-300 mb-1.5"
                        >
                          {t(lang, 'authDisplayNameLabel')}
                        </label>
                        <input
                          id="set-prof-name"
                          type="text"
                          maxLength={40}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="İstediğiniz adı yazın..."
                          className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="set-prof-title"
                          className="block text-xs font-medium text-zinc-300 mb-1.5"
                        >
                          Profil Unvanı / Etiketi
                        </label>
                        <input
                          id="set-prof-title"
                          type="text"
                          maxLength={40}
                          value={profileTitle}
                          onChange={(e) => setProfileTitle(e.target.value)}
                          placeholder="Örn: Ses Mühendisi, Oyuncu..."
                          className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="set-prof-status"
                          className="text-xs font-medium text-zinc-300"
                        >
                          Özel Durum Mesajı ve İkonu
                        </label>
                        <div className="flex items-center gap-1">
                          {STATUS_EMOJIS.map((em) => (
                            <button
                              key={em || 'none'}
                              type="button"
                              onClick={() => setStatusEmoji(em)}
                              aria-label={em ? `Durum ikonu ${em}` : 'Durum ikonunu kaldır'}
                              className={`px-2 py-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                                statusEmoji === em
                                  ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white'
                                  : 'border-[var(--kora-hairline)] bg-[var(--kora-canvas)] text-zinc-400 hover:text-white'
                              }`}
                            >
                              {em || 'Yok'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        id="set-prof-status"
                        type="text"
                        maxLength={80}
                        value={customStatus}
                        onChange={(e) => setCustomStatus(e.target.value)}
                        placeholder="Örn: Yayında, Kahve molasında, Oyunda..."
                        className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="set-prof-bio"
                        className="block text-xs font-medium text-zinc-300 mb-1.5"
                      >
                        {t(lang, 'profileAboutHeading')}
                      </label>
                      <textarea
                        id="set-prof-bio"
                        rows={3}
                        maxLength={240}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Kendinizden kısaca bahsedin..."
                        className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                      />
                    </div>

                    {profileMsg && (
                      <div
                        className={`px-3 py-2 rounded-xl border text-xs ${
                          profileMsg.type === 'ok'
                            ? 'bg-[var(--kora-secondary-soft)] border-[var(--kora-secondary)]/35 text-white'
                            : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                        }`}
                      >
                        {profileMsg.text}
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="submit"
                        disabled={saving || uploadingAvatar || uploadingBanner}
                        className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-50 text-xs font-bold text-[var(--kora-accent-fg)] cursor-pointer"
                      >
                        {saving ? t(lang, 'savingBtn') : t(lang, 'saveProfileBtn')}
                      </button>
                    </div>
                  </div>

                  {/* Right: Sticky Live Discord Profile Card Preview */}
                  <div className="xl:col-span-5 xl:sticky xl:top-0 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      {t(lang, 'profilePreviewTitle')}
                    </div>

                    <div
                      data-testid="settings-profile-live-preview"
                      className="rounded-2xl overflow-hidden border border-[var(--kora-hairline)] bg-[var(--kora-canvas)] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]"
                    >
                      <div
                        className="h-28 relative border-b border-white/[0.06]"
                        style={{
                          backgroundColor: bannerColor,
                          backgroundImage: resolvedBannerSrc
                            ? `url(${resolvedBannerSrc})`
                            : `linear-gradient(135deg, ${accentColor}26 0%, transparent 72%)`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }}
                      >
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                      </div>

                      <div className="px-4 pb-4">
                        <div className="flex items-end justify-between gap-2 -mt-10 mb-3 relative">
                          <div
                            className="rounded-2xl p-1 bg-[var(--kora-canvas)]"
                            style={{ boxShadow: `0 0 0 2.5px ${accentColor}` }}
                          >
                            <Avatar
                              name={displayName || user.displayName}
                              avatarUrl={avatarUrl}
                              size="xl"
                              online={presenceStatus !== 'invisible'}
                              presenceStatus={presenceStatus}
                              showPresence
                            />
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] text-[11px] font-semibold text-zinc-200">
                            {getStatusLabel(lang, presenceStatus)}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-base font-bold text-white truncate">
                              {displayName || user.displayName}
                            </span>
                            {profileTitle.trim() && (
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-semibold border"
                                style={{
                                  borderColor: `${accentColor}55`,
                                  backgroundColor: `${accentColor}16`,
                                  color: accentColor,
                                }}
                              >
                                {profileTitle.trim()}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-400">@{user.username}</div>

                          {(statusEmoji.trim() || customStatus.trim()) && (
                            <div className="mt-2 px-3 py-2 rounded-xl bg-[var(--kora-elevated)]/80 border border-[var(--kora-hairline)] flex items-center gap-2 text-xs">
                              {statusEmoji.trim() && (
                                <span className="shrink-0">{statusEmoji.trim()}</span>
                              )}
                              {customStatus.trim() && (
                                <span className="text-zinc-200 font-medium truncate">
                                  {customStatus.trim()}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="mt-3 p-3 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] space-y-2.5">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                              {t(lang, 'profileAboutHeading')}
                            </div>
                            <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                              {bio.trim() ? bio.trim() : t(lang, 'profileAboutEmpty')}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-zinc-400 flex items-center gap-1.5">
                              <Calendar className="w-3 h-3 text-[var(--kora-accent)]" />
                              <span>{t(lang, 'profileMemberSince')}</span>
                            </span>
                            <span className="font-mono-nums text-zinc-200">
                              {formatMemberSinceDate(user.createdAt, locale)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </form>
            )}

            {tab === 'voice' && (
              <div className="space-y-4">
                {/* Explicit Microphone Permission & Device Detection */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <span>Mikrofon ve Hoparlör İzni</span>
                      <span className="text-zinc-500" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          micPermission === 'granted'
                            ? 'text-[var(--kora-secondary)]'
                            : micPermission === 'denied'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                        }
                      >
                        {micPermission === 'granted'
                          ? `İzin Verildi (${inputDevices.length} giriş, ${outputDevices.length} çıkış)`
                          : micPermission === 'denied'
                            ? 'İzin Reddedildi'
                            : 'İzin Bekleniyor'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Sisteminizdeki gerçek mikrofon ve hoparlörlerin isimlerini görmek için izin verip cihazları tarayın.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handlePlaySpeakerTest()}
                      disabled={testingSpeaker}
                      className="px-3 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                      <span>{testingSpeaker ? 'Çalınıyor...' : 'Hoparlörü Test Et'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGrantAndScanDevices()}
                      disabled={scanningDevices}
                      className="px-3 py-1.5 rounded-xl bg-[var(--kora-secondary)] hover:opacity-90 disabled:opacity-50 text-[var(--kora-secondary-fg)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${scanningDevices ? 'animate-spin' : ''}`} />
                      <span>İzin Ver ve Cihazları Tara</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="voice-input-device"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Giriş Cihazı (Mikrofon)
                    </label>
                    <select
                      id="voice-input-device"
                      value={voiceSettings.inputDeviceId}
                      onChange={(e) =>
                        void onUpdateVoiceSettings({ inputDeviceId: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-secondary)]"
                    >
                      <option value="default">Varsayılan Mikrofon</option>
                      {inputDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Mikrofon ${idx + 1} (İzin sonrası ad görünür)`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="voice-output-device"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Çıkış Cihazı (Hoparlör / Kulaklık)
                    </label>
                    <select
                      id="voice-output-device"
                      value={voiceSettings.outputDeviceId}
                      onChange={(e) =>
                        void onUpdateVoiceSettings({ outputDeviceId: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-secondary)]"
                    >
                      <option value="default">Varsayılan Çıkış</option>
                      {outputDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Hoparlör ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Input Mode: Voice Activity vs Push-to-Talk */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">Giriş Modu</div>
                      <div className="text-[11px] text-zinc-400">
                        Ses algılamayla otomatik konuşun veya Bas-Konuş tuşu belirleyin.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onUpdateVoiceSettings({ inputMode: 'vad' })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          voiceSettings.inputMode === 'vad'
                            ? 'bg-[var(--kora-secondary)] text-[var(--kora-secondary-fg)]'
                            : 'bg-[var(--kora-elevated)] text-zinc-400 hover:text-white'
                        }`}
                      >
                        Ses Algılama
                      </button>
                      <button
                        type="button"
                        onClick={() => void onUpdateVoiceSettings({ inputMode: 'ptt' })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          voiceSettings.inputMode === 'ptt'
                            ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                            : 'bg-[var(--kora-elevated)] text-zinc-400 hover:text-white'
                        }`}
                      >
                        Bas-Konuş
                      </button>
                    </div>
                  </div>

                  {voiceSettings.inputMode === 'ptt' && (
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                      <span className="text-xs text-zinc-300">Bas-Konuş Tuşu</span>
                      <select
                        value={voiceSettings.pttKey}
                        onChange={(e) =>
                          void onUpdateVoiceSettings({ pttKey: e.target.value })
                        }
                        aria-label="Bas-Konuş tuşu"
                        className="px-3 py-1.5 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] text-xs text-white"
                      >
                        <option value="Space">Boşluk (Space)</option>
                        <option value="KeyV">V Tuşu</option>
                        <option value="KeyT">T Tuşu</option>
                        <option value="AltLeft">Sol Alt</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Live Mic Test Box */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">Canlı Mikrofon Testi</div>
                      <div className="text-[11px] text-zinc-400">
                        Ses seviyenizi ve mikrofonunuzun çalıştığını anlık doğrulayın.
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2 text-xs text-zinc-300">
                        <span>{t(lang, 'voiceSelfMonitorLabel')}</span>
                        <KoraSwitch
                          checked={selfMonitor}
                          onChange={setSelfMonitor}
                          ariaLabel="Test sırasında sesimi duy"
                          tone="secondary"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={startMicTest}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          testingMic
                            ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                            : 'bg-[var(--kora-secondary)] text-[var(--kora-secondary-fg)] hover:opacity-90'
                        }`}
                      >
                        {testingMic ? 'Testi Durdur' : 'Mikrofonu Test Et'}
                      </button>
                    </div>
                  </div>

                  <div className="w-full h-3 rounded-full bg-[var(--kora-elevated)] overflow-hidden">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${micLevel}%`,
                        background:
                          'linear-gradient(90deg, var(--kora-secondary) 0%, var(--kora-accent) 100%)',
                      }}
                    />
                  </div>
                  {testingMic && (
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className={
                          testGateOpen
                            ? 'text-[var(--kora-secondary)] font-semibold'
                            : 'text-zinc-400 font-medium'
                        }
                      >
                        {testGateOpen
                          ? 'Ses iletiliyor'
                          : voiceSettings.noiseSuppressionLevel === 'off'
                            ? 'Sessizlik (filtre kapalı)'
                            : 'Arka plan gürültüsü kesiliyor'}
                      </span>
                      <span className="text-zinc-500 font-mono-nums">
                        {getNoiseSuppressionProfile(voiceSettings.noiseSuppressionLevel, isMobileMic).shortLabel}
                      </span>
                    </div>
                  )}
                  {micTestError && <p className="text-xs text-rose-400">{micTestError}</p>}
                </div>

                {/* Adaptive Background Noise Suppression Selector */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-secondary)]/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <AudioLines className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
                        <span>Arka Plan Gürültü Filtresi</span>
                      </div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {
                          getNoiseSuppressionProfile(
                            voiceSettings.noiseSuppressionLevel,
                            isMobileMic,
                          ).description
                        }
                      </div>
                    </div>
                    {isMobileMic && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--kora-secondary-soft)] text-[var(--kora-secondary)] text-[10px] font-semibold">
                        <Smartphone className="w-3 h-3" />
                        <span>Mobil Optimizasyonu Açık</span>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {NOISE_SUPPRESSION_LEVELS.map((lvl) => {
                      const prof = getNoiseSuppressionProfile(lvl, isMobileMic);
                      const active = voiceSettings.noiseSuppressionLevel === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          data-testid={`noise-level-${lvl}`}
                          onClick={() =>
                            void onUpdateVoiceSettings({ noiseSuppressionLevel: lvl })
                          }
                          className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--kora-secondary)] border-[var(--kora-secondary)] text-[var(--kora-secondary-fg)]'
                              : 'bg-[var(--kora-elevated)] border-[var(--kora-hairline)] text-zinc-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {prof.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Studio Voice Tone Beautifier Presets */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-accent)]/35 space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                      <span>Stüdyo Ses Güzelleştirici</span>
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {getVoiceTonePresetDef(voiceSettings.voiceTonePreset).description}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {VOICE_TONE_PRESETS.map((preset) => {
                      const active = voiceSettings.voiceTonePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`voice-tone-${preset.id}`}
                          onClick={() =>
                            void onUpdateVoiceSettings({ voiceTonePreset: preset.id })
                          }
                          className={`px-2.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--kora-accent)] border-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                              : 'bg-[var(--kora-elevated)] border-[var(--kora-hairline)] text-zinc-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {preset.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Volume Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200 flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
                        <span>Mikrofon Kazancı</span>
                      </span>
                      <span className="font-mono-nums text-zinc-400">
                        %{voiceSettings.inputVolume}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      value={voiceSettings.inputVolume}
                      onChange={(e) =>
                        void onUpdateVoiceSettings({ inputVolume: Number(e.target.value) })
                      }
                      aria-label="Mikrofon kazancı"
                      className="w-full accent-[var(--kora-secondary)]"
                    />
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200 flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                        <span>Çıkış Sesi</span>
                      </span>
                      <span className="font-mono-nums text-zinc-400">
                        %{voiceSettings.outputVolume}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={voiceSettings.outputVolume}
                      onChange={(e) =>
                        void onUpdateVoiceSettings({ outputVolume: Number(e.target.value) })
                      }
                      aria-label="Çıkış sesi"
                      className="w-full accent-[var(--kora-accent)]"
                    />
                  </div>
                </div>

                {/* Own-Voice Sidetone & Clarity Studio Controls */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-secondary)]/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Sesimi Duy (Canlı Ses Monitörü)
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Ses odasında konuşurken kendi sesinizi kulaklığınızdan gecikmesiz duyun.
                      </div>
                    </div>
                    <KoraSwitch
                      checked={voiceSettings.selfMonitor}
                      onChange={(next) => void onUpdateVoiceSettings({ selfMonitor: next })}
                      ariaLabel="Sesimi Duy canlı monitörünü aç veya kapat"
                      tone="secondary"
                    />
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200">Kendi Ses Düzeyim (Monitör)</span>
                      <span className="font-mono-nums text-zinc-400">
                        %{voiceSettings.selfMonitorVolume}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={voiceSettings.selfMonitorVolume}
                      onChange={(e) =>
                        void onUpdateVoiceSettings({ selfMonitorVolume: Number(e.target.value) })
                      }
                      aria-label="Kendi ses düzeyim monitör seviyesi"
                      className="w-full accent-[var(--kora-secondary)]"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Net Ses Filtresi (Ses Bandı + Dengeleyici)
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Dip uğultusunu ve tiz paraziti keser, konuşma netliğini artırarak temiz ses iletir.
                      </div>
                    </div>
                    <KoraSwitch
                      checked={voiceSettings.voiceClarity}
                      onChange={(next) => void onUpdateVoiceSettings({ voiceClarity: next })}
                      ariaLabel="Net Ses Filtresi"
                      tone="secondary"
                    />
                  </div>
                </div>

                {/* Audio Processing Toggles */}
                <div className="space-y-2">
                  {[
                    {
                      key: 'echoCancellation' as const,
                      title: 'Yankı Engelleme',
                      desc: 'Hoparlör sesinin mikrofona geri dönmesini engeller.',
                    },
                    {
                      key: 'noiseSuppression' as const,
                      title: 'Gürültü Bastırma',
                      desc: 'Klavye ve arka plan gürültülerini filtreler.',
                    },
                    {
                      key: 'autoGainControl' as const,
                      title: 'Otomatik Ses Dengeleme (AGC)',
                      desc: 'Çok kısık mikrofonlarda sesi artırır; gürültülü ortamlarda kapalı önerilir.',
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)]"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="text-[11px] text-zinc-400">{item.desc}</div>
                      </div>
                      <KoraSwitch
                        checked={voiceSettings[item.key]}
                        onChange={(next) => void onUpdateVoiceSettings({ [item.key]: next })}
                        ariaLabel={item.title}
                        tone="secondary"
                      />
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-200">
                      Ses Algılama Eşiği (Konuşma Hassasiyeti)
                    </span>
                    <span className="font-mono-nums text-zinc-400">
                      {Math.round(voiceSettings.vadSensitivity * 1000)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={60}
                    value={Math.round(voiceSettings.vadSensitivity * 1000)}
                    onChange={(e) =>
                      void onUpdateVoiceSettings({
                        vadSensitivity: Number(e.target.value) / 1000,
                      })
                    }
                    aria-label="Ses algılama eşiği"
                    className="w-full accent-[var(--kora-secondary)]"
                  />
                </div>
              </div>
            )}

            {tab === 'appearance' && (
              <div className="space-y-4">
                {/* Vibrant Live Interface Color Palettes */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Palette className="w-4 h-4 text-[var(--kora-accent)]" />
                      <span>{t(lang, 'paletteSectionTitle')}</span>
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {t(lang, 'paletteSectionDesc')}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {KORA_COLOR_PALETTES.map((pal) => {
                      const active = appPreferences.colorPalette === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          data-testid={`settings-palette-${pal.id}`}
                          onClick={() => onUpdateAppPreferences({ colorPalette: pal.id })}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                            active
                              ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white shadow-[0_10px_24px_-14px_var(--kora-accent-glow)]'
                              : 'border-[var(--kora-hairline)] bg-[var(--kora-elevated)]/60 text-zinc-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-1 shrink-0 p-1 rounded-lg bg-black/35 border border-white/10">
                            <span
                              className="w-3.5 h-6 rounded"
                              style={{ backgroundColor: pal.canvas }}
                            />
                            <span
                              className="w-3.5 h-6 rounded"
                              style={{ backgroundColor: pal.accent }}
                            />
                            <span
                              className="w-3.5 h-6 rounded"
                              style={{ backgroundColor: pal.secondary }}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold truncate">{pal.names[lang]}</div>
                            <div className="text-[10px] font-mono-nums text-zinc-400">
                              {pal.accent}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sunucu Panel Düzeni (Discord Tarzı vs Klasik Çekmece) */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-white">{t(lang, 'layoutSectionTitle')}</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {t(lang, 'layoutSectionDesc')}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      {
                        id: 'discord' as const,
                        title: 'Discord Tarzı (Sol Sabit Panel)',
                        desc: 'Sunucu simgeleri en solda dikey şeritte, kanallar hemen yanında sabit durur.',
                      },
                      {
                        id: 'drawer' as const,
                        title: 'Klasik Açılır Çekmece',
                        desc: 'Sunucu ve kanallar sol kenardan çekilerek açılır, sohbet alanı tam genişlik kullanır.',
                      },
                    ].map((opt) => {
                      const active = appPreferences.sidebarLayout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`layout-option-${opt.id}`}
                          onClick={() => onUpdateAppPreferences({ sidebarLayout: opt.id })}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white'
                              : 'border-[var(--kora-hairline)] bg-[var(--kora-elevated)]/60 text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <div className="text-xs font-semibold">{opt.title}</div>
                          <div className="text-[11px] text-zinc-400 mt-1">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Theme Surface, Font Size & Time Format */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2">
                    <span className="block text-xs font-semibold text-white">{t(lang, 'surfaceSectionTitle')}</span>
                    <div className="flex flex-col gap-1.5">
                      {[
                        { id: 'obsidian' as const, label: 'Obsidyen' },
                        { id: 'midnight' as const, label: 'Gece Mavisi' },
                        { id: 'charcoal' as const, label: 'Kömür' },
                      ].map((surf) => (
                        <button
                          key={surf.id}
                          type="button"
                          onClick={() => onUpdateAppPreferences({ themeSurface: surf.id })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left transition-colors cursor-pointer ${
                            appPreferences.themeSurface === surf.id
                              ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                              : 'bg-[var(--kora-elevated)] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {surf.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2">
                    <span className="block text-xs font-semibold text-white">{t(lang, 'fontSizeSectionTitle')}</span>
                    <div className="flex flex-col gap-1.5">
                      {[
                        { id: 'sm' as const, label: '13px' },
                        { id: 'md' as const, label: '15px' },
                        { id: 'lg' as const, label: '17px' },
                      ].map((fs) => (
                        <button
                          key={fs.id}
                          type="button"
                          onClick={() => onUpdateAppPreferences({ fontSize: fs.id })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left transition-colors cursor-pointer ${
                            appPreferences.fontSize === fs.id
                              ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                              : 'bg-[var(--kora-elevated)] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {fs.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2">
                    <span className="block text-xs font-semibold text-white">{t(lang, 'timeFormatSectionTitle')}</span>
                    <div className="flex flex-col gap-1.5">
                      {[
                        { id: '24h' as const, label: '24h (14:30)' },
                        { id: '12h' as const, label: '12h (02:30 PM)' },
                      ].map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => onUpdateAppPreferences({ timeFormat: tf.id })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left transition-colors cursor-pointer ${
                            appPreferences.timeFormat === tf.id
                              ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                              : 'bg-[var(--kora-elevated)] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {tf.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Accessibility & Floating Dock Controls */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2.5">
                  <div className="text-xs font-semibold text-white">
                    {t(lang, 'accessibilitySectionTitle')}
                  </div>
                  {[
                    {
                      key: 'showFloatingQuickActions' as const,
                      title: t(lang, 'floatingQuickTitle'),
                      desc: t(lang, 'floatingQuickDesc'),
                    },
                    {
                      key: 'highContrast' as const,
                      title: t(lang, 'highContrastTitle'),
                      desc: t(lang, 'highContrastDesc'),
                    },
                    {
                      key: 'reduceMotion' as const,
                      title: t(lang, 'reduceMotionTitle'),
                      desc: t(lang, 'reduceMotionDesc'),
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--kora-elevated)]/60 border border-[var(--kora-hairline)]"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                      </div>
                      <KoraSwitch
                        checked={appPreferences[item.key]}
                        onChange={(next) => onUpdateAppPreferences({ [item.key]: next })}
                        ariaLabel={item.title}
                      />
                    </div>
                  ))}
                </div>

                {/* Chat toggles */}
                <div className="space-y-2.5">
                  {[
                    {
                      key: 'compactMode' as const,
                      title: 'Sıkışık Mesaj Görünümü',
                      desc: 'Mesajlar arasındaki boşluğu azaltarak ekranda daha fazla içerik gösterir.',
                    },
                    {
                      key: 'showAvatars' as const,
                      title: 'Sohbette Avatarları Göster',
                      desc: 'Kapalı olduğunda mesajlar yalnızca kullanıcı adıyla sade şekilde listelenir.',
                    },
                    {
                      key: 'largeMediaPreview' as const,
                      title: 'Büyük Görsel ve GIF Önizlemesi',
                      desc: 'Fotoğrafları ve GIFleri sohbet akışında daha geniş boyutta gösterir.',
                    },
                    {
                      key: 'enterToSend' as const,
                      title: 'Enter ile Gönder',
                      desc: 'Kapalı olduğunda mesaj göndermek için Ctrl+Enter kullanılır.',
                    },
                    {
                      key: 'soundEffects' as const,
                      title: 'Arayüz Ses Efektleri',
                      desc: 'Mesaj ve işlem ses efektlerini aktif tutar.',
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)]"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                      </div>
                      <KoraSwitch
                        checked={appPreferences[item.key]}
                        onChange={(next) => onUpdateAppPreferences({ [item.key]: next })}
                        ariaLabel={item.title}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'language' && (
              <div className="space-y-5">
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-[var(--kora-accent)]" />
                      <span>{t(lang, 'languageSectionTitle')}</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {t(lang, 'languageSectionDesc')}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const active = appPreferences.language === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          data-testid={`settings-lang-${opt.code}`}
                          onClick={() => onUpdateAppPreferences({ language: opt.code })}
                          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            active
                              ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white shadow-[0_10px_24px_-14px_var(--kora-accent-glow)]'
                              : 'border-[var(--kora-hairline)] bg-[var(--kora-elevated)]/60 text-zinc-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg text-[11px] font-bold flex items-center justify-center shrink-0 ${
                                active
                                  ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                                  : 'bg-[var(--kora-canvas)] text-zinc-300 border border-[var(--kora-hairline)]'
                              }`}
                            >
                              {opt.shortLabel}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{opt.nativeName}</div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {opt.englishName}
                              </div>
                            </div>
                          </div>
                          {active && <Check className="w-4 h-4 text-[var(--kora-accent)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {t(lang, 'timeFormatSectionTitle')}
                    </span>
                    <span className="text-xs font-mono-nums text-[var(--kora-accent)]">
                      {new Intl.DateTimeFormat(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: appPreferences.timeFormat === '12h',
                      }).format(new Date())}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      { id: '24h' as const, label: '24h (14:30)' },
                      { id: '12h' as const, label: '12h (02:30 PM)' },
                    ].map((tf) => (
                      <button
                        key={tf.id}
                        type="button"
                        onClick={() => onUpdateAppPreferences({ timeFormat: tf.id })}
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          appPreferences.timeFormat === tf.id
                            ? 'border-[var(--kora-accent)] bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                            : 'border-[var(--kora-hairline)] bg-[var(--kora-elevated)]/60 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {tf.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-3">
                {/* Browser permission status & quick test */}
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[var(--kora-accent)] shrink-0" />
                      <span className="text-xs font-bold text-white">Tarayıcı Bildirim Durumu</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          notifPermission === 'granted'
                            ? 'bg-[var(--kora-secondary-soft)] text-[var(--kora-secondary)]'
                            : notifPermission === 'denied'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {notifPermission === 'granted'
                          ? 'İzin Verildi'
                          : notifPermission === 'denied'
                            ? 'İzin Reddedildi'
                            : notifPermission === 'default'
                              ? 'İzin Bekliyor'
                              : 'Desteklenmiyor'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {notifPermission === 'denied'
                        ? 'Tarayıcının adres çubuğundaki kilit simgesinden bildirim iznini açabilirsin.'
                        : 'Sekme arka plandayken yeni mesaj geldiğinde masaüstü bildirimi ve ses alırsın.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {notifPermission === 'default' && (
                      <button
                        type="button"
                        onClick={() => void handleRequestNotifPermission()}
                        className="px-3 py-1.5 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        İzin İste
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleTestNotification}
                      className="px-3 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-[var(--kora-accent-soft)] border border-[var(--kora-hairline)] hover:border-[var(--kora-accent-ring)] text-xs font-semibold text-zinc-100 cursor-pointer whitespace-nowrap"
                    >
                      Test Bildirimi Gönder
                    </button>
                  </div>
                </div>

                {notifTestStatus && (
                  <p className="text-[11px] text-[var(--kora-accent)] px-1">{notifTestStatus}</p>
                )}

                <div className="space-y-2.5">
                  {[
                    {
                      key: 'desktopNotifications' as const,
                      title: 'Masaüstü Tarayıcı Bildirimleri',
                      desc: 'Sekme arka plandayken veya başka bir sohbetteyken tarayıcı bildirimi gösterir.',
                    },
                    {
                      key: 'messagePreviewNotification' as const,
                      title: 'Bildirimde Mesaj İçeriğini Göster',
                      desc: 'Kapalı olduğunda bildirimlerde yalnızca gönderen adı görünür, mesaj metni gizlenir.',
                    },
                    {
                      key: 'dmNotifications' as const,
                      title: 'Direkt Mesaj ve Grup Bildirimleri',
                      desc: 'Yeni birebir veya grup mesajı geldiğinde bildirim sesi ve uyarısı verir.',
                    },
                    {
                      key: 'soundEffects' as const,
                      title: 'Mesaj Bildirim Sesi',
                      desc: 'Yeni mesaj geldiğinde yumuşak bir bildirim sesi çalar.',
                    },
                    {
                      key: 'voiceJoinSound' as const,
                      title: 'Sesli Arama Giriş / Çıkış Sesi',
                      desc: 'Sesli görüşmeye bağlandığında veya ayrıldığında kısa bir onay sesi çalar.',
                    },
                    {
                      key: 'autoOpenVoiceStage' as const,
                      title: 'Aramaya Girince Ses Ekranını Aç',
                      desc: 'Sesli görüşmeye katıldığında katılımcı sahnesi ve ses kontrolleri otomatik açılır.',
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)]"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                      </div>
                      <KoraSwitch
                        checked={appPreferences[item.key]}
                        onChange={(checked) => {
                          if (item.key === 'desktopNotifications' && checked) {
                            void (async () => {
                              const currentPerm = getBrowserNotificationPermission();
                              if (currentPerm === 'default') {
                                const next = await requestBrowserNotificationPermission();
                                setNotifPermission(next);
                                onUpdateAppPreferences({
                                  desktopNotifications: next === 'granted',
                                });
                                return;
                              }
                              setNotifPermission(currentPerm);
                              onUpdateAppPreferences({
                                desktopNotifications: currentPerm === 'granted',
                              });
                            })();
                            return;
                          }
                          onUpdateAppPreferences({ [item.key]: checked });
                        }}
                        ariaLabel={item.title}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'privacy' && (
              <div className="space-y-2.5">
                {[
                  {
                    key: 'showOnlineStatus' as const,
                    title: 'Çevrimiçi Durumumu Göster',
                    desc: 'Kapalı olduğunda diğer kullanıcılar çevrimiçi olduğunuzu göremez.',
                  },
                  {
                    key: 'showStatusInServers' as const,
                    title: 'Özel Durumumu Sunucularda Paylaş',
                    desc: 'Durum mesajınızın ve ikonunuzun sunucu üyelerine görünür olmasını kontrol eder.',
                  },
                  {
                    key: 'sendTypingIndicator' as const,
                    title: 'Yazıyor Göstergesini Paylaş',
                    desc: 'Mesaj yazarken karşı tarafın "... yazıyor" bilgisini görmesini sağlar.',
                  },
                  {
                    key: 'allowDmFromNonFriends' as const,
                    title: 'Arkadaş Olmayanlardan DM İsteği Kabul Et',
                    desc: 'Aynı sunucudaki arkadaş listenizde olmayan kişilerden direkt mesaj alın.',
                  },
                ].map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)]"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{item.title}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                    </div>
                    <KoraSwitch
                      checked={appPreferences[item.key]}
                      onChange={(checked) => onUpdateAppPreferences({ [item.key]: checked })}
                      ariaLabel={item.title}
                      tone="secondary"
                    />
                  </div>
                ))}
              </div>
            )}

            {tab === 'access' && isAdmin && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/30 flex items-start gap-3">
                  <Lock className="w-5 h-5 text-[var(--kora-secondary)] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-white">
                      Özel Arkadaş Modu Aktif (Dışarıya Kapalı)
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      Bu siteye yalnızca yönetici hesabınız (<strong>{user.email}</strong>), aşağıya eklediğiniz arkadaş e-postaları ve tek kullanımlık davet koduna sahip kişiler girebilir.
                    </p>
                  </div>
                </div>

                {accessMsg && (
                  <div
                    role="status"
                    className={`px-3.5 py-2.5 rounded-xl border text-xs ${
                      accessMsg.type === 'ok'
                        ? 'bg-[var(--kora-secondary-soft)] border-[var(--kora-secondary)]/30 text-white'
                        : 'bg-rose-500/12 border-rose-500/30 text-rose-200'
                    }`}
                  >
                    {accessMsg.text}
                  </div>
                )}

                {/* Add friend by email */}
                <form
                  onSubmit={handleAddFriendEmail}
                  className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[var(--kora-accent)]" />
                    <h4 className="text-xs font-semibold text-white">
                      Arkadaş E-postası Ekle (Doğrudan Giriş İzni)
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <input
                      type="email"
                      value={friendEmailInput}
                      onChange={(e) => setFriendEmailInput(e.target.value)}
                      placeholder="arkadas@gmail.com"
                      required
                      className="sm:col-span-6 px-3 py-2 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                    />
                    <input
                      type="text"
                      value={friendNoteInput}
                      onChange={(e) => setFriendNoteInput(e.target.value)}
                      placeholder="İsim / Not (isteğe bağlı)"
                      maxLength={80}
                      className="sm:col-span-4 px-3 py-2 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={accessBusy}
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-60 text-[var(--kora-accent-fg)] text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ekle</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-400">
                      İzin Verilen Arkadaşlar ({allowedFriends.length})
                    </div>
                    {allowedFriends.length === 0 ? (
                      <p className="text-[11px] text-zinc-500 py-1">
                        Henüz eklenmiş arkadaş yok. Yukarıdan e-posta ekleyin veya aşağıdan davet kodu üretin.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {allowedFriends.map((entry) => (
                          <div
                            key={entry.email}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-white truncate">
                                {entry.email}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {entry.note ? `${entry.note} · ` : ''}
                                {entry.addedBy === 'invite_code' ? 'Davet koduyla katıldı' : 'Yönetici ekledi'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleRemoveFriendEmail(entry.email)}
                              disabled={accessBusy}
                              title="Erişimi kaldır"
                              aria-label={`${entry.email} erişimini kaldır`}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </form>

                {/* Generate single-use invite codes */}
                <form
                  onSubmit={handleCreateInviteCode}
                  className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[var(--kora-secondary)]" />
                    <h4 className="text-xs font-semibold text-white">
                      Tek Kullanımlık Özel Davet Kodu Oluştur
                    </h4>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={inviteLabelInput}
                      onChange={(e) => setInviteLabelInput(e.target.value)}
                      placeholder="Kimin için? Örn: Mehmet"
                      maxLength={60}
                      className="flex-1 px-3 py-2 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-secondary)]"
                    />
                    <button
                      type="submit"
                      disabled={accessBusy}
                      className="px-4 py-2 rounded-xl bg-[var(--kora-secondary)] hover:opacity-90 disabled:opacity-60 text-[var(--kora-secondary-fg)] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Davet Kodu Üret</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-400">
                      Davet Kodları ({accessInvites.length})
                    </div>
                    {accessInvites.length === 0 ? (
                      <p className="text-[11px] text-zinc-500 py-1">
                        Henüz davet kodu oluşturulmadı.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {accessInvites.map((inv) => (
                          <div
                            key={inv.code}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <code className="text-xs font-mono-nums font-bold text-[var(--kora-accent)]">
                                  {inv.code}
                                </code>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    inv.status === 'active'
                                      ? 'bg-[var(--kora-secondary-soft)] text-[var(--kora-secondary)]'
                                      : inv.status === 'used'
                                        ? 'bg-zinc-700/60 text-zinc-300'
                                        : 'bg-rose-500/15 text-rose-300'
                                  }`}
                                >
                                  {inv.status === 'active'
                                    ? 'Aktif'
                                    : inv.status === 'used'
                                      ? 'Kullanıldı'
                                      : 'İptal'}
                                </span>
                              </div>
                              {inv.label && (
                                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {inv.label}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {inv.status === 'active' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyInviteCode(inv.code)}
                                    className="px-2 py-1 rounded-lg bg-[var(--kora-elevated)] hover:bg-white/[0.1] text-[11px] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedInviteCode === inv.code ? (
                                      <Check className="w-3 h-3 text-[var(--kora-secondary)]" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    <span>{copiedInviteCode === inv.code ? 'Kopyalandı' : 'Kopyala'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void revokeAccessInviteCode(inv.code)}
                                    disabled={accessBusy}
                                    className="px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-[11px] text-rose-300 cursor-pointer"
                                  >
                                    İptal
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => void deleteAccessInviteCode(inv.code)}
                                disabled={accessBusy}
                                title="Kodu sil"
                                aria-label={`${inv.code} kodunu sil`}
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </form>
              </div>
            )}

            {tab === 'account' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-zinc-400">{t(lang, 'authUsernameLabel')}</div>
                      <div className="text-sm font-semibold text-white">@{user.username}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] text-[11px] text-zinc-300">
                      {t(lang, 'profileMemberSince')}: {formatMemberSinceDate(user.createdAt, locale)}
                    </span>
                  </div>

                  {user.email ? (
                    <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-zinc-400">{t(lang, 'authEmailLabel')}</div>
                        <div className="text-xs text-zinc-200 truncate">{user.email}</div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium shrink-0 text-[var(--kora-secondary)]">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{user.emailVerified ? 'Doğrulandı' : 'Aktif Hesap'}</span>
                      </span>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-white/[0.07] text-xs text-zinc-400">
                      Hesabınız Firebase kimlik doğrulaması ile korunmaktadır.
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-rose-500/8 border border-rose-500/25 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-rose-200">{t(lang, 'logoutHeading')}</div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      {t(lang, 'logoutDesc')}
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      onClose();
                      void onLogout();
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t(lang, 'logoutBtn')}</span>
                  </motion.button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Discord-Style Sticky Floating Unsaved Changes Bar */}
        <AnimatePresence>
          {tab === 'profile' && isProfileDirty && (
            <motion.div
              data-testid="settings-unsaved-changes-bar"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.16 }}
              className="absolute bottom-4 left-4 right-4 sm:left-10 sm:right-10 z-20 max-w-4xl mx-auto px-4 py-3 rounded-2xl kora-floating-dock backdrop-blur-2xl flex flex-wrap items-center justify-between gap-3"
            >
              <span className="text-xs font-semibold text-white">
                {t(lang, 'unsavedChangesMsg')}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={resetProfileDraft}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(lang, 'resetChangesBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={saving || uploadingAvatar || uploadingBanner}
                  onClick={() => void submitProfileSave()}
                  className="px-4 py-1.5 rounded-xl bg-[var(--kora-secondary)] hover:opacity-90 disabled:opacity-50 text-[var(--kora-secondary-fg)] text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {saving ? t(lang, 'savingBtn') : t(lang, 'saveChangesBtn')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
