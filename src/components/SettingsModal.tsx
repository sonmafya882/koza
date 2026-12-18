import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  Globe,
  KeyRound,
  Keyboard,
  Lock,
  LogOut,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  User as UserIcon,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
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
  isAdminEmail,
  KORA_COLOR_PALETTES,
  STUDIO_ACCENT_COLORS,
  STUDIO_BANNER_COLORS,
} from '../utils/chatLogic';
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
import { downloadWindowsInstaller } from '../utils/installer';
import { uploadProfileImageDataUrl } from '../utils/uploader';
import { Avatar } from './Avatar';

export type SettingsTabId =
  | 'profile'
  | 'voice'
  | 'appearance'
  | 'language'
  | 'notifications'
  | 'privacy'
  | 'shortcuts'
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

const PRESENCE_OPTIONS: Array<{ value: PresenceStatus; label: string; dot: string }> = [
  { value: 'online', label: 'Çevrimiçi', dot: 'bg-[#2EC486]' },
  { value: 'busy', label: 'Meşgul', dot: 'bg-amber-400' },
  { value: 'dnd', label: 'Rahatsız Etmeyin', dot: 'bg-rose-500' },
  { value: 'invisible', label: 'Görünmez', dot: 'bg-zinc-500' },
];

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
  const [tab, setTab] = useState<SettingsTabId>(initialTab);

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
  const [micTestError, setMicTestError] = useState<string | null>(null);
  const testCtxRef = useRef<AudioContext | null>(null);
  const testStreamRef = useRef<MediaStream | null>(null);
  const testTimerRef = useRef<number | null>(null);
  const monitorGainRef = useRef<GainNode | null>(null);

  const [downloadingExe, setDownloadingExe] = useState(false);
  const [downloadExeErr, setDownloadExeErr] = useState<string | null>(null);
  const [copiedServerUrl, setCopiedServerUrl] = useState(false);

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

  const handleDownloadInstaller = async () => {
    if (downloadingExe) return;
    setDownloadingExe(true);
    setDownloadExeErr(null);
    try {
      await downloadWindowsInstaller();
    } catch (err) {
      setDownloadExeErr(err instanceof Error ? err.message : 'Kurulum dosyası indirilemedi.');
    } finally {
      setDownloadingExe(false);
    }
  };

  const handleCopyCurrentOrigin = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedServerUrl(true);
      window.setTimeout(() => setCopiedServerUrl(false), 2000);
    } catch {
      // ignore clipboard restriction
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
      setMicTestError(null);
    }
    wasOpenRef.current = open;
  }, [open, initialTab, user]);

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
      for (const t of testStreamRef.current.getTracks()) t.stop();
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
      for (const t of stream.getTracks()) t.stop();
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
      return;
    }
    setMicTestError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicTestError('Tarayıcı mikrofon testini desteklemiyor.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId:
            voiceSettings.inputDeviceId !== 'default'
              ? { exact: voiceSettings.inputDeviceId }
              : undefined,
          echoCancellation: selfMonitor ? false : voiceSettings.echoCancellation,
          noiseSuppression: voiceSettings.noiseSuppression,
          autoGainControl: voiceSettings.autoGainControl,
        },
      });
      testStreamRef.current = stream;
      setMicPermission('granted');
      void refreshDevices();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      testCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = voiceSettings.voiceClarity ? 85 : 20;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -24;
      compressor.ratio.value = 4;
      const gain = ctx.createGain();
      gain.gain.value = voiceSettings.inputVolume / 100;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      const monitorGain = ctx.createGain();
      monitorGain.gain.value = computeSelfMonitorGain(
        voiceSettings.selfMonitorVolume,
        selfMonitor,
      );
      monitorGainRef.current = monitorGain;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 12;

      source.connect(highpass);
      highpass.connect(compressor);
      compressor.connect(gain);
      gain.connect(analyser);
      gain.connect(monitorGain);
      monitorGain.connect(limiter);
      limiter.connect(ctx.destination);

      const data = new Uint8Array(analyser.fftSize);
      setTestingMic(true);
      testTimerRef.current = window.setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        setMicLevel(Math.min(100, Math.round(rms * 350)));
      }, 60);
    } catch {
      setMicTestError('Mikrofona erişilemedi. İzinleri kontrol edin.');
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

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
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

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'settingsTitle')}
      data-testid="settings-fullscreen-modal"
      initial={{ opacity: 0, scale: 0.99 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 bg-[var(--kora-canvas)] flex flex-col md:flex-row overflow-hidden"
    >
      {/* Settings Left Navigation */}
      <div className="w-full md:w-64 shrink-0 bg-[var(--kora-rail)] border-b md:border-b-0 md:border-r border-[var(--kora-hairline)] p-3 md:p-5 flex md:flex-col gap-1.5 overflow-x-auto no-scrollbar">
        <div className="hidden md:block px-2.5 pb-3 mb-2 border-b border-[var(--kora-hairline)]">
          <h2 className="font-display text-base font-bold text-white">{t(lang, 'settingsTitle')}</h2>
          <p className="text-xs text-zinc-400 truncate mt-0.5">@{user.username}</p>
        </div>

        {[
          {
            id: 'profile' as const,
            label: t(lang, 'tabProfile'),
            icon: UserIcon,
            activeClass: 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]',
          },
          {
            id: 'voice' as const,
            label: t(lang, 'tabVoice'),
            icon: Mic,
            activeClass: 'bg-[var(--kora-secondary-soft)] text-white ring-1 ring-[var(--kora-secondary)]/40',
          },
          {
            id: 'appearance' as const,
            label: t(lang, 'tabAppearance'),
            icon: Sliders,
            activeClass: 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]',
          },
          {
            id: 'language' as const,
            label: t(lang, 'tabLanguage'),
            icon: Globe,
            activeClass: 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]',
          },
          {
            id: 'notifications' as const,
            label: t(lang, 'tabNotifications'),
            icon: Bell,
            activeClass: 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]',
          },
          {
            id: 'privacy' as const,
            label: t(lang, 'tabPrivacy'),
            icon: Shield,
            activeClass: 'bg-[var(--kora-secondary-soft)] text-white ring-1 ring-[var(--kora-secondary)]/40',
          },
          {
            id: 'shortcuts' as const,
            label: t(lang, 'tabShortcuts'),
            icon: Keyboard,
            activeClass: 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]',
          },
          ...(isAdmin
            ? [
                {
                  id: 'access' as const,
                  label: t(lang, 'tabAccess'),
                  icon: Lock,
                  activeClass: 'bg-[var(--kora-secondary-soft)] text-white ring-1 ring-[var(--kora-secondary)]/40',
                },
              ]
            : []),
          {
            id: 'account' as const,
            label: t(lang, 'tabAccount'),
            icon: ShieldCheck,
            activeClass: 'bg-rose-500/15 text-rose-200 ring-1 ring-rose-500/35',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              type="button"
              data-testid={`settings-tab-${item.id}`}
              whileTap={{ scale: 0.97 }}
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                tab === item.id
                  ? item.activeClass
                  : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </motion.button>
          );
        })}
      </div>

      {/* Settings Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--kora-surface)]">
        <div className="px-5 sm:px-8 py-4 border-b border-[var(--kora-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--kora-header)]">
          <h3 className="font-display text-base sm:text-lg font-bold text-white">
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
                        : tab === 'shortcuts'
                          ? t(lang, 'headerShortcuts')
                          : tab === 'access'
                            ? t(lang, 'headerAccess')
                            : t(lang, 'headerAccount')}
          </h3>
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onClose}
            aria-label={t(lang, 'closeBtn')}
            className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{t(lang, 'closeBtn')}</span>
          </motion.button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-10">
          <div className="max-w-4xl mx-auto space-y-5">
            {tab === 'profile' && (
              <form onSubmit={handleSaveProfile} className="space-y-5">
                {/* Live Rich Profile Card Preview */}
                <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#0E1014]">
                  <div
                    className="h-28 relative border-b border-white/[0.07]"
                    style={{
                      backgroundColor: bannerColor,
                      backgroundImage: resolvedBannerSrc ? `url(${resolvedBannerSrc})` : undefined,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }}
                  >
                    <label className="absolute right-2.5 bottom-2.5 px-2.5 py-1 rounded-lg bg-black/75 hover:bg-black/90 text-[11px] font-medium text-white cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                      <Upload className="w-3 h-3 text-[#E8A33D]" />
                      <span>{uploadingBanner ? 'Yükleniyor...' : 'Özel Banner Yükle'}</span>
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
                        className="absolute left-2.5 bottom-2.5 px-2.5 py-1 rounded-lg bg-black/75 hover:bg-black/90 text-[11px] text-zinc-200 hover:text-white cursor-pointer"
                      >
                        Görseli Kaldır
                      </button>
                    )}
                  </div>

                  <div className="px-4 pb-4 pt-2 relative">
                    <div className="flex flex-wrap items-end justify-between gap-3 -mt-10 mb-3">
                      <div
                        className="rounded-2xl p-1 bg-[#0E1014]"
                        style={{ boxShadow: `0 0 0 2px ${accentColor}` }}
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
                      <div className="flex items-center gap-2">
                        {avatarUrl && (
                          <button
                            type="button"
                            onClick={() => setAvatarUrl(null)}
                            className="px-3 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/25 text-xs font-medium text-rose-200 transition-colors cursor-pointer"
                          >
                            Avatarı Kaldır
                          </button>
                        )}
                        <label className="px-3 py-1.5 rounded-xl bg-[#1D2028] hover:bg-[#272B36] text-xs font-medium text-white cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                          <Upload className="w-3.5 h-3.5 text-[#E8A33D]" />
                          <span>{uploadingAvatar ? 'Yükleniyor...' : 'Avatar Değiştir'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleAvatarFile}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-base font-bold text-white">
                          {displayName || user.displayName}
                        </span>
                        <span className="text-xs text-zinc-400">@{user.username}</span>
                        {profileTitle.trim() && (
                          <span
                            className="px-2 py-0.5 rounded-md text-[11px] font-medium border"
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
                      {(statusEmoji.trim() || customStatus.trim()) && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#161922] border border-white/[0.08] text-xs">
                          {statusEmoji.trim() && <span>{statusEmoji.trim()}</span>}
                          {customStatus.trim() && (
                            <span style={{ color: accentColor }}>{customStatus.trim()}</span>
                          )}
                        </div>
                      )}
                      {bio.trim() && (
                        <p className="text-xs text-zinc-300 leading-relaxed pt-0.5">{bio.trim()}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Solid Banner Color & Accent Color */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-2xl bg-[#0E1014] border border-white/10 space-y-2.5">
                    <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-[#E8A33D]" />
                      <span>Düz Kapak Rengi (Tek Renk)</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {STUDIO_BANNER_COLORS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setBannerColor(preset.color);
                            setBannerUrl(null);
                          }}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                            bannerColor === preset.color && !bannerUrl
                              ? 'border-[#E8A33D] bg-[#E8A33D]/12 text-white'
                              : 'border-white/10 bg-[#151820] text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-md border border-white/20"
                            style={{ backgroundColor: preset.color }}
                          />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                      <label className="px-2.5 py-1.5 rounded-xl border border-white/10 bg-[#151820] text-xs text-zinc-300 flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="color"
                          value={bannerColor}
                          onChange={(e) => {
                            setBannerColor(e.target.value);
                            setBannerUrl(null);
                          }}
                          aria-label="Özel düz kapak rengi"
                          className="w-4 h-4 bg-transparent border-0 cursor-pointer"
                        />
                        <span>Özel</span>
                      </label>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#0E1014] border border-white/10 space-y-2.5">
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
                      Avatar çerçevesi, durum vurgusu ve unvan etiketinde kullanılır.
                    </p>
                  </div>
                </div>

                {/* Presence Status */}
                <div>
                  <span className="block text-xs font-medium text-zinc-300 mb-2">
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
                            : 'border-[var(--kora-hairline)] bg-[var(--kora-canvas)] text-zinc-400 hover:text-zinc-200'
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
                      Görünen Ad (İstediğiniz İsim)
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
                    Hakkında
                  </label>
                  <textarea
                    id="set-prof-bio"
                    rows={2}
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
                    className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-50 text-sm font-bold text-[var(--kora-accent-fg)] cursor-pointer"
                  >
                    {saving ? t(lang, 'savingBtn') : t(lang, 'saveProfileBtn')}
                  </button>
                </div>
              </form>
            )}

            {tab === 'voice' && (
              <div className="space-y-5">
                {/* Explicit Microphone Permission & Device Detection */}
                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <span>Mikrofon ve Hoparlör İzni</span>
                      <span className="text-zinc-500" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          micPermission === 'granted'
                            ? 'text-[#2EC486]'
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
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handlePlaySpeakerTest()}
                      disabled={testingSpeaker}
                      className="px-3 py-1.5 rounded-xl bg-[#1A1D24] hover:bg-[#242834] border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-[#E8A33D]" />
                      <span>{testingSpeaker ? 'Çalınıyor...' : 'Hoparlörü Test Et'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGrantAndScanDevices()}
                      disabled={scanningDevices}
                      className="px-3 py-1.5 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-50 text-[#08120E] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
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
                      className="w-full px-3 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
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
                      className="w-full px-3 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-xs text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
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
                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3">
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
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                          voiceSettings.inputMode === 'vad'
                            ? 'bg-[#2EC486] text-[#08120E]'
                            : 'bg-[#171A21] text-zinc-400 hover:text-white'
                        }`}
                      >
                        Ses Algılama
                      </button>
                      <button
                        type="button"
                        onClick={() => void onUpdateVoiceSettings({ inputMode: 'ptt' })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                          voiceSettings.inputMode === 'ptt'
                            ? 'bg-[#E8A33D] text-[#0C0D10]'
                            : 'bg-[#171A21] text-zinc-400 hover:text-white'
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
                        className="px-3 py-1.5 rounded-xl bg-[#0C0D10] border border-white/10 text-xs text-white"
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
                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">Canlı Mikrofon Testi</div>
                      <div className="text-[11px] text-zinc-400">
                        Ses seviyenizi ve mikrofonunuzun çalıştığını anlık doğrulayın.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selfMonitor}
                          onChange={(e) => setSelfMonitor(e.target.checked)}
                          className="accent-[#2EC486]"
                        />
                        <span>Sesimi Duy</span>
                      </label>
                      <button
                        type="button"
                        onClick={startMicTest}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                          testingMic
                            ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                            : 'bg-[#2EC486] text-[#08120E] hover:bg-[#38D493]'
                        }`}
                      >
                        {testingMic ? 'Testi Durdur' : 'Mikrofonu Test Et'}
                      </button>
                    </div>
                  </div>

                  <div className="w-full h-3 rounded-full bg-[#1C1F27] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#2EC486] to-[#E8A33D] transition-all duration-75"
                      style={{ width: `${micLevel}%` }}
                    />
                  </div>
                  {micTestError && <p className="text-xs text-rose-400">{micTestError}</p>}
                </div>

                {/* Volume Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200 flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-[#2EC486]" />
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
                      className="w-full accent-[#2EC486]"
                    />
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200 flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-[#E8A33D]" />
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
                      className="w-full accent-[#E8A33D]"
                    />
                  </div>
                </div>

                {/* Own-Voice Sidetone & Clarity Studio Controls */}
                <div className="p-4 rounded-2xl bg-[#0E1014] border border-[#2EC486]/25 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Sesimi Duy (Canlı Ses Monitörü)
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Ses odasında konuşurken kendi sesinizi kulaklığınızdan gecikmesiz duyun.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={voiceSettings.selfMonitor}
                      aria-label="Sesimi Duy canlı monitörünü aç veya kapat"
                      onClick={() =>
                        void onUpdateVoiceSettings({ selfMonitor: !voiceSettings.selfMonitor })
                      }
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                        voiceSettings.selfMonitor ? 'bg-[#2EC486]' : 'bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                          voiceSettings.selfMonitor ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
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
                      className="w-full accent-[#2EC486]"
                    />
                  </div>

                  <label className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06] cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Net Ses Filtresi (85Hz + Ses Dengeleyici)
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Dip uğultusunu keser, konuşma frekanslarını öne çıkarır ve yüksek kaliteli 64kbps ses iletir.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={voiceSettings.voiceClarity}
                      onChange={(e) =>
                        void onUpdateVoiceSettings({ voiceClarity: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#2EC486]"
                    />
                  </label>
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
                      title: 'Otomatik Ses Dengeleme',
                      desc: 'Konuşma ses düzeyini otomatik dengeler.',
                    },
                  ].map((item) => {
                    const checked = voiceSettings[item.key];
                    return (
                      <label
                        key={item.key}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0E1014] border border-white/[0.08] cursor-pointer hover:border-white/15"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">{item.title}</div>
                          <div className="text-[11px] text-zinc-400">{item.desc}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            void onUpdateVoiceSettings({ [item.key]: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#2EC486]"
                        />
                      </label>
                    );
                  })}
                </div>

                <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/10 space-y-2">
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
                    className="w-full accent-[#2EC486]"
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
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--kora-elevated)]/60 border border-[var(--kora-hairline)] cursor-pointer hover:border-white/25"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={appPreferences[item.key]}
                        onChange={(e) => onUpdateAppPreferences({ [item.key]: e.target.checked })}
                        className="w-4 h-4 accent-[var(--kora-accent)]"
                      />
                    </label>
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
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] cursor-pointer hover:border-white/25"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={appPreferences[item.key]}
                        onChange={(e) => onUpdateAppPreferences({ [item.key]: e.target.checked })}
                        className="w-4 h-4 accent-[var(--kora-accent)]"
                      />
                    </label>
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
                      {new Intl.DateTimeFormat(getLanguageOption(lang).locale, {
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
              <div className="space-y-2.5">
                {[
                  {
                    key: 'desktopNotifications' as const,
                    title: 'Masaüstü Tarayıcı Bildirimleri',
                    desc: 'Sekme arka plandayken yeni mesaj ve aramalarda tarayıcı bildirimi gösterir.',
                  },
                  {
                    key: 'messagePreviewNotification' as const,
                    title: 'Bildirimde Mesaj İçeriğini Göster',
                    desc: 'Kapalı olduğunda bildirimlerde yalnızca gönderen adı görünür, mesaj metni gizlenir.',
                  },
                  {
                    key: 'dmNotifications' as const,
                    title: 'Direkt Mesaj Bildirimleri',
                    desc: 'Yeni direkt mesaj geldiğinde bildirim sesi ve görsel vurgu sağlar.',
                  },
                  {
                    key: 'mentionSound' as const,
                    title: 'Bahsetme (@) Ses Uyarısı',
                    desc: 'Adınızdan bahsedildiğinde özel ses tonu çalar.',
                  },
                  {
                    key: 'voiceJoinSound' as const,
                    title: 'Ses Odası Giriş / Çıkış Sesi',
                    desc: 'Ses odasına bağlandığınızda veya ayrıldığınızda kısa bir onay sesi çalar.',
                  },
                  {
                    key: 'autoOpenVoiceStage' as const,
                    title: 'Ses Kanalına Girince Ses Odası Ekranını Aç',
                    desc: 'Bir ses kanalına katıldığınızda katılımcı sahnesi ve kontroller otomatik açılır.',
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] cursor-pointer hover:border-white/15"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{item.title}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={appPreferences[item.key]}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        if (
                          item.key === 'desktopNotifications' &&
                          checked &&
                          typeof Notification !== 'undefined' &&
                          Notification.permission === 'default'
                        ) {
                          void Notification.requestPermission().catch(() => {});
                        }
                        onUpdateAppPreferences({ [item.key]: checked });
                      }}
                      className="w-4 h-4 accent-[#E8A33D]"
                    />
                  </label>
                ))}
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
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] cursor-pointer hover:border-white/15"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{item.title}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={appPreferences[item.key]}
                      onChange={(e) => onUpdateAppPreferences({ [item.key]: e.target.checked })}
                      className="w-4 h-4 accent-[#2EC486]"
                    />
                  </label>
                ))}
              </div>
            )}

            {tab === 'shortcuts' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-2.5">
                  <h4 className="text-xs font-semibold text-white">Klavye Kısayolları</h4>
                  {[
                    { keys: 'Ctrl / Cmd + B', desc: 'Sol sunucu ve kanal panelini aç / kapat' },
                    { keys: 'Enter', desc: 'Mesaj gönder (Enter ile Gönder açıkken)' },
                    { keys: 'Shift + Enter', desc: 'Mesaj içinde yeni satıra geç' },
                    { keys: 'Bas-Konuş Tuşu', desc: 'Basılı tutulduğunda mikrofon sesini iletir' },
                    { keys: 'Esc', desc: 'Açık pencereyi veya yanıt modunu kapat' },
                  ].map((s) => (
                    <div
                      key={s.keys}
                      className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.05] last:border-b-0 text-xs"
                    >
                      <span className="text-zinc-300">{s.desc}</span>
                      <kbd className="px-2 py-1 rounded-lg bg-[#1A1D24] border border-white/10 font-mono-nums text-[11px] text-[#F5C56B] shrink-0">
                        {s.keys}
                      </kbd>
                    </div>
                  ))}
                </div>

                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white">Windows Kurulum Sihirbazı (.exe)</div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        C:\ veya D:\ kurulum dizini seçimi, Masaüstü kısayolu ve Windows Başlat Menüsü kısayolu seçenekli kurulum dosyası.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadInstaller()}
                      disabled={downloadingExe}
                      className="px-3.5 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#f2b354] disabled:opacity-60 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{downloadingExe ? 'İndiriliyor...' : 'Kurulum .exe İndir (244 KB)'}</span>
                    </button>
                  </div>

                  {downloadExeErr && (
                    <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-200">
                      {downloadExeErr}
                    </div>
                  )}

                  {typeof window !== 'undefined' && (
                    <div className="pt-2.5 border-t border-white/[0.07] space-y-1.5">
                      <div className="text-[11px] font-medium text-zinc-300">
                        Kurulum Sihirbazına Girilecek Sunucu Adresi
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded-lg bg-[#090A0D] border border-white/10 text-[11px] text-zinc-300">
                          {window.location.origin}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyCurrentOrigin()}
                          className="px-2.5 py-1.5 rounded-lg bg-[#1A1D24] hover:bg-[#232732] border border-white/10 text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          {copiedServerUrl ? <Check className="w-3 h-3 text-[#2EC486]" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedServerUrl ? 'Kopyalandı' : 'Kopyala'}</span>
                        </button>
                      </div>
                      {(window.location.hostname.startsWith('ais-dev-') ||
                        window.location.hostname.startsWith('ais-pre-')) && (
                        <p className="text-[11px] text-amber-300/90 leading-relaxed">
                          Not: Bu adres geliştirici önizleme bağlantısıdır. Arkadaşınızın kendi bilgisayarından girebilmesi için uygulamayı <strong>Publish (Yayınla)</strong> yapıp çıkan genel adresi sihirbaza girin.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-1.5">
                  <div className="text-xs font-semibold text-white">Kora Stüdyo Sürümü</div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Sınırsız boyutlu dosya/video aktarımı, canlı ses odaları, anketler, forumlar ve GIF kütüphanesiyle topluluk çalışma alanı.
                  </p>
                </div>
              </div>
            )}

            {tab === 'access' && isAdmin && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#2EC486]/10 border border-[#2EC486]/30 flex items-start gap-3">
                  <Lock className="w-5 h-5 text-[#2EC486] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-white">
                      Özel Arkadaş Modu Aktif (Dışarıya Kapalı)
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      Bu siteye yalnızca yönetici hesabınız (<strong>{user.email}</strong>), aşağıya eklediğiniz arkadaş e-postaları ve tek kullanımlık davet koduna sahip kişiler girebilir. İzin vermediğiniz hiç kimse mesajları göremez veya hesap açıp içeri giremez.
                    </p>
                  </div>
                </div>

                {accessMsg && (
                  <div
                    role="status"
                    className={`px-3.5 py-2.5 rounded-xl border text-xs ${
                      accessMsg.type === 'ok'
                        ? 'bg-[#2EC486]/12 border-[#2EC486]/30 text-emerald-200'
                        : 'bg-rose-500/12 border-rose-500/30 text-rose-200'
                    }`}
                  >
                    {accessMsg.text}
                  </div>
                )}

                {/* Add friend by email */}
                <form
                  onSubmit={handleAddFriendEmail}
                  className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[#E8A33D]" />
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
                      className="sm:col-span-6 px-3 py-2 rounded-xl bg-[#15171C] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                    />
                    <input
                      type="text"
                      value={friendNoteInput}
                      onChange={(e) => setFriendNoteInput(e.target.value)}
                      placeholder="İsim / Not (isteğe bağlı)"
                      maxLength={80}
                      className="sm:col-span-4 px-3 py-2 rounded-xl bg-[#15171C] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                    />
                    <button
                      type="submit"
                      disabled={accessBusy}
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-60 text-[#0C0D10] text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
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
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#15171C] border border-white/[0.07]"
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
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors shrink-0"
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
                  className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#2EC486]" />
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
                      className="flex-1 px-3 py-2 rounded-xl bg-[#15171C] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
                    />
                    <button
                      type="submit"
                      disabled={accessBusy}
                      className="px-4 py-2 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-60 text-[#08120E] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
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
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#15171C] border border-white/[0.07]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <code className="text-xs font-mono font-bold text-[#F5C56B]">
                                  {inv.code}
                                </code>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    inv.status === 'active'
                                      ? 'bg-[#2EC486]/15 text-[#7CE5B5]'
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
                                    className="px-2 py-1 rounded-lg bg-[#20232B] hover:bg-[#292D37] text-[11px] text-zinc-200 inline-flex items-center gap-1"
                                  >
                                    {copiedInviteCode === inv.code ? (
                                      <Check className="w-3 h-3 text-[#2EC486]" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    <span>{copiedInviteCode === inv.code ? 'Kopyalandı' : 'Kopyala'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void revokeAccessInviteCode(inv.code)}
                                    disabled={accessBusy}
                                    className="px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-[11px] text-rose-300"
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
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-300 hover:bg-rose-500/15"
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
                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-zinc-400">Kullanıcı Adı</div>
                      <div className="text-sm font-semibold text-white">@{user.username}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#1A1C23] border border-white/10 text-[11px] text-zinc-300">
                      Kora Hesabı
                    </span>
                  </div>

                  {user.email ? (
                    <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-zinc-400">E-posta Adresi</div>
                        <div className="text-xs text-zinc-200 truncate">{user.email}</div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium shrink-0 text-[#2EC486]">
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
      </div>
    </motion.div>
  );
}
