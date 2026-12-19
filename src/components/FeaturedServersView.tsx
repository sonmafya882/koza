import { useMemo, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  BarChart3,
  Check,
  Compass,
  Crown,
  Film,
  Hash,
  Lock,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  Plus,
  Search,
  Shield,
  Sparkles,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  ChannelType,
  FeaturedServerEntry,
  ServerSummary,
  ShowcasePackageEntitlement,
} from '../types/chat';
import { pickDefaultBannerForServer } from '../utils/bannerAssets';
import {
  filterFeaturedServers,
  formatChannelTypeLabel,
  isShowcasePackageUnlocked,
} from '../utils/chatLogic';

interface FeaturedServersViewProps {
  featuredServers: FeaturedServerEntry[];
  joinedServers: ServerSummary[];
  showcasePackage: ShowcasePackageEntitlement | null;
  onJoinFeaturedServer: (entry: FeaturedServerEntry) => Promise<void>;
  onOpenJoinedServer: (serverId: string) => void;
  onActivateShowcasePackage: () => Promise<void>;
  onOpenCreateServer: () => void;
}

function renderSmallChannelIcon(type: ChannelType) {
  if (type === 'voice') return <AudioLines className="w-3.5 h-3.5 text-[var(--kora-secondary)] shrink-0" />;
  if (type === 'media') return <Film className="w-3.5 h-3.5 text-[var(--kora-accent)] shrink-0" />;
  if (type === 'announcement') return <Megaphone className="w-3.5 h-3.5 text-[var(--kora-accent)] shrink-0" />;
  if (type === 'poll') return <BarChart3 className="w-3.5 h-3.5 text-[var(--kora-secondary)] shrink-0" />;
  if (type === 'forum') return <MessagesSquare className="w-3.5 h-3.5 text-[var(--kora-accent)] shrink-0" />;
  return <MessageSquareText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
}

export function FeaturedServersView({
  featuredServers,
  joinedServers,
  showcasePackage,
  onJoinFeaturedServer,
  onOpenJoinedServer,
  onActivateShowcasePackage,
  onOpenCreateServer,
}: FeaturedServersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [purchasingPackage, setPurchasingPackage] = useState(false);
  const [joiningServerId, setJoiningServerId] = useState<string | null>(null);
  const [inspectedServerId, setInspectedServerId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const packageUnlocked = isShowcasePackageUnlocked(showcasePackage);

  const joinedIdSet = useMemo(
    () => new Set(joinedServers.map((s) => s.id)),
    [joinedServers],
  );

  const visibleEntries = useMemo(
    () => filterFeaturedServers(featuredServers, searchQuery, packageUnlocked),
    [featuredServers, searchQuery, packageUnlocked],
  );

  const inspectedEntry = useMemo(
    () => featuredServers.find((e) => e.serverId === inspectedServerId) ?? null,
    [featuredServers, inspectedServerId],
  );

  const handleJoinClick = async (entry: FeaturedServerEntry) => {
    if (joinedIdSet.has(entry.serverId)) {
      onOpenJoinedServer(entry.serverId);
      return;
    }
    setErrorMsg(null);
    setJoiningServerId(entry.serverId);
    try {
      await onJoinFeaturedServer(entry);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sunucuya katılınamadı.');
    } finally {
      setJoiningServerId(null);
    }
  };

  const handlePurchasePackage = async () => {
    if (purchasingPackage) return;
    setErrorMsg(null);
    setPurchasingPackage(true);
    try {
      await onActivateShowcasePackage();
      setPackageModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Keşif paketi etkinleştirilemedi.');
    } finally {
      setPurchasingPackage(false);
    }
  };

  return (
    <div
      data-testid="featured-servers-view"
      className="flex-1 flex flex-col min-h-0 bg-[var(--kora-canvas)] overflow-y-auto"
    >
      {/* Top Showcase Hero Strip */}
      <div className="px-5 sm:px-8 py-6 border-b border-[var(--kora-hairline)] bg-[var(--kora-header)]/70">
        <div className="max-w-6xl mx-auto space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[var(--kora-accent-soft)] border border-[var(--kora-accent-ring)] flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-[var(--kora-accent)]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                    Öne Çıkarılan Sunucular
                  </h2>
                  {packageUnlocked && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--kora-secondary)]">
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Tam Liste Açık</span>
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                  Kora’daki tüm toplulukları tek ekranda keşfet, tek tıkla katıl veya kendi sunucunu oluştur.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={packageUnlocked ? 'Sunucu, kanal veya rol ara...' : 'Sunucu ara...'}
                  aria-label="Öne çıkarılan sunucularda ara"
                  className="w-full sm:w-56 pl-8.5 pr-3 py-2 rounded-xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                />
              </div>
              <button
                type="button"
                onClick={onOpenCreateServer}
                className="px-3.5 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sunucu Kur</span>
              </button>
            </div>
          </div>

          {/* Kora Keşif Paketi Banner (Shown prominently until unlocked) */}
          {!packageUnlocked && (
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[var(--kora-surface)] via-[var(--kora-elevated)] to-[var(--kora-surface)] border border-[var(--kora-accent-ring)] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] flex items-center justify-center shrink-0 shadow-lg">
                  <Crown className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm sm:text-base font-bold text-white">
                      Kora Keşif Paketi
                    </h3>
                    <span className="text-[11px] font-semibold text-[var(--kora-accent)]">
                      · Tam İçerik Kilidi
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                    Şu anda sunucuların yalnızca kapak fotoğrafı, adı ve Katıl butonu görünür. Paketi aldığında
                    sunucudaki tüm metin, sesli oda (kişi limitleriyle), forum, duyuru kanalları ve roller
                    tam liste olarak açılır.
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="open-showcase-package-btn"
                onClick={() => setPackageModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-[0_8px_24px_-8px_var(--kora-accent-glow)] transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Paketi Satın Al ve Aç</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center justify-between gap-2"
            >
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Hatayı kapat"
                className="p-1 rounded hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Featured Server Cards Grid */}
      <div className="p-5 sm:p-8 flex-1">
        <div className="max-w-6xl mx-auto">
          {visibleEntries.length === 0 ? (
            <div className="py-16 px-6 rounded-2xl border border-[var(--kora-hairline)] bg-[var(--kora-surface)] text-center space-y-3">
              <Compass className="w-10 h-10 text-zinc-500 mx-auto" />
              <h3 className="font-display text-base font-bold text-white">
                {searchQuery ? 'Aramayla eşleşen sunucu bulunamadı' : 'Henüz öne çıkarılan sunucu yok'}
              </h3>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                Yeni bir sunucu oluşturduğunda otomatik olarak burada sergilenir.
              </p>
              <button
                type="button"
                onClick={onOpenCreateServer}
                className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>İlk Sunucunu Oluştur</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {visibleEntries.map((entry) => {
                const isJoined = joinedIdSet.has(entry.serverId);
                const isBusy = joiningServerId === entry.serverId;
                const coverUrl =
                  entry.bannerUrl || pickDefaultBannerForServer(entry.serverId).url;

                return (
                  <motion.article
                    key={entry.serverId}
                    data-testid={`featured-server-card-${entry.serverId}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    className="rounded-2xl overflow-hidden bg-[var(--kora-surface)] border border-[var(--kora-hairline)] hover:border-white/20 flex flex-col transition-colors shadow-lg"
                  >
                    {/* Cover Photo */}
                    <div
                      className="relative h-36 w-full overflow-hidden shrink-0"
                      style={{ backgroundColor: entry.bannerColor }}
                    >
                      <img
                        src={coverUrl}
                        alt={`${entry.name} kapak görseli`}
                        className="w-full h-full object-cover"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[var(--kora-surface)] via-black/35 to-transparent"
                      />

                      {/* Floating server emblem */}
                      <div className="absolute left-4 bottom-3 flex items-end gap-3 right-4">
                        <div
                          className="w-12 h-12 rounded-2xl overflow-hidden border-2 border-[var(--kora-surface)] shadow-xl flex items-center justify-center font-display font-bold text-base shrink-0"
                          style={{ backgroundColor: entry.iconColor }}
                        >
                          {entry.avatarUrl ? (
                            <img
                              src={entry.avatarUrl}
                              alt={entry.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-[#0A0D14]">{entry.iconText}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 pb-0.5">
                          <h3 className="font-display text-base font-bold text-white truncate drop-shadow">
                            {entry.name}
                          </h3>
                        </div>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                      {packageUnlocked ? (
                        <div className="space-y-3">
                          {entry.description && (
                            <p className="text-xs text-zinc-300 line-clamp-2 leading-relaxed">
                              {entry.description}
                            </p>
                          )}
                          <div className="flex items-center gap-3 text-[11px] text-zinc-400 font-mono-nums">
                            <span className="inline-flex items-center gap-1 text-zinc-200">
                              <Users className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
                              {entry.memberCount} üye
                            </span>
                            <span>·</span>
                            <span>{entry.channelsSummary.length} oda</span>
                            <span>·</span>
                            <span>{entry.rolesSummary.length} rol</span>
                          </div>

                          {/* Preview of channels inside server */}
                          {entry.channelsSummary.length > 0 && (
                            <div className="space-y-1 pt-1">
                              {entry.channelsSummary.slice(0, 4).map((ch) => (
                                <div
                                  key={ch.id}
                                  className="px-2.5 py-1.5 rounded-lg bg-[var(--kora-canvas)]/70 border border-white/[0.05] flex items-center justify-between gap-2 text-xs text-zinc-200"
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    {renderSmallChannelIcon(ch.type)}
                                    <span className="truncate">{ch.name}</span>
                                  </span>
                                  <span className="text-[10px] text-zinc-500 font-mono-nums shrink-0">
                                    {ch.type === 'voice' && ch.voiceLimit
                                      ? `${ch.voiceLimit} kişi`
                                      : formatChannelTypeLabel(ch.type)}
                                  </span>
                                </div>
                              ))}
                              {entry.channelsSummary.length > 4 && (
                                <div className="text-[11px] text-zinc-400 pl-1">
                                  +{entry.channelsSummary.length - 4} oda daha
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <Lock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            <span className="truncate">Tam içerik Keşif Paketi ile açılır</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setPackageModalOpen(true)}
                            className="text-[var(--kora-accent)] hover:underline text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Paketi Aç
                          </button>
                        </div>
                      )}

                      {/* Action Footer */}
                      <div className="flex items-center gap-2 pt-2 border-t border-[var(--kora-hairline)]">
                        {packageUnlocked && (
                          <button
                            type="button"
                            data-testid={`inspect-server-btn-${entry.serverId}`}
                            onClick={() => setInspectedServerId(entry.serverId)}
                            className="px-3 py-2 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-xs font-semibold text-zinc-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            Tam Liste
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`join-featured-btn-${entry.serverId}`}
                          disabled={isBusy}
                          onClick={() => void handleJoinClick(entry)}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-55 ${
                            isJoined
                              ? 'bg-[var(--kora-secondary-soft)] hover:opacity-90 border border-[var(--kora-secondary)]/40 text-white'
                              : 'bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)]'
                          }`}
                        >
                          {isBusy ? (
                            <span>Katılıyor...</span>
                          ) : isJoined ? (
                            <>
                              <span>Sunucuya Git</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <span>Katıl</span>
                          )}
                        </button>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Kora Keşif Paketi Checkout / Unlock Modal */}
      {packageModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kora Keşif Paketi"
          data-testid="showcase-package-modal"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-md rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-2xl overflow-hidden"
          >
            <div className="p-5 bg-gradient-to-br from-[var(--kora-accent-soft)] via-[var(--kora-header)] to-[var(--kora-surface)] border-b border-[var(--kora-hairline)] flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Kora Keşif Paketi
                  </h3>
                  <p className="text-xs text-zinc-300">
                    Öne Çıkarılanlar tam sunucu inceleme paketi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPackageModalOpen(false)}
                aria-label="Kapat"
                className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <ul className="space-y-2.5 text-xs text-zinc-200">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[var(--kora-secondary)] shrink-0 mt-0.5" />
                  <span>Her sunucunun tüm metin, medya, duyuru, anket ve forum kanallarını tam liste halinde gör.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[var(--kora-secondary)] shrink-0 mt-0.5" />
                  <span>Sesli odaların kişi kapasite sınırlarını katılmadan incele.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[var(--kora-secondary)] shrink-0 mt-0.5" />
                  <span>Sunucu rollerini, açıklamalarını ve aktif üye sayılarını görüntüle.</span>
                </li>
              </ul>

              <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-white">Stüdyo Keşif Erişimi</div>
                  <div className="text-[11px] text-zinc-400">Hesabına kalıcı olarak tanımlanır</div>
                </div>
                <span className="font-display text-sm font-bold text-[var(--kora-accent)]">
                  Anında Aç
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPackageModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  data-testid="unlock-showcase-package-btn"
                  disabled={purchasingPackage}
                  onClick={() => void handlePurchasePackage()}
                  className="px-5 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-55 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{purchasingPackage ? 'Açılıyor...' : 'Paketi Satın Al'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Full Server Breakdown Inspector Modal (Unlocked by Package) */}
      {packageUnlocked && inspectedEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${inspectedEntry.name} tam içerik listesi`}
          data-testid="featured-server-inspector"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-2xl max-h-[88vh] rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Cover Banner */}
            <div
              className="relative h-36 shrink-0"
              style={{ backgroundColor: inspectedEntry.bannerColor }}
            >
              <img
                src={
                  inspectedEntry.bannerUrl ||
                  pickDefaultBannerForServer(inspectedEntry.serverId).url
                }
                alt={inspectedEntry.name}
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[var(--kora-surface)] via-black/45 to-black/25"
              />
              <button
                type="button"
                onClick={() => setInspectedServerId(null)}
                aria-label="İncelemeyi kapat"
                className="absolute top-3 right-3 p-2 rounded-xl bg-black/55 hover:bg-black/75 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute left-5 bottom-3 right-5 flex items-end gap-3.5">
                <div
                  className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[var(--kora-surface)] flex items-center justify-center font-display font-bold text-lg shrink-0"
                  style={{ backgroundColor: inspectedEntry.iconColor }}
                >
                  {inspectedEntry.avatarUrl ? (
                    <img
                      src={inspectedEntry.avatarUrl}
                      alt={inspectedEntry.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[#0A0D14]">{inspectedEntry.iconText}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-lg font-bold text-white truncate">
                    {inspectedEntry.name}
                  </h3>
                  <div className="text-xs text-zinc-300 font-mono-nums">
                    {inspectedEntry.memberCount} üye · {inspectedEntry.channelsSummary.length} oda ·{' '}
                    {inspectedEntry.rolesSummary.length} rol
                  </div>
                </div>
              </div>
            </div>

            {/* Full Breakdown Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {inspectedEntry.description && (
                <div className="p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-zinc-300 leading-relaxed">
                  {inspectedEntry.description}
                </div>
              )}

              {/* All Channels */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <Hash className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                  <span>Sunucudaki Tüm Odalar ({inspectedEntry.channelsSummary.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inspectedEntry.channelsSummary.map((ch) => (
                    <div
                      key={ch.id}
                      className="p-2.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex items-start justify-between gap-2"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <div className="mt-0.5">{renderSmallChannelIcon(ch.type)}</div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                            <span className="truncate">{ch.name}</span>
                            {ch.readOnly && <Lock className="w-3 h-3 text-zinc-400 shrink-0" />}
                          </div>
                          {ch.topic && (
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">{ch.topic}</p>
                          )}
                        </div>
                      </div>
                      <span className="text-[10px] text-zinc-400 font-mono-nums shrink-0">
                        {ch.type === 'voice' && ch.voiceLimit
                          ? `${ch.voiceLimit} kişi`
                          : formatChannelTypeLabel(ch.type)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Roles */}
              {inspectedEntry.rolesSummary.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                    <Shield className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
                    <span>Roller ({inspectedEntry.rolesSummary.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {inspectedEntry.rolesSummary.map((role) => (
                      <span
                        key={role.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-zinc-200"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: role.color }}
                        />
                        <span>{role.name}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--kora-hairline)] bg-[var(--kora-header)] flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-zinc-400 font-mono-nums">
                Davet Kodu: <strong className="text-white">{inspectedEntry.inviteCode}</strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInspectedServerId(null)}
                  className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 cursor-pointer"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  disabled={joiningServerId === inspectedEntry.serverId}
                  onClick={() => {
                    void handleJoinClick(inspectedEntry);
                    setInspectedServerId(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>
                    {joinedIdSet.has(inspectedEntry.serverId) ? 'Sunucuya Git' : 'Katıl'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
