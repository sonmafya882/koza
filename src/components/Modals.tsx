import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AudioLines,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Film,
  Gamepad2,
  Hash,
  ImagePlus,
  KeyRound,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  Palette,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  Channel,
  ChannelType,
  ServerSummary,
  UserProfile,
} from '../types/chat';
import {
  SERVER_BANNER_PRESETS,
  pickDefaultBannerForServer,
} from '../utils/bannerAssets';
import {
  makeServerInitials,
  sanitizeChannelNameSlug,
  sanitizeVoiceLimit,
  SERVER_TEMPLATES,
  type ServerTemplatePreset,
  type StarterChannelDraft,
  VOICE_LIMIT_MAX,
  VOICE_LIMIT_MIN,
  VOICE_LIMIT_PRESETS,
} from '../utils/chatLogic';
import {
  createChannelInFirestore,
  createServerInFirestore,
  joinServerByInviteCode,
  updateMyProfileInFirestore,
} from '../utils/firebaseData';
import { uploadProfileImageDataUrl } from '../utils/uploader';
import { Avatar } from './Avatar';

function renderTemplateIcon(id: ServerTemplatePreset['id']) {
  if (id === 'tournament') return <Trophy className="w-4 h-4 text-amber-400" />;
  if (id === 'gaming') return <Gamepad2 className="w-4 h-4 text-[var(--kora-secondary)]" />;
  if (id === 'studio') return <Palette className="w-4 h-4 text-[var(--kora-accent)]" />;
  if (id === 'friends') return <Users className="w-4 h-4 text-rose-400" />;
  return <Compass className="w-4 h-4 text-[var(--kora-accent)]" />;
}

interface ServerModalProps {
  open: boolean;
  currentUser: UserProfile;
  initialTab?: 'create' | 'join';
  initialInviteCode?: string;
  onClose: () => void;
  onServerAdded: (server: ServerSummary) => void;
  onOpenExplore?: () => void;
}

export function ServerModal({
  open,
  currentUser,
  initialTab = 'create',
  initialInviteCode = '',
  onClose,
  onServerAdded,
  onOpenExplore,
}: ServerModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>(initialTab);
  const [templateId, setTemplateId] = useState<ServerTemplatePreset['id']>('community');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState<string>(() => SERVER_BANNER_PRESETS[0].url);
  const [bannerColor, setBannerColor] = useState<string>(() => SERVER_BANNER_PRESETS[0].accentColor);
  const [starterChannels, setStarterChannels] = useState<StarterChannelDraft[]>(
    () => SERVER_TEMPLATES[0].channels.map((c) => ({ ...c })),
  );
  const [roomsExpanded, setRoomsExpanded] = useState(false);
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialInviteCode ? 'join' : initialTab);
      setInviteCode(initialInviteCode || '');
      setTemplateId('community');
      setName('');
      setDescription('');
      const initialBanner = pickDefaultBannerForServer(currentUser.id);
      setBannerUrl(initialBanner.url);
      setBannerColor(initialBanner.accentColor);
      setStarterChannels(SERVER_TEMPLATES[0].channels.map((c) => ({ ...c })));
      setRoomsExpanded(false);
      setError(null);
    }
  }, [open, initialTab, initialInviteCode, currentUser.id]);

  if (!open) return null;

  const activeTemplate =
    SERVER_TEMPLATES.find((t) => t.id === templateId) ?? SERVER_TEMPLATES[0];

  const handleSelectTemplate = (tpl: ServerTemplatePreset) => {
    setTemplateId(tpl.id);
    setStarterChannels(tpl.channels.map((c) => ({ ...c })));
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'banner');
      setBannerUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kapak görseli yüklenemedi.');
    }
  };

  const handleChangeRoom = (idx: number, patch: Partial<StarterChannelDraft>) => {
    setStarterChannels((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const nextType = patch.type ?? item.type;
        return {
          ...item,
          ...patch,
          voiceLimit:
            nextType === 'voice'
              ? patch.voiceLimit !== undefined
                ? sanitizeVoiceLimit(patch.voiceLimit)
                : (item.voiceLimit ?? null)
              : null,
        };
      }),
    );
  };

  const handleAddRoom = () => {
    if (starterChannels.length >= 12) return;
    setStarterChannels((prev) => [
      ...prev,
      {
        name: `oda-${prev.length + 1}`,
        topic: 'Yeni başlangıç odası.',
        type: 'voice',
        voiceLimit: 10,
      },
    ]);
  };

  const handleRemoveRoom = (idx: number) => {
    if (starterChannels.length <= 1) return;
    setStarterChannels((prev) => prev.filter((_, i) => i !== idx));
  };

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
        const cleanedChannels = starterChannels
          .map((ch, idx) => ({
            name: sanitizeChannelNameSlug(ch.name) || `oda-${idx + 1}`,
            topic: ch.topic.trim(),
            type: ch.type,
            voiceLimit: ch.type === 'voice' ? sanitizeVoiceLimit(ch.voiceLimit) : null,
          }))
          .slice(0, 12);

        const server = await createServerInFirestore(
          currentUser,
          name.trim(),
          activeTemplate.defaultColor,
          {
            bannerUrl,
            bannerColor,
            description: description.trim(),
            featured: true,
            visibility: 'public',
            memberLimit: activeTemplate.defaultMemberLimit,
            channels: cleanedChannels,
          },
        );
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

  const previewName = name.trim() || `${currentUser.displayName.split(' ')[0]} Sunucusu`;
  const previewInitials = makeServerInitials(previewName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sunucu Oluştur veya Katıl"
      data-testid="server-create-modal"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-xl max-h-[92vh] rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[var(--kora-header)] border-b border-[var(--kora-hairline)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--kora-accent-soft)] border border-[var(--kora-accent-ring)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[var(--kora-accent)]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                {tab === 'create' ? 'Kendi Sunucunu Tasarla' : 'Bir Sunucuya Katıl'}
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                {tab === 'create'
                  ? 'Adını ve kapağını seç — sunucun anında hazır olsun.'
                  : 'Davet koduyla katıl veya Öne Çıkarılanlar vitrinine göz at.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 sm:px-6 pt-4 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex gap-1 p-1 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)]">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError(null);
              }}
              className={`py-1.5 px-3.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all cursor-pointer ${
                tab === 'create'
                  ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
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
              className={`py-1.5 px-3.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all cursor-pointer ${
                tab === 'join'
                  ? 'bg-[var(--kora-secondary)] text-[#041410]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Davet Koduyla Katıl
            </button>
          </div>

          {onOpenExplore && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenExplore();
              }}
              className="px-3 py-1.5 rounded-xl bg-[var(--kora-secondary-soft)] hover:opacity-90 border border-[var(--kora-secondary)]/35 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
              <span>Öne Çıkarılanlar</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {tab === 'create' ? (
            <>
              {/* Live Cover & Identity Preview */}
              <div
                className="relative h-28 rounded-2xl overflow-hidden border border-[var(--kora-hairline)]"
                style={{ backgroundColor: bannerColor }}
              >
                <img
                  src={bannerUrl}
                  alt={previewName}
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent"
                />
                <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center font-display font-bold text-base shrink-0 border border-white/20 shadow-lg"
                      style={{ backgroundColor: activeTemplate.defaultColor }}
                    >
                      <span className="text-[#090B10]">{previewInitials}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-sm sm:text-base font-bold text-white truncate">
                        {previewName}
                      </div>
                      <div className="text-[11px] text-zinc-300 truncate">
                        {activeTemplate.title} · {starterChannels.length} başlangıç odası
                      </div>
                    </div>
                  </div>
                  <label className="px-2.5 py-1.5 rounded-xl bg-black/60 hover:bg-black/80 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                    <span>Kapak Yükle</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleBannerUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Cover Banner Presets */}
              <div className="grid grid-cols-4 gap-2">
                {SERVER_BANNER_PRESETS.map((preset) => {
                  const selected = bannerUrl === preset.url;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setBannerUrl(preset.url);
                        setBannerColor(preset.accentColor);
                      }}
                      title={preset.label}
                      className={`relative h-11 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                        selected
                          ? 'border-[var(--kora-accent)] ring-2 ring-[var(--kora-accent-glow)]'
                          : 'border-[var(--kora-hairline)] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                      {selected && (
                        <span className="absolute right-1 bottom-1 w-4 h-4 rounded-full bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Server Name & Optional Description */}
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label htmlFor="srv-name" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Sunucu Adı
                  </label>
                  <input
                    id="srv-name"
                    type="text"
                    maxLength={50}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Örn: Kora Oyun Kulübü"
                    autoFocus
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="srv-desc" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Kısa Açıklama (İsteğe bağlı)
                  </label>
                  <input
                    id="srv-desc"
                    type="text"
                    maxLength={140}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Öne Çıkarılanlar vitrininde görünecek kısa tanım..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                  />
                </div>
              </div>

              {/* Starter Template Selector */}
              <div>
                <span className="block text-xs font-semibold text-zinc-300 mb-2">
                  Hazır Düzen
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SERVER_TEMPLATES.map((tpl) => {
                    const selected = tpl.id === templateId;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-[var(--kora-elevated)] border-[var(--kora-accent)] text-white'
                            : 'bg-[var(--kora-canvas)] border-[var(--kora-hairline)] text-zinc-300 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1.5 text-xs font-bold truncate">
                            {renderTemplateIcon(tpl.id)}
                            <span className="truncate">{tpl.title}</span>
                          </span>
                          {selected && <Check className="w-3.5 h-3.5 text-[var(--kora-accent)] shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Collapsible Optional Starter Rooms Editor */}
              <div className="rounded-xl border border-[var(--kora-hairline)] bg-[var(--kora-canvas)]/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setRoomsExpanded((v) => !v)}
                  aria-expanded={roomsExpanded}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {roomsExpanded ? (
                      <ChevronDown className="w-4 h-4 text-[var(--kora-accent)]" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-zinc-400" />
                    )}
                    <span>Başlangıç Odalarını Özelleştir ({starterChannels.length})</span>
                  </span>
                  <span className="text-[11px] font-normal text-zinc-400">
                    {roomsExpanded ? 'Gizle' : 'İsteğe bağlı'}
                  </span>
                </button>

                {roomsExpanded && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-[var(--kora-hairline)] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-zinc-400">
                        Odaları veya ses kişi limitlerini düzenleyebilirsin.
                      </span>
                      <button
                        type="button"
                        data-testid="add-starter-room-btn"
                        onClick={handleAddRoom}
                        disabled={starterChannels.length >= 12}
                        className="px-2.5 py-1 rounded-lg bg-[var(--kora-elevated)] hover:bg-white/[0.1] disabled:opacity-45 border border-[var(--kora-hairline)] text-[11px] font-semibold text-[var(--kora-accent)] flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Oda Ekle</span>
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {starterChannels.map((ch, idx) => (
                        <div
                          key={idx}
                          className="p-2 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="text"
                            value={ch.name}
                            maxLength={36}
                            onChange={(e) => handleChangeRoom(idx, { name: e.target.value })}
                            aria-label={`Oda ${idx + 1} adı`}
                            placeholder="oda-adi"
                            className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white focus:outline-none"
                          />
                          <select
                            value={ch.type}
                            aria-label={`Oda ${idx + 1} türü`}
                            onChange={(e) =>
                              handleChangeRoom(idx, { type: e.target.value as ChannelType })
                            }
                            className="px-2 py-1.5 rounded-lg bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-zinc-200 focus:outline-none"
                          >
                            <option value="text">Metin</option>
                            <option value="voice">Sesli</option>
                            <option value="announcement">Duyuru</option>
                            <option value="poll">Anket</option>
                            <option value="forum">Forum</option>
                            <option value="media">Medya</option>
                          </select>
                          {ch.type === 'voice' && (
                            <input
                              type="number"
                              min={VOICE_LIMIT_MIN}
                              max={VOICE_LIMIT_MAX}
                              value={ch.voiceLimit ?? ''}
                              placeholder="∞"
                              aria-label={`Oda ${idx + 1} ses limiti`}
                              onChange={(e) =>
                                handleChangeRoom(idx, {
                                  voiceLimit: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                              className="w-16 px-2 py-1.5 rounded-lg bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs font-mono-nums text-[var(--kora-secondary)] placeholder:text-zinc-500 focus:outline-none"
                            />
                          )}
                          <button
                            type="button"
                            disabled={starterChannels.length <= 1}
                            onClick={() => handleRemoveRoom(idx)}
                            aria-label={`${ch.name} odasını kaldır`}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Oluşturduğun sunucu otomatik olarak <strong className="text-zinc-200">Öne Çıkarılanlar</strong>{' '}
                vitriniyle paylaşılır; istemezsen daha sonra <strong className="text-zinc-200">Sunucu Ayarları</strong> içinden kapatabilirsin.
              </p>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
                <label htmlFor="srv-invite" className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <KeyRound className="w-4 h-4 text-[var(--kora-secondary)]" />
                  <span>Davet Kodu veya Bağlantı</span>
                </label>
                <input
                  id="srv-invite"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Örn: KORA2026"
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-sm font-mono-nums uppercase text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-secondary)]"
                />
                <p className="text-[11px] text-zinc-400">
                  Davet bağlantısını yapıştırabilir veya kodu yazarak doğrudan sunucuya katılabilirsin.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--kora-hairline)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-all cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={loading}
              data-testid="server-submit-btn"
              className={`px-5 py-2 rounded-xl disabled:opacity-50 text-xs font-bold transition-all cursor-pointer ${
                tab === 'create'
                  ? 'bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)]'
                  : 'bg-[var(--kora-secondary)] hover:opacity-90 text-[#041410]'
              }`}
            >
              {loading
                ? 'İşleniyor...'
                : tab === 'create'
                  ? 'Sunucuyu Oluştur'
                  : 'Sunucuya Katıl'}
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
  const [readOnly, setReadOnly] = useState(false);
  const [voiceLimit, setVoiceLimit] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setType(defaultType);
      setReadOnly(false);
      setVoiceLimit(null);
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
        readOnly: type === 'voice' ? false : readOnly,
        voiceLimit: type === 'voice' ? sanitizeVoiceLimit(voiceLimit) : null,
      });
      onChannelCreated(channel);
      setName('');
      setTopic('');
      setReadOnly(false);
      setVoiceLimit(null);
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
      data-testid="channel-create-modal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-md max-h-[90vh] rounded-2xl bg-[#17191F] border border-white/10 p-6 shadow-2xl overflow-y-auto"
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
            <span className="block text-xs font-medium text-zinc-300 mb-2">
              Kanal Türü <span className="text-zinc-500 font-normal">(İsteğe bağlı)</span>
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                {
                  id: 'text' as const,
                  title: 'Tür Yok (Normal)',
                  desc: 'Standart yazılı kanal',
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
              placeholder={type === 'voice' ? 'Örn: turnuva-takim-a' : 'Örn: genel-sohbet'}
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

          {type === 'voice' ? (
            <div className="p-3.5 rounded-xl bg-[#0C0D10] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Sesli Katılım Limiti (Kişi Sayısı)
                </span>
                <span className="text-[11px] font-mono-nums text-[#7CE5B5] font-semibold">
                  {voiceLimit ? `${voiceLimit} kişi` : 'Sınırsız'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setVoiceLimit(null)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    voiceLimit === null
                      ? 'bg-[#2EC486] text-[#08120E]'
                      : 'bg-[#17191F] border border-white/10 text-zinc-300 hover:border-white/20'
                  }`}
                >
                  Sınırsız
                </button>
                {VOICE_LIMIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setVoiceLimit(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-nums font-semibold transition-colors cursor-pointer ${
                      voiceLimit === preset
                        ? 'bg-[#E8A33D] text-[#0C0D10]'
                        : 'bg-[#17191F] border border-white/10 text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <label htmlFor="ch-voice-limit-custom" className="text-[11px] text-zinc-400 shrink-0">
                  Özel Sayı:
                </label>
                <input
                  id="ch-voice-limit-custom"
                  type="number"
                  min={VOICE_LIMIT_MIN}
                  max={VOICE_LIMIT_MAX}
                  value={voiceLimit ?? ''}
                  onChange={(e) =>
                    setVoiceLimit(e.target.value ? sanitizeVoiceLimit(e.target.value) : null)
                  }
                  placeholder="Boş = Sınırsız (1-500)"
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#17191F] border border-white/10 text-xs font-mono-nums text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#2EC486]"
                />
              </div>
            </div>
          ) : (
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0C0D10] border border-white/10 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-white">Salt Okunur Kanal</div>
                <div className="text-[11px] text-zinc-400">
                  Açık olursa yalnızca yetkililer yazabilir.
                </div>
              </div>
              <input
                type="checkbox"
                checked={readOnly}
                onChange={(e) => setReadOnly(e.target.checked)}
                className="w-4 h-4 accent-[#E8A33D]"
              />
            </label>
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
            <div className="flex flex-wrap items-center gap-2 flex-1">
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
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-300" />
                  <span>Kaldır</span>
                </button>
              )}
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
