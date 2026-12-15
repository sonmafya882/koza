import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface PendingOAuthState {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface SpotifySessionEntry {
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: number;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __spotifyPendingStates?: Map<string, PendingOAuthState>;
  __spotifySessions?: Map<string, SpotifySessionEntry>;
};

const pendingStates = (globalStore.__spotifyPendingStates ??= new Map());
const sessions = (globalStore.__spotifySessions ??= new Map());

export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function createOAuthState(): {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = toBase64Url(crypto.randomBytes(48));
  const codeChallenge = toBase64Url(crypto.createHash('sha256').update(codeVerifier, 'ascii').digest());

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeVerifier, codeChallenge };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { codeVerifier: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!valid) return null;

  return { codeVerifier: entry.codeVerifier };
}

export function saveSpotifySession(
  sessionId: string,
  tokens: {
    accessToken: string;
    refreshToken?: string | null;
    expiresIn?: number;
  },
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const expiresInMs =
    typeof tokens.expiresIn === 'number' && Number.isFinite(tokens.expiresIn) && tokens.expiresIn > 0
      ? tokens.expiresIn * 1000
      : 3600 * 1000;

  sessions.set(sessionId, {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken ?? null,
    tokenExpiresAt: now + expiresInMs,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSpotifySessionEntry(sessionId: string | undefined): SpotifySessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSpotifySession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export async function getValidSpotifyAccessToken(sessionId: string | undefined): Promise<string | null> {
  if (!sessionId) return null;
  const entry = getSpotifySessionEntry(sessionId);
  if (!entry) return null;

  const now = Date.now();
  if (entry.tokenExpiresAt - now > 60_000) {
    return entry.accessToken;
  }

  if (!entry.refreshToken) {
    return entry.tokenExpiresAt > now ? entry.accessToken : null;
  }

  const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
  if (!clientId || !clientSecret) {
    return entry.tokenExpiresAt > now ? entry.accessToken : null;
  }

  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: entry.refreshToken,
      }),
    });

    if (!resp.ok) {
      return entry.tokenExpiresAt > now ? entry.accessToken : null;
    }

    const refreshed = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };

    if (!refreshed.access_token) {
      return entry.tokenExpiresAt > now ? entry.accessToken : null;
    }

    saveSpotifySession(sessionId, {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token || entry.refreshToken,
      expiresIn: refreshed.expires_in,
    });

    return refreshed.access_token;
  } catch {
    return entry.tokenExpiresAt > now ? entry.accessToken : null;
  }
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Spotify kimlik doğrulaması başarısız.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Spotify bağlantısı başarılı. Bu pencere otomatik olarak kapanacak.'
    : 'Spotify bağlantısı tamamlanamadı. Bu pencereyi kapatıp tekrar deneyebilirsiniz.';

  return `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8" />
    <title>Spotify Bağlantısı</title>
    <style>
      body { background: #0C0D10; color: #F4F4F5; font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      p { max-width: 360px; line-height: 1.5; font-size: 14px; color: #D4D4D8; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
