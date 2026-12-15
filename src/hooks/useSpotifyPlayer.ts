import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isTrustedOAuthOrigin,
  parseSpotifyResourceUrl,
  type SpotifyDevice,
  type SpotifyEmbedTarget,
  type SpotifyPlaybackState,
  type SpotifyPlaylist,
  type SpotifyTrack,
  type SpotifyUserProfile,
} from '../utils/spotifyHelpers';

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  addListener: (event: string, cb: (payload: unknown) => void) => void;
  togglePlay?: () => Promise<void>;
  nextTrack?: () => Promise<void>;
  previousTrack?: () => Promise<void>;
  setVolume?: (volume: number) => Promise<void>;
}

declare global {
  interface Window {
    Spotify?: {
      Player: new (opts: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

export interface UseSpotifyPlayerResult {
  statusLoading: boolean;
  connected: boolean;
  configured: boolean;
  redirectUri: string;
  connecting: boolean;
  error: string | null;
  clearError: () => void;
  profile: SpotifyUserProfile | null;
  playlists: SpotifyPlaylist[];
  topTracks: SpotifyTrack[];
  recentTracks: SpotifyTrack[];
  searchResults: SpotifyTrack[];
  searching: boolean;
  libraryLoading: boolean;
  playlistTracks: SpotifyTrack[];
  activePlaylistId: string | null;
  playbackState: SpotifyPlaybackState | null;
  devices: SpotifyDevice[];
  webDeviceId: string | null;
  webDeviceReady: boolean;
  previewTrack: SpotifyTrack | null;
  previewPlaying: boolean;
  previewProgressMs: number;
  activeEmbed: SpotifyEmbedTarget | null;
  volume: number;
  isAnyAudioPlaying: boolean;
  currentTrackDisplay: SpotifyTrack | null;
  connectSpotify: () => Promise<void>;
  disconnectSpotify: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  refreshLibrary: () => Promise<void>;
  refreshPlayback: () => Promise<void>;
  searchTracks: (query: string) => Promise<void>;
  openPlaylistTracks: (playlistId: string | null) => Promise<void>;
  playTrack: (track: SpotifyTrack) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seekTo: (positionMs: number) => Promise<void>;
  changeVolume: (volumePercent: number) => Promise<void>;
  selectDevice: (deviceId: string) => Promise<void>;
  openEmbedByInput: (urlOrUri: string) => boolean;
  setDirectEmbed: (target: SpotifyEmbedTarget | null) => void;
}

export function useSpotifyPlayer(drawerOpen: boolean): UseSpotifyPlayerResult {
  const [statusLoading, setStatusLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [redirectUri, setRedirectUri] = useState(() =>
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback',
  );
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [profile, setProfile] = useState<SpotifyUserProfile | null>(null);
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [topTracks, setTopTracks] = useState<SpotifyTrack[]>([]);
  const [recentTracks, setRecentTracks] = useState<SpotifyTrack[]>([]);
  const [searchResults, setSearchResults] = useState<SpotifyTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<SpotifyTrack[]>([]);

  const [playbackState, setPlaybackState] = useState<SpotifyPlaybackState | null>(null);
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [webDeviceId, setWebDeviceId] = useState<string | null>(null);
  const [webDeviceReady, setWebDeviceReady] = useState(false);
  const [volume, setVolume] = useState(70);

  // Preview audio fallback (when user is on Free tier or no Spotify Connect device is active)
  const [previewTrack, setPreviewTrack] = useState<SpotifyTrack | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewProgressMs, setPreviewProgressMs] = useState(0);
  const [activeEmbed, setActiveEmbed] = useState<SpotifyEmbedTarget | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const sdkPlayerRef = useRef<SpotifyPlayerInstance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPopupPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const stopPreviewAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setPreviewPlaying(false);
    setPreviewProgressMs(0);
  }, []);

  const refreshLibrary = useCallback(async () => {
    setLibraryLoading(true);
    try {
      const [meRes, libRes] = await Promise.all([
        fetch('/api/spotify/me', { credentials: 'include' }),
        fetch('/api/spotify/library', { credentials: 'include' }),
      ]);
      if (meRes.status === 401 || libRes.status === 401) {
        setConnected(false);
        setProfile(null);
        return;
      }
      if (meRes.ok) {
        const meData = (await meRes.json()) as { profile?: SpotifyUserProfile };
        if (meData.profile) setProfile(meData.profile);
      }
      if (libRes.ok) {
        const libData = (await libRes.json()) as {
          playlists?: SpotifyPlaylist[];
          topTracks?: SpotifyTrack[];
          recentTracks?: SpotifyTrack[];
        };
        setPlaylists(libData.playlists ?? []);
        setTopTracks(libData.topTracks ?? []);
        setRecentTracks(libData.recentTracks ?? []);
      }
    } catch {
      setError('Spotify kütüphanesi yüklenirken bağlantı sorunu oluştu.');
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  const refreshPlayback = useCallback(async () => {
    try {
      const res = await fetch('/api/spotify/playback', { credentials: 'include' });
      if (res.status === 401) {
        setConnected(false);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        state?: SpotifyPlaybackState | null;
        devices?: SpotifyDevice[];
      };
      setPlaybackState(data.state ?? null);
      setDevices(data.devices ?? []);
      if (typeof data.state?.volumePercent === 'number') {
        setVolume(data.state.volumePercent);
      }
    } catch {
      // Ignore transient polling failures
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/spotify/status', { credentials: 'include' });
      if (!res.ok) {
        setConnected(false);
        return;
      }
      const data = (await res.json()) as {
        connected?: boolean;
        configured?: boolean;
        redirectUri?: string;
      };
      setConnected(Boolean(data.connected));
      setConfigured(data.configured !== false);
      if (data.redirectUri && typeof window !== 'undefined') {
        setRedirectUri(`${window.location.origin}/auth/callback`);
      }
      if (data.connected) {
        await Promise.all([refreshLibrary(), refreshPlayback()]);
      } else {
        setProfile(null);
        setPlaylists([]);
        setTopTracks([]);
        setRecentTracks([]);
        setPlaybackState(null);
        setDevices([]);
      }
    } catch {
      setConnected(false);
    } finally {
      setStatusLoading(false);
    }
  }, [refreshLibrary, refreshPlayback]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  // Listen for OAuth completion from popup
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPopupPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void refreshStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPopupPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(
          typeof event.data.error === 'string'
            ? event.data.error
            : 'Spotify kimlik doğrulaması başarısız oldu.',
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPopupPolling();
    };
  }, [refreshStatus, stopPopupPolling]);

  // Initialize Spotify Web Playback SDK lazily when Premium user connects
  useEffect(() => {
    if (!connected || profile?.product !== 'premium') {
      if (sdkPlayerRef.current) {
        sdkPlayerRef.current.disconnect();
        sdkPlayerRef.current = null;
        setWebDeviceId(null);
        setWebDeviceReady(false);
      }
      return;
    }

    let cancelled = false;
    const initPlayer = () => {
      if (cancelled || !window.Spotify?.Player || sdkPlayerRef.current) return;
      const player = new window.Spotify.Player({
        name: 'Kora Sohbet Web',
        volume: volume / 100,
        getOAuthToken: (cb) => {
          void fetch('/api/spotify/sdk-token', { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { accessToken?: string } | null) => {
              if (data?.accessToken) cb(data.accessToken);
            })
            .catch(() => {});
        },
      });

      player.addListener('ready', (rawPayload) => {
        if (cancelled) return;
        const payload = rawPayload as { device_id?: string };
        if (payload?.device_id) {
          setWebDeviceId(payload.device_id);
          setWebDeviceReady(true);
          void refreshPlayback();
        }
      });

      player.addListener('not_ready', () => {
        if (cancelled) return;
        setWebDeviceReady(false);
      });

      player.addListener('player_state_changed', () => {
        if (!cancelled) {
          void refreshPlayback();
        }
      });

      sdkPlayerRef.current = player;
      void player.connect();
    };

    if (window.Spotify?.Player) {
      initPlayer();
    } else {
      window.onSpotifyWebPlaybackSDKReady = initPlayer;
      if (!document.getElementById('spotify-web-playback-sdk')) {
        const script = document.createElement('script');
        script.id = 'spotify-web-playback-sdk';
        script.src = 'https://sdk.scdn.co/spotify-player.js';
        script.async = true;
        document.body.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [connected, profile?.product, refreshPlayback]);

  // Poll Spotify Connect playback while drawer is open or music is playing
  useEffect(() => {
    if (!connected || (!drawerOpen && !playbackState?.isPlaying)) return;
    const id = window.setInterval(() => {
      void refreshPlayback();
    }, 4500);
    return () => window.clearInterval(id);
  }, [connected, drawerOpen, playbackState?.isPlaying, refreshPlayback]);

  // Smooth local progress ticker for active playback
  useEffect(() => {
    if (!playbackState?.isPlaying) return;
    const id = window.setInterval(() => {
      setPlaybackState((prev) => {
        if (!prev || !prev.isPlaying) return prev;
        const nextProgress = Math.min(prev.durationMs || prev.progressMs + 1000, prev.progressMs + 1000);
        return { ...prev, progressMs: nextProgress };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [playbackState?.isPlaying]);

  // Manage fallback HTMLAudioElement for 30s previews
  useEffect(() => {
    const audio = new Audio();
    audioRef.current = audio;

    const onTimeUpdate = () => setPreviewProgressMs(Math.round(audio.currentTime * 1000));
    const onEnded = () => {
      setPreviewPlaying(false);
      setPreviewProgressMs(0);
    };
    const onPause = () => setPreviewPlaying(false);
    const onPlay = () => setPreviewPlaying(true);

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
      audio.pause();
      audioRef.current = null;
    };
  }, []);

  const connectSpotify = useCallback(async () => {
    setError(null);
    setConnecting(true);
    try {
      const response = await fetch('/api/spotify/auth/url', { credentials: 'include' });
      const data = (await response.json()) as { url?: string; error?: string; configured?: boolean };
      if (!response.ok || !data.url) {
        if (data.configured === false) setConfigured(false);
        throw new Error(data.error || 'Spotify yetkilendirme bağlantısı alınamadı.');
      }

      const popup = window.open(data.url, 'spotify_oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setError('Açılır pencere engellendi. Spotify bağlamak için tarayıcıda açılır pencerelere izin verin.');
        return;
      }

      popupRef.current = popup;
      stopPopupPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPopupPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const statusRes = await fetch('/api/spotify/status', { credentials: 'include' });
          if (statusRes.ok) {
            const statusData = (await statusRes.json()) as { connected?: boolean };
            if (statusData.connected) {
              await refreshStatus();
            }
          }
        } catch {
          // Ignore status poll error when user closes popup manually
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Spotify bağlantısı başlatılamadı.');
    }
  }, [refreshStatus, stopPopupPolling]);

  const disconnectSpotify = useCallback(async () => {
    setError(null);
    stopPreviewAudio();
    try {
      await fetch('/api/spotify/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      if (sdkPlayerRef.current) {
        sdkPlayerRef.current.disconnect();
        sdkPlayerRef.current = null;
      }
      setWebDeviceId(null);
      setWebDeviceReady(false);
      setConnected(false);
      setProfile(null);
      setPlaylists([]);
      setTopTracks([]);
      setRecentTracks([]);
      setPlaybackState(null);
      setDevices([]);
      setActivePlaylistId(null);
      setPlaylistTracks([]);
    }
  }, [stopPreviewAudio]);

  const searchTracks = useCallback(async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(trimmed)}`, {
        credentials: 'include',
      });
      const data = (await res.json()) as { tracks?: SpotifyTrack[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Arama yapılamadı.');
      setSearchResults(data.tracks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spotify araması başarısız.');
    } finally {
      setSearching(false);
    }
  }, []);

  const openPlaylistTracks = useCallback(async (playlistId: string | null) => {
    setActivePlaylistId(playlistId);
    if (!playlistId) {
      setPlaylistTracks([]);
      return;
    }
    setLibraryLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/spotify/playlists/${encodeURIComponent(playlistId)}/tracks`, {
        credentials: 'include',
      });
      const data = (await res.json()) as { tracks?: SpotifyTrack[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Çalma listesi açılamadı.');
      setPlaylistTracks(data.tracks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Çalma listesi yüklenemedi.');
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  const targetDeviceId = playbackState?.deviceId || devices.find((d) => d.isActive)?.id || webDeviceId || undefined;

  const playTrack = useCallback(
    async (track: SpotifyTrack) => {
      setError(null);
      if (connected && (profile?.product === 'premium' || targetDeviceId)) {
        stopPreviewAudio();
        setActiveEmbed(null);
        try {
          const res = await fetch('/api/spotify/playback/play', {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              uri: track.uri,
              deviceId: targetDeviceId,
            }),
          });
          if (res.ok) {
            setPlaybackState((prev) => ({
              isPlaying: true,
              progressMs: 0,
              durationMs: track.durationMs,
              volumePercent: prev?.volumePercent ?? volume,
              deviceId: targetDeviceId ?? prev?.deviceId ?? null,
              deviceName: prev?.deviceName ?? (webDeviceReady ? 'Kora Sohbet Web' : null),
              track,
            }));
            window.setTimeout(() => void refreshPlayback(), 650);
            return;
          }
        } catch {
          // Fall through to preview or official embed
        }
      }

      if (track.previewUrl && audioRef.current) {
        setActiveEmbed(null);
        setPreviewTrack(track);
        audioRef.current.src = track.previewUrl;
        audioRef.current.volume = Math.min(1, Math.max(0, volume / 100));
        try {
          await audioRef.current.play();
          return;
        } catch {
          // Fall through to official Spotify embed
        }
      }

      stopPreviewAudio();
      setPreviewTrack(null);
      setActiveEmbed({
        kind: 'track',
        id: track.id,
        embedUrl: `https://open.spotify.com/embed/track/${track.id}?utm_source=generator&theme=0`,
        openUrl: track.externalUrl,
        label: `${track.name} · ${track.artists}`,
      });
    },
    [connected, profile?.product, refreshPlayback, stopPreviewAudio, targetDeviceId, volume, webDeviceReady],
  );

  const togglePlayPause = useCallback(async () => {
    setError(null);
    if (previewTrack && audioRef.current?.src) {
      if (previewPlaying) {
        audioRef.current.pause();
      } else {
        await audioRef.current.play().catch(() => {});
      }
      return;
    }

    if (!connected) return;
    const isCurrentlyPlaying = Boolean(playbackState?.isPlaying);
    const endpoint = isCurrentlyPlaying ? '/api/spotify/playback/pause' : '/api/spotify/playback/play';
    try {
      const res = await fetch(endpoint, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: targetDeviceId }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Oynatma durumu değiştirilemedi.');
      }
      setPlaybackState((prev) => (prev ? { ...prev, isPlaying: !isCurrentlyPlaying } : prev));
      window.setTimeout(() => void refreshPlayback(), 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Oynatma kontrolü başarısız.');
    }
  }, [connected, playbackState?.isPlaying, previewPlaying, previewTrack, refreshPlayback, targetDeviceId]);

  const nextTrack = useCallback(async () => {
    if (!connected) return;
    setError(null);
    try {
      const res = await fetch('/api/spotify/playback/next', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: targetDeviceId }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Sonraki parçaya geçilemedi.');
      }
      window.setTimeout(() => void refreshPlayback(), 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sonraki parça hatası.');
    }
  }, [connected, refreshPlayback, targetDeviceId]);

  const previousTrack = useCallback(async () => {
    if (!connected) return;
    setError(null);
    try {
      const res = await fetch('/api/spotify/playback/previous', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: targetDeviceId }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Önceki parçaya dönülemedi.');
      }
      window.setTimeout(() => void refreshPlayback(), 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Önceki parça hatası.');
    }
  }, [connected, refreshPlayback, targetDeviceId]);

  const seekTo = useCallback(
    async (positionMs: number) => {
      if (previewTrack && audioRef.current?.src) {
        audioRef.current.currentTime = Math.max(0, positionMs / 1000);
        setPreviewProgressMs(positionMs);
        return;
      }
      if (!connected) return;
      setPlaybackState((prev) => (prev ? { ...prev, progressMs: positionMs } : prev));
      await fetch('/api/spotify/playback/seek', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ positionMs, deviceId: targetDeviceId }),
      }).catch(() => {});
    },
    [connected, previewTrack, targetDeviceId],
  );

  const changeVolume = useCallback(
    async (volumePercent: number) => {
      const clamped = Math.min(100, Math.max(0, Math.round(volumePercent)));
      setVolume(clamped);
      if (audioRef.current) {
        audioRef.current.volume = clamped / 100;
      }
      if (sdkPlayerRef.current?.setVolume) {
        void sdkPlayerRef.current.setVolume(clamped / 100).catch(() => {});
      }
      if (connected && targetDeviceId) {
        await fetch('/api/spotify/playback/volume', {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ volumePercent: clamped, deviceId: targetDeviceId }),
        }).catch(() => {});
      }
    },
    [connected, targetDeviceId],
  );

  const selectDevice = useCallback(
    async (deviceId: string) => {
      if (!connected) return;
      setError(null);
      try {
        const res = await fetch('/api/spotify/playback/transfer', {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId, play: true }),
        });
        if (!res.ok) {
          const data = (await res.json()) as { error?: string };
          throw new Error(data.error || 'Cihaz seçilemedi.');
        }
        window.setTimeout(() => void refreshPlayback(), 500);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Cihaz değiştirilemedi.');
      }
    },
    [connected, refreshPlayback],
  );

  const openEmbedByInput = useCallback(
    (urlOrUri: string): boolean => {
      const target = parseSpotifyResourceUrl(urlOrUri);
      if (!target) {
        setError('Geçerli bir Spotify şarkı, çalma listesi veya albüm bağlantısı girin.');
        return false;
      }
      setError(null);
      stopPreviewAudio();
      setPreviewTrack(null);
      setActiveEmbed(target);
      return true;
    },
    [stopPreviewAudio],
  );

  const setDirectEmbed = useCallback(
    (target: SpotifyEmbedTarget | null) => {
      if (target) {
        stopPreviewAudio();
        setPreviewTrack(null);
      }
      setActiveEmbed(target);
    },
    [stopPreviewAudio],
  );

  const currentTrackDisplay = previewTrack ?? playbackState?.track ?? null;
  const isAnyAudioPlaying = Boolean(
    previewPlaying || playbackState?.isPlaying || activeEmbed,
  );

  return {
    statusLoading,
    connected,
    configured,
    redirectUri,
    connecting,
    error,
    clearError: () => setError(null),
    profile,
    playlists,
    topTracks,
    recentTracks,
    searchResults,
    searching,
    libraryLoading,
    playlistTracks,
    activePlaylistId,
    playbackState,
    devices,
    webDeviceId,
    webDeviceReady,
    previewTrack,
    previewPlaying,
    previewProgressMs,
    activeEmbed,
    volume,
    isAnyAudioPlaying,
    currentTrackDisplay,
    connectSpotify,
    disconnectSpotify,
    refreshStatus,
    refreshLibrary,
    refreshPlayback,
    searchTracks,
    openPlaylistTracks,
    playTrack,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seekTo,
    changeVolume,
    selectDevice,
    openEmbedByInput,
    setDirectEmbed,
  };
}
