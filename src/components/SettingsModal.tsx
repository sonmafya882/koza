import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  KeyRound,
  Keyboard,
  Lock,
  LogOut,
  Mic,
  Music2,
  Palette,
  Plus,
  RefreshCw,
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
import type {
  AccessInviteEntry,
  AllowedFriendEntry,
  AppPreferences,
  PresenceStatus,
  UserProfile,
  VoiceSettings,
} from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { isAdminEmail } from '../utils/chatLogic';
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

import type { UseSpotifyPlayerResult } from '../hooks/useSpotifyPlayer';
import {
  SPOTIFY_FEATURE_UNAVAILABLE,
  SPOTIFY_UNAVAILABLE_LABEL,
} from '../utils/spotifyHelpers';

export type SettingsTabId =
  | 'profile'
  | 'voice'
  | 'spotify'
  | 'appearance'
  | 'notifications'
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
  spotify?: UseSpotifyPlayerResult;
  onOpenSpotifyDrawer?: () => void;
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onUpdateVoiceSettings: (partial: Partial<VoiceSettings>) => Promise<void> | void;
  onUpdateAppPreferences: (partial: Partial<AppPreferences>) => void;
  onLockSession?: () => void;
  onLogout: () => Promise<void> | void;
}

const PRESET_AVATARS = [
  '/src/assets/images/avatar_studio_minimal_1796558131593.jpg',
  '/src/assets/images/avatar_creative_portrait_1796558132459.jpg',
  '/src/assets/images/avatar_neon_abstract_1796558130754.jpg',
  '/src/assets/images/server_community_emblem_1796558130787.jpg',
];

const BANNER_IMAGE_PRESETS = [
  {
    id: 'waves',
    label: 'Obsidyen Dalgalar',
    url: '/src/assets/images/banner_obsidian_waves_1796738717587.jpg',
  },
  {
    id: 'canopy',
    label: 'Zümrüt Orman',
    url: '/src/assets/images/banner_emerald_canopy_1796738718512.jpg',
  },
  {
    id: 'amber',
    label: 'Kehribar Ufuk',
    url: '/src/assets/images/banner_amber_horizon_1796738718659.jpg',
  },
  {
    id: 'cosmic',
    label: 'Kozmik Stüdyo',
    url: '/src/assets/images/banner_cosmic_slate_1796738718401.jpg',
  },
];

const BANNER_PRESETS = [
  { id: 'obsidian', label: 'Obsidyen', color: '#1F2430' },
  { id: 'amber', label: 'Kehribar', color: '#3B2814' },
  { id: 'emerald', label: 'Zümrüt', color: '#133128' },
  { id: 'cobalt', label: 'Kobalt', color: '#182742' },
  { id: 'crimson', label: 'Yakut', color: '#3A1925' },
  { id: 'violet', label: 'Eflatun', color: '#281D3B' },
];

const ACCENT_COLORS = ['#E8A33D', '#2EC486', '#38BDF8', '#F43F5E', '#A78BFA', '#FB923C'];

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
  spotify,
  onOpenSpotifyDrawer,
  onClose,
  onUserUpdated,
  onUpdateVoiceSettings,
  onUpdateAppPreferences,
  onLockSession,
  onLogout,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTabId>(initialTab);

  // Profile form state
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [bannerColor, setBannerColor] = useState(user.bannerColor || '#1F2430');
  const [bannerUrl, setBannerUrl] = useState<string | null>(user.bannerUrl ?? null);
  const [customStatus, setCustomStatus] = useState(user.customStatus || '');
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
      setBannerColor(user.bannerColor || '#1F2430');
      setBannerUrl(user.bannerUrl ?? null);
      setCustomStatus(user.customStatus || '');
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
      monitorGainRef.current.gain.value = selfMonitor ? 0.7 : 0;
    }
  }, [selfMonitor]);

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
          echoCancellation: voiceSettings.echoCancellation,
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
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      testCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = voiceSettings.inputVolume / 100;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      const monitorGain = ctx.createGain();
      monitorGain.gain.value = selfMonitor ? 0.7 : 0;
      monitorGainRef.current = monitorGain;

      source.connect(gain);
      gain.connect(analyser);
      gain.connect(monitorGain);
      monitorGain.connect(ctx.destination);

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
      aria-label="Kora Stüdyo Ayarları"
      data-testid="settings-fullscreen-modal"
      initial={{ opacity: 0, scale: 0.99 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 bg-[#111318] flex flex-col md:flex-row overflow-hidden"
    >
      {/* Settings Left Navigation */}
      <div className="w-full md:w-64 shrink-0 bg-[#0D0F13] border-b md:border-b-0 md:border-r border-white/[0.08] p-3 md:p-5 flex md:flex-col gap-1.5 overflow-x-auto no-scrollbar">
        <div className="hidden md:block px-2.5 pb-3 mb-2 border-b border-white/[0.07]">
          <h2 className="font-display text-base font-bold text-white">Stüdyo Ayarları</h2>
          <p className="text-xs text-zinc-400 truncate mt-0.5">@{user.username}</p>
        </div>

        {[
          { id: 'profile' as const, label: 'Profilim', icon: UserIcon, activeClass: 'bg-[#E8A33D]/15 text-[#F8D082]' },
          { id: 'voice' as const, label: 'Ses ve Mikrofon', icon: Mic, activeClass: 'bg-[#2EC486]/15 text-[#7CE5B5]' },
          { id: 'spotify' as const, label: 'Spotify & Müzik', icon: Music2, activeClass: 'bg-[#1DB954]/15 text-[#5CE08A]' },
          { id: 'appearance' as const, label: 'Görünüm ve Sohbet', icon: Sliders, activeClass: 'bg-[#E8A33D]/15 text-[#F8D082]' },
          { id: 'notifications' as const, label: 'Bildirimler ve Gizlilik', icon: Bell, activeClass: 'bg-[#E8A33D]/15 text-[#F8D082]' },
          { id: 'shortcuts' as const, label: 'Kurulum ve Kısayollar', icon: Keyboard, activeClass: 'bg-[#E8A33D]/15 text-[#F8D082]' },
          ...(isAdmin
            ? [
                {
                  id: 'access' as const,
                  label: 'Özel Erişim (Arkadaşlar)',
                  icon: Lock,
                  activeClass: 'bg-[#2EC486]/15 text-[#7CE5B5]',
                },
              ]
            : []),
          { id: 'account' as const, label: 'Hesap ve Çıkış', icon: ShieldCheck, activeClass: 'bg-rose-500/15 text-rose-200' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              type="button"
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
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#13151B]">
        <div className="px-5 sm:px-8 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0 bg-[#151820]">
          <h3 className="font-display text-base sm:text-lg font-bold text-white">
            {tab === 'profile'
              ? 'Profil ve Banner Özelleştirme'
              : tab === 'voice'
                ? 'Ses, Mikrofon ve Hoparlör Ayarları'
                : tab === 'spotify'
                  ? 'Spotify Bağlantısı ve Müzik Çalar'
                  : tab === 'appearance'
                    ? 'Görünüm ve Sohbet Deneyimi'
                    : tab === 'notifications'
                      ? 'Bildirimler ve Sahne Davranışı'
                      : tab === 'shortcuts'
                        ? 'Windows Kurulumu (.exe) ve Kısayollar'
                        : tab === 'access'
                          ? 'Özel Erişim ve Arkadaş İzinleri'
                          : 'Hesap ve Oturum Yönetimi'}
          </h3>
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onClose}
            aria-label="Ayarları kapat"
            className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Kapat</span>
          </motion.button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-10">
          <div className="max-w-4xl mx-auto space-y-5">
            {tab === 'profile' && (
              <form onSubmit={handleSaveProfile} className="space-y-5">
                {/* Live Rich Profile Card Preview */}
                <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#0E1014]">
                  <div
                    className="h-28 relative"
                    style={{
                      backgroundColor: bannerColor,
                      backgroundImage: resolvedBannerSrc
                        ? `url(${resolvedBannerSrc})`
                        : `linear-gradient(135deg, ${bannerColor} 0%, ${accentColor}33 100%)`,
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
                        className="absolute left-2.5 bottom-2.5 px-2.5 py-1 rounded-lg bg-black/75 text-[11px] text-zinc-200 hover:text-white"
                      >
                        Görseli Kaldır
                      </button>
                    )}
                  </div>

                  <div className="px-4 pb-4 pt-2 relative">
                    <div className="flex items-end justify-between gap-3 -mt-10 mb-3">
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

                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-bold text-white">
                          {displayName || user.displayName}
                        </span>
                        <span className="text-xs text-zinc-400">@{user.username}</span>
                      </div>
                      {customStatus.trim() && (
                        <p className="text-xs font-medium" style={{ color: accentColor }}>
                          “{customStatus.trim()}”
                        </p>
                      )}
                      {bio.trim() && (
                        <p className="text-xs text-zinc-300 leading-relaxed pt-1">{bio.trim()}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Studio Banner Image Presets */}
                <div>
                  <span className="text-xs font-medium text-zinc-300 mb-2 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-[#E8A33D]" />
                    <span>Hazır Profil Bannerları</span>
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {BANNER_IMAGE_PRESETS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setBannerUrl(b.url)}
                        className={`group relative rounded-xl overflow-hidden border aspect-[16/9] text-left transition-all ${
                          bannerUrl === b.url
                            ? 'border-[#E8A33D] ring-2 ring-[#E8A33D]/45'
                            : 'border-white/10 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={b.url}
                          alt={b.label}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                        <span className="absolute bottom-1 left-1.5 right-1.5 text-[10px] font-medium text-white truncate">
                          {b.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preset Avatars & Accent Colors */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <span className="block text-xs font-medium text-zinc-300 mb-2">
                      Hazır Avatarlar
                    </span>
                    <div className="flex items-center gap-2">
                      {PRESET_AVATARS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAvatarUrl(preset)}
                          aria-label="Hazır avatar seç"
                          className={`w-9 h-9 rounded-xl overflow-hidden border transition-all ${
                            avatarUrl === preset
                              ? 'border-[#E8A33D] ring-2 ring-[#E8A33D]/50'
                              : 'border-white/15 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={preset}
                            alt="Hazır profil görseli"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-zinc-300 mb-2">
                      Vurgu Rengi
                    </span>
                    <div className="flex items-center gap-2">
                      {ACCENT_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAccentColor(c)}
                          aria-label={`Vurgu rengi seç: ${c}`}
                          style={{ backgroundColor: c }}
                          className={`w-7 h-7 rounded-lg transition-transform ${
                            accentColor === c
                              ? 'ring-2 ring-white scale-110'
                              : 'opacity-75 hover:opacity-100'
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
                  </div>
                </div>

                <div>
                  <span className="text-xs font-medium text-zinc-300 mb-2 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-[#E8A33D]" />
                    <span>Düz Kapak Rengi (Görselsiz Mod)</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {BANNER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setBannerColor(preset.color);
                          setBannerUrl(null);
                        }}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors ${
                          bannerColor === preset.color && !bannerUrl
                            ? 'border-[#E8A33D] bg-[#E8A33D]/12 text-white'
                            : 'border-white/10 bg-[#0E1014] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-md border border-white/20"
                          style={{ backgroundColor: preset.color }}
                        />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                    <label className="px-2.5 py-1.5 rounded-xl border border-white/10 bg-[#0E1014] text-xs text-zinc-300 flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="color"
                        value={bannerColor}
                        onChange={(e) => {
                          setBannerColor(e.target.value);
                          setBannerUrl(null);
                        }}
                        className="w-4 h-4 bg-transparent border-0 cursor-pointer"
                      />
                      <span>Özel Renk</span>
                    </label>
                  </div>
                </div>

                {/* Presence Status */}
                <div>
                  <span className="block text-xs font-medium text-zinc-300 mb-2">
                    Durum Göstergesi
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {PRESENCE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPresenceStatus(opt.value)}
                        className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 whitespace-nowrap transition-colors ${
                          presenceStatus === opt.value
                            ? 'border-[#E8A33D] bg-[#E8A33D]/12 text-white'
                            : 'border-white/10 bg-[#0C0D10] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dot}`} />
                        <span>{opt.label}</span>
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
                      Görünen Ad
                    </label>
                    <input
                      id="set-prof-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="set-prof-status"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Özel Durum Mesajı
                    </label>
                    <input
                      id="set-prof-status"
                      type="text"
                      maxLength={80}
                      value={customStatus}
                      onChange={(e) => setCustomStatus(e.target.value)}
                      placeholder="Örn: Yayında, Müzik dinliyor..."
                      className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                    />
                  </div>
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
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>

                {profileMsg && (
                  <div
                    className={`px-3 py-2 rounded-xl border text-xs ${
                      profileMsg.type === 'ok'
                        ? 'bg-[#2EC486]/15 border-[#2EC486]/35 text-[#7CE5B5]'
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
                    className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-50 text-sm font-semibold text-[#0C0D10]"
                  >
                    {saving ? 'Kaydediliyor...' : 'Profili Kaydet'}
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
                {/* Theme Surface, Font Size & Time Format */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/10 space-y-2">
                    <span className="block text-xs font-semibold text-white">Stüdyo Yüzeyi</span>
                    <div className="flex flex-col gap-1.5">
                      {[
                        { id: 'obsidian' as const, label: 'Obsidyen Siyah' },
                        { id: 'midnight' as const, label: 'Gece Mavisi' },
                        { id: 'charcoal' as const, label: 'Sıcak Kömür' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onUpdateAppPreferences({ themeSurface: t.id })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                            appPreferences.themeSurface === t.id
                              ? 'bg-[#E8A33D] text-[#0C0D10]'
                              : 'bg-[#171A21] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/10 space-y-2">
                    <span className="block text-xs font-semibold text-white">Mesaj Yazı Boyutu</span>
                    <div className="flex flex-col gap-1.5">
                      {[
                        { id: 'sm' as const, label: 'Küçük (13px)' },
                        { id: 'md' as const, label: 'Orta (15px)' },
                        { id: 'lg' as const, label: 'Büyük (17px)' },
                      ].map((fs) => (
                        <button
                          key={fs.id}
                          type="button"
                          onClick={() => onUpdateAppPreferences({ fontSize: fs.id })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                            appPreferences.fontSize === fs.id
                              ? 'bg-[#E8A33D] text-[#0C0D10]'
                              : 'bg-[#171A21] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {fs.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/10 space-y-2">
                    <span className="block text-xs font-semibold text-white">Saat Biçimi</span>
                    <div className="flex flex-col gap-1.5">
                      {[
                        { id: '24h' as const, label: '24 Saat (14:30)' },
                        { id: '12h' as const, label: '12 Saat (02:30 ÖS)' },
                      ].map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => onUpdateAppPreferences({ timeFormat: tf.id })}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                            appPreferences.timeFormat === tf.id
                              ? 'bg-[#E8A33D] text-[#0C0D10]'
                              : 'bg-[#171A21] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {tf.label}
                        </button>
                      ))}
                    </div>
                  </div>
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
                      key: 'sendTypingIndicator' as const,
                      title: 'Yazıyor Göstergesini Paylaş',
                      desc: 'Mesaj yazarken karşı tarafın "... yazıyor" bilgisini görmesini sağlar.',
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
                    {
                      key: 'showSpotifyEdgeHandle' as const,
                      title: 'Sağ Kenarda Spotify Göstergesi',
                      desc: 'Sağ kenardaki Spotify logosunu ekranda görünür veya gizli yapar.',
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
                        className="w-4 h-4 accent-[#E8A33D]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-2.5">
                {[
                  {
                    key: 'autoOpenVoiceStage' as const,
                    title: 'Ses Kanalına Girince Ses Odası Ekranını Aç',
                    desc: 'Bir ses kanalına katıldığınızda katılımcı sahnesi ve kontroller otomatik açılır.',
                  },
                  {
                    key: 'voiceJoinSound' as const,
                    title: 'Ses Odası Giriş / Çıkış Sesi',
                    desc: 'Ses odasına bağlandığınızda veya ayrıldığınızda kısa bir onay sesi çalar.',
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
                      className="w-4 h-4 accent-[#E8A33D]"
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

            {tab === 'spotify' && spotify && (
              <div className="space-y-5">
                <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-white">
                        Sağ Kenarda Küçük Spotify Logosu
                      </span>
                      <span className="text-zinc-500" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          appPreferences.showSpotifyEdgeHandle ? 'text-[#5CE08A]' : 'text-zinc-400'
                        }`}
                      >
                        {appPreferences.showSpotifyEdgeHandle ? 'Gözüküyor' : 'Gizli'}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      Sağ kenardaki Spotify göstergesini ekranda görünür veya gizli olarak ayarlayabilirsiniz.
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-[#15171C] border border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => onUpdateAppPreferences({ showSpotifyEdgeHandle: true })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          appPreferences.showSpotifyEdgeHandle
                            ? 'bg-[#1DB954] text-[#08120B]'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Görünür
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateAppPreferences({ showSpotifyEdgeHandle: false })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          !appPreferences.showSpotifyEdgeHandle
                            ? 'bg-zinc-700 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Gizli
                      </button>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      data-testid="spotify-edge-visibility-toggle"
                      aria-label="Sağ kenardaki Spotify logosunu göster veya gizle"
                      aria-checked={appPreferences.showSpotifyEdgeHandle}
                      onClick={() =>
                        onUpdateAppPreferences({
                          showSpotifyEdgeHandle: !appPreferences.showSpotifyEdgeHandle,
                        })
                      }
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                        appPreferences.showSpotifyEdgeHandle ? 'bg-[#1DB954]' : 'bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                          appPreferences.showSpotifyEdgeHandle ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-[#0E1014] border border-white/10 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-[#1DB954]/10 border border-[#1DB954]/20 flex items-center justify-center shrink-0">
                        <Music2 className="w-5 h-5 text-[#1DB954]/60" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-display text-sm font-bold text-white truncate">
                          {SPOTIFY_FEATURE_UNAVAILABLE
                            ? `Spotify Müzik · ${SPOTIFY_UNAVAILABLE_LABEL}`
                            : spotify.connected
                              ? spotify.profile?.displayName || 'Spotify Bağlı'
                              : 'Spotify Hesabı Bağlı Değil'}
                        </h4>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {SPOTIFY_FEATURE_UNAVAILABLE
                            ? 'Spotify entegrasyonu ve sağ kenardaki müzik çekmecesi şu anda geçici olarak devre dışıdır; yukarıdan kenar logosunu gizleyebilir veya görünür tutabilirsiniz.'
                            : spotify.connected
                              ? `${spotify.profile?.product === 'premium' ? 'Spotify Premium' : 'Spotify Ücretsiz'} · Çalar ve şarkı seçici aktif`
                              : 'Bağladıktan sonra sağ kenardaki küçük Spotify logosunu çekerek şarkı seçebilirsin.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onOpenSpotifyDrawer && (
                        <button
                          type="button"
                          disabled={SPOTIFY_FEATURE_UNAVAILABLE}
                          aria-disabled={SPOTIFY_FEATURE_UNAVAILABLE}
                          onClick={() => {
                            if (SPOTIFY_FEATURE_UNAVAILABLE) return;
                            onClose();
                            onOpenSpotifyDrawer();
                          }}
                          className="px-3.5 py-2 rounded-xl bg-[#1E222B] hover:bg-[#272C38] text-xs font-semibold text-zinc-100 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#1E222B]"
                        >
                          Şarkı Seçiciyi Aç
                        </button>
                      )}
                      {spotify.connected ? (
                        <button
                          type="button"
                          onClick={() => void spotify.disconnectSpotify()}
                          className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200 whitespace-nowrap cursor-pointer"
                        >
                          Bağlantıyı Kes
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (SPOTIFY_FEATURE_UNAVAILABLE) return;
                            void spotify.connectSpotify();
                          }}
                          disabled={SPOTIFY_FEATURE_UNAVAILABLE || spotify.connecting}
                          aria-disabled={SPOTIFY_FEATURE_UNAVAILABLE}
                          className="px-4 py-2 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-[#08120B] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#1DB954]"
                        >
                          {SPOTIFY_FEATURE_UNAVAILABLE
                            ? SPOTIFY_UNAVAILABLE_LABEL
                            : spotify.connecting
                              ? 'Bağlanıyor...'
                              : 'Spotify ile Bağlan'}
                        </button>
                      )}
                    </div>
                  </div>

                  {SPOTIFY_FEATURE_UNAVAILABLE && (
                    <div className="pt-3 border-t border-white/[0.07] text-xs text-amber-300/90">
                      Durum: {SPOTIFY_UNAVAILABLE_LABEL} — Tıklama ve müzik seçme özelliği şu anda kilitlidir.
                    </div>
                  )}

                  {spotify.error && !SPOTIFY_FEATURE_UNAVAILABLE && (
                    <div
                      role="alert"
                      className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200"
                    >
                      {spotify.error}
                    </div>
                  )}

                  <div className="pt-3 border-t border-white/[0.07] space-y-2">
                    <div className="text-xs font-semibold text-zinc-200">
                      Spotify Callback (Redirect URI) Adresi
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Spotify Developer Dashboard uygulamanızda bu adresi Redirect URI olarak ekleyin.
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-xl bg-[#15171C] border border-white/[0.08] text-xs font-mono text-zinc-200">
                        {spotify.redirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteCode(spotify.redirectUri)}
                        className="px-3 py-2 rounded-xl bg-[#1E222B] hover:bg-[#272C38] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedInviteCode === spotify.redirectUri ? (
                          <Check className="w-3.5 h-3.5 text-[#1DB954]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedInviteCode === spotify.redirectUri ? 'Kopyalandı' : 'Kopyala'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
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

                {onLockSession && (
                  <div className="p-4 rounded-2xl bg-[#E8A33D]/10 border border-[#E8A33D]/30 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[#F4C476]">
                        Oturumu Kilitle (Tek Tıkla Dön)
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5">
                        Hesabınızı bu cihazda hazır bekletin ve giriş ekranından tek tıkla geri dönün.
                      </div>
                    </div>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      data-testid="settings-lock-session-btn"
                      onClick={() => {
                        onClose();
                        onLockSession();
                      }}
                      className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Oturumu Kilitle</span>
                    </motion.button>
                  </div>
                )}

                <div className="p-4 rounded-2xl bg-rose-500/8 border border-rose-500/25 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-rose-200">Oturumu Kapat</div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      Hesabınızdan çıkış yapın ve giriş ekranına dönün.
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
                    <span>Çıkış Yap</span>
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
