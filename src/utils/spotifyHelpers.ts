export interface SpotifyTrack {
  id: string;
  uri: string;
  name: string;
  artists: string;
  albumName: string;
  albumArt: string | null;
  durationMs: number;
  previewUrl: string | null;
  externalUrl: string;
}

export interface SpotifyPlaylist {
  id: string;
  uri: string;
  name: string;
  ownerName: string;
  trackCount: number;
  imageUrl: string | null;
  externalUrl: string;
}

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  volumePercent: number | null;
}

export interface SpotifyUserProfile {
  id: string;
  displayName: string;
  email: string | null;
  product: 'premium' | 'free' | 'open' | string;
  avatarUrl: string | null;
}

export interface SpotifyPlaybackState {
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  volumePercent: number;
  deviceId: string | null;
  deviceName: string | null;
  track: SpotifyTrack | null;
}

export interface SpotifyEmbedTarget {
  kind: 'track' | 'playlist' | 'album';
  id: string;
  embedUrl: string;
  openUrl: string;
  label: string;
}

export interface CuratedSpotifyPreset {
  id: string;
  kind: 'playlist' | 'album' | 'track';
  spotifyId: string;
  title: string;
  subtitle: string;
  embedUrl: string;
  openUrl: string;
}

export const CURATED_SPOTIFY_PRESETS: CuratedSpotifyPreset[] = [
  {
    id: 'lofi-beats',
    kind: 'playlist',
    spotifyId: '37i9dQZF1DWWQRwui0ExPn',
    title: 'Lo-Fi Beats',
    subtitle: 'Sohbet ve çalışma için sakin ritimler',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DWWQRwui0ExPn?utm_source=generator&theme=0',
    openUrl: 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn',
  },
  {
    id: 'turkce-pop',
    kind: 'playlist',
    spotifyId: '37i9dQZF1DX0QKp1vP5P1h',
    title: 'Türkçe Pop',
    subtitle: 'Güncel Türkçe hit parçalar',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DX0QKp1vP5P1h?utm_source=generator&theme=0',
    openUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX0QKp1vP5P1h',
  },
  {
    id: 'deep-focus',
    kind: 'playlist',
    spotifyId: '37i9dQZF1DWZeKCadgRdKQ',
    title: 'Deep Focus',
    subtitle: 'Enstrümantal odaklanma listesi',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DWZeKCadgRdKQ?utm_source=generator&theme=0',
    openUrl: 'https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ',
  },
  {
    id: 'todays-top-hits',
    kind: 'playlist',
    spotifyId: '37i9dQZF1DXcBWIGoYBM5M',
    title: "Today's Top Hits",
    subtitle: 'Dünya listelerinin zirvesi',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M?utm_source=generator&theme=0',
    openUrl: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
  },
];

export function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

export function formatTrackDuration(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const SPOTIFY_FEATURE_UNAVAILABLE = true;
export const SPOTIFY_UNAVAILABLE_LABEL = 'Şu anda kullanılmıyor';

export function canInteractWithSpotifyHandle(
  showEdgeHandle: boolean,
  unavailable: boolean = SPOTIFY_FEATURE_UNAVAILABLE,
): boolean {
  return Boolean(showEdgeHandle) && !unavailable;
}

export function shouldOpenRightEdgeDrawer(
  dragDeltaLeftPx: number,
  velocityLeftPxPerMs: number,
): boolean {
  if (dragDeltaLeftPx >= 48) return true;
  if (dragDeltaLeftPx >= 24 && velocityLeftPxPerMs >= 0.35) return true;
  return false;
}

export function parseSpotifyResourceUrl(rawInput: string): SpotifyEmbedTarget | null {
  const input = (rawInput || '').trim();
  if (!input) return null;

  const uriMatch = /^spotify:(track|playlist|album):([A-Za-z0-9]{10,32})$/i.exec(input);
  if (uriMatch) {
    const kind = uriMatch[1].toLowerCase() as 'track' | 'playlist' | 'album';
    const id = uriMatch[2];
    return {
      kind,
      id,
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      openUrl: `https://open.spotify.com/${kind}/${id}`,
      label: kind === 'track' ? 'Spotify Parça' : kind === 'playlist' ? 'Spotify Çalma Listesi' : 'Spotify Albüm',
    };
  }

  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com') {
      return null;
    }
    const cleanPath = url.pathname.replace(/^\/intl-[a-z-]+/i, '');
    const match = /^\/(track|playlist|album)\/([A-Za-z0-9]{10,32})(?:\/.*)?$/i.exec(cleanPath);
    if (!match) return null;
    const kind = match[1].toLowerCase() as 'track' | 'playlist' | 'album';
    const id = match[2];
    return {
      kind,
      id,
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      openUrl: `https://open.spotify.com/${kind}/${id}`,
      label: kind === 'track' ? 'Spotify Parça' : kind === 'playlist' ? 'Spotify Çalma Listesi' : 'Spotify Albüm',
    };
  } catch {
    return null;
  }
}

export function normalizeSpotifyTrack(raw: unknown): SpotifyTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as {
    id?: unknown;
    uri?: unknown;
    name?: unknown;
    duration_ms?: unknown;
    preview_url?: unknown;
    external_urls?: { spotify?: unknown };
    artists?: Array<{ name?: unknown }>;
    album?: {
      name?: unknown;
      images?: Array<{ url?: unknown }>;
    };
  };

  if (typeof item.id !== 'string' || !item.id || typeof item.name !== 'string' || !item.name) {
    return null;
  }

  const artists = Array.isArray(item.artists)
    ? item.artists
        .map((a) => (typeof a?.name === 'string' ? a.name.trim() : ''))
        .filter(Boolean)
        .join(', ')
    : '';

  const images = Array.isArray(item.album?.images) ? item.album.images : [];
  const rawImg = images[1]?.url ?? images[0]?.url ?? null;
  const albumArt =
    typeof rawImg === 'string' && rawImg.startsWith('https://') ? rawImg : null;

  const previewUrl =
    typeof item.preview_url === 'string' && item.preview_url.startsWith('https://')
      ? item.preview_url
      : null;

  const externalUrl =
    typeof item.external_urls?.spotify === 'string' &&
    item.external_urls.spotify.startsWith('https://open.spotify.com/')
      ? item.external_urls.spotify
      : `https://open.spotify.com/track/${item.id}`;

  return {
    id: item.id,
    uri: typeof item.uri === 'string' && item.uri.startsWith('spotify:') ? item.uri : `spotify:track:${item.id}`,
    name: item.name,
    artists: artists || 'Bilinmeyen Sanatçı',
    albumName: typeof item.album?.name === 'string' ? item.album.name : '',
    albumArt,
    durationMs: typeof item.duration_ms === 'number' && Number.isFinite(item.duration_ms) ? item.duration_ms : 0,
    previewUrl,
    externalUrl,
  };
}

export function normalizeSpotifyPlaylist(raw: unknown): SpotifyPlaylist | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as {
    id?: unknown;
    uri?: unknown;
    name?: unknown;
    owner?: { display_name?: unknown };
    tracks?: { total?: unknown };
    images?: Array<{ url?: unknown }>;
    external_urls?: { spotify?: unknown };
  };

  if (typeof item.id !== 'string' || !item.id || typeof item.name !== 'string' || !item.name) {
    return null;
  }

  const images = Array.isArray(item.images) ? item.images : [];
  const rawImg = images[0]?.url ?? null;
  const imageUrl =
    typeof rawImg === 'string' && rawImg.startsWith('https://') ? rawImg : null;

  const externalUrl =
    typeof item.external_urls?.spotify === 'string' &&
    item.external_urls.spotify.startsWith('https://open.spotify.com/')
      ? item.external_urls.spotify
      : `https://open.spotify.com/playlist/${item.id}`;

  return {
    id: item.id,
    uri: typeof item.uri === 'string' && item.uri.startsWith('spotify:') ? item.uri : `spotify:playlist:${item.id}`,
    name: item.name,
    ownerName: typeof item.owner?.display_name === 'string' ? item.owner.display_name : 'Spotify',
    trackCount: typeof item.tracks?.total === 'number' ? item.tracks.total : 0,
    imageUrl,
    externalUrl,
  };
}
