import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AudioLines,
  BarChart3,
  Check,
  Compass,
  Film,
  Gamepad2,
  Hash,
  KeyRound,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  Palette,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { Channel, ChannelType, ServerSummary, UserProfile } from '../types/chat';
import {
  makeServerInitials,
  SERVER_TEMPLATES,
  type ServerTemplatePreset,
} from '../utils/chatLogic';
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

const SERVER_COLORS = ['#E8A33D', '#2EC486', '#38BDF8', '#5B6BFF', '#A78BFA', '#F43F5E', '#FB923C'];

function renderTemplateIcon(id: ServerTemplatePreset['id']) {
  if (id === 'gaming') return <Gamepad2 className="w-4 h-4 text-[#2EC486]" />;
  if (id === 'studio') return <Palette className="w-4 h-4 text-[#38BDF8]" />;
  if (id === 'friends') return <Users className="w-4 h-4 text-rose-400" />;
  return <Compass className="w-4 h-4 text-[#E8A33D]" />;
}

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
  const [templateId, setTemplateId] = useState<ServerTemplatePreset['id']>('community');
  const [name, setName] = useState('');
  const [color, setColor] = useState(SERVER_COLORS[0]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialInviteCode ? 'join' : initialTab);
      setInviteCode(initialInviteCode || '');
      setTemplateId('community');
      setColor(SERVER_TEMPLATES[0].defaultColor);
      setAvatarUrl(null);
      setError(null);
    }
  }, [open, initialTab, initialInviteCode]);

  if (!open) return null;

  const activeTemplate =
    SERVER_TEMPLATES.find((t) => t.id === templateId) ?? SERVER_TEMPLATES[0];

  const handleSelectTemplate = (tpl: ServerTemplatePreset) => {
    setTemplateId(tpl.id);
    setColor(tpl.defaultColor);
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'avatar');
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sunucu simgesi yüklenemedi.');
    }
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
        const server = await createServerInFirestore(currentUser, name.trim(), color, {
          avatarUrl,
          channels: activeTemplate.channels,
        });
        onServerAdded(server);
        setName('');
        setAvatarUrl(null);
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

  const previewName = name.trim() || `${currentUser.displayName.split(' ')[0]} Topluluğu`;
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
        transition={{ duration: 0.2 }}
        className={`w-full ${
          tab === 'create' ? 'max-w-3xl' : 'max-w-md'
        } max-h-[90vh] rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl flex flex-col overflow-hidden`}
      >
        {/* Top Header */}
        <div className="px-6 py-4 bg-[#101216] border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E8A33D]/15 border border-[#E8A33D]/35 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#E8A33D]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                {tab === 'create' ? 'Kendi Sunucunu Tasarla' : 'Bir Sunucuya Katıl'}
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                {tab === 'create'
                  ? 'Şablon seçin, simgenizi belirleyin ve saniyeler içinde odanızı açın.'
                  : 'Arkadaşınızdan aldığınız davet koduyla mevcut bir topluluğa bağlanın.'}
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
        <div className="px-6 pt-4 shrink-0">
          <div className="flex gap-1 p-1 rounded-xl bg-[#0C0D10] border border-white/[0.08] max-w-sm">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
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
              className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                tab === 'join'
                  ? 'bg-[#2EC486] text-[#08120E]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Davet Koduyla Katıl
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'create' ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              {/* Left Live Preview Column */}
              <div className="md:col-span-5 space-y-4">
                <div
                  className="rounded-2xl border border-white/10 bg-[#0E1014] overflow-hidden"
                  style={{
                    backgroundImage: `radial-gradient(circle at top right, ${color}24, transparent 60%)`,
                  }}
                >
                  <div className="p-4 border-b border-white/[0.07] flex items-center gap-3.5">
                    <div
                      className="w-14 h-14 rounded-2xl overflow-hidden flex items-center justify-center font-display font-bold text-xl text-white shrink-0 border border-white/15 shadow-lg"
                      style={{ backgroundColor: color }}
                    >
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={previewName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[#0C0D10]">{previewInitials}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Canlı Önizleme
                      </div>
                      <div className="font-display text-base font-bold text-white truncate">
                        {previewName}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {activeTemplate.title}
                      </div>
                    </div>
                  </div>

                  {/* Starter channels preview */}
                  <div className="p-4 space-y-2">
                    <div className="text-[11px] font-semibold text-zinc-400">
                      Oluşturulacak Başlangıç Odaları
                    </div>
                    <div className="space-y-1">
                      {activeTemplate.channels.map((ch) => (
                        <div
                          key={ch.name}
                          className="px-2.5 py-1.5 rounded-lg bg-[#15181F] border border-white/[0.05] flex items-center gap-2 text-xs text-zinc-200"
                        >
                          {ch.type === 'voice' ? (
                            <AudioLines className="w-3.5 h-3.5 text-[#2EC486] shrink-0" />
                          ) : ch.type === 'announcement' ? (
                            <Megaphone className="w-3.5 h-3.5 text-[#E8A33D] shrink-0" />
                          ) : ch.type === 'poll' ? (
                            <BarChart3 className="w-3.5 h-3.5 text-[#2EC486] shrink-0" />
                          ) : ch.type === 'forum' ? (
                            <MessagesSquare className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                          ) : ch.type === 'media' ? (
                            <Film className="w-3.5 h-3.5 text-[#E8A33D] shrink-0" />
                          ) : (
                            <Hash className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          )}
                          <span className="truncate">{ch.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Custom server emblem upload */}
                <div className="p-3.5 rounded-2xl bg-[#0E1014] border border-white/[0.08] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-200">Özel Sunucu Simgesi</div>
                    <div className="text-[11px] text-zinc-400 truncate">İsteğe bağlı logo veya görsel</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="px-2.5 py-1.5 rounded-xl bg-[#1D2029] hover:bg-[#262B36] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5 text-[#E8A33D]" />
                      <span>Yükle</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                    </label>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl(null)}
                        aria-label="Simgeyi kaldır"
                        className="p-1.5 rounded-xl bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Configuration Column */}
              <div className="md:col-span-7 space-y-4">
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
                    placeholder="Örn: Kora Tasarım Ekibi"
                    autoFocus
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>

                {/* Starter Templates */}
                <div>
                  <span className="block text-xs font-semibold text-zinc-300 mb-2">
                    Başlangıç Şablonu Seçin
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {SERVER_TEMPLATES.map((tpl) => {
                      const selected = tpl.id === templateId;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleSelectTemplate(tpl)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            selected
                              ? 'bg-[#1D2029] border-[#E8A33D] shadow-sm'
                              : 'bg-[#0E1014] border-white/[0.08] hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="flex items-center gap-2 text-xs font-bold text-white">
                              {renderTemplateIcon(tpl.id)}
                              <span>{tpl.title}</span>
                            </span>
                            {selected && <Check className="w-3.5 h-3.5 text-[#E8A33D] shrink-0" />}
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {tpl.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Palette */}
                <div>
                  <span className="block text-xs font-semibold text-zinc-300 mb-2">
                    Sunucu Vurgu Rengi
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {SERVER_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        aria-label={`Renk seç ${c}`}
                        style={{ backgroundColor: c }}
                        className={`w-8 h-8 rounded-xl transition-transform cursor-pointer ${
                          color === c ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      aria-label="Özel sunucu rengi"
                      className="w-8 h-8 rounded-xl bg-transparent border border-white/15 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/[0.08] space-y-3">
                <label htmlFor="srv-invite" className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <KeyRound className="w-4 h-4 text-[#2EC486]" />
                  <span>Davet Kodu veya Bağlantı</span>
                </label>
                <input
                  id="srv-invite"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Örn: KORA2026"
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#15171C] border border-white/10 text-sm font-mono-nums uppercase text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
                />
                <p className="text-[11px] text-zinc-400">
                  Davet bağlantısını doğrudan buraya yapıştırabilir veya 8 haneli kodu yazabilirsiniz.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-all active:scale-95 cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`px-5 py-2 rounded-xl disabled:opacity-50 text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                tab === 'create'
                  ? 'bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10]'
                  : 'bg-[#2EC486] hover:bg-[#38D493] text-[#08120E]'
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
