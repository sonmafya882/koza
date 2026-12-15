import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  Copy,
  Disc3,
  ExternalLink,
  Link2,
  ListMusic,
  LogOut,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { UseSpotifyPlayerResult } from '../hooks/useSpotifyPlayer';
import {
  canInteractWithSpotifyHandle,
  CURATED_SPOTIFY_PRESETS,
  formatTrackDuration,
  shouldOpenRightEdgeDrawer,
  SPOTIFY_FEATURE_UNAVAILABLE,
  SPOTIFY_UNAVAILABLE_LABEL,
  type SpotifyTrack,
} from '../utils/spotifyHelpers';

interface SpotifyEdgeDrawerProps {
  open: boolean;
  showEdgeHandle: boolean;
  unavailable?: boolean;
  spotify: UseSpotifyPlayerResult;
  onOpenChange: (open: boolean) => void;
  onOpenSpotifySettings: () => void;
}

function SpotifyLogoSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 1.5C6.201 1.5 1.5 6.201 1.5 12S6.201 22.5 12 22.5 22.5 17.799 22.5 12 17.799 1.5 12 1.5zm4.815 15.146a.748.748 0 0 1-1.03.249c-2.82-1.723-6.37-2.113-10.55-1.158a.75.75 0 0 1-.334-1.462c4.575-1.046 8.499-.596 11.665 1.339a.75.75 0 0 1 .249 1.032zm1.471-3.272a.937.937 0 0 1-1.288.309c-3.228-1.984-8.149-2.559-11.966-1.4a.938.938 0 1 1-.545-1.795c4.36-1.324 9.782-.683 13.49 1.596a.937.937 0 0 1 .309 1.29zm.126-3.407c-3.87-2.299-10.256-2.51-13.951-1.388a1.125 1.125 0 1 1-.654-2.153c4.242-1.288 11.294-1.04 15.75 1.606a1.125 1.125 0 0 1-1.145 1.935z" />
    </svg>
  );
}

const DRAWER_WIDTH = 400;

export function SpotifyEdgeDrawer({
  open,
  showEdgeHandle,
  unavailable = SPOTIFY_FEATURE_UNAVAILABLE,
  spotify,
  onOpenChange,
  onOpenSpotifySettings,
}: SpotifyEdgeDrawerProps) {
  const [libraryTab, setLibraryTab] = useState<'search' | 'playlists' | 'recent'>('search');
  const [searchInput, setSearchInput] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState<number | null>(null);
  const [failedArtUrls, setFailedArtUrls] = useState<Set<string>>(() => new Set());
  const canOpenHandle = canInteractWithSpotifyHandle(showEdgeHandle, unavailable);
  const drawerOpen = !unavailable && open;

  const dragMetaRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    lastTime: number;
    velocityLeft: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, onOpenChange]);

  const handleEdgePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!canOpenHandle) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const now = performance.now();
    dragMetaRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: now,
      velocityLeft: 0,
      moved: false,
    };
    setDragOffsetPx(0);
  };

  useEffect(() => {
    if (dragOffsetPx === null) return;

    const handleMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta || e.pointerId !== meta.pointerId) return;
      const now = performance.now();
      const dt = Math.max(8, now - meta.lastTime);
      const deltaLeft = Math.max(0, meta.startX - e.clientX);
      const instantVel = (meta.lastX - e.clientX) / dt;
      meta.lastX = e.clientX;
      meta.lastTime = now;
      meta.velocityLeft = instantVel;
      if (deltaLeft > 6) meta.moved = true;
      setDragOffsetPx(Math.min(DRAWER_WIDTH, deltaLeft));
    };

    const handleUp = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta || e.pointerId !== meta.pointerId) return;
      const finalDeltaLeft = Math.max(0, meta.startX - e.clientX);
      const shouldOpen = shouldOpenRightEdgeDrawer(finalDeltaLeft, meta.velocityLeft);
      const wasTap = !meta.moved;
      dragMetaRef.current = null;
      setDragOffsetPx(null);
      if (shouldOpen || wasTap) {
        onOpenChange(true);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragOffsetPx !== null, onOpenChange]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setLibraryTab('search');
    void spotify.searchTracks(searchInput);
  };

  const handleEmbedSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (spotify.openEmbedByInput(linkInput)) {
      setLinkInput('');
    }
  };

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(spotify.redirectUri);
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const renderTrackRow = (track: SpotifyTrack) => {
    const isCurrent = spotify.currentTrackDisplay?.id === track.id;
    const showArt = Boolean(track.albumArt && !failedArtUrls.has(track.albumArt));
    return (
      <button
        key={track.id}
        type="button"
        onClick={() => void spotify.playTrack(track)}
        className={`w-full px-3 py-2 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer group ${
          isCurrent
            ? 'bg-[#1DB954]/15 border border-[#1DB954]/35'
            : 'hover:bg-white/[0.05] border border-transparent'
        }`}
      >
        <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#1A1E26] border border-white/[0.08] shrink-0 flex items-center justify-center relative">
          {showArt ? (
            <img
              src={track.albumArt!}
              alt={track.albumName || track.name}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedArtUrls((prev) => new Set(prev).add(track.albumArt!))
              }
              className="w-full h-full object-cover"
            />
          ) : (
            <Music2 className="w-4 h-4 text-zinc-500" />
          )}
          <span
            className={`absolute inset-0 bg-black/55 flex items-center justify-center transition-opacity ${
              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <Play className="w-4 h-4 text-[#1DB954] fill-[#1DB954]" />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div
            className={`text-xs font-semibold truncate ${
              isCurrent ? 'text-[#5CE08A]' : 'text-zinc-100'
            }`}
          >
            {track.name}
          </div>
          <div className="text-[11px] text-zinc-400 truncate flex items-center gap-1.5 mt-0.5">
            <span className="truncate">{track.artists}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-nums shrink-0">{formatTrackDuration(track.durationMs)}</span>
          </div>
        </div>
      </button>
    );
  };

  const activeTrack = spotify.currentTrackDisplay;
  const activePlaying = spotify.previewTrack
    ? spotify.previewPlaying
    : Boolean(spotify.playbackState?.isPlaying);
  const activeProgressMs = spotify.previewTrack
    ? spotify.previewProgressMs
    : spotify.playbackState?.progressMs ?? 0;
  const activeDurationMs = spotify.previewTrack
    ? 30_000
    : spotify.playbackState?.durationMs ?? activeTrack?.durationMs ?? 0;

  return (
    <>
      {/* Collapsed Right-Edge Mini Spotify Logo Handle */}
      {showEdgeHandle && !drawerOpen && (
        unavailable ? (
          <button
            type="button"
            disabled
            aria-disabled="true"
            data-testid="spotify-edge-handle"
            aria-label={`Spotify ${SPOTIFY_UNAVAILABLE_LABEL}`}
            title={`Spotify · ${SPOTIFY_UNAVAILABLE_LABEL}`}
            className="fixed right-0 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-1.5 px-2.5 py-2.5 rounded-l-2xl bg-[#101318]/92 border-y border-l border-white/12 shadow-[-8px_0_24px_rgba(0,0,0,0.45)] opacity-85 cursor-not-allowed select-none"
          >
            <SpotifyLogoSvg className="w-4 h-4 sm:w-5 sm:h-5 text-[#1DB954]/55 shrink-0" />
            <span className="text-[10px] font-semibold text-zinc-300 leading-tight text-center max-w-[68px]">
              {SPOTIFY_UNAVAILABLE_LABEL}
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="spotify-edge-handle"
            onPointerDown={handleEdgePointerDown}
            aria-label="Spotify şarkı seçiciyi yan tarafa çekip aç"
            aria-expanded={false}
            title={
              activeTrack
                ? `Spotify: ${activeTrack.name} — Şarkı seçmek için sola çekin veya tıklayın`
                : 'Spotify Müzik — Şarkı seçmek için sola çekin veya tıklayın'
            }
            style={{ touchAction: 'none' }}
            className={`fixed right-0 top-1/2 -translate-y-1/2 z-30 group flex items-center gap-1.5 pl-2 pr-2 py-3 rounded-l-2xl bg-[#101318]/95 hover:bg-[#171C23] border-y border-l border-white/15 hover:border-[#1DB954]/60 shadow-[-8px_0_24px_rgba(0,0,0,0.45)] transition-colors select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1DB954] ${
              dragOffsetPx !== null ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <span
              aria-hidden="true"
              className="w-0.5 h-6 rounded-full bg-zinc-600 group-hover:bg-[#1DB954] transition-colors"
            />
            <div className="flex flex-col items-center gap-1.5">
              <SpotifyLogoSvg className="w-4 h-4 sm:w-5 sm:h-5 text-[#1DB954] transition-transform duration-150 group-hover:scale-110" />
              {spotify.isAnyAudioPlaying ? (
                <span
                  aria-hidden="true"
                  className="flex items-end gap-0.5 h-2.5"
                >
                  <span className="w-0.5 h-1.5 bg-[#1DB954] rounded-sm" />
                  <span className="w-0.5 h-2.5 bg-[#1DB954] rounded-sm" />
                  <span className="w-0.5 h-1 bg-[#1DB954] rounded-sm" />
                </span>
              ) : (
                <ChevronLeft className="w-3 h-3 text-zinc-500 group-hover:text-[#1DB954] group-hover:-translate-x-0.5 transition-all" />
              )}
            </div>
          </button>
        )
      )}

      {/* Live Drag Preview while pulling handle leftward */}
      {!drawerOpen && !unavailable && dragOffsetPx !== null && dragOffsetPx > 6 && (
        <div className="fixed inset-0 z-40 pointer-events-none flex justify-end">
          <div
            className="fixed inset-0 bg-black transition-opacity duration-75"
            style={{ opacity: Math.min(0.45, (dragOffsetPx / DRAWER_WIDTH) * 0.45) }}
          />
          <div
            className="relative h-full bg-[#111318] border-l border-[#1DB954]/35 shadow-2xl flex items-center justify-center"
            style={{
              width: `${DRAWER_WIDTH}px`,
              transform: `translateX(${DRAWER_WIDTH - dragOffsetPx}px)`,
            }}
          >
            <div className="flex flex-col items-center gap-2 text-center px-6">
              <SpotifyLogoSvg className="w-8 h-8 text-[#1DB954]" />
              <p className="font-display text-sm font-bold text-white">Spotify Şarkı Seçici</p>
              <p className="text-xs text-zinc-400">Açmak için sola çekmeye devam edin</p>
            </div>
          </div>
        </div>
      )}

      {/* Slide-out Spotify Song Picker & Player Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Spotify Müzik ve Şarkı Seçici"
            data-testid="spotify-music-drawer"
            className="fixed inset-0 z-50 flex justify-end"
          >
            <motion.button
              type="button"
              aria-label="Spotify çekmecesini kapat"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => onOpenChange(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            />

            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 w-full max-w-[400px] sm:w-[410px] h-full bg-[#111318] border-l border-white/[0.09] shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="px-4 py-3.5 bg-[#0D0F13] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center shrink-0">
                    <SpotifyLogoSvg className="w-4 h-4 text-[#1DB954]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-bold text-white truncate">
                      Spotify Müzik
                    </h2>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {spotify.connected
                        ? spotify.profile?.product === 'premium'
                          ? 'Bağlı · Premium Çalar'
                          : 'Bağlı · Önizleme & Bağlantı'
                        : 'Bağlı Değil · Şarkı Seç ve Dinle'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenSpotifySettings();
                    }}
                    aria-label="Spotify ayarlarını aç"
                    title="Spotify Bağlantı Ayarları"
                    className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    aria-label="Spotify çekmecesini kapat"
                    className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Error banner */}
              {spotify.error && (
                <div
                  role="alert"
                  className="mx-4 mt-3 px-3 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-start justify-between gap-2 shrink-0"
                >
                  <span>{spotify.error}</span>
                  <button
                    type="button"
                    onClick={spotify.clearError}
                    aria-label="Hatayı kapat"
                    className="text-rose-200 hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Scrollable Main Content */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Active Track Player Deck */}
                {activeTrack && (
                  <div className="p-3.5 rounded-2xl bg-[#161922] border border-white/[0.08] space-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#0D0F13] border border-white/10 shrink-0 flex items-center justify-center">
                      {activeTrack.albumArt && !failedArtUrls.has(activeTrack.albumArt) ? (
                        <img
                          src={activeTrack.albumArt}
                          alt={activeTrack.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedArtUrls((prev) => new Set(prev).add(activeTrack.albumArt!))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3 className="w-5 h-5 text-[#1DB954]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">{activeTrack.name}</div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {activeTrack.artists}
                        {spotify.previewTrack ? ' · 30sn Önizleme' : ''}
                      </div>
                    </div>
                    <a
                      href={activeTrack.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Spotify uygulamasında aç"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-[#1DB954] hover:bg-white/[0.05] shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  {/* Progress Scrubber */}
                  <div className="space-y-1">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1000, activeDurationMs)}
                      value={Math.min(activeProgressMs, Math.max(1000, activeDurationMs))}
                      onChange={(e) => void spotify.seekTo(Number(e.target.value))}
                      aria-label="Şarkı konumu"
                      className="w-full h-1.5 accent-[#1DB954] cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono-nums">
                      <span>{formatTrackDuration(activeProgressMs)}</span>
                      <span>{formatTrackDuration(activeDurationMs)}</span>
                    </div>
                  </div>

                  {/* Playback Controls */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void spotify.previousTrack()}
                        disabled={!spotify.connected || Boolean(spotify.previewTrack)}
                        aria-label="Önceki parça"
                        className="p-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-40 cursor-pointer"
                      >
                        <SkipBack className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void spotify.togglePlayPause()}
                        aria-label={activePlaying ? 'Duraklat' : 'Çal'}
                        className="w-9 h-9 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-[#08120B] flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                      >
                        {activePlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void spotify.nextTrack()}
                        disabled={!spotify.connected || Boolean(spotify.previewTrack)}
                        aria-label="Sonraki parça"
                        className="p-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-40 cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 w-28">
                      <button
                        type="button"
                        onClick={() =>
                          void spotify.changeVolume(spotify.volume > 0 ? 0 : 70)
                        }
                        aria-label={spotify.volume > 0 ? 'Sesi kapat' : 'Sesi aç'}
                        className="p-1 text-zinc-400 hover:text-white"
                      >
                        {spotify.volume === 0 ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={spotify.volume}
                        onChange={(e) => void spotify.changeVolume(Number(e.target.value))}
                        aria-label="Müzik ses düzeyi"
                        className="w-full h-1 accent-[#1DB954] cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}

                {/* Active Official Spotify Embed Player */}
                {spotify.activeEmbed && (
                  <div className="p-3 rounded-2xl bg-[#161922] border border-white/[0.08] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-200 truncate">
                        {spotify.activeEmbed.label}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={spotify.activeEmbed.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-[#1DB954] hover:underline whitespace-nowrap"
                        >
                          Spotify&apos;da Aç
                        </a>
                        <button
                          type="button"
                          onClick={() => spotify.setDirectEmbed(null)}
                          aria-label="Oynatıcıyı kapat"
                          className="p-1 rounded text-zinc-400 hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <iframe
                      title={spotify.activeEmbed.label}
                      src={spotify.activeEmbed.embedUrl}
                      width="100%"
                      height="152"
                      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                      loading="lazy"
                      className="rounded-xl border-0 bg-[#0C0D10]"
                    />
                  </div>
                )}

                {spotify.connected ? (
                  <>
                    {/* Connected Profile + Device Bar */}
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#161922] border border-white/[0.07]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-[#1DB954]/20 text-[#5CE08A] font-bold text-xs flex items-center justify-center overflow-hidden shrink-0">
                          {spotify.profile?.avatarUrl ? (
                            <img
                              src={spotify.profile.avatarUrl}
                              alt={spotify.profile.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            (spotify.profile?.displayName?.[0] || 'S').toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {spotify.profile?.displayName || 'Spotify Hesabı'}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {spotify.webDeviceReady
                              ? 'Kora Web Çalar Hazır'
                              : spotify.devices.find((d) => d.isActive)?.name || 'Cihaz bekleniyor'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void spotify.disconnectSpotify()}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 text-[11px] font-semibold text-zinc-300 hover:text-rose-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <LogOut className="w-3 h-3" />
                        <span>Çık</span>
                      </button>
                    </div>

                    {/* Device picker if multiple devices exist */}
                    {spotify.devices.length > 0 && (
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="spotify-device-select"
                          className="text-[11px] font-medium text-zinc-400 shrink-0"
                        >
                          Cihaz:
                        </label>
                        <select
                          id="spotify-device-select"
                          value={spotify.playbackState?.deviceId || ''}
                          onChange={(e) => {
                            if (e.target.value) void spotify.selectDevice(e.target.value);
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0D0F13] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1DB954]"
                        >
                          <option value="">Otomatik / Seç</option>
                          {spotify.devices.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} {d.isActive ? '(Aktif)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Search Form */}
                    <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchInput}
                          onChange={(e) => setSearchInput(e.target.value)}
                          placeholder="Şarkı veya sanatçı ara..."
                          aria-label="Spotify şarkı ara"
                          className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0D0F13] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1DB954]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={spotify.searching}
                        className="px-3.5 py-2 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-[#08120B] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {spotify.searching ? '...' : 'Ara'}
                      </button>
                    </form>

                    {/* Segmented Navigation Tabs */}
                    <div
                      role="tablist"
                      aria-label="Spotify müzik sekmeleri"
                      className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D0F13] border border-white/[0.07]"
                    >
                      {[
                        { id: 'search' as const, label: 'Ara' },
                        { id: 'playlists' as const, label: 'Listelerim' },
                        { id: 'recent' as const, label: 'Son & Favori' },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={libraryTab === item.id}
                          onClick={() => setLibraryTab(item.id)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            libraryTab === item.id
                              ? 'bg-[#1DB954] text-[#08120B]'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    {/* Tab Body */}
                    {libraryTab === 'search' && (
                      <div className="space-y-1">
                        {spotify.searchResults.length > 0 ? (
                          spotify.searchResults.map(renderTrackRow)
                        ) : (
                          <div className="py-8 text-center space-y-2">
                            <Search className="w-6 h-6 text-zinc-600 mx-auto" />
                            <p className="text-xs text-zinc-400">
                              Dinlemek istediğin şarkıyı veya sanatçıyı arat.
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {libraryTab === 'playlists' && (
                      <div className="space-y-2">
                        {spotify.activePlaylistId ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void spotify.openPlaylistTracks(null)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              <span>Listelere Dön</span>
                            </button>
                            {spotify.libraryLoading ? (
                              <p className="text-xs text-zinc-400 py-4 text-center">
                                Parçalar yükleniyor...
                              </p>
                            ) : (
                              <div className="space-y-1">
                                {spotify.playlistTracks.map(renderTrackRow)}
                              </div>
                            )}
                          </>
                        ) : spotify.playlists.length > 0 ? (
                          spotify.playlists.map((pl) => (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => void spotify.openPlaylistTracks(pl.id)}
                              className="w-full p-2.5 rounded-xl bg-[#161922] hover:bg-[#1B202B] border border-white/[0.07] flex items-center gap-3 text-left transition-colors cursor-pointer"
                            >
                              <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#0D0F13] border border-white/[0.08] shrink-0 flex items-center justify-center">
                                {pl.imageUrl ? (
                                  <img
                                    src={pl.imageUrl}
                                    alt={pl.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ListMusic className="w-4 h-4 text-[#1DB954]" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-white truncate">
                                  {pl.name}
                                </div>
                                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {pl.ownerName} ·{' '}
                                  <span className="font-mono-nums">{pl.trackCount}</span> parça
                                </div>
                              </div>
                            </button>
                          ))
                        ) : (
                          <div className="py-8 text-center text-xs text-zinc-400">
                            Çalma listesi bulunamadı.
                          </div>
                        )}
                      </div>
                    )}

                    {libraryTab === 'recent' && (
                      <div className="space-y-3">
                        {spotify.recentTracks.length > 0 && (
                          <div className="space-y-1">
                            <div className="px-1 text-[11px] font-semibold text-zinc-400">
                              Son Çalınanlar
                            </div>
                            {spotify.recentTracks.map(renderTrackRow)}
                          </div>
                        )}
                        {spotify.topTracks.length > 0 && (
                          <div className="space-y-1">
                            <div className="px-1 text-[11px] font-semibold text-zinc-400">
                              En Çok Dinlediklerin
                            </div>
                            {spotify.topTracks.map(renderTrackRow)}
                          </div>
                        )}
                        {spotify.recentTracks.length === 0 && spotify.topTracks.length === 0 && (
                          <div className="py-8 text-center text-xs text-zinc-400">
                            Henüz dinleme geçmişi görünmüyor.
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {/* Connect Spotify Account Card */}
                    <div className="p-4 rounded-2xl bg-[#161922] border border-white/[0.08] space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center shrink-0">
                          <SpotifyLogoSvg className="w-5 h-5 text-[#1DB954]" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-bold text-white">
                            Spotify Hesabını Bağla
                          </h3>
                          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                            Kendi çalma listelerine erişmek, şarkı aramak ve sohbet sırasında
                            müziği doğrudan kontrol etmek için hesabını bağla.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-testid="spotify-connect-btn"
                          onClick={() => void spotify.connectSpotify()}
                          disabled={spotify.connecting}
                          className="flex-1 py-2.5 px-4 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-[#08120B] text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <SpotifyLogoSvg className="w-4 h-4" />
                          <span>
                            {spotify.connecting ? 'Bağlanıyor...' : 'Spotify ile Bağlan'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void spotify.refreshStatus()}
                          aria-label="Bağlantı durumunu yenile"
                          title="Durumu Yenile"
                          className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      </div>

                      {!spotify.configured && (
                        <div className="pt-3 border-t border-white/[0.08] space-y-2 text-[11px] text-zinc-300">
                          <div className="font-semibold text-amber-300">
                            Kurulum Notu: Spotify API Anahtarları Eksik
                          </div>
                          <p className="text-zinc-400 leading-relaxed">
                            OAuth bağlantısı için Spotify Developer Dashboard üzerinde aşağıdaki
                            Callback adresini ekleyip{' '}
                            <span className="font-mono text-zinc-200">SPOTIFY_CLIENT_ID</span> ve{' '}
                            <span className="font-mono text-zinc-200">SPOTIFY_CLIENT_SECRET</span>{' '}
                            değerlerini Ayarlar &gt; Secrets kısmına girin.
                          </p>
                          <div className="flex items-center gap-1.5">
                            <code className="flex-1 min-w-0 truncate px-2 py-1 rounded bg-[#0D0F13] border border-white/[0.07] text-[10px] text-zinc-200 font-mono">
                              {spotify.redirectUri}
                            </code>
                            <button
                              type="button"
                              onClick={() => void handleCopyRedirectUri()}
                              className="px-2 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              {copiedCallback ? (
                                <Check className="w-3 h-3 text-[#1DB954]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedCallback ? 'Kopyalandı' : 'Kopyala'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Quick Link / Curated Spotify Song Picker */}
                    <div className="space-y-3">
                      <div>
                        <h4 className="font-display text-xs font-bold text-zinc-200">
                          Bağlantı ile Şarkı Seç veya İstasyon Aç
                        </h4>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Herhangi bir Spotify şarkı/liste linkini yapıştır veya hazır listeden seç.
                        </p>
                      </div>

                      <form onSubmit={handleEmbedSubmit} className="flex items-center gap-2">
                        <div className="relative flex-1 min-w-0">
                          <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={linkInput}
                            onChange={(e) => setLinkInput(e.target.value)}
                            placeholder="https://open.spotify.com/track/..."
                            aria-label="Spotify şarkı veya çalma listesi bağlantısı"
                            className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0D0F13] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1DB954]"
                          />
                        </div>
                        <button
                          type="submit"
                          className="px-3.5 py-2 rounded-xl bg-[#1F242E] hover:bg-[#29303D] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Aç
                        </button>
                      </form>

                      <div className="grid grid-cols-1 gap-2">
                        {CURATED_SPOTIFY_PRESETS.map((preset) => {
                          const isSelected = spotify.activeEmbed?.id === preset.spotifyId;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                spotify.setDirectEmbed({
                                  kind: preset.kind,
                                  id: preset.spotifyId,
                                  embedUrl: preset.embedUrl,
                                  openUrl: preset.openUrl,
                                  label: preset.title,
                                })
                              }
                              className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#1DB954]/15 border-[#1DB954]/40'
                                  : 'bg-[#161922] hover:bg-[#1B202B] border-white/[0.07]'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-lg bg-[#1DB954]/15 text-[#1DB954] flex items-center justify-center shrink-0">
                                  <ListMusic className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-white truncate">
                                    {preset.title}
                                  </div>
                                  <div className="text-[11px] text-zinc-400 truncate">
                                    {preset.subtitle}
                                  </div>
                                </div>
                              </div>
                              <Play className="w-4 h-4 text-[#1DB954] shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
