import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canInteractWithSpotifyHandle,
  CURATED_SPOTIFY_PRESETS,
  formatTrackDuration,
  normalizeSpotifyPlaylist,
  normalizeSpotifyTrack,
  parseSpotifyResourceUrl,
  shouldOpenRightEdgeDrawer,
  SPOTIFY_FEATURE_UNAVAILABLE,
  SPOTIFY_UNAVAILABLE_LABEL,
} from './spotifyHelpers';
import {
  consumeOAuthState,
  createOAuthState,
  deleteSpotifySession,
  getRedirectUri,
  getSpotifySessionEntry,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSpotifySession,
} from '../../server/oauthHelpers';

test('parseSpotifyResourceUrl parses valid Spotify URLs/URIs and rejects unsafe inputs', () => {
  const track = parseSpotifyResourceUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=123');
  assert.deepEqual(track, {
    kind: 'track',
    id: '4cOdK2wGLETKBW3PvgPWqT',
    embedUrl: 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?utm_source=generator&theme=0',
    openUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    label: 'Spotify Parça',
  });

  const intlPlaylist = parseSpotifyResourceUrl(
    'https://open.spotify.com/intl-tr/playlist/37i9dQZF1DWWQRwui0ExPn',
  );
  assert.equal(intlPlaylist?.kind, 'playlist');
  assert.equal(intlPlaylist?.id, '37i9dQZF1DWWQRwui0ExPn');

  const uri = parseSpotifyResourceUrl('spotify:album:1DFixLWuPkv3KT3TnV35m3');
  assert.equal(uri?.kind, 'album');
  assert.equal(uri?.id, '1DFixLWuPkv3KT3TnV35m3');

  assert.equal(parseSpotifyResourceUrl('javascript:alert(1)'), null);
  assert.equal(parseSpotifyResourceUrl('http://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'), null);
  assert.equal(parseSpotifyResourceUrl('https://evil.example.com/track/4cOdK2wGLETKBW3PvgPWqT'), null);
  assert.equal(parseSpotifyResourceUrl('https://open.spotify.com/user/test'), null);
  assert.equal(parseSpotifyResourceUrl(''), null);
  assert.equal(CURATED_SPOTIFY_PRESETS.length >= 4, true);
});

test('formatTrackDuration and shouldOpenRightEdgeDrawer behave deterministically', () => {
  assert.equal(formatTrackDuration(0), '0:00');
  assert.equal(formatTrackDuration(-500), '0:00');
  assert.equal(formatTrackDuration(65_000), '1:05');
  assert.equal(formatTrackDuration(214_999), '3:34');

  assert.equal(shouldOpenRightEdgeDrawer(10, 0.1), false);
  assert.equal(shouldOpenRightEdgeDrawer(48, 0.05), true);
  assert.equal(shouldOpenRightEdgeDrawer(25, 0.4), true);
  assert.equal(shouldOpenRightEdgeDrawer(20, 0.9), false);

  assert.equal(SPOTIFY_FEATURE_UNAVAILABLE, true);
  assert.equal(SPOTIFY_UNAVAILABLE_LABEL, 'Şu anda kullanılmıyor');
  assert.equal(canInteractWithSpotifyHandle(true, true), false);
  assert.equal(canInteractWithSpotifyHandle(false, true), false);
  assert.equal(canInteractWithSpotifyHandle(false, false), false);
  assert.equal(canInteractWithSpotifyHandle(true, false), true);
});

test('normalizeSpotifyTrack and normalizeSpotifyPlaylist enforce safe HTTPS media URLs', () => {
  const track = normalizeSpotifyTrack({
    id: '4cOdK2wGLETKBW3PvgPWqT',
    name: 'Gece Yolculuğu',
    duration_ms: 195000,
    preview_url: 'https://p.scdn.co/mp3-preview/abc',
    artists: [{ name: 'Sanatçı A' }, { name: 'Sanatçı B' }],
    album: {
      name: 'Albüm X',
      images: [{ url: 'https://i.scdn.co/image/large' }, { url: 'https://i.scdn.co/image/med' }],
    },
  });
  assert.equal(track?.artists, 'Sanatçı A, Sanatçı B');
  assert.equal(track?.albumArt, 'https://i.scdn.co/image/med');
  assert.equal(track?.previewUrl, 'https://p.scdn.co/mp3-preview/abc');

  const unsafeTrack = normalizeSpotifyTrack({
    id: 'track123456',
    name: 'Test',
    preview_url: 'javascript:alert(1)',
    album: { images: [{ url: 'http://insecure.local/a.jpg' }] },
  });
  assert.equal(unsafeTrack?.albumArt, null);
  assert.equal(unsafeTrack?.previewUrl, null);
  assert.equal(normalizeSpotifyTrack({}), null);

  const pl = normalizeSpotifyPlaylist({
    id: '37i9dQZF1DWWQRwui0ExPn',
    name: 'Lo-Fi Beats',
    owner: { display_name: 'Spotify' },
    tracks: { total: 42 },
    images: [{ url: 'https://i.scdn.co/image/pl' }],
  });
  assert.equal(pl?.trackCount, 42);
  assert.equal(pl?.imageUrl, 'https://i.scdn.co/image/pl');
});

test('server OAuth state binding, session lifecycle, origin validation, and callback HTML are secure', () => {
  const prevAppUrl = process.env['APP_URL'];
  process.env['APP_URL'] = 'https://kora-preview.run.app/';

  assert.equal(getRedirectUri('/auth/callback'), 'https://kora-preview.run.app/auth/callback');
  assert.equal(isAllowedRequestOrigin('https://kora-preview.run.app'), true);
  assert.equal(isAllowedRequestOrigin('https://evil.run.app'), false);
  assert.equal(isAllowedRequestOrigin(undefined), false);

  const { state, nonce, codeVerifier, codeChallenge } = createOAuthState();
  assert.ok(state.length >= 32);
  assert.ok(nonce.length >= 32);
  assert.ok(codeVerifier.length >= 32);
  assert.ok(codeChallenge.length >= 32);

  // Wrong nonce must fail and still consume the single-use state
  const { state: s2, nonce: n2 } = createOAuthState();
  assert.equal(consumeOAuthState(s2, 'wrong-nonce'), null);
  assert.equal(consumeOAuthState(s2, n2), null);

  // Valid state + nonce succeeds once, fails on replay
  const consumed = consumeOAuthState(state, nonce);
  assert.equal(consumed?.codeVerifier, codeVerifier);
  assert.equal(consumeOAuthState(state, nonce), null);

  saveSpotifySession('sid_1', {
    accessToken: 'tok_123',
    refreshToken: 'ref_456',
    expiresIn: 3600,
  });
  assert.equal(getSpotifySessionEntry('sid_1')?.accessToken, 'tok_123');
  deleteSpotifySession('sid_1');
  assert.equal(getSpotifySessionEntry('sid_1'), null);

  const html = renderOAuthCallbackHtml(false, '<script>alert(1)</script>');
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('\\u003cscript>alert(1)\\u003c/script>'), true);

  if (prevAppUrl === undefined) delete process.env['APP_URL'];
  else process.env['APP_URL'] = prevAppUrl;
});
