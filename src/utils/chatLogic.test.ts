import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackUserProfile,
  buildProfileCacheKey,
  canUserWriteToChannel,
  categorizeChannels,
  clampChannelSidebarWidth,
  clampVoiceVolume,
  classifyAttachmentKind,
  computeSelfMonitorGain,
  DEFAULT_APP_PREFS,
  DEFAULT_PROTECTED_SERVER_ID,
  DEFAULT_VOICE_SETTINGS,
  deriveUsernameFromEmail,
  EMPTY_ROLE_PERMISSIONS,
  filterGifCatalog,
  formatFileSize,
  formatVoiceCapacityBadge,
  GIF_CATALOG,
  groupMessages,
  groupVoiceParticipantsByChannel,
  inferMimeTypeFromFileName,
  isPublicCommunityThresholdMet,
  isUserEffectivelyOnline,
  isValidEmailAddress,
  isValidGifUrl,
  isVoiceChannelFull,
  KORA_COLOR_PALETTES,
  makeServerInitials,
  normalizeColorPalette,
  normalizeInviteCode,
  normalizeServerVisibility,
  parseCachedUserProfile,
  parseHttpRange,
  PRESENCE_STALE_AFTER_MS,
  PUBLIC_DIRECTORY_MIN_MEMBERS,
  resolveAttachmentPreviewMode,
  sanitizeAppPreferences,
  sanitizeChannelNameSlug,
  sanitizeFileName,
  sanitizeServerMemberLimit,
  sanitizeVoiceLimit,
  sanitizeVoiceSettings,
  SERVER_TEMPLATES,
  shouldHideServerMembers,
  shouldInitiateWebRtcPeer,
  shouldOpenPullDrawer,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  STUDIO_ACCENT_COLORS,
  STUDIO_BANNER_COLORS,
  toggleReactionInList,
  upsertMessageIdempotent,
  validateAuthInput,
  validateEmailAuthInput,
} from './chatLogic';
import type { Channel, ChatMessage, VoiceParticipant } from '../types/chat';

function makeMsg(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: overrides.id ?? 'm1',
    channelId: 'ch1',
    dmThreadId: null,
    userId: overrides.userId ?? 'u1',
    author: {
      id: overrides.userId ?? 'u1',
      username: 'ahmet',
      displayName: 'Ahmet',
      avatarUrl: null,
    },
    content: overrides.content ?? 'Merhaba',
    replyToId: overrides.replyToId ?? null,
    replyTo: null,
    attachments: [],
    reactions: [],
    createdAt: overrides.createdAt ?? 1000,
    editedAt: null,
  };
}

test('formatFileSize formats bytes, KB, MB, GB, TB accurately', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(1536), '1.50 KB');
  assert.equal(formatFileSize(50 * 1024 * 1024), '50.0 MB');
  assert.equal(formatFileSize(3.5 * 1024 * 1024 * 1024), '3.50 GB');
  assert.equal(formatFileSize(2 * 1024 * 1024 * 1024 * 1024), '2.00 TB');
});

test('classifyAttachmentKind detects image, video, audio, and generic files', () => {
  assert.equal(classifyAttachmentKind('video/mp4', 'clip.mp4'), 'video');
  assert.equal(classifyAttachmentKind('application/octet-stream', 'movie.mkv'), 'video');
  assert.equal(classifyAttachmentKind('image/webp', 'photo.webp'), 'image');
  assert.equal(classifyAttachmentKind('', 'shot.HEIC'), 'image');
  assert.equal(classifyAttachmentKind('audio/mpeg', 'track.mp3'), 'audio');
  assert.equal(classifyAttachmentKind('application/zip', 'archive.zip'), 'file');
});

test('parseHttpRange parses valid byte ranges and rejects out-of-bounds ranges', () => {
  assert.deepEqual(parseHttpRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseHttpRange('bytes=500-', 1000), { start: 500, end: 999 });
  assert.deepEqual(parseHttpRange('bytes=-200', 1000), { start: 800, end: 999 });
  assert.equal(parseHttpRange('bytes=1200-1300', 1000), null);
  assert.equal(parseHttpRange('bytes=500-100', 1000), null);
  assert.equal(parseHttpRange(undefined, 1000), null);
});

test('sanitizeFileName removes path traversal and dangerous characters', () => {
  assert.equal(sanitizeFileName('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFileName('C:\\fakepath\\video<1>.mp4'), 'video_1_.mp4');
  assert.equal(sanitizeFileName(''), 'dosya');
});

test('groupMessages merges consecutive messages from same author within gap unless replying', () => {
  const msgs = [
    makeMsg({ id: '1', userId: 'u1', createdAt: 10_000 }),
    makeMsg({ id: '2', userId: 'u1', createdAt: 40_000 }),
    makeMsg({ id: '3', userId: 'u1', createdAt: 50_000, replyToId: '1' }),
    makeMsg({ id: '4', userId: 'u2', createdAt: 55_000 }),
    makeMsg({ id: '5', userId: 'u2', createdAt: 500_000 }),
  ];

  const groups = groupMessages(msgs, 5 * 60 * 1000);
  assert.equal(groups.length, 4);
  assert.deepEqual(
    groups.map((g) => g.messages.map((m) => m.id)),
    [['1', '2'], ['3'], ['4'], ['5']],
  );
});

test('upsertMessageIdempotent prevents duplicates on reconnect race', () => {
  const m1 = makeMsg({ id: 'm1', createdAt: 1000, content: 'ilk' });
  const m2 = makeMsg({ id: 'm2', createdAt: 2000, content: 'iki' });
  const list1 = upsertMessageIdempotent([m1], m2);
  assert.equal(list1.length, 2);

  const m1Updated = makeMsg({ id: 'm1', createdAt: 1000, content: 'güncel' });
  const list2 = upsertMessageIdempotent(list1, m1Updated);
  assert.equal(list2.length, 2);
  assert.equal(list2[0].content, 'güncel');
});

test('validateAuthInput enforces required credentials and format rules', () => {
  assert.ok(validateAuthInput('login', { username: 'ab', password: 'password1' }));
  assert.ok(validateAuthInput('login', { username: 'bad user!', password: 'password1' }));
  assert.ok(validateAuthInput('register', { username: 'ahmet1', displayName: 'A', password: 'password1' }));
  assert.ok(validateAuthInput('register', { username: 'ahmet1', displayName: 'Ahmet', password: '123' }));
  assert.equal(validateAuthInput('register', { username: 'ahmet_1', displayName: 'Ahmet Yılmaz', password: 'password1' }), null);
});

test('makeServerInitials creates crisp 2-letter server emblems', () => {
  assert.equal(makeServerInitials('Kora Topluluk'), 'KT');
  assert.equal(makeServerInitials('Tasarım'), 'TA');
  assert.equal(makeServerInitials('   '), 'KR');
});

test('categorizeChannels separates text, media, and voice channels while preserving order', () => {
  const sample: Channel[] = [
    { id: 'c1', serverId: 's1', name: 'genel', type: 'text', topic: '', position: 0, createdAt: 1 },
    { id: 'c2', serverId: 's1', name: 'medya-akışı', type: 'media', topic: '', position: 1, createdAt: 2 },
    { id: 'c3', serverId: 's1', name: 'dosya-merkezi', type: 'text', topic: '', position: 2, createdAt: 3 },
    { id: 'c4', serverId: 's1', name: 'sesli-sohbet', type: 'voice', topic: '', position: 3, createdAt: 4 },
  ];
  const grouped = categorizeChannels(sample);
  assert.deepEqual(grouped.textChannels.map((c) => c.id), ['c1', 'c3']);
  assert.deepEqual(grouped.mediaChannels.map((c) => c.id), ['c2']);
  assert.deepEqual(grouped.voiceChannels.map((c) => c.id), ['c4']);
});

test('clampChannelSidebarWidth enforces bounds and detects collapse pull threshold', () => {
  assert.deepEqual(clampChannelSidebarWidth(280), { width: 280, shouldCollapse: false });
  assert.deepEqual(clampChannelSidebarWidth(190), { width: SIDEBAR_MIN_WIDTH, shouldCollapse: false });
  assert.deepEqual(clampChannelSidebarWidth(500), { width: SIDEBAR_MAX_WIDTH, shouldCollapse: false });
  assert.deepEqual(clampChannelSidebarWidth(120), { width: SIDEBAR_DEFAULT_WIDTH, shouldCollapse: true });
});

test('shouldOpenPullDrawer triggers on pull distance or fast cursor flick', () => {
  assert.equal(shouldOpenPullDrawer(0, 0), false);
  assert.equal(shouldOpenPullDrawer(30, 0.1), false);
  assert.equal(shouldOpenPullDrawer(64, 0.05), true);
  assert.equal(shouldOpenPullDrawer(28, 0.5), true);
});

test('isValidEmailAddress and deriveUsernameFromEmail handle valid and malformed inputs', () => {
  assert.equal(isValidEmailAddress('kullanici@ornek.com'), true);
  assert.equal(isValidEmailAddress('ad.soyad+test@gmail.com'), true);
  assert.equal(isValidEmailAddress('bad-email'), false);
  assert.equal(isValidEmailAddress('user@localhost'), false);
  assert.equal(isValidEmailAddress('user name@gmail.com'), false);

  assert.equal(deriveUsernameFromEmail('ali.veli@gmail.com'), 'ali.veli');
  assert.equal(deriveUsernameFromEmail('Çiğdem!@ornek.com'), 'i_dem');
  assert.equal(deriveUsernameFromEmail('ab@ornek.com'), 'kora_ab');
  assert.equal(deriveUsernameFromEmail('ali@ornek.com', 'Ozel_Kullanici'), 'ozel_kullanici');
});

test('validateEmailAuthInput validates email registration and email/username login', () => {
  assert.ok(
    validateEmailAuthInput('register', {
      identifierOrEmail: 'not-an-email',
      username: 'ahmet1',
      displayName: 'Ahmet',
      password: 'password1',
    }),
  );
  assert.equal(
    validateEmailAuthInput('register', {
      identifierOrEmail: 'ahmet@ornek.com',
      username: 'ahmet_1',
      displayName: 'Ahmet Yılmaz',
      password: 'password1',
    }),
    null,
  );
  assert.equal(
    validateEmailAuthInput('login', {
      identifierOrEmail: 'ahmet@ornek.com',
      password: 'password1',
    }),
    null,
  );
  assert.equal(
    validateEmailAuthInput('login', {
      identifierOrEmail: 'asadsa',
      password: 'password1',
    }),
    null,
  );
  assert.ok(
    validateEmailAuthInput('login', {
      identifierOrEmail: 'bad@@example.com',
      password: 'password1',
    }),
  );
});

test('shouldInitiateWebRtcPeer resolves asymmetric initiator without glare', () => {
  assert.equal(shouldInitiateWebRtcPeer('usr_a', 'usr_a'), false);
  assert.equal(shouldInitiateWebRtcPeer('', 'usr_b'), false);
  assert.notEqual(
    shouldInitiateWebRtcPeer('usr_alice', 'usr_bob'),
    shouldInitiateWebRtcPeer('usr_bob', 'usr_alice'),
  );
});

test('groupVoiceParticipantsByChannel groups and sorts speakers by join time', () => {
  const list: VoiceParticipant[] = [
    {
      userId: 'u2',
      username: 'b',
      displayName: 'B',
      avatarUrl: null,
      channelId: 'v1',
      serverId: 's1',
      muted: false,
      deafened: false,
      speaking: true,
      joinedAt: 200,
    },
    {
      userId: 'u1',
      username: 'a',
      displayName: 'A',
      avatarUrl: null,
      channelId: 'v1',
      serverId: 's1',
      muted: true,
      deafened: false,
      speaking: false,
      joinedAt: 100,
    },
    {
      userId: 'u3',
      username: 'c',
      displayName: 'C',
      avatarUrl: null,
      channelId: 'v2',
      serverId: 's1',
      muted: false,
      deafened: false,
      speaking: false,
      joinedAt: 150,
    },
  ];
  const grouped = groupVoiceParticipantsByChannel(list);
  assert.deepEqual(grouped.v1.map((p) => p.userId), ['u1', 'u2']);
  assert.deepEqual(grouped.v2.map((p) => p.userId), ['u3']);
});

test('resolveAttachmentPreviewMode and inferMimeTypeFromFileName classify pdf, text, media, and binary files', () => {
  assert.equal(resolveAttachmentPreviewMode('image', 'image/png', 'a.png'), 'image');
  assert.equal(resolveAttachmentPreviewMode('video', 'video/mp4', 'a.mp4'), 'video');
  assert.equal(resolveAttachmentPreviewMode('audio', 'audio/mpeg', 'a.mp3'), 'audio');
  assert.equal(resolveAttachmentPreviewMode('file', 'application/pdf', 'rapor.pdf'), 'pdf');
  assert.equal(resolveAttachmentPreviewMode('file', 'application/octet-stream', 'belge.PDF'), 'pdf');
  assert.equal(resolveAttachmentPreviewMode('file', 'text/plain', 'notlar.txt'), 'text');
  assert.equal(resolveAttachmentPreviewMode('file', 'application/octet-stream', 'ayarlar.json'), 'text');
  assert.equal(resolveAttachmentPreviewMode('file', 'application/zip', 'arsiv.zip'), 'download');

  assert.equal(inferMimeTypeFromFileName('application/octet-stream', 'rapor.pdf'), 'application/pdf');
  assert.equal(inferMimeTypeFromFileName('', 'notlar.txt'), 'text/plain; charset=utf-8');
  assert.equal(inferMimeTypeFromFileName('image/webp', 'photo.webp'), 'image/webp');
});

test('isValidGifUrl, filterGifCatalog, normalizeInviteCode, and clampVoiceVolume work accurately', () => {
  assert.equal(isValidGifUrl('/gifs/alkis.gif'), true);
  assert.equal(isValidGifUrl('https://media.giphy.com/media/abc/giphy.gif'), true);
  assert.equal(isValidGifUrl('javascript:alert(1)'), false);
  assert.equal(isValidGifUrl('/gifs/../etc/passwd'), false);

  assert.equal(filterGifCatalog(GIF_CATALOG, 'alkış').length >= 1, true);
  assert.equal(filterGifCatalog(GIF_CATALOG, 'fire').some((g) => g.id === 'ates'), true);
  assert.equal(filterGifCatalog(GIF_CATALOG, '', 'kutlama').every((g) => g.category === 'kutlama'), true);

  assert.equal(normalizeInviteCode('kora2026'), 'KORA2026');
  assert.equal(normalizeInviteCode('https://kora.app/?invite=ab12cd'), 'AB12CD');
  assert.equal(clampVoiceVolume(250, 200), 200);
  assert.equal(clampVoiceVolume(-10, 100), 0);
});

test('categorizeChannels supports announcement, poll, and forum channels + poll percentages', async () => {
  const { computePollOptionPercentages, normalizeChannelType } = await import('./chatLogic');
  assert.equal(normalizeChannelType('announcement'), 'announcement');
  assert.equal(normalizeChannelType('poll'), 'poll');
  assert.equal(normalizeChannelType('forum'), 'forum');
  assert.equal(normalizeChannelType('unknown'), 'text');

  const sample: Channel[] = [
    { id: 'c1', serverId: 's1', name: 'duyurular', type: 'announcement', topic: '', position: 0, createdAt: 1 },
    { id: 'c2', serverId: 's1', name: 'anketler', type: 'poll', topic: '', position: 1, createdAt: 2 },
    { id: 'c3', serverId: 's1', name: 'forum', type: 'forum', topic: '', position: 2, createdAt: 3 },
  ];
  const grouped = categorizeChannels(sample);
  assert.deepEqual(grouped.announcementChannels.map((c) => c.id), ['c1']);
  assert.deepEqual(grouped.pollChannels.map((c) => c.id), ['c2']);
  assert.deepEqual(grouped.forumChannels.map((c) => c.id), ['c3']);

  assert.equal(GIF_CATALOG.length >= 30, true);
  assert.equal(filterGifCatalog(GIF_CATALOG, '', 'oyun').some((g) => g.id === 'gg'), true);
  assert.equal(
    filterGifCatalog(GIF_CATALOG, '', 'all', new Set(['gg', 'alkis']), true).length,
    2,
  );

  const percents = computePollOptionPercentages([
    { id: 'o1', text: 'Evet', voteCount: 3, voterIds: ['a', 'b', 'c'] },
    { id: 'o2', text: 'Hayır', voteCount: 1, voterIds: ['d'] },
  ]);
  assert.equal(percents[0].percent, 75);
  assert.equal(percents[1].percent, 25);
});

test('buildDeterministicPairId, parseKoraBlobUri, clampTextField, and sanitizeHexColor enforce blueprint bounds', async () => {
  const {
    buildDeterministicPairId,
    parseKoraBlobUri,
    clampTextField,
    sanitizeHexColor,
  } = await import('./chatLogic');

  assert.equal(buildDeterministicPairId('dm', 'uid_z', 'uid_a'), 'dm_uid_a_uid_z');
  assert.equal(buildDeterministicPairId('fr', 'uid_a', 'uid_z'), 'fr_uid_a_uid_z');
  assert.equal(buildDeterministicPairId('dm', 'a'.repeat(80), 'b'.repeat(80)).length <= 128, true);

  assert.deepEqual(parseKoraBlobUri('kora-blob://server/srv_1/blob_99'), {
    scopeType: 'server',
    scopeId: 'srv_1',
    blobId: 'blob_99',
  });
  assert.deepEqual(parseKoraBlobUri('kora-blob://dm/dm_1/blob_2'), {
    scopeType: 'dm',
    scopeId: 'dm_1',
    blobId: 'blob_2',
  });
  assert.equal(parseKoraBlobUri('https://example.com/a.png'), null);
  assert.equal(parseKoraBlobUri('kora-blob://invalid/x/y'), null);

  assert.equal(clampTextField('  merhaba  ', 4), 'merh');
  assert.equal(clampTextField(null, 20, 'varsayilan'), 'varsayilan');

  assert.equal(sanitizeHexColor('#2EC486', '#000000'), '#2EC486');
  assert.equal(sanitizeHexColor('red', '#E8A33D'), '#E8A33D');
});

test('access control helpers normalize emails, enforce verified admin check, and generate valid invite codes', async () => {
  const {
    OWNER_ADMIN_EMAIL,
    generateAccessInviteCode,
    isAdminEmail,
    normalizeAccessEmail,
    normalizeAccessInviteCode,
  } = await import('./chatLogic');

  assert.equal(normalizeAccessEmail('  SonMafya882@GMAIL.com '), OWNER_ADMIN_EMAIL);
  assert.equal(isAdminEmail('SONMAFYA882@gmail.com', true), true);
  assert.equal(isAdminEmail('SONMAFYA882@gmail.com', false), false);
  assert.equal(isAdminEmail('arkadas@gmail.com', true), false);
  assert.equal(isAdminEmail(null, true), false);

  assert.equal(normalizeAccessInviteCode(' kora-8x9m! '), 'KORA-8X9M');
  const code = generateAccessInviteCode('kora');
  assert.equal(/^KORA-[A-Z2-9]{8}$/.test(code), true);
});

test('chunk helpers split and reassemble multi-chunk payloads accurately', async () => {
  const { splitStringIntoChunks, joinChunkStrings, MAX_CHUNKED_UPLOAD_BYTES, BLOB_CHUNK_CHAR_SIZE } = await import('./chatLogic');
  assert.equal(MAX_CHUNKED_UPLOAD_BYTES, 25 * 1024 * 1024);

  const estimated25MbBase64Chars = Math.ceil(MAX_CHUNKED_UPLOAD_BYTES / 3) * 4 + 64;
  assert.equal(Math.ceil(estimated25MbBase64Chars / BLOB_CHUNK_CHAR_SIZE) <= 76, true);

  const sample = 'ABCDEFGHIJKLMN';
  const chunks = splitStringIntoChunks(sample, 4);
  assert.deepEqual(chunks, ['ABCD', 'EFGH', 'IJKL', 'MN']);

  const shuffled = [
    { chunkIndex: 2, data: chunks[2] },
    { chunkIndex: 0, data: chunks[0] },
    { chunkIndex: 3, data: chunks[3] },
    { chunkIndex: 1, data: chunks[1] },
  ];
  assert.equal(joinChunkStrings(shuffled), sample);
  assert.deepEqual(splitStringIntoChunks('', 4), []);
});

test('server role and co-member helpers normalize, sort, and isolate server members', async () => {
  const {
    normalizeRoleIds,
    sortServerRoles,
    resolveMemberRoles,
    mergeServerCoMembers,
  } = await import('./chatLogic');

  assert.deepEqual(
    normalizeRoleIds(['rol_1', 'rol_1', 'invalid id!', 'rol_2']),
    ['rol_1', 'rol_2'],
  );

  const roles = [
    { id: 'r_vip', name: 'VIP', position: 10, createdAt: 100 },
    { id: 'r_mod', name: 'Moderatör', position: 30, createdAt: 50 },
    { id: 'r_admin', name: 'Yönetici', position: 50, createdAt: 10 },
  ];
  assert.deepEqual(
    sortServerRoles(roles).map((r) => r.id),
    ['r_admin', 'r_mod', 'r_vip'],
  );
  assert.deepEqual(
    resolveMemberRoles(['r_vip', 'r_admin'], roles).map((r) => r.id),
    ['r_admin', 'r_vip'],
  );

  const coMembers = mergeServerCoMembers('me', {
    srv_1: [
      { id: 'me', displayName: 'Ben' },
      { id: 'u2', displayName: 'Zeynep' },
    ],
    srv_2: [
      { id: 'u2', displayName: 'Zeynep' },
      { id: 'u1', displayName: 'Ahmet' },
    ],
  });
  assert.deepEqual(
    coMembers.map((m) => m.id),
    ['u1', 'u2'],
  );
});

test('server templates, slash commands, callouts, and mention parsers behave accurately', async () => {
  const {
    SERVER_TEMPLATES,
    KORA_SLASH_COMMANDS,
    parseSlashCommand,
    extractCalloutBlock,
    parseMessageSegments,
    doesMessageMentionUser,
  } = await import('./chatLogic');

  assert.equal(SERVER_TEMPLATES.length >= 4, true);
  assert.equal(KORA_SLASH_COMMANDS.some((c) => c.command === 'duyuru'), true);
  assert.equal(KORA_SLASH_COMMANDS.some((c) => c.command === 'bilgi'), true);

  assert.deepEqual(parseSlashCommand('/duyuru Yeni etkinlik başlıyor!'), {
    kind: 'message',
    content: '[DUYURU] @everyone\nYeni etkinlik başlıyor!',
  });
  assert.deepEqual(parseSlashCommand('/bilgi Sunucu bakımı tamamlandı.'), {
    kind: 'message',
    content: '[BİLGİ]\nSunucu bakımı tamamlandı.',
  });
  assert.deepEqual(parseSlashCommand('/uyari Lütfen kurallara uyun.'), {
    kind: 'message',
    content: '[UYARI] @here\nLütfen kurallara uyun.',
  });
  assert.deepEqual(parseSlashCommand('/oylama Akşam yayın olsun mu?'), {
    kind: 'message',
    content: '[OYLAMA]\nAkşam yayın olsun mu?',
    autoReactions: ['👍', '👎'],
  });
  assert.deepEqual(parseSlashCommand('/davet'), { kind: 'invite' });
  assert.deepEqual(parseSlashCommand('/yardim'), { kind: 'help' });
  assert.deepEqual(parseSlashCommand('/temizle'), { kind: 'clear' });
  assert.deepEqual(parseSlashCommand('/zar 10', { rng: () => 0.5 }), {
    kind: 'message',
    content: '[ZAR]\n1-10 arası zar atıldı: 6',
  });
  assert.deepEqual(parseSlashCommand('/sec Elma, Armut', { rng: () => 0.9 }), {
    kind: 'message',
    content: '[SEÇİM]\nSeçenekler: Elma · Armut\nSeçilen: Armut',
  });
  assert.equal(parseSlashCommand('normal mesaj'), null);

  assert.deepEqual(extractCalloutBlock('[BİLGİ]\nÖnemli not'), {
    calloutType: 'bilgi',
    label: 'Bilgilendirme',
    body: 'Önemli not',
  });
  assert.deepEqual(extractCalloutBlock('Normal metin'), {
    calloutType: null,
    label: null,
    body: 'Normal metin',
  });

  const tokens = parseMessageSegments('Merhaba @everyone ve @ahmet_1!');
  assert.deepEqual(
    tokens.map((t) => [t.type, t.value]),
    [
      ['text', 'Merhaba '],
      ['mention', '@everyone'],
      ['text', ' ve '],
      ['mention', '@ahmet_1'],
      ['text', '!'],
    ],
  );

  assert.equal(doesMessageMentionUser('Selam @everyone', 'zeynep'), true);
  assert.equal(doesMessageMentionUser('Dikkat @here', 'zeynep'), true);
  assert.equal(doesMessageMentionUser('Naber @Zeynep?', 'zeynep'), true);
  assert.equal(doesMessageMentionUser('Naber @ahmet?', 'zeynep'), false);
});

test('screen share helpers handle quality presets, titles, durations, and voice participant state', async () => {
  const {
    KORA_SLASH_COMMANDS,
    parseSlashCommand,
    getStreamQualityConfig,
    sanitizeStreamTitle,
    formatStreamDuration,
  } = await import('./chatLogic');

  assert.equal(KORA_SLASH_COMMANDS.some((c) => c.command === 'yayin'), false);
  assert.equal(parseSlashCommand('/yayin Deneme'), null);

  assert.deepEqual(getStreamQualityConfig('480p30'), {
    width: 854,
    height: 480,
    frameRate: 30,
    label: '480p · 30 FPS',
  });
  assert.deepEqual(getStreamQualityConfig('720p30'), {
    width: 1280,
    height: 720,
    frameRate: 30,
    label: '720p · 30 FPS',
  });
  assert.deepEqual(getStreamQualityConfig('1080p60'), {
    width: 1920,
    height: 1080,
    frameRate: 60,
    label: '1080p · 60 FPS',
  });

  assert.equal(sanitizeStreamTitle('   Ekran   Paylaşımı   '), 'Ekran Paylaşımı');
  assert.equal(sanitizeStreamTitle('   '), 'Ekran Paylaşımı');
  assert.equal(sanitizeStreamTitle('A'.repeat(120)).length, 80);

  assert.equal(formatStreamDuration(null), '00:00');
  assert.equal(formatStreamDuration(10_000, 75_000), '01:05');
  assert.equal(formatStreamDuration(10_000, 3_675_000), '01:01:05');

  const withStream = groupVoiceParticipantsByChannel([
    {
      userId: 'u_live',
      username: 'paylasan',
      displayName: 'Paylaşan',
      avatarUrl: null,
      channelId: 'v1',
      serverId: 's1',
      muted: false,
      deafened: false,
      speaking: true,
      joinedAt: 100,
      isStreaming: true,
      streamTitle: 'Ekran Paylaşımı',
      streamSource: 'screen',
      streamStartedAt: 5000,
    },
  ]);
  assert.equal(withStream.v1[0].isStreaming, true);
  assert.equal(withStream.v1[0].streamTitle, 'Ekran Paylaşımı');
  assert.equal(withStream.v1[0].streamSource, 'screen');
});

test('server deletion helpers enforce ownership, default server protection, confirmation match, and next server selection', async () => {
  const {
    DEFAULT_PROTECTED_SERVER_ID,
    canDeleteServer,
    matchesServerDeleteConfirmation,
    pickNextActiveServerId,
  } = await import('./chatLogic');

  assert.equal(
    canDeleteServer({ id: DEFAULT_PROTECTED_SERVER_ID, ownerId: 'u_owner' }, 'u_owner'),
    false,
  );
  assert.equal(canDeleteServer({ id: 'srv_custom', ownerId: 'u_owner' }, 'u_other'), false);
  assert.equal(canDeleteServer({ id: 'srv_custom', ownerId: 'u_owner' }, ''), false);
  assert.equal(canDeleteServer(null, 'u_owner'), false);
  assert.equal(canDeleteServer({ id: 'srv_custom', ownerId: 'u_owner' }, 'u_owner'), true);

  assert.equal(matchesServerDeleteConfirmation('Test Sunucu', 'Test Sunucu'), true);
  assert.equal(matchesServerDeleteConfirmation('  Test Sunucu  ', 'Test Sunucu'), true);
  assert.equal(matchesServerDeleteConfirmation('test sunucu', 'Test Sunucu'), false);
  assert.equal(matchesServerDeleteConfirmation('', 'Test Sunucu'), false);
  assert.equal(matchesServerDeleteConfirmation('', ''), false);

  assert.equal(
    pickNextActiveServerId([{ id: 'srv_1' }, { id: 'srv_2' }, { id: 'srv_3' }], 'srv_2'),
    'srv_1',
  );
  assert.equal(
    pickNextActiveServerId([{ id: 'srv_1' }, { id: 'srv_2' }], 'srv_1'),
    'srv_2',
  );
  assert.equal(pickNextActiveServerId([{ id: 'srv_1' }], 'srv_1'), null);
});

test('remembered account helpers sanitize, deduplicate, cap, sort, and remove accounts safely', async () => {
  const {
    MAX_REMEMBERED_ACCOUNTS,
    parseRememberedAccounts,
    removeRememberedAccount,
    sanitizeRememberedAccount,
    shouldRememberSession,
    upsertRememberedAccount,
  } = await import('./chatLogic');

  assert.equal(shouldRememberSession(null), true);
  assert.equal(shouldRememberSession('true'), true);
  assert.equal(shouldRememberSession('false'), false);

  const sanitized = sanitizeRememberedAccount({
    uid: 'u_1',
    email: 'test@example.com',
    username: 'testuser',
    displayName: 'Test Kullanici',
    avatarUrl: null,
    provider: 'google.com',
    lastUsedAt: 5000,
    password: 'must_be_stripped',
    token: 'must_be_stripped',
  });
  assert.deepEqual(sanitized, {
    uid: 'u_1',
    email: 'test@example.com',
    username: 'testuser',
    displayName: 'Test Kullanici',
    avatarUrl: null,
    provider: 'google.com',
    lastUsedAt: 5000,
  });
  assert.equal('password' in (sanitized as object), false);
  assert.equal(sanitizeRememberedAccount({ uid: 'u_2', email: 'not-an-email' }), null);

  assert.deepEqual(parseRememberedAccounts('corrupt-json{'), []);

  const parsed = parseRememberedAccounts(
    JSON.stringify([
      { uid: 'u1', email: 'a@example.com', displayName: 'Bir', provider: 'password', lastUsedAt: 100 },
      { uid: 'u1', email: 'a@example.com', displayName: 'Bir Guncel', provider: 'password', lastUsedAt: 300 },
      { uid: 'u2', email: 'b@example.com', displayName: 'Iki', provider: 'google.com', lastUsedAt: 200 },
      { uid: 'u3', email: 'c@example.com', displayName: 'Uc', provider: 'password', lastUsedAt: 250 },
      { uid: 'u4', email: 'd@example.com', displayName: 'Dort', provider: 'password', lastUsedAt: 50 },
    ]),
  );
  assert.equal(parsed.length, MAX_REMEMBERED_ACCOUNTS);
  assert.deepEqual(
    parsed.map((a) => [a.uid, a.displayName]),
    [
      ['u1', 'Bir Guncel'],
      ['u3', 'Uc'],
      ['u2', 'Iki'],
    ],
  );

  const upserted = upsertRememberedAccount(parsed, {
    uid: 'u4',
    email: 'd@example.com',
    username: 'd',
    displayName: 'Dort',
    avatarUrl: null,
    provider: 'password',
    lastUsedAt: 999,
  });
  assert.deepEqual(
    upserted.map((a) => a.uid),
    ['u4', 'u1', 'u3'],
  );

  const removed = removeRememberedAccount(upserted, 'u1');
  assert.deepEqual(
    removed.map((a) => a.uid),
    ['u4', 'u3'],
  );
});

test('classifyScreenShareError distinguishes permissions policy, user gesture, system permission, and cancel', async () => {
  const { classifyScreenShareError } = await import('./chatLogic');

  const policyErr = classifyScreenShareError(
    new Error('Access to the feature "display-capture" is disallowed by permissions policy.'),
    { source: 'screen', inIframe: true },
  );
  assert.equal(policyErr.reason, 'policy');
  assert.equal(policyErr.showNewTabHint, true);

  const policyFlagErr = classifyScreenShareError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { source: 'screen', inIframe: true, policyDisallowed: true },
  );
  assert.equal(policyFlagErr.reason, 'policy');
  assert.equal(policyFlagErr.showNewTabHint, true);

  const sysErr = classifyScreenShareError(
    Object.assign(new Error('Permission denied by system'), { name: 'NotAllowedError' }),
    { source: 'screen', inIframe: false },
  );
  assert.equal(sysErr.reason, 'system_permission');
  assert.equal(sysErr.showNewTabHint, false);

  const gestureErr = classifyScreenShareError(
    Object.assign(new Error('getDisplayMedia() requires transient activation'), {
      name: 'InvalidStateError',
    }),
    { source: 'screen', inIframe: false },
  );
  assert.equal(gestureErr.reason, 'gesture');

  const cancelIframe = classifyScreenShareError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { source: 'screen', inIframe: true },
  );
  assert.equal(cancelIframe.reason, 'cancelled');
  assert.equal(cancelIframe.showNewTabHint, true);

  const cancelTop = classifyScreenShareError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { source: 'screen', inIframe: false },
  );
  assert.equal(cancelTop.reason, 'cancelled');
  assert.equal(cancelTop.showNewTabHint, false);
});

test('role permissions, moderation checks, and seeded demo member detection work accurately', async () => {
  const {
    ALL_ROLE_PERMISSIONS,
    DEFAULT_SERVER_ROLE_PRESETS,
    EMPTY_ROLE_PERMISSIONS,
    canModerateTargetMember,
    isSeededOrDemoMemberRecord,
    normalizeRolePermissions,
    resolveMemberPermissions,
  } = await import('./chatLogic');

  assert.deepEqual(
    DEFAULT_SERVER_ROLE_PRESETS.map((r) => r.name),
    ['Kurucu', 'Admin', 'Yönetici', 'Üye'],
  );

  const normalizedAdmin = normalizeRolePermissions({ administrator: true, manageServer: false });
  assert.equal(normalizedAdmin.administrator, true);
  assert.equal(normalizedAdmin.kickVoice, true);
  assert.equal(normalizedAdmin.muteVoice, true);
  assert.equal(normalizedAdmin.banMembers, true);

  const ownerPerms = resolveMemberPermissions({
    memberId: 'u_owner',
    serverOwnerId: 'u_owner',
    serverId: 'srv_custom',
    roles: [],
  });
  assert.deepEqual(ownerPerms, ALL_ROLE_PERMISSIONS);

  const yoneticiRole = {
    id: 'rol_yonetici',
    serverId: 'srv_custom',
    name: 'Yönetici',
    color: '#2EC486',
    position: 60,
    hoist: true,
    permissions: DEFAULT_SERVER_ROLE_PRESETS[2].permissions,
    createdAt: 1,
  };

  const yoneticiPerms = resolveMemberPermissions({
    memberId: 'u_mod',
    memberRoleIds: ['rol_yonetici'],
    serverOwnerId: 'u_owner',
    serverId: 'srv_custom',
    roles: [yoneticiRole],
  });
  assert.equal(yoneticiPerms.kickVoice, true);
  assert.equal(yoneticiPerms.muteVoice, true);
  assert.equal(yoneticiPerms.banMembers, true);
  assert.equal(yoneticiPerms.manageServer, false);

  assert.equal(
    canModerateTargetMember({
      actorId: 'u_mod',
      targetId: 'u_member',
      serverOwnerId: 'u_owner',
      actorPerms: yoneticiPerms,
      action: 'kickVoice',
    }),
    true,
  );
  assert.equal(
    canModerateTargetMember({
      actorId: 'u_mod',
      targetId: 'u_owner',
      serverOwnerId: 'u_owner',
      actorPerms: yoneticiPerms,
      action: 'banMembers',
    }),
    false,
  );
  assert.equal(
    canModerateTargetMember({
      actorId: 'u_mod',
      targetId: 'u_mod',
      serverOwnerId: 'u_owner',
      actorPerms: yoneticiPerms,
      action: 'muteVoice',
    }),
    false,
  );
  assert.equal(
    canModerateTargetMember({
      actorId: 'u_plain',
      targetId: 'u_member',
      serverOwnerId: 'u_owner',
      actorPerms: EMPTY_ROLE_PERMISSIONS,
      action: 'muteVoice',
    }),
    false,
  );

  assert.equal(
    isSeededOrDemoMemberRecord({ uid: 'demo_123', username: 'user1', displayName: 'User 1' }),
    true,
  );
  assert.equal(
    isSeededOrDemoMemberRecord({
      uid: 'abc123',
      username: 'deneme',
      displayName: 'Deneme Kullanıcısı',
    }),
    true,
  );
  assert.equal(
    isSeededOrDemoMemberRecord({
      uid: 'xyz999',
      username: 'koreli',
      displayName: 'Koreli',
    }),
    true,
  );
  assert.equal(
    isSeededOrDemoMemberRecord({
      uid: 'z733Zc6TlxVlMuBMFuU0UVRFWDI3',
      username: 'siyahsancak882',
      displayName: 'Siyah Sancak',
    }),
    false,
  );
});

test('channel write locks, Kora Topluluk hidden members, voice clarity/monitor, and app prefs sanitize correctly', () => {
  // Channel write permissions
  assert.deepEqual(canUserWriteToChannel({ type: 'text', readOnly: false }, EMPTY_ROLE_PERMISSIONS, false), {
    allowed: true,
    reason: null,
  });
  const lockedNonMod = canUserWriteToChannel({ type: 'text', readOnly: true }, EMPTY_ROLE_PERMISSIONS, false);
  assert.equal(lockedNonMod.allowed, false);
  assert.ok(lockedNonMod.reason?.includes('salt okunur'));

  const lockedManager = canUserWriteToChannel(
    { type: 'announcement', readOnly: true },
    { ...EMPTY_ROLE_PERMISSIONS, manageChannels: true },
    false,
  );
  assert.equal(lockedManager.allowed, true);

  const lockedOwner = canUserWriteToChannel({ type: 'text', readOnly: true }, EMPTY_ROLE_PERMISSIONS, true);
  assert.equal(lockedOwner.allowed, true);

  const voiceWrite = canUserWriteToChannel({ type: 'voice', readOnly: false }, EMPTY_ROLE_PERMISSIONS, true);
  assert.equal(voiceWrite.allowed, false);

  // Kora Topluluk member sidebar hiding only
  assert.equal(shouldHideServerMembers('server', DEFAULT_PROTECTED_SERVER_ID), true);
  assert.equal(shouldHideServerMembers('server', 'srv_custom_123'), false);
  assert.equal(shouldHideServerMembers('dm', DEFAULT_PROTECTED_SERVER_ID), false);
  assert.equal(shouldHideServerMembers('dm', null), false);

  // Channel slug sanitizer
  assert.equal(sanitizeChannelNameSlug('  Genel Sohbet #1!! '), 'genel-sohbet-1');
  assert.equal(sanitizeChannelNameSlug('oyun--odası'), 'oyun-odası');

  // Voice settings sanitization (clarity & self-monitor)
  assert.deepEqual(sanitizeVoiceSettings(null), DEFAULT_VOICE_SETTINGS);
  const customVoice = sanitizeVoiceSettings({
    selfMonitor: true,
    selfMonitorVolume: 180,
    voiceClarity: false,
    vadSensitivity: 0.2,
  });
  assert.equal(customVoice.selfMonitor, true);
  assert.equal(customVoice.selfMonitorVolume, 100);
  assert.equal(customVoice.voiceClarity, false);
  assert.equal(customVoice.vadSensitivity, 0.08);

  // App preferences sanitization (layout, notifications, privacy, palette, language, zero spotify fields)
  assert.deepEqual(sanitizeAppPreferences(null), DEFAULT_APP_PREFS);
  assert.equal(DEFAULT_APP_PREFS.colorPalette, 'cobalt');
  assert.equal(DEFAULT_APP_PREFS.language, 'tr');
  const sanitizedPrefs = sanitizeAppPreferences({
    language: 'ja',
    colorPalette: 'coral',
    reduceMotion: true,
    highContrast: true,
    showFloatingQuickActions: false,
    sidebarLayout: 'drawer',
    desktopNotifications: true,
    messagePreviewNotification: false,
    showOnlineStatus: false,
    showStatusInServers: false,
    allowDmFromNonFriends: false,
    showSpotifyEdgeHandle: true,
  });
  assert.equal(sanitizedPrefs.language, 'ja');
  assert.equal(sanitizedPrefs.colorPalette, 'coral');
  assert.equal(sanitizedPrefs.reduceMotion, true);
  assert.equal(sanitizedPrefs.highContrast, true);
  assert.equal(sanitizedPrefs.showFloatingQuickActions, false);
  assert.equal(sanitizedPrefs.sidebarLayout, 'drawer');
  assert.equal(sanitizedPrefs.desktopNotifications, true);
  assert.equal(sanitizedPrefs.messagePreviewNotification, false);
  assert.equal(sanitizedPrefs.showOnlineStatus, false);
  assert.equal(sanitizedPrefs.showStatusInServers, false);
  assert.equal(sanitizedPrefs.allowDmFromNonFriends, false);
  assert.equal('showSpotifyEdgeHandle' in sanitizedPrefs, false);

  assert.equal(normalizeColorPalette('invalid'), 'cobalt');
  assert.equal(normalizeColorPalette('jade'), 'jade');
  assert.ok(KORA_COLOR_PALETTES.length >= 5);

  // Studio palettes are distinct & non-empty
  assert.ok(STUDIO_BANNER_COLORS.length >= 6);
  assert.ok(STUDIO_ACCENT_COLORS.length >= 6);
});

test('isUserEffectivelyOnline marks stale, missing-heartbeat, background/offline, or invisible users as offline', () => {
  const now = 1_750_000_000_000;
  assert.equal(
    isUserEffectivelyOnline({ online: true, presenceStatus: 'online', lastSeenAt: now - 30_000 }, now),
    true,
  );
  assert.equal(
    isUserEffectivelyOnline({ online: true, presenceStatus: 'busy', lastSeenAt: now - PRESENCE_STALE_AFTER_MS }, now),
    true,
  );
  assert.equal(
    isUserEffectivelyOnline({ online: true, presenceStatus: 'online', lastSeenAt: now - PRESENCE_STALE_AFTER_MS - 1 }, now),
    false,
  );
  assert.equal(
    isUserEffectivelyOnline({ online: true, presenceStatus: 'online', lastSeenAt: 0 }, now),
    false,
  );
  assert.equal(
    isUserEffectivelyOnline({ online: true, presenceStatus: 'online' }, now),
    false,
  );
  assert.equal(
    isUserEffectivelyOnline({ online: false, presenceStatus: 'online', lastSeenAt: now - 1000 }, now),
    false,
  );
  assert.equal(
    isUserEffectivelyOnline({ online: true, presenceStatus: 'invisible', lastSeenAt: now - 1000 }, now),
    false,
  );
});

test('mergeServerCoMembers prefers freshest presence snapshot across servers', async () => {
  const { mergeServerCoMembers } = await import('./chatLogic');
  const merged = mergeServerCoMembers('me', {
    srvA: [{ id: 'u1', displayName: 'Ali', online: true, lastSeenAt: 1000 }],
    srvB: [{ id: 'u1', displayName: 'Ali', online: false, lastSeenAt: 2000 }],
  });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].online, false);
  assert.equal(merged[0].lastSeenAt, 2000);
});

test('toggleReactionInList adds, increments, decrements, removes at zero, and enforces cap', () => {
  let list = toggleReactionInList([], '🔥', 'u1');
  assert.deepEqual(list, [{ emoji: '🔥', count: 1, userIds: ['u1'] }]);

  list = toggleReactionInList(list, '🔥', 'u2');
  assert.deepEqual(list, [{ emoji: '🔥', count: 2, userIds: ['u1', 'u2'] }]);

  list = toggleReactionInList(list, '❤️', 'u1');
  assert.equal(list.length, 2);

  list = toggleReactionInList(list, '🔥', 'u1');
  assert.deepEqual(list[0], { emoji: '🔥', count: 1, userIds: ['u2'] });

  list = toggleReactionInList(list, '🔥', 'u2');
  assert.deepEqual(list, [{ emoji: '❤️', count: 1, userIds: ['u1'] }]);

  const full = Array.from({ length: 25 }, (_, i) => ({
    emoji: `e${i}`,
    count: 1,
    userIds: ['u1'],
  }));
  const capped = toggleReactionInList(full, '🆕', 'u1', 25);
  assert.equal(capped.length, 25);
  assert.equal(capped.some((r) => r.emoji === '🆕'), false);
});

test('computeSelfMonitorGain returns zero when inactive/muted and boosts active sidetone clearly', () => {
  assert.equal(computeSelfMonitorGain(65, false), 0);
  assert.equal(computeSelfMonitorGain(0, true), 0);
  const mid = computeSelfMonitorGain(65, true);
  const max = computeSelfMonitorGain(100, true);
  assert.ok(mid >= 1.7 && mid <= 2.0, `Expected clear mid gain, got ${mid}`);
  assert.ok(max >= 2.4 && max <= 2.7, `Expected clear max gain, got ${max}`);
});

test('tournament template, voice capacity limits, server visibility 250+ threshold, and cached profile parsing work correctly', () => {
  const tournament = SERVER_TEMPLATES.find((t) => t.id === 'tournament');
  assert.ok(tournament, 'Tournament preset must exist');
  assert.equal(tournament.defaultMemberLimit, 500);
  const teamA = tournament.channels.find((c) => c.name === 'takim-a-ses');
  const finalRoom = tournament.channels.find((c) => c.name === 'final-izleme');
  assert.equal(teamA?.voiceLimit, 5);
  assert.equal(finalRoom?.voiceLimit, 250);

  assert.equal(sanitizeVoiceLimit(null), null);
  assert.equal(sanitizeVoiceLimit(0), null);
  assert.equal(sanitizeVoiceLimit(''), null);
  assert.equal(sanitizeVoiceLimit(5), 5);
  assert.equal(sanitizeVoiceLimit(999), 500);

  assert.equal(isVoiceChannelFull(4, 5, false), false);
  assert.equal(isVoiceChannelFull(5, 5, false), true);
  assert.equal(isVoiceChannelFull(5, 5, true), false);
  assert.equal(isVoiceChannelFull(99, null, false), false);

  assert.equal(formatVoiceCapacityBadge(3, 5), '3/5');
  assert.equal(formatVoiceCapacityBadge(0, 5), '0/5');
  assert.equal(formatVoiceCapacityBadge(2, null), '2');
  assert.equal(formatVoiceCapacityBadge(0, null), null);

  assert.equal(normalizeServerVisibility(undefined), 'private');
  assert.equal(normalizeServerVisibility('public'), 'public');
  assert.equal(sanitizeServerMemberLimit(1), 2);
  assert.equal(sanitizeServerMemberLimit(99999), 5000);
  assert.equal(sanitizeServerMemberLimit(null), null);
  assert.equal(PUBLIC_DIRECTORY_MIN_MEMBERS, 250);
  assert.equal(isPublicCommunityThresholdMet(100, 10), false);
  assert.equal(isPublicCommunityThresholdMet(250, 10), true);
  assert.equal(isPublicCommunityThresholdMet(100, 250), true);
  assert.equal(isPublicCommunityThresholdMet(null, 5), true);

  const key = buildProfileCacheKey('u_123');
  assert.equal(key, 'kora_profile_cache_v1_u_123');
  const cached = parseCachedUserProfile(
    JSON.stringify({
      id: 'u_123',
      username: 'oyuncu',
      displayName: 'Oyuncu Pro',
      avatarUrl: null,
      bio: 'Merhaba',
      bannerColor: '#171A21',
      presenceStatus: 'online',
      accentColor: '#E8A33D',
      createdAt: 1000,
    }),
    'u_123',
  );
  assert.equal(cached?.displayName, 'Oyuncu Pro');
  assert.equal(parseCachedUserProfile('corrupt{', 'u_123'), null);
  assert.equal(
    parseCachedUserProfile(JSON.stringify({ id: 'other', username: 'abc', displayName: 'Abc' }), 'u_123'),
    null,
  );

  const fallback = buildFallbackUserProfile({
    uid: 'uid_abc123',
    email: 'oyuncu@example.com',
    displayName: 'Pro Oyuncu',
    photoURL: null,
    emailVerified: true,
  });
  assert.equal(fallback.id, 'uid_abc123');
  assert.equal(fallback.username, 'oyuncu');
  assert.equal(fallback.displayName, 'Pro Oyuncu');
  assert.equal(fallback.emailVerified, true);
  assert.equal(fallback.online, true);
});

test('hasProfileDraftChanges and formatMemberSinceDate behave accurately', async () => {
  const { hasProfileDraftChanges, formatMemberSinceDate } = await import('./chatLogic');

  const saved = {
    displayName: 'Kora Üyesi',
    bio: 'Merhaba!',
    avatarUrl: null,
    bannerColor: '#171A21',
    bannerUrl: null,
    customStatus: 'Oyunda',
    statusEmoji: '🎮',
    profileTitle: 'Tasarımcı',
    presenceStatus: 'online' as const,
    accentColor: '#E8A33D',
  };

  assert.equal(
    hasProfileDraftChanges(saved, {
      ...saved,
      displayName: ' Kora Üyesi ',
      bannerColor: '#171a21',
      accentColor: '#e8a33d',
    }),
    false,
  );

  assert.equal(
    hasProfileDraftChanges(saved, {
      ...saved,
      displayName: 'Yeni Ad',
    }),
    true,
  );

  assert.equal(
    hasProfileDraftChanges(saved, {
      ...saved,
      presenceStatus: 'dnd',
    }),
    true,
  );

  assert.equal(formatMemberSinceDate(null), '—');
  assert.equal(formatMemberSinceDate(0), '—');
  const formatted = formatMemberSinceDate(Date.UTC(2025, 4, 15, 12, 0, 0), 'en-US');
  assert.match(formatted, /2025/);
});

test('featured server projection, filtering, showcase package unlock, and clean voice room meta work accurately', async () => {
  const {
    buildFeaturedServerProjection,
    buildShowcasePackageStorageKey,
    DEFAULT_SERVER_BANNER_COLOR,
    filterFeaturedServers,
    formatChannelTypeLabel,
    formatVoiceHeaderRoomMeta,
    isShowcasePackageUnlocked,
    KORA_SHOWCASE_PACKAGE_ID,
  } = await import('./chatLogic');

  assert.equal(buildShowcasePackageStorageKey('u_9'), 'kora_showcase_package_v1_u_9');
  assert.equal(isShowcasePackageUnlocked(null), false);
  assert.equal(
    isShowcasePackageUnlocked({
      userId: 'u_9',
      packageId: KORA_SHOWCASE_PACKAGE_ID,
      active: false,
      unlockedAt: 1,
      updatedAt: 1,
    }),
    false,
  );
  assert.equal(
    isShowcasePackageUnlocked({
      userId: 'u_9',
      packageId: KORA_SHOWCASE_PACKAGE_ID,
      active: true,
      unlockedAt: 1,
      updatedAt: 1,
    }),
    true,
  );

  assert.equal(formatChannelTypeLabel('voice'), 'Sesli Oda');
  assert.equal(formatChannelTypeLabel('forum'), 'Forum');
  assert.equal(formatVoiceHeaderRoomMeta(3, 5), '3 / 5');
  assert.equal(formatVoiceHeaderRoomMeta(2, null), '2');

  const proj = buildFeaturedServerProjection({
    server: {
      id: 'srv_demo',
      name: '  Kora Turnuva  ',
      iconText: 'KT',
      iconColor: '#E8A33D',
      avatarUrl: null,
      bannerUrl: null,
      description: 'Haftalık turnuva ve sesli sohbet topluluğu.',
      inviteCode: 'kora99',
      ownerId: 'u_1',
      channels: [
        {
          id: 'ch_1',
          serverId: 'srv_demo',
          name: 'genel',
          topic: 'Sohbet',
          type: 'text',
          position: 0,
          createdAt: 10,
        },
        {
          id: 'ch_2',
          serverId: 'srv_demo',
          name: 'arena-ses',
          topic: 'Maç',
          type: 'voice',
          voiceLimit: 5,
          position: 1,
          createdAt: 11,
        },
      ],
      roles: [
        {
          id: 'rol_1',
          serverId: 'srv_demo',
          name: 'Kaptan',
          color: '#2EC486',
          position: 50,
          createdAt: 1,
        },
      ],
      createdAt: 1000,
    },
    memberCount: 14,
  });

  assert.equal(proj.serverId, 'srv_demo');
  assert.equal(proj.name, 'Kora Turnuva');
  assert.equal(proj.bannerColor, DEFAULT_SERVER_BANNER_COLOR);
  assert.equal(proj.featured, true);
  assert.equal(proj.inviteCode, 'KORA99');
  assert.equal(proj.memberCount, 14);
  assert.equal(proj.channelsSummary.length, 2);
  assert.equal(proj.channelsSummary[1].voiceLimit, 5);
  assert.equal(proj.rolesSummary[0].name, 'Kaptan');

  const hiddenProj = { ...proj, serverId: 'srv_hidden', featured: false };
  assert.equal(filterFeaturedServers([proj, hiddenProj], '').length, 1);
  assert.equal(filterFeaturedServers([proj, hiddenProj], 'arena-ses', false).length, 0);
  assert.equal(filterFeaturedServers([proj, hiddenProj], 'arena-ses', true).length, 1);
});


