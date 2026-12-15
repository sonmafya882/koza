import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  OAUTH_SESSION_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSpotifySession,
  getExpectedOrigin,
  getRedirectUri,
  getValidSpotifyAccessToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSpotifySession,
} from './oauthHelpers';
import {
  normalizeSpotifyPlaylist,
  normalizeSpotifyTrack,
  type SpotifyDevice,
  type SpotifyPlaybackState,
  type SpotifyPlaylist,
  type SpotifyTrack,
  type SpotifyUserProfile,
} from '../src/utils/spotifyHelpers';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';

const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'user-read-recently-played',
  'user-top-read',
  'playlist-read-private',
  'playlist-read-collaborative',
  'streaming',
].join(' ');

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function isSameOriginRead(req: Request): boolean {
  const expectedOrigin = getExpectedOrigin();
  if (req.headers.origin) {
    return req.headers.origin === expectedOrigin;
  }
  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite === 'same-origin') {
    return true;
  }
  const referer = req.headers.referer;
  if (typeof referer === 'string') {
    try {
      return new URL(referer).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return false;
}

function getSpotifyCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = (process.env['SPOTIFY_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function isValidSpotifyId(val: unknown): val is string {
  return typeof val === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(val);
}

function isValidSpotifyUri(val: unknown): val is string {
  return typeof val === 'string' && /^spotify:(track|album|playlist):[A-Za-z0-9]{8,64}$/.test(val);
}

async function spotifyApiFetch(
  accessToken: string,
  apiPath: string,
  init?: RequestInit,
): Promise<globalThis.Response> {
  return fetch(`${SPOTIFY_API_BASE}${apiPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
}

async function handleSpotifyApiError(resp: globalThis.Response, res: Response): Promise<void> {
  let message = 'Spotify API isteği tamamlanamadı.';
  let reason: string | undefined;
  try {
    const body = (await resp.json()) as { error?: { message?: string; reason?: string } };
    if (body?.error?.message) message = body.error.message;
    if (body?.error?.reason) reason = body.error.reason;
  } catch {
    // Ignore non-JSON error body
  }

  if (resp.status === 401) {
    res.status(401).json({ error: 'Spotify oturumu sona ermiş. Lütfen yeniden bağlanın.', reason });
    return;
  }
  if (resp.status === 403 && reason === 'PREMIUM_REQUIRED') {
    res.status(403).json({
      error: 'Tam uzaktan oynatma kontrolü Spotify Premium gerektirir.',
      reason: 'PREMIUM_REQUIRED',
    });
    return;
  }
  if (resp.status === 404 && reason === 'NO_ACTIVE_DEVICE') {
    res.status(404).json({
      error: 'Aktif bir Spotify cihazı bulunamadı. Spotify uygulamanızı açın veya Premium Web Çalar’ı başlatın.',
      reason: 'NO_ACTIVE_DEVICE',
    });
    return;
  }
  const safeStatus = resp.status >= 400 && resp.status < 500 ? resp.status : 500;
  res.status(safeStatus).json({ error: message, reason });
}

export function createSpotifyRouter(): Router {
  const router = Router();

  const handleAuthUrl = (_req: Request, res: Response) => {
    const creds = getSpotifyCredentials();
    if (!creds) {
      res.status(500).json({
        error:
          'SPOTIFY_CLIENT_ID ve SPOTIFY_CLIENT_SECRET henüz Settings > Secrets bölümünde ayarlanmamış.',
        configured: false,
      });
      return;
    }

    const { state, nonce, codeChallenge } = createOAuthState();
    res.cookie(OAUTH_STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: creds.clientId,
      response_type: 'code',
      redirect_uri: getRedirectUri('/auth/callback'),
      state,
      scope: SPOTIFY_SCOPES,
      code_challenge_method: 'S256',
      code_challenge: codeChallenge,
      show_dialog: 'true',
    });

    res.json({ url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}` });
  };

  router.get('/api/auth/url', handleAuthUrl);
  router.get('/api/spotify/auth/url', handleAuthUrl);

  router.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(OAUTH_STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

    const consumed = consumeOAuthState(state, stateNonce);
    if (error || !code || !consumed) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            error === 'access_denied'
              ? 'Spotify bağlantısı iptal edildi.'
              : error || 'OAuth güvenlik doğrulaması başarısız oldu.',
          ),
        );
      return;
    }

    const creds = getSpotifyCredentials();
    if (!creds) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Spotify istemci bilgileri sunucuda tanımlı değil.'));
      return;
    }

    try {
      const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`, 'utf8').toString('base64');
      const tokenResp = await fetch(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
          code_verifier: consumed.codeVerifier,
        }),
      });

      const rawText = await tokenResp.text();
      let tokenData: {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error?: string;
        error_description?: string;
      } = {};
      try {
        tokenData = JSON.parse(rawText) as typeof tokenData;
      } catch {
        throw new Error('Spotify jeton yanıtı okunamadı');
      }

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Spotify token exchange failed');
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSpotifySession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? null,
        expiresIn: tokenData.expires_in,
      });

      res.cookie(OAUTH_SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Spotify OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Spotify bağlantısı sırasında jeton alınamadı.'));
    }
  });

  const handleAuthStatus = async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    res.json({
      connected: Boolean(token),
      configured: Boolean(getSpotifyCredentials()),
      redirectUri: getRedirectUri('/auth/callback'),
    });
  };

  router.get('/api/auth/status', handleAuthStatus);
  router.get('/api/spotify/status', handleAuthStatus);

  router.post('/api/spotify/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    deleteSpotifySession(sid);
    res.clearCookie(OAUTH_SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  router.get('/api/spotify/sdk-token', async (req: Request, res: Response) => {
    if (!isSameOriginRead(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    res.json({ accessToken: token });
  });

  router.get('/api/spotify/me', async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    try {
      const resp = await spotifyApiFetch(token, '/me');
      if (!resp.ok) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      const raw = (await resp.json()) as {
        id?: string;
        display_name?: string;
        email?: string;
        product?: string;
        images?: Array<{ url?: string }>;
      };
      const avatarUrl =
        Array.isArray(raw.images) &&
        typeof raw.images[0]?.url === 'string' &&
        raw.images[0].url.startsWith('https://')
          ? raw.images[0].url
          : null;

      const profile: SpotifyUserProfile = {
        id: raw.id || 'spotify_user',
        displayName: raw.display_name || raw.id || 'Spotify Kullanıcısı',
        email: typeof raw.email === 'string' ? raw.email : null,
        product: raw.product || 'free',
        avatarUrl,
      };
      res.json({ profile });
    } catch {
      res.status(500).json({ error: 'Spotify profili alınamadı.' });
    }
  });

  router.get('/api/spotify/library', async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    try {
      const [playlistsResp, topResp, recentResp] = await Promise.all([
        spotifyApiFetch(token, '/me/playlists?limit=20'),
        spotifyApiFetch(token, '/me/top/tracks?limit=20&time_range=short_term'),
        spotifyApiFetch(token, '/me/player/recently-played?limit=20'),
      ]);

      if (playlistsResp.status === 401) {
        await handleSpotifyApiError(playlistsResp, res);
        return;
      }

      const playlists: SpotifyPlaylist[] = [];
      if (playlistsResp.ok) {
        const pJson = (await playlistsResp.json()) as { items?: unknown[] };
        for (const item of pJson.items ?? []) {
          const normalized = normalizeSpotifyPlaylist(item);
          if (normalized) playlists.push(normalized);
        }
      }

      const topTracks: SpotifyTrack[] = [];
      if (topResp.ok) {
        const tJson = (await topResp.json()) as { items?: unknown[] };
        for (const item of tJson.items ?? []) {
          const normalized = normalizeSpotifyTrack(item);
          if (normalized) topTracks.push(normalized);
        }
      }

      const recentTracks: SpotifyTrack[] = [];
      const seenRecent = new Set<string>();
      if (recentResp.ok) {
        const rJson = (await recentResp.json()) as { items?: Array<{ track?: unknown }> };
        for (const entry of rJson.items ?? []) {
          const normalized = normalizeSpotifyTrack(entry?.track);
          if (normalized && !seenRecent.has(normalized.id)) {
            seenRecent.add(normalized.id);
            recentTracks.push(normalized);
          }
        }
      }

      res.json({ playlists, topTracks, recentTracks });
    } catch {
      res.status(500).json({ error: 'Spotify kütüphanesi yüklenemedi.' });
    }
  });

  router.get('/api/spotify/playlists/:playlistId/tracks', async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    const playlistId = req.params['playlistId'];
    if (!isValidSpotifyId(playlistId)) {
      res.status(400).json({ error: 'Geçersiz çalma listesi kimliği.' });
      return;
    }
    try {
      const resp = await spotifyApiFetch(
        token,
        `/playlists/${encodeURIComponent(playlistId)}/tracks?limit=35`,
      );
      if (!resp.ok) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      const json = (await resp.json()) as { items?: Array<{ track?: unknown }> };
      const tracks: SpotifyTrack[] = [];
      for (const entry of json.items ?? []) {
        const normalized = normalizeSpotifyTrack(entry?.track);
        if (normalized) tracks.push(normalized);
      }
      res.json({ tracks });
    } catch {
      res.status(500).json({ error: 'Çalma listesi parçaları alınamadı.' });
    }
  });

  router.get('/api/spotify/search', async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    const query = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 100) : '';
    if (!query) {
      res.json({ tracks: [] });
      return;
    }
    try {
      const params = new URLSearchParams({ q: query, type: 'track', limit: '20' });
      const resp = await spotifyApiFetch(token, `/search?${params.toString()}`);
      if (!resp.ok) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      const json = (await resp.json()) as { tracks?: { items?: unknown[] } };
      const tracks: SpotifyTrack[] = [];
      for (const item of json.tracks?.items ?? []) {
        const normalized = normalizeSpotifyTrack(item);
        if (normalized) tracks.push(normalized);
      }
      res.json({ tracks });
    } catch {
      res.status(500).json({ error: 'Spotify araması başarısız oldu.' });
    }
  });

  router.get('/api/spotify/playback', async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    try {
      const [playerResp, devicesResp] = await Promise.all([
        spotifyApiFetch(token, '/me/player'),
        spotifyApiFetch(token, '/me/player/devices'),
      ]);

      if (playerResp.status === 401) {
        await handleSpotifyApiError(playerResp, res);
        return;
      }

      let state: SpotifyPlaybackState | null = null;
      if (playerResp.status === 200) {
        const raw = (await playerResp.json()) as {
          is_playing?: boolean;
          progress_ms?: number;
          item?: unknown;
          device?: { id?: string; name?: string; volume_percent?: number };
        };
        const track = normalizeSpotifyTrack(raw.item);
        state = {
          isPlaying: Boolean(raw.is_playing),
          progressMs: typeof raw.progress_ms === 'number' ? raw.progress_ms : 0,
          durationMs: track?.durationMs ?? 0,
          volumePercent:
            typeof raw.device?.volume_percent === 'number' ? raw.device.volume_percent : 70,
          deviceId: typeof raw.device?.id === 'string' ? raw.device.id : null,
          deviceName: typeof raw.device?.name === 'string' ? raw.device.name : null,
          track,
        };
      }

      const devices: SpotifyDevice[] = [];
      if (devicesResp.ok) {
        const dJson = (await devicesResp.json()) as {
          devices?: Array<{
            id?: string | null;
            name?: string;
            type?: string;
            is_active?: boolean;
            volume_percent?: number | null;
          }>;
        };
        for (const d of dJson.devices ?? []) {
          if (typeof d.id === 'string' && d.id) {
            devices.push({
              id: d.id,
              name: d.name || 'Spotify Cihazı',
              type: d.type || 'Computer',
              isActive: Boolean(d.is_active),
              volumePercent: typeof d.volume_percent === 'number' ? d.volume_percent : null,
            });
          }
        }
      }

      res.json({ state, devices });
    } catch {
      res.status(500).json({ error: 'Çalma durumu alınamadı.' });
    }
  });

  router.put('/api/spotify/playback/play', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }

    const deviceId = isValidSpotifyId(req.body?.deviceId) ? req.body.deviceId : undefined;
    const uri = isValidSpotifyUri(req.body?.uri) ? req.body.uri : undefined;
    const contextUri = isValidSpotifyUri(req.body?.contextUri) ? req.body.contextUri : undefined;
    const positionMs =
      typeof req.body?.positionMs === 'number' && Number.isFinite(req.body.positionMs)
        ? Math.max(0, Math.round(req.body.positionMs))
        : undefined;

    const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
    const payload: Record<string, unknown> = {};
    if (uri && uri.startsWith('spotify:track:')) {
      payload.uris = [uri];
    } else if (contextUri) {
      payload.context_uri = contextUri;
    }
    if (typeof positionMs === 'number') payload.position_ms = positionMs;

    try {
      const resp = await spotifyApiFetch(token, `/me/player/play${query}`, {
        method: 'PUT',
        body: Object.keys(payload).length > 0 ? JSON.stringify(payload) : undefined,
      });
      if (!resp.ok && resp.status !== 204) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Parça çalınamadı.' });
    }
  });

  router.put('/api/spotify/playback/pause', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    const deviceId = isValidSpotifyId(req.body?.deviceId) ? req.body.deviceId : undefined;
    const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
    try {
      const resp = await spotifyApiFetch(token, `/me/player/pause${query}`, { method: 'PUT' });
      if (!resp.ok && resp.status !== 204) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Çalma duraklatılamadı.' });
    }
  });

  router.post('/api/spotify/playback/next', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    const deviceId = isValidSpotifyId(req.body?.deviceId) ? req.body.deviceId : undefined;
    const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
    try {
      const resp = await spotifyApiFetch(token, `/me/player/next${query}`, { method: 'POST' });
      if (!resp.ok && resp.status !== 204) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Sonraki parçaya geçilemedi.' });
    }
  });

  router.post('/api/spotify/playback/previous', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    const deviceId = isValidSpotifyId(req.body?.deviceId) ? req.body.deviceId : undefined;
    const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
    try {
      const resp = await spotifyApiFetch(token, `/me/player/previous${query}`, { method: 'POST' });
      if (!resp.ok && resp.status !== 204) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Önceki parçaya dönülemedi.' });
    }
  });

  router.put('/api/spotify/playback/seek', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    const positionMs =
      typeof req.body?.positionMs === 'number' && Number.isFinite(req.body.positionMs)
        ? Math.max(0, Math.round(req.body.positionMs))
        : 0;
    const deviceId = isValidSpotifyId(req.body?.deviceId) ? req.body.deviceId : undefined;
    const params = new URLSearchParams({ position_ms: String(positionMs) });
    if (deviceId) params.set('device_id', deviceId);
    try {
      const resp = await spotifyApiFetch(token, `/me/player/seek?${params.toString()}`, {
        method: 'PUT',
      });
      if (!resp.ok && resp.status !== 204) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'İlerleme konumu güncellenemedi.' });
    }
  });

  router.put('/api/spotify/playback/volume', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    const volumePercent =
      typeof req.body?.volumePercent === 'number' && Number.isFinite(req.body.volumePercent)
        ? Math.min(100, Math.max(0, Math.round(req.body.volumePercent)))
        : 70;
    const deviceId = isValidSpotifyId(req.body?.deviceId) ? req.body.deviceId : undefined;
    const params = new URLSearchParams({ volume_percent: String(volumePercent) });
    if (deviceId) params.set('device_id', deviceId);
    try {
      const resp = await spotifyApiFetch(token, `/me/player/volume?${params.toString()}`, {
        method: 'PUT',
      });
      if (!resp.ok && resp.status !== 204) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Ses düzeyi güncellenemedi.' });
    }
  });

  router.put('/api/spotify/playback/transfer', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Spotify bağlı değil.' });
      return;
    }
    if (!isValidSpotifyId(req.body?.deviceId)) {
      res.status(400).json({ error: 'Geçersiz cihaz kimliği.' });
      return;
    }
    try {
      const resp = await spotifyApiFetch(token, '/me/player', {
        method: 'PUT',
        body: JSON.stringify({
          device_ids: [req.body.deviceId],
          play: Boolean(req.body?.play),
        }),
      });
      if (!resp.ok && resp.status !== 204) {
        await handleSpotifyApiError(resp, res);
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Oynatma cihazı değiştirilemedi.' });
    }
  });

  return router;
}
