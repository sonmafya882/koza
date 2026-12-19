import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AudioLines,
  Ban,
  BarChart3,
  Check,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Film,
  Hash,
  ImagePlus,
  Lock,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  Plus,
  RotateCcw,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  Channel,
  ChannelType,
  RolePermissions,
  ServerBan,
  ServerSummary,
  ServerVisibility,
  UserProfile,
} from '../types/chat';
import { SERVER_BANNER_PRESETS } from '../utils/bannerAssets';
import {
  canDeleteServer,
  DEFAULT_PROTECTED_SERVER_ID,
  DEFAULT_SERVER_BANNER_COLOR,
  isAdminEmail,
  makeServerInitials,
  matchesServerDeleteConfirmation,
  normalizeServerVisibility,
  sanitizeServerMemberLimit,
  SERVER_BANNER_SWATCHES,
  SERVER_MEMBER_LIMIT_PRESETS,
} from '../utils/chatLogic';
import { deleteServerInFirestore, updateServerInFirestore } from '../utils/firebaseData';
import { uploadProfileImageDataUrl } from '../utils/uploader';
import { Avatar } from './Avatar';
import { ServerRolesPanel } from './ServerRolesModal';

export type ServerSettingsTab = 'overview' | 'roles' | 'channels' | 'bans' | 'invites';

interface ServerSettingsModalProps {
  open: boolean;
  server: ServerSummary | null;
  members: UserProfile[];
  currentUser: UserProfile;
  actorPermissions?: RolePermissions;
  bannedMembers?: ServerBan[];
  voiceParticipantIds?: Set<string>;
  initialTab?: ServerSettingsTab;
  onClose: () => void;
  onServerUpdated?: (
    serverId: string,
    patch: {
      name: string;
      iconText: string;
      iconColor: string;
      avatarUrl: string | null;
      bannerUrl?: string | null;
      bannerColor?: string;
      description?: string;
      featured?: boolean;
      visibility?: ServerVisibility;
      memberLimit?: number | null;
    },
  ) => void;
  onServerDeleted?: (serverId: string) => void;
  onOpenCreateChannel?: (defaultType?: ChannelType) => void;
  onOpenChannelSettings?: (channel: Channel) => void;
  onSendInviteToCurrentChat?: (inviteCode: string) => Promise<void>;
  onKickFromVoice?: (targetUserId: string) => Promise<void> | void;
  onKickFromServer?: (targetUserId: string) => Promise<void> | void;
  onRequestBan?: (targetUser: UserProfile) => void;
  onUnbanMember?: (targetUserId: string) => Promise<void> | void;
  onCleanupDemoMembers?: () => Promise<{ removedMembers: number; removedMessages: number }>;
}

const SERVER_COLOR_SWATCHES = [
  '#E8A33D',
  '#2EC486',
  '#38BDF8',
  '#A78BFA',
  '#F43F5E',
  '#FB923C',
  '#14B8A6',
];

function renderChannelTypeIcon(type: ChannelType) {
  if (type === 'voice') return <AudioLines className="w-4 h-4 text-[var(--kora-secondary)]" />;
  if (type === 'media') return <Film className="w-4 h-4 text-[var(--kora-accent)]" />;
  if (type === 'announcement') return <Megaphone className="w-4 h-4 text-[var(--kora-accent)]" />;
  if (type === 'poll') return <BarChart3 className="w-4 h-4 text-[var(--kora-secondary)]" />;
  if (type === 'forum') return <MessagesSquare className="w-4 h-4 text-[var(--kora-accent)]" />;
  return <MessageSquareText className="w-4 h-4 text-zinc-300" />;
}

export function ServerSettingsModal({
  open,
  server,
  members,
  currentUser,
  actorPermissions,
  bannedMembers = [],
  voiceParticipantIds,
  initialTab = 'overview',
  onClose,
  onServerUpdated,
  onServerDeleted,
  onOpenCreateChannel,
  onOpenChannelSettings,
  onSendInviteToCurrentChat,
  onKickFromVoice,
  onKickFromServer,
  onRequestBan,
  onUnbanMember,
  onCleanupDemoMembers,
}: ServerSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<ServerSettingsTab>(initialTab);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [iconColor, setIconColor] = useState('#E8A33D');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [bannerColor, setBannerColor] = useState<string>(DEFAULT_SERVER_BANNER_COLOR);
  const [featured, setFeatured] = useState(true);
  const [visibility, setVisibility] = useState<ServerVisibility>('public');
  const [memberLimit, setMemberLimit] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [unbanningUid, setUnbanningUid] = useState<string | null>(null);

  useEffect(() => {
    if (open && server) {
      setActiveTab(initialTab);
      setName(server.name);
      setDescription(server.description || '');
      setIconColor(server.iconColor || '#E8A33D');
      setAvatarUrl(server.avatarUrl || null);
      setBannerUrl(server.bannerUrl || null);
      setBannerColor(server.bannerColor || DEFAULT_SERVER_BANNER_COLOR);
      setFeatured(server.featured !== false);
      setVisibility(normalizeServerVisibility(server.visibility));
      setMemberLimit(sanitizeServerMemberLimit(server.memberLimit));
      setFeedback(null);
      setCopiedKey(null);
      setConfirmDeleteOpen(false);
      setDeleteConfirmName('');
      setDeleting(false);
      setUnbanningUid(null);
    }
  }, [open, server?.id, initialTab]);

  if (!open || !server) return null;

  const isRootOwnerOrAdmin =
    server.ownerId === currentUser.id ||
    (server.id === DEFAULT_PROTECTED_SERVER_ID &&
      isAdminEmail(currentUser.email, Boolean(currentUser.emailVerified)));
  const canManageServer =
    isRootOwnerOrAdmin ||
    Boolean(actorPermissions?.administrator) ||
    Boolean(actorPermissions?.manageServer);
  const canManageChannels =
    isRootOwnerOrAdmin ||
    Boolean(actorPermissions?.administrator) ||
    Boolean(actorPermissions?.manageChannels);
  const canBanMembers =
    isRootOwnerOrAdmin ||
    Boolean(actorPermissions?.administrator) ||
    Boolean(actorPermissions?.banMembers);
  const allowDeleteServer = canDeleteServer(server, currentUser.id);
  const deleteMatchesName = matchesServerDeleteConfirmation(deleteConfirmName, server.name);

  const handleIconFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageServer) return;
    setFeedback(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'avatar');
      setAvatarUrl(dataUrl);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Sunucu simgesi yüklenemedi.',
      });
    }
  };

  const handleBannerFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageServer) return;
    setFeedback(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'banner');
      setBannerUrl(dataUrl);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Sunucu banner görseli yüklenemedi.',
      });
    }
  };

  const handleSaveOverview = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageServer || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await updateServerInFirestore(server.id, {
        name: name.trim(),
        description: description.trim(),
        iconColor,
        avatarUrl,
        bannerUrl,
        bannerColor,
        featured,
        visibility,
        memberLimit,
      });
      onServerUpdated?.(server.id, updated);
      setFeedback({ type: 'ok', text: 'Sunucu ayarları başarıyla kaydedildi.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Ayarlar güncellenemedi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteServer = async () => {
    if (!allowDeleteServer || !deleteMatchesName || deleting) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteServerInFirestore(currentUser, server);
      onServerDeleted?.(server.id);
      onClose();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Sunucu silinemedi.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${server.inviteCode}`
      : `?invite=${server.inviteCode}`;

  const handleCopy = async (kind: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const navItems: Array<{ id: ServerSettingsTab; label: string; icon: typeof Settings }> = [
    { id: 'overview', label: 'Genel Bakış', icon: Settings },
    { id: 'roles', label: 'Roller & Yetkiler', icon: Shield },
    { id: 'channels', label: 'Kanallar', icon: Hash },
    ...(canBanMembers ? [{ id: 'bans' as const, label: `Yasaklılar (${bannedMembers.length})`, icon: Ban }] : []),
    { id: 'invites', label: 'Davetler', icon: Share2 },
  ];

  const previewInitials = makeServerInitials(name || server.name);

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${server.name} Sunucu Ayarları`}
        data-testid="server-settings-modal"
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-4xl h-[90vh] max-h-[680px] rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl flex flex-col md:flex-row overflow-hidden"
        >
          {/* Left Navigation Rail (Desktop) */}
          <aside className="w-full md:w-60 bg-[#101216] border-b md:border-b-0 md:border-r border-white/[0.08] p-4 flex flex-col justify-between shrink-0">
            <div className="space-y-4">
              {/* Server identity mini-header */}
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl overflow-hidden flex items-center justify-center font-display font-bold text-sm text-white shrink-0 border border-white/10"
                    style={{ backgroundColor: iconColor }}
                  >
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={name || server.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{previewInitials}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#F5C56B]">
                      Sunucu Ayarları
                    </div>
                    <h2 className="font-display text-sm font-bold text-white truncate">
                      {name || server.name}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Sunucu ayarlarını kapat"
                  className="md:hidden p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tabs */}
              <nav className="flex md:flex-col gap-1 overflow-x-auto no-scrollbar">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#E8A33D] text-[#0C0D10]'
                          : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="hidden md:block pt-4 border-t border-white/[0.06] space-y-2 text-[11px] text-zinc-400">
              <div className="flex items-center justify-between">
                <span>Üyeler</span>
                <span className="font-mono-nums text-zinc-200">{members.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Kanallar</span>
                <span className="font-mono-nums text-zinc-200">{server.channels.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Roller</span>
                <span className="font-mono-nums text-zinc-200">{server.roles?.length ?? 0}</span>
              </div>
            </div>
          </aside>

          {/* Right Content Panel */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <div className="hidden md:flex px-6 py-4 bg-[#121418] border-b border-white/[0.08] items-center justify-between shrink-0">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  {navItems.find((i) => i.id === activeTab)?.label}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {activeTab === 'overview' && 'Sunucu adını, simgesini ve renk kimliğini düzenleyin.'}
                  {activeTab === 'roles' && 'Kurucu, Admin, Yönetici rolleri ve sesten atma / susturma / yasaklama yetkilerini ayarlayın.'}
                  {activeTab === 'channels' && 'Sunucudaki metin, medya, duyuru ve ses kanallarını yönetin.'}
                  {activeTab === 'bans' && 'Sunucudan yasaklanmış üyeleri görüntüleyin ve isterseniz yasağını kaldırın.'}
                  {activeTab === 'invites' && 'Topluluğunuza yeni üyeler çağırmak için davet paylaşın.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Sunucu ayarlarını kapat"
                className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              {activeTab === 'overview' && (
                <div className="space-y-6 max-w-xl">
                  <form onSubmit={handleSaveOverview} className="space-y-6">
                    {!canManageServer && (
                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
                        Bu sunucu için yönetici yetkiniz bulunmuyor. Yalnızca sunucu sahibi genel
                        ayarları değiştirebilir.
                      </div>
                    )}

                    {feedback && (
                      <div
                        role="status"
                        className={`px-3.5 py-2.5 rounded-xl border text-xs ${
                          feedback.type === 'ok'
                            ? 'bg-[#2EC486]/15 border-[#2EC486]/35 text-[#7CE5B5]'
                            : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                        }`}
                      >
                        {feedback.text}
                      </div>
                    )}

                    {/* Server Icon Preview & Upload */}
                    <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 flex flex-col sm:flex-row sm:items-center gap-4">
                      <div
                        className="w-20 h-20 rounded-2xl overflow-hidden flex items-center justify-center font-display font-bold text-2xl text-white shrink-0 border border-white/15 shadow-lg"
                        style={{ backgroundColor: iconColor }}
                      >
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={name || server.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{previewInitials}</span>
                        )}
                      </div>
                      <div className="space-y-2.5 flex-1 min-w-0">
                        <div>
                          <div className="text-xs font-semibold text-white">Sunucu Simgesi</div>
                          <p className="text-[11px] text-zinc-400">
                            Özel logo yükleyin veya baş harf rozetini kullanın.
                          </p>
                        </div>
                        {canManageServer && (
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="px-3 py-1.5 rounded-xl bg-[#1E222C] hover:bg-[#272C38] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors">
                              <Upload className="w-3.5 h-3.5 text-[#E8A33D]" />
                              <span>Görsel Yükle</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleIconFileChange}
                                className="hidden"
                              />
                            </label>
                            {avatarUrl && (
                              <button
                                type="button"
                                onClick={() => setAvatarUrl(null)}
                                className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 flex items-center gap-1.5 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Kaldır</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Server Name & Short Description */}
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="srv-settings-name"
                          className="block text-xs font-semibold text-zinc-300 mb-1.5"
                        >
                          Sunucu Adı
                        </label>
                        <input
                          id="srv-settings-name"
                          type="text"
                          maxLength={50}
                          disabled={!canManageServer}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="srv-settings-desc"
                          className="block text-xs font-semibold text-zinc-300 mb-1.5"
                        >
                          Sunucu Açıklaması
                        </label>
                        <textarea
                          id="srv-settings-desc"
                          rows={2}
                          maxLength={240}
                          disabled={!canManageServer}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Topluluğunu kısaca tanıt..."
                          className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)] resize-none"
                        />
                      </div>
                    </div>

                    {/* Server Banner (Kapak Fotoğrafı) */}
                    <div
                      data-testid="server-banner-settings-card"
                      className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Sunucu Bannerı (Kapak Görseli)
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            Kanal listesi üstünde ve Öne Çıkarılanlar vitrininde görünür.
                          </p>
                        </div>
                        {canManageServer && (
                          <div className="flex items-center gap-2">
                            <label className="px-3 py-1.5 rounded-xl bg-[#1E222C] hover:bg-[#272C38] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
                              <ImagePlus className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                              <span>Kapak Yükle</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleBannerFileChange}
                                className="hidden"
                              />
                            </label>
                            {bannerUrl && (
                              <button
                                type="button"
                                onClick={() => setBannerUrl(null)}
                                className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Kaldır</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div
                        className="relative h-28 rounded-xl overflow-hidden border border-white/10"
                        style={{ backgroundColor: bannerColor }}
                      >
                        {bannerUrl ? (
                          <img
                            src={bannerUrl}
                            alt={`${name || server.name} banner`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div
                            className="w-full h-full"
                            style={{
                              backgroundImage: `linear-gradient(135deg, ${bannerColor} 0%, ${iconColor}33 100%)`,
                            }}
                          />
                        )}
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
                        />
                        <div className="absolute inset-x-3.5 bottom-2.5 flex items-center gap-2.5">
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-bold text-xs text-white border border-white/20 shrink-0"
                            style={{ backgroundColor: iconColor }}
                          >
                            {avatarUrl ? (
                              <img
                                src={avatarUrl}
                                alt=""
                                className="w-full h-full object-cover rounded-lg"
                              />
                            ) : (
                              <span>{previewInitials}</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {name || server.name}
                            </div>
                            {description.trim() && (
                              <div className="text-[10px] text-zinc-300 truncate">
                                {description.trim()}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {canManageServer && (
                        <div className="space-y-2.5">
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
                                  className={`relative h-10 rounded-lg overflow-hidden border transition-all cursor-pointer ${
                                    selected
                                      ? 'border-[var(--kora-accent)] ring-2 ring-[var(--kora-accent-glow)]'
                                      : 'border-white/10 opacity-80 hover:opacity-100'
                                  }`}
                                >
                                  <img
                                    src={preset.url}
                                    alt={preset.label}
                                    className="w-full h-full object-cover"
                                  />
                                  {selected && (
                                    <span className="absolute right-1 bottom-1 w-3.5 h-3.5 rounded-full bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] flex items-center justify-center">
                                      <Check className="w-2.5 h-2.5" />
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-zinc-400 mr-1">Arka plan rengi:</span>
                            {SERVER_BANNER_SWATCHES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setBannerColor(c)}
                                aria-label={`Banner arka plan rengi ${c}`}
                                style={{ backgroundColor: c }}
                                className={`w-6 h-6 rounded-lg border transition-transform cursor-pointer ${
                                  bannerColor === c
                                    ? 'border-white scale-110'
                                    : 'border-white/15 opacity-80 hover:opacity-100'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Color Swatches */}
                    <div>
                      <span className="block text-xs font-semibold text-zinc-300 mb-2">
                        Tema ve Rozet Rengi
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {SERVER_COLOR_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            disabled={!canManageServer}
                            onClick={() => setIconColor(c)}
                            aria-label={`Sunucu rengi ${c}`}
                            style={{ backgroundColor: c }}
                            className={`w-8 h-8 rounded-xl transition-transform ${
                              iconColor === c ? 'ring-2 ring-white scale-105' : 'opacity-75 hover:opacity-100'
                            } disabled:cursor-not-allowed cursor-pointer`}
                          />
                        ))}
                        <input
                          type="color"
                          disabled={!canManageServer}
                          value={iconColor}
                          onChange={(e) => setIconColor(e.target.value)}
                          aria-label="Özel sunucu rengi"
                          className="w-8 h-8 rounded-xl bg-transparent border border-white/15 cursor-pointer disabled:opacity-50"
                        />
                      </div>
                    </div>

                    {/* Öne Çıkarılanlar Showcase Toggle & Member Limit */}
                    <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-4">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Compass className="w-4 h-4 text-[var(--kora-secondary)] shrink-0" />
                            <span className="text-xs font-semibold text-white">
                              Öne Çıkarılanlar Vitrini
                            </span>
                          </div>
                          <span
                            className={`text-[11px] font-semibold ${
                              featured ? 'text-[var(--kora-secondary)]' : 'text-zinc-400'
                            }`}
                          >
                            {featured ? 'Yayında' : 'Vitrinden Gizli'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            data-testid="featured-show-btn"
                            disabled={!canManageServer}
                            onClick={() => {
                              setFeatured(true);
                              setVisibility('public');
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-colors disabled:opacity-60 cursor-pointer ${
                              featured
                                ? 'bg-[var(--kora-secondary-soft)] border-[var(--kora-secondary)] text-white'
                                : 'bg-[#15171C] border-white/10 text-zinc-300'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-bold">
                              <Eye className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
                              <span>Öne Çıkarılanlarda Göster</span>
                            </div>
                            <p className="text-[10px] text-zinc-400 mt-1">
                              Sunucun keşif vitrininde listelenir ve kullanıcılar Katıl ile girebilir.
                            </p>
                          </button>

                          <button
                            type="button"
                            data-testid="featured-hide-btn"
                            disabled={!canManageServer}
                            onClick={() => {
                              setFeatured(false);
                              setVisibility('private');
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-colors disabled:opacity-60 cursor-pointer ${
                              !featured
                                ? 'bg-rose-500/15 border-rose-500/45 text-white'
                                : 'bg-[#15171C] border-white/10 text-zinc-300'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-bold">
                              <EyeOff className="w-3.5 h-3.5 text-rose-400" />
                              <span>Öne Çıkarılanlardan Kaldır</span>
                            </div>
                            <p className="text-[10px] text-zinc-400 mt-1">
                              Vitrin listesinden gizlenir; yalnızca davet koduyla katılım açık kalır.
                            </p>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                        <div className="flex items-center justify-between text-[11px] text-zinc-300">
                          <span>Maksimum Üye Kapasitesi</span>
                          <span className="font-mono-nums text-[#F8D082] font-semibold">
                            {memberLimit ? `${memberLimit} kişi` : 'Sınırsız'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {SERVER_MEMBER_LIMIT_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={!canManageServer}
                              onClick={() => setMemberLimit(preset)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-nums font-semibold disabled:opacity-50 cursor-pointer ${
                                memberLimit === preset
                                  ? 'bg-[#E8A33D] text-[#0C0D10]'
                                  : 'bg-[#15171C] border border-white/10 text-zinc-300'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={!canManageServer}
                            onClick={() => setMemberLimit(null)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold disabled:opacity-50 cursor-pointer ${
                              memberLimit === null
                                ? 'bg-[#2EC486] text-[#08120E]'
                                : 'bg-[#15171C] border border-white/10 text-zinc-300'
                            }`}
                          >
                            Sınırsız
                          </button>
                        </div>
                      </div>
                    </div>

                    {canManageServer && (
                      <div className="pt-2 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={onClose}
                          className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-colors"
                        >
                          Kapat
                        </button>
                        <motion.button
                          type="submit"
                          disabled={saving || deleting}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.96 }}
                          className="px-5 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-55 text-xs font-bold text-[#0C0D10] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{saving ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}</span>
                        </motion.button>
                      </div>
                    )}
                  </form>

                  {/* Server Deletion Section */}
                  {(allowDeleteServer ||
                    (canManageServer && server.id === DEFAULT_PROTECTED_SERVER_ID)) && (
                    <div className="pt-6 border-t border-white/[0.08] space-y-3">
                      {server.id === DEFAULT_PROTECTED_SERVER_ID ? (
                        <div className="flex items-center justify-between gap-3 py-1">
                          <div>
                            <div className="text-xs font-semibold text-zinc-300">Sunucuyu Sil</div>
                            <p className="text-[11px] text-zinc-500 mt-0.5">
                              Ana topluluk sunucusu kalıcı koruma altındadır ve silinemez.
                            </p>
                          </div>
                        </div>
                      ) : !confirmDeleteOpen ? (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold text-rose-300">Sunucuyu Sil</div>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              Sunucu, kanalları ve davet bağlantısı kalıcı olarak silinir.
                            </p>
                          </div>
                          <button
                            type="button"
                            data-testid="open-delete-server-confirm"
                            onClick={() => {
                              setConfirmDeleteOpen(true);
                              setDeleteConfirmName('');
                              setFeedback(null);
                            }}
                            className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-semibold text-rose-200 flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Sunucuyu Sil</span>
                          </button>
                        </div>
                      ) : (
                        <div className="p-4 rounded-2xl bg-rose-500/[0.08] border border-rose-500/30 space-y-3">
                          <div>
                            <div className="text-xs font-bold text-rose-200">
                              Sunucuyu kalıcı olarak silmek üzeresiniz
                            </div>
                            <p className="text-[11px] text-zinc-300 mt-1 leading-relaxed">
                              Onaylamak için sunucu adını (<strong className="text-white">{server.name}</strong>) aşağıya yazın. Bu işlem geri alınamaz.
                            </p>
                          </div>
                          <input
                            id="srv-delete-confirm-name"
                            data-testid="delete-server-confirm-input"
                            type="text"
                            value={deleteConfirmName}
                            onChange={(e) => setDeleteConfirmName(e.target.value)}
                            placeholder={server.name}
                            disabled={deleting}
                            aria-label="Silinecek sunucu adını onaylayın"
                            className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-rose-500/35 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={deleting}
                              onClick={() => {
                                setConfirmDeleteOpen(false);
                                setDeleteConfirmName('');
                              }}
                              className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              Vazgeç
                            </button>
                            <button
                              type="button"
                              data-testid="confirm-delete-server-btn"
                              disabled={!deleteMatchesName || deleting}
                              onClick={() => void handleDeleteServer()}
                              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{deleting ? 'Siliniyor...' : 'Evet, Sunucuyu Sil'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'roles' && (
                <ServerRolesPanel
                  server={server}
                  members={members}
                  currentUser={currentUser}
                  actorPermissions={actorPermissions}
                  voiceParticipantIds={voiceParticipantIds}
                  onKickFromVoice={onKickFromVoice}
                  onKickFromServer={onKickFromServer}
                  onRequestBan={onRequestBan}
                  onCleanupDemoMembers={onCleanupDemoMembers}
                  resetKey={open}
                />
              )}

              {activeTab === 'bans' && canBanMembers && (
                <div className="space-y-3 max-w-2xl">
                  {bannedMembers.length === 0 ? (
                    <div className="py-12 text-center rounded-2xl bg-[#0E1014] border border-white/[0.07] text-xs text-zinc-400">
                      Bu sunucuda yasaklı üye bulunmuyor.
                    </div>
                  ) : (
                    bannedMembers.map((ban) => (
                      <div
                        key={ban.uid}
                        className="p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={ban.displayName} avatarUrl={ban.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {ban.displayName}{' '}
                              <span className="font-normal text-zinc-400">@{ban.username}</span>
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {ban.reason ? `Sebep: ${ban.reason}` : 'Sebep belirtilmedi'} · Yasaklayan:{' '}
                              {ban.bannedByName}
                            </div>
                          </div>
                        </div>

                        {onUnbanMember && (
                          <button
                            type="button"
                            disabled={unbanningUid === ban.uid}
                            onClick={async () => {
                              setUnbanningUid(ban.uid);
                              try {
                                await onUnbanMember(ban.uid);
                              } finally {
                                setUnbanningUid(null);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#2EC486]/15 hover:bg-[#2EC486]/25 border border-[#2EC486]/35 text-[#7CE5B5] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{unbanningUid === ban.uid ? 'Kaldırılıyor...' : 'Yasağı Kaldır'}</span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'channels' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-zinc-400">
                      Toplam <strong className="text-white font-mono-nums">{server.channels.length}</strong> kanal aktif
                    </span>
                    {onOpenCreateChannel && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenCreateChannel('text');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Yeni Kanal Oluştur</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {server.channels.map((ch) => (
                      <div
                        key={ch.id}
                        className="p-3 rounded-xl bg-[#0E1014] border border-white/[0.07] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-[#181B22] border border-white/[0.06] flex items-center justify-center shrink-0">
                            {renderChannelTypeIcon(ch.type)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-sm font-semibold text-white truncate">
                                {ch.name}
                              </span>
                              {ch.readOnly && (
                                <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                              )}
                            </div>
                            <div className="text-xs text-zinc-400 truncate">
                              {ch.topic || 'Konu açıklaması eklenmemiş.'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wide">
                            {ch.type === 'voice'
                              ? ch.voiceLimit
                                ? `Ses · ${ch.voiceLimit} kişi`
                                : 'Ses · Sınırsız'
                              : ch.type === 'media'
                                ? 'Medya'
                                : ch.type === 'announcement'
                                  ? 'Duyuru'
                                  : ch.type === 'poll'
                                    ? 'Anket'
                                    : ch.type === 'forum'
                                      ? 'Forum'
                                      : 'Normal'}
                          </span>
                          {canManageChannels && onOpenChannelSettings && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenChannelSettings(ch);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#1A1D25] hover:bg-[#252A36] border border-white/10 text-[11px] font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer"
                            >
                              <Settings className="w-3 h-3" />
                              <span>Ayarlar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'invites' && (
                <div className="space-y-4 max-w-xl">
                  <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                      <Users className="w-4 h-4 text-[#2EC486]" />
                      <span>Sunucu Davet Kodu</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 px-4 py-3 rounded-xl bg-[#15171C] border border-white/10 font-mono-nums text-lg font-bold tracking-widest text-[#F5C56B]">
                        {server.inviteCode}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy('code', server.inviteCode)}
                        className="px-4 py-3 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {copiedKey === 'code' ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                        <span>{copiedKey === 'code' ? 'Kopyalandı' : 'Kopyala'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3">
                    <div className="text-xs font-semibold text-zinc-300">Doğrudan Katılım Linki</div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={inviteUrl}
                        aria-label="Sunucu davet bağlantısı"
                        className="flex-1 px-3 py-2 rounded-xl bg-[#15171C] border border-white/10 text-xs text-zinc-300 font-mono-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopy('link', inviteUrl)}
                        className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white shrink-0 cursor-pointer"
                      >
                        {copiedKey === 'link' ? 'Kopyalandı' : 'Linki Kopyala'}
                      </button>
                    </div>
                  </div>

                  {onSendInviteToCurrentChat && (
                    <button
                      type="button"
                      disabled={sendingInvite}
                      onClick={async () => {
                        setSendingInvite(true);
                        try {
                          await onSendInviteToCurrentChat(server.inviteCode);
                          onClose();
                        } finally {
                          setSendingInvite(false);
                        }
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-50 text-[#08120E] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>
                        {sendingInvite
                          ? 'Gönderiliyor...'
                          : 'Aktif Sohbete Davet Kartı Gönder'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
