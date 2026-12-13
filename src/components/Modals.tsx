import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AudioLines,
  BarChart3,
  Film,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { Channel, ChannelType, ServerSummary, UserProfile } from '../types/chat';
import {
  createChannelInFirestore,
  createServerInFirestore,
  joinServerByInviteCode,
  updateMyProfileInFirestore,
} from '../utils/firebaseData';
import { uploadProfileImageDataUrl } from '../utils/uploader';
import { Avatar } from './Avatar';

const PRESET_AVATARS = [
  '/src/assets/images/avatar_studio_minimal_1796558131593.jpg',
  '/src/assets/images/avatar_creative_portrait_1796558132459.jpg',
  '/src/assets/images/avatar_neon_abstract_1796558130754.jpg',
  '/src/assets/images/server_community_emblem_1796558130787.jpg',
];

const SERVER_COLORS = ['#E8A33D', '#2EC486', '#0EA5E9', '#F43F5E', '#A78BFA', '#F97316'];

interface ServerModalProps {
  open: boolean;
  currentUser: UserProfile;
  initialTab?: 'create' | 'join';
  initialInviteCode?: string;
  onClose: () => void;
  onServerAdded: (server: ServerSummary) => void;
}

export function ServerModal({
  open,
  currentUser,
  initialTab = 'create',
  initialInviteCode = '',
  onClose,
  onServerAdded,
}: ServerModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>(initialTab);
  const [name, setName] = useState('');
  const [color, setColor] = useState(SERVER_COLORS[0]);
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialInviteCode ? 'join' : initialTab);
      setInviteCode(initialInviteCode || '');
      setError(null);
    }
  }, [open, initialTab, initialInviteCode]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'create') {
        if (name.trim().length < 2) {
          setError('Sunucu adı en az 2 karakter olmalıdır.');
          setLoading(false);
          return;
        }
        const server = await createServerInFirestore(currentUser, name.trim(), color);
        onServerAdded(server);
        setName('');
        onClose();
      } else {
        if (!inviteCode.trim()) {
          setError('Davet kodunu girin.');
          setLoading(false);
          return;
        }
        const server = await joinServerByInviteCode(currentUser, inviteCode.trim());
        onServerAdded(server);
        setInviteCode('');
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sunucu Oluştur veya Katıl"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-md rounded-2xl bg-[#17191F] border border-white/10 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-white">Sunucu İşlemleri</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-1 p-1 rounded-xl bg-[#0C0D10] border border-white/10 mb-5">
          <button
            type="button"
            onClick={() => {
              setTab('create');
              setError(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'create'
                ? 'bg-[#E8A33D] text-[#0C0D10]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Yeni Sunucu Kur
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setError(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'join'
                ? 'bg-[#E8A33D] text-[#0C0D10]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Davet Koduyla Katıl
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'create' ? (
            <>
              <div>
                <label htmlFor="srv-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Sunucu Adı
                </label>
                <input
                  id="srv-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn: Tasarım Stüdyosu"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-zinc-300 mb-2">Simge Rengi</span>
                <div className="flex items-center gap-2">
                  {SERVER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={`Renk seç ${c}`}
                      style={{ backgroundColor: c }}
                      className={`w-8 h-8 rounded-xl transition-transform ${
                        color === c ? 'ring-2 ring-white scale-105' : 'opacity-75 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div>
              <label htmlFor="srv-invite" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Davet Kodu
              </label>
              <input
                id="srv-invite"
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Örn: KORA2026"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm font-mono-nums uppercase text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
              />
            </div>
          )}

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-sm text-zinc-300 transition-all active:scale-95"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-50 text-sm font-semibold text-[#0C0D10] transition-all active:scale-95"
            >
              {tab === 'create' ? 'Sunucu Oluştur' : 'Katıl'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

interface ChannelModalProps {
  open: boolean;
  serverId: string | null;
  existingChannelCount?: number;
  defaultType?: ChannelType;
  onClose: () => void;
  onChannelCreated: (channel: Channel) => void;
}

export function ChannelModal({
  open,
  serverId,
  existingChannelCount = 0,
  defaultType = 'text',
  onClose,
  onChannelCreated,
}: ChannelModalProps) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [type, setType] = useState<ChannelType>(defaultType);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setType(defaultType);
      setError(null);
    }
  }, [open, defaultType]);

  if (!open || !serverId) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Kanal adı en az 2 karakter olmalıdır.');
      return;
    }
    setLoading(true);
    try {
      const channel = await createChannelInFirestore(serverId, existingChannelCount, {
        name: name.trim(),
        topic: topic.trim(),
        type,
      });
      onChannelCreated(channel);
      setName('');
      setTopic('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanal oluşturulamadı.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yeni Kanal Oluştur"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-md rounded-2xl bg-[#17191F] border border-white/10 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-white">Yeni Kanal Oluştur</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-zinc-300 mb-2">Kanal Türü</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                {
                  id: 'text' as const,
                  title: 'Metin',
                  desc: 'Yazılı sohbet',
                  icon: MessageSquareText,
                  accent: 'text-[#E8A33D]',
                  activeBorder: 'bg-[#E8A33D]/12 border-[#E8A33D]',
                },
                {
                  id: 'announcement' as const,
                  title: 'Duyuru',
                  desc: 'Önemli haberler',
                  icon: Megaphone,
                  accent: 'text-[#E8A33D]',
                  activeBorder: 'bg-[#E8A33D]/12 border-[#E8A33D]',
                },
                {
                  id: 'poll' as const,
                  title: 'Anket',
                  desc: 'Topluluk oylaması',
                  icon: BarChart3,
                  accent: 'text-[#2EC486]',
                  activeBorder: 'bg-[#2EC486]/12 border-[#2EC486]',
                },
                {
                  id: 'forum' as const,
                  title: 'Forum',
                  desc: 'Başlık ve tartışma',
                  icon: MessagesSquare,
                  accent: 'text-[#38BDF8]',
                  activeBorder: 'bg-[#38BDF8]/12 border-[#38BDF8]',
                },
                {
                  id: 'media' as const,
                  title: 'Medya',
                  desc: 'Fotoğraf ve video',
                  icon: Film,
                  accent: 'text-[#E8A33D]',
                  activeBorder: 'bg-[#E8A33D]/12 border-[#E8A33D]',
                },
                {
                  id: 'voice' as const,
                  title: 'Sesli',
                  desc: 'Canlı ses odası',
                  icon: AudioLines,
                  accent: 'text-[#2EC486]',
                  activeBorder: 'bg-[#2EC486]/12 border-[#2EC486]',
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = type === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setType(opt.id)}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? `${opt.activeBorder} text-white`
                        : 'bg-[#0C0D10] border-white/10 text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    <Icon className={`w-4 h-4 mb-1 ${active ? opt.accent : 'text-zinc-400'}`} />
                    <div className="text-xs font-semibold">{opt.title}</div>
                    <div className="text-[11px] text-zinc-400">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="ch-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Kanal Adı
            </label>
            <input
              id="ch-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn: video-paylasim"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
            />
          </div>

          <div>
            <label htmlFor="ch-topic" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Açıklama (İsteğe bağlı)
            </label>
            <input
              id="ch-topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Kanal hakkında kısa bilgi"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-sm text-zinc-300 transition-all active:scale-95"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-50 text-sm font-semibold text-[#0C0D10] transition-all active:scale-95"
            >
              Oluştur
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

interface ProfileModalProps {
  open: boolean;
  user: UserProfile;
  joinedServerIds?: string[];
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

export function ProfileModal({
  open,
  user,
  joinedServerIds = [],
  onClose,
  onUpdated,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleAvatarFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'avatar');
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profil görseli yüklenemedi.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Görünen ad en az 2 karakter olmalıdır.');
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
        },
        joinedServerIds,
      );
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profil güncellenemedi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profil Ayarları"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#17191F] border border-white/10 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-lg font-bold text-white">Profil Ayarları</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar name={displayName || user.displayName} avatarUrl={avatarUrl} size="xl" />
            <div className="space-y-2 flex-1">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#22252F] hover:bg-[#2C303D] text-xs font-medium text-white cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#E8A33D]" />
                <span>{uploadingAvatar ? 'Yükleniyor...' : 'Fotoğraf Yükle'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFile}
                  className="hidden"
                />
              </label>
              <div className="flex items-center gap-2">
                {PRESET_AVATARS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAvatarUrl(preset)}
                    aria-label="Hazır avatar seç"
                    className={`w-8 h-8 rounded-xl overflow-hidden border transition-all ${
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
          </div>

          {user.email && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] text-zinc-400">E-posta Adresi</div>
                <div className="text-xs text-zinc-200 truncate">{user.email}</div>
              </div>
              {user.emailVerified && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2EC486] shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Doğrulandı</span>
                </span>
              )}
            </div>
          )}

          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Görünen Ad
            </label>
            <input
              id="prof-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
            />
          </div>

          <div>
            <label htmlFor="prof-bio" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Hakkında
            </label>
            <textarea
              id="prof-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Kısa bir açıklama ekleyin..."
              className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-sm text-zinc-300"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={saving || uploadingAvatar}
              className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-50 text-sm font-semibold text-[#0C0D10]"
            >
              Kaydet
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
