import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AudioLines,
  BarChart3,
  Check,
  Compass,
  Film,
  Gamepad2,
  Globe,
  Hash,
  KeyRound,
  Lock,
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
  ServerVisibility,
  UserProfile,
} from '../types/chat';
import {
  isPublicCommunityThresholdMet,
  makeServerInitials,
  PUBLIC_DIRECTORY_MIN_MEMBERS,
  sanitizeChannelNameSlug,
  sanitizeServerMemberLimit,
  sanitizeVoiceLimit,
  SERVER_MEMBER_LIMIT_PRESETS,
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
  if (id === 'gaming') return <Gamepad2 className="w-4 h-4 text-[#2EC486]" />;
  if (id === 'studio') return <Palette className="w-4 h-4 text-[#38BDF8]" />;
  if (id === 'friends') return <Users className="w-4 h-4 text-rose-400" />;
  return <Compass className="w-4 h-4 text-[#E8A33D]" />;
}

function renderChannelGlyph(type: ChannelType) {
  if (type === 'voice') return <AudioLines className="w-3.5 h-3.5 text-[#2EC486] shrink-0" />;
  if (type === 'announcement') return <Megaphone className="w-3.5 h-3.5 text-[#E8A33D] shrink-0" />;
  if (type === 'poll') return <BarChart3 className="w-3.5 h-3.5 text-[#2EC486] shrink-0" />;
  if (type === 'forum') return <MessagesSquare className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />;
  if (type === 'media') return <Film className="w-3.5 h-3.5 text-[#E8A33D] shrink-0" />;
  return <Hash className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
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
  const [starterChannels, setStarterChannels] = useState<StarterChannelDraft[]>(
    () => SERVER_TEMPLATES[0].channels.map((c) => ({ ...c })),
  );
  const [visibility, setVisibility] = useState<ServerVisibility>('private');
  const [memberLimit, setMemberLimit] = useState<number | null>(
    SERVER_TEMPLATES[0].defaultMemberLimit,
  );
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialInviteCode ? 'join' : initialTab);
      setInviteCode(initialInviteCode || '');
      setTemplateId('community');
      setStarterChannels(SERVER_TEMPLATES[0].channels.map((c) => ({ ...c })));
      setVisibility('private');
      setMemberLimit(SERVER_TEMPLATES[0].defaultMemberLimit);
      setError(null);
    }
  }, [open, initialTab, initialInviteCode]);

  if (!open) return null;

  const activeTemplate =
    SERVER_TEMPLATES.find((t) => t.id === templateId) ?? SERVER_TEMPLATES[0];

  const handleSelectTemplate = (tpl: ServerTemplatePreset) => {
    setTemplateId(tpl.id);
    setStarterChannels(tpl.channels.map((c) => ({ ...c })));
    setMemberLimit(tpl.defaultMemberLimit);
    if (
      visibility === 'public' &&
      !isPublicCommunityThresholdMet(tpl.defaultMemberLimit)
    ) {
      setMemberLimit(PUBLIC_DIRECTORY_MIN_MEMBERS);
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

  const handleSelectVisibility = (nextVisibility: ServerVisibility) => {
    setVisibility(nextVisibility);
    if (nextVisibility === 'public' && !isPublicCommunityThresholdMet(memberLimit)) {
      setMemberLimit(PUBLIC_DIRECTORY_MIN_MEMBERS);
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
            visibility,
            memberLimit,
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
  const publicThresholdOk = isPublicCommunityThresholdMet(memberLimit);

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
          tab === 'create' ? 'max-w-4xl' : 'max-w-md'
        } max-h-[92vh] rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl flex flex-col overflow-hidden`}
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
                  ? 'Şablonunu seç, başlangıç odalarını ve ses limitlerini düzenle; simge ve rengi ayarlardan kişiselleştir.'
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
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Live Preview Column */}
              <div className="lg:col-span-5 space-y-4">
                <div
                  className="rounded-2xl border border-white/10 bg-[#0E1014] overflow-hidden"
                  style={{
                    backgroundImage: `radial-gradient(circle at top right, ${activeTemplate.defaultColor}24, transparent 60%)`,
                  }}
                >
                  <div className="p-4 border-b border-white/[0.07] flex items-center gap-3.5">
                    <div
                      className="w-13 h-13 rounded-2xl overflow-hidden flex items-center justify-center font-display font-bold text-lg shrink-0 border border-white/15 shadow-lg"
                      style={{ backgroundColor: activeTemplate.defaultColor }}
                    >
                      <span className="text-[#0C0D10]">{previewInitials}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Canlı Önizleme
                      </div>
                      <div className="font-display text-base font-bold text-white truncate">
                        {previewName}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="text-[11px] text-zinc-300">{activeTemplate.title}</span>
                        <span className="text-zinc-600">·</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            visibility === 'public'
                              ? 'bg-[#2EC486]/15 text-[#7CE5B5] border border-[#2EC486]/35'
                              : 'bg-white/[0.06] text-zinc-300 border border-white/10'
                          }`}
                        >
                          {visibility === 'public' ? (
                            <Globe className="w-2.5 h-2.5" />
                          ) : (
                            <Lock className="w-2.5 h-2.5" />
                          )}
                          <span>
                            {visibility === 'public'
                              ? `Açık (${memberLimit ?? 'Sınırsız'})`
                              : 'Özel · Davet Kodu'}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Starter channels live summary */}
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400">
                      <span>Başlangıç Odaları ({starterChannels.length})</span>
                      <span className="text-zinc-500 font-normal">Sağdan düzenleyebilirsiniz</span>
                    </div>
                    <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                      {starterChannels.map((ch, idx) => (
                        <div
                          key={`${ch.name}-${idx}`}
                          className="px-2.5 py-1.5 rounded-lg bg-[#15181F] border border-white/[0.05] flex items-center justify-between gap-2 text-xs text-zinc-200"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {renderChannelGlyph(ch.type)}
                            <span className="truncate">{ch.name || `oda-${idx + 1}`}</span>
                          </div>
                          {ch.type === 'voice' && (
                            <span className="text-[10px] font-mono-nums text-[#7CE5B5] shrink-0">
                              {ch.voiceLimit ? `${ch.voiceLimit} kişi` : 'Sınırsız'}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Settings delegation info */}
                <div className="p-3.5 rounded-2xl bg-[#0E1014] border border-white/[0.08] space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-200">
                    Simge, Renk ve Davet Linki
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Sunucunuz oluşturulduktan sonra özel sunucu simgesi, tema rengi ve kalıcı davet kodunuzu{' '}
                    <strong className="text-[#F8D082]">Sunucu Ayarları</strong> panelinden düzenleyebilirsiniz.
                  </p>
                </div>
              </div>

              {/* Right Configuration Column */}
              <div className="lg:col-span-7 space-y-4">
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
                    placeholder="Örn: Kora Turnuva Arenası"
                    autoFocus
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>

                {/* Starter Templates */}
                <div>
                  <span className="block text-xs font-semibold text-zinc-300 mb-2">
                    Başlangıç Şablonu Seçin
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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

                {/* Privacy & 250+ Member Capacity */}
                <div className="p-3.5 rounded-2xl bg-[#0E1014] border border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-200">
                      Erişim &amp; Görünürlük
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      250+ üye hedefi açık toplulukları destekler
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="server-visibility-private"
                      onClick={() => handleSelectVisibility('private')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        visibility === 'private'
                          ? 'bg-[#E8A33D]/14 border-[#E8A33D] text-white'
                          : 'bg-[#15171C] border-white/10 text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Lock className="w-3.5 h-3.5 text-[#E8A33D]" />
                        <span>Özel Sunucu (Varsayılan)</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 mt-1">
                        Dışarıdan doğrudan görünmez; yalnızca davet kodu olanlar katılır.
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="server-visibility-public"
                      onClick={() => handleSelectVisibility('public')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        visibility === 'public'
                          ? 'bg-[#2EC486]/14 border-[#2EC486] text-white'
                          : 'bg-[#15171C] border-white/10 text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Globe className="w-3.5 h-3.5 text-[#2EC486]" />
                        <span>Açık Topluluk (250+)</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 mt-1">
                        250 kişi üstü büyük sunucu ve turnuvalar için açık topluluk modu.
                      </p>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-zinc-300">
                      <span>Üye Kapasitesi Hedefi</span>
                      <span className="font-mono-nums text-[#F8D082] font-semibold">
                        {memberLimit ? `${memberLimit} kişi` : 'Sınırsız'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SERVER_MEMBER_LIMIT_PRESETS.map((preset) => {
                        const active = memberLimit === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setMemberLimit(preset)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-nums font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#E8A33D] text-[#0C0D10]'
                                : 'bg-[#15171C] border border-white/10 text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setMemberLimit(null)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          memberLimit === null
                            ? 'bg-[#2EC486] text-[#08120E]'
                            : 'bg-[#15171C] border border-white/10 text-zinc-300 hover:border-white/20'
                        }`}
                      >
                        Sınırsız
                      </button>
                    </div>
                    {visibility === 'public' && !publicThresholdOk && (
                      <p className="text-[11px] text-amber-300">
                        Açık topluluk görünürlüğü için kapasite en az {PUBLIC_DIRECTORY_MIN_MEMBERS} kişi olmalıdır.
                      </p>
                    )}
                  </div>
                </div>

                {/* Editable Starter Rooms */}
                <div className="p-3.5 rounded-2xl bg-[#0E1014] border border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-zinc-200">
                        Başlangıç Odalarını Düzenle
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Oda adlarını, türlerini ve sesli katılım limitlerini (kişi sayısı) ayarlayın.
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="add-starter-room-btn"
                      onClick={handleAddRoom}
                      disabled={starterChannels.length >= 12}
                      className="px-2.5 py-1 rounded-lg bg-[#1D2029] hover:bg-[#272C38] disabled:opacity-45 border border-white/10 text-[11px] font-semibold text-[#F8D082] flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Oda Ekle</span>
                    </button>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {starterChannels.map((ch, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded-xl bg-[#15171C] border border-white/[0.07] flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          value={ch.name}
                          maxLength={36}
                          onChange={(e) => handleChangeRoom(idx, { name: e.target.value })}
                          aria-label={`Oda ${idx + 1} adı`}
                          placeholder="oda-adi"
                          className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-[#0C0D10] border border-white/10 text-xs text-white focus:outline-none focus-visible:ring-1 focus-visible:ring-[#E8A33D]"
                        />
                        <select
                          value={ch.type}
                          aria-label={`Oda ${idx + 1} türü`}
                          onChange={(e) =>
                            handleChangeRoom(idx, { type: e.target.value as ChannelType })
                          }
                          className="px-2 py-1.5 rounded-lg bg-[#0C0D10] border border-white/10 text-xs text-zinc-200 focus:outline-none"
                        >
                          <option value="text">Metin</option>
                          <option value="voice">Sesli</option>
                          <option value="announcement">Duyuru</option>
                          <option value="poll">Anket</option>
                          <option value="forum">Forum</option>
                          <option value="media">Medya</option>
                        </select>
                        {ch.type === 'voice' && (
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-zinc-400">Limit:</span>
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
                              className="w-16 px-2 py-1.5 rounded-lg bg-[#0C0D10] border border-white/10 text-xs font-mono-nums text-[#7CE5B5] placeholder:text-zinc-500 focus:outline-none"
                            />
                          </div>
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
              data-testid="server-submit-btn"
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
