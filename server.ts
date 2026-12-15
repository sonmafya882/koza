import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { createSpotifyRouter } from './server/spotifyRoutes';
import {
  getApp as getAdminApp,
  getApps as getAdminApps,
  initializeApp as initializeAdminApp,
} from 'firebase-admin/app';
import { getAuth as getAdminAuth, type Auth as AdminAuth } from 'firebase-admin/auth';
import {
  DEFAULT_SERVER_ID,
  UPLOAD_DIR,
  UPLOAD_TMP_DIR,
  createForumPost,
  createForumReply,
  createPoll,
  createServerForUser,
  createSession,
  db,
  ensureDefaultMembership,
  getChannelById,
  getForumPostById,
  getMessageById,
  getPollById,
  getReactionsForMessage,
  getServerInviteCardByCode,
  getServerMemberIds,
  getUserBySessionToken,
  getUserProfileById,
  getUserServerIds,
  hashPassword,
  hydrateMessages,
  listDirectoryUsers,
  listForumPostsForChannel,
  listForumReplies,
  listPollsForChannel,
  listUserDmThreads,
  listUserFriends,
  listUserServers,
  mapAttachmentRow,
  mapDbUserRow,
  toggleForumPostLike,
  userCanAccessChannel,
  userCanAccessDm,
  verifyPassword,
  voteOnPoll,
  type DbUserRow,
} from './server/db';
import type { ServerWsEvent, UserProfile, VoiceParticipant, WebRtcSignalPayload } from './src/types/chat';
import {
  classifyAttachmentKind,
  deriveUsernameFromEmail,
  inferMimeTypeFromFileName,
  isValidGifUrl,
  normalizeChannelType,
  parseHttpRange,
  sanitizeFileName,
  validateAuthInput,
} from './src/utils/chatLogic';

const PORT = process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;
const COOKIE_NAME = 'kora_session';

function getFirebaseAdminAuth(): AdminAuth | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    if (!raw?.projectId || raw.projectId === 'remixed-project-id') return null;
    const adminApp = getAdminApps().length
      ? getAdminApp()
      : initializeAdminApp({ projectId: raw.projectId });
    return getAdminAuth(adminApp);
  } catch (err) {
    console.error('Firebase Admin init error:', err);
    return null;
  }
}

interface AuthedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

interface ActiveUpload {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  tmpPath: string;
  receivedBytes: number;
  createdAt: number;
}

const activeUploads = new Map<string, ActiveUpload>();
const clientsByUser = new Map<string, Set<WebSocket>>();
const onlineUserIds = new Set<string>();
const voiceRooms = new Map<string, Map<string, VoiceParticipant>>();
const userVoiceChannel = new Map<string, string>();
const voiceSocketByUser = new Map<string, WebSocket>();

function getVoiceChannelParticipantsList(channelId: string): VoiceParticipant[] {
  const room = voiceRooms.get(channelId);
  if (!room) return [];
  return [...room.values()].sort((a, b) => a.joinedAt - b.joinedAt);
}

function getVoiceParticipantsForUser(userId: string): VoiceParticipant[] {
  const allowedServers = new Set(getUserServerIds(userId));
  const result: VoiceParticipant[] = [];
  for (const room of voiceRooms.values()) {
    for (const participant of room.values()) {
      if (allowedServers.has(participant.serverId)) {
        result.push(participant);
      }
    }
  }
  return result.sort((a, b) => a.joinedAt - b.joinedAt);
}

function broadcastVoiceChannelUpdate(channelId: string, serverId: string): void {
  const memberIds = getServerMemberIds(serverId);
  broadcastToUsers(memberIds, {
    type: 'voice:channel-update',
    channelId,
    serverId,
    participants: getVoiceChannelParticipantsList(channelId),
  });
}

function leaveVoiceChannelForUser(userId: string): void {
  const currentChannelId = userVoiceChannel.get(userId);
  voiceSocketByUser.delete(userId);
  if (!currentChannelId) return;
  userVoiceChannel.delete(userId);

  const room = voiceRooms.get(currentChannelId);
  if (!room) return;
  const participant = room.get(userId);
  room.delete(userId);
  if (room.size === 0) {
    voiceRooms.delete(currentChannelId);
  }
  if (participant) {
    broadcastVoiceChannelUpdate(currentChannelId, participant.serverId);
  } else {
    const ch = getChannelById(currentChannelId);
    if (ch) broadcastVoiceChannelUpdate(currentChannelId, ch.serverId);
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[COOKIE_NAME]) return cookies[COOKIE_NAME];
  return null;
}

function setSessionCookie(res: Response, token: string): void {
  const cookieValue = `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=${30 * 24 * 60 * 60}`;
  res.setHeader('Set-Cookie', cookieValue);
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`,
  );
}

function isSameOriginMutation(req: Request): boolean {
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Oturum açmanız gerekiyor.' });
    return;
  }
  const user = getUserBySessionToken(token, onlineUserIds);
  if (!user) {
    res.status(401).json({ error: 'Oturum süresi dolmuş veya geçersiz.' });
    return;
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isSameOriginMutation(req)) {
    res.status(403).json({ error: 'İstek doğrulaması başarısız.' });
    return;
  }
  req.user = user;
  req.authToken = token;
  next();
}

function sendWs(ws: WebSocket, event: ServerWsEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event));
  }
}

function broadcastToUsers(userIds: string[], event: ServerWsEvent): void {
  const seen = new Set<string>();
  for (const uid of userIds) {
    if (seen.has(uid)) continue;
    seen.add(uid);
    const sockets = clientsByUser.get(uid);
    if (!sockets) continue;
    for (const ws of sockets) {
      sendWs(ws, event);
    }
  }
}

function broadcastAll(event: ServerWsEvent): void {
  for (const sockets of clientsByUser.values()) {
    for (const ws of sockets) {
      sendWs(ws, event);
    }
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(createSpotifyRouter());

  // --- AUTH ROUTES ---
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const validationError = validateAuthInput('register', { username, displayName, password });
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      res.status(409).json({ error: 'Bu kullanıcı adı zaten alınmış.' });
      return;
    }

    const id = `usr_${crypto.randomUUID()}`;
    const now = Date.now();
    const passwordHash = hashPassword(password);
    const defaultAvatars = [
      '/src/assets/images/avatar_studio_minimal_1796558131593.jpg',
      '/src/assets/images/avatar_neon_abstract_1796558130754.jpg',
      '/src/assets/images/avatar_creative_portrait_1796558132459.jpg',
    ];
    const avatarUrl = defaultAvatars[Math.floor(Math.random() * defaultAvatars.length)];

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, avatar_url, bio, created_at)
       VALUES (?, ?, ?, ?, ?, '', ?)`,
    ).run(id, username.toLowerCase(), displayName, passwordHash, avatarUrl, now);

    ensureDefaultMembership(id);
    const { token } = createSession(id);
    setSessionCookie(res, token);

    const user = getUserProfileById(id, onlineUserIds)!;
    broadcastAll({ type: 'user:updated', user });
    res.status(201).json({ user, token });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const validationError = validateAuthInput('login', { username, password });
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    const row = db
      .prepare(
        'SELECT id, username, display_name, password_hash, avatar_url, bio, email, email_verified, created_at FROM users WHERE username = ?',
      )
      .get(username.toLowerCase()) as
      | {
          id: string;
          username: string;
          display_name: string;
          password_hash: string;
          avatar_url: string | null;
          bio: string;
          email: string | null;
          email_verified: number;
          created_at: number;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
      return;
    }

    ensureDefaultMembership(row.id);
    const { token } = createSession(row.id);
    setSessionCookie(res, token);

    const user: UserProfile = {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      bio: row.bio,
      email: row.email ?? null,
      emailVerified: Boolean(row.email_verified),
      online: onlineUserIds.has(row.id),
      createdAt: row.created_at,
    };

    res.json({ user, token });
  });

  app.post('/api/auth/firebase', async (req: Request, res: Response) => {
    if (!isSameOriginMutation(req)) {
      res.status(403).json({ error: 'İstek doğrulaması başarısız.' });
      return;
    }

    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Doğrulama jetonu eksik.' });
      return;
    }

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      res.status(503).json({ error: 'Firebase kimlik doğrulama henüz yapılandırılmamış.' });
      return;
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
      res.status(401).json({ error: 'Firebase oturum jetonu geçersiz veya süresi dolmuş.' });
      return;
    }

    const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (!email || decoded.email_verified !== true) {
      res.status(403).json({
        error:
          'E-posta adresiniz henüz doğrulanmamış. Lütfen gelen kutunuzdaki doğrulama bağlantısına tıklayın.',
      });
      return;
    }

    const requestedUsername =
      typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const requestedDisplayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';

    let existingRow = db
      .prepare('SELECT id, avatar_url FROM users WHERE firebase_uid = ?')
      .get(decoded.uid) as { id: string; avatar_url: string | null } | undefined;

    if (!existingRow) {
      existingRow = db
        .prepare('SELECT id, avatar_url FROM users WHERE email = ? AND firebase_uid IS NULL')
        .get(email) as { id: string; avatar_url: string | null } | undefined;
    }

    const tokenPicture =
      typeof decoded.picture === 'string' && decoded.picture.startsWith('https://')
        ? decoded.picture.slice(0, 500)
        : null;

    let userId: string;
    if (existingRow) {
      userId = existingRow.id;
      const nextAvatar = existingRow.avatar_url || tokenPicture;
      db.prepare(
        'UPDATE users SET firebase_uid = ?, email = ?, email_verified = 1, avatar_url = ? WHERE id = ?',
      ).run(decoded.uid, email, nextAvatar, userId);
    } else {
      userId = `usr_${crypto.randomUUID()}`;
      const baseUsername = deriveUsernameFromEmail(email, requestedUsername);
      let finalUsername = baseUsername;
      for (let attempt = 0; attempt < 8; attempt++) {
        const collision = db
          .prepare('SELECT 1 FROM users WHERE username = ?')
          .get(finalUsername);
        if (!collision) break;
        finalUsername = `${baseUsername.slice(0, 22)}_${crypto.randomBytes(2).toString('hex')}`;
      }

      const rawDisplayName =
        requestedDisplayName ||
        (typeof decoded.name === 'string' ? decoded.name.trim() : '') ||
        finalUsername;
      const displayName =
        rawDisplayName.length >= 2 ? rawDisplayName.slice(0, 40) : finalUsername.slice(0, 40);

      const defaultAvatars = [
        '/src/assets/images/avatar_studio_minimal_1796558131593.jpg',
        '/src/assets/images/avatar_neon_abstract_1796558130754.jpg',
        '/src/assets/images/avatar_creative_portrait_1796558132459.jpg',
      ];
      const avatarUrl =
        tokenPicture || defaultAvatars[Math.floor(Math.random() * defaultAvatars.length)];

      db.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, avatar_url, bio, firebase_uid, email, email_verified, created_at)
         VALUES (?, ?, ?, 'firebase_auth_only', ?, '', ?, ?, 1, ?)`,
      ).run(userId, finalUsername, displayName, avatarUrl, decoded.uid, email, Date.now());
    }

    ensureDefaultMembership(userId);
    const { token } = createSession(userId);
    setSessionCookie(res, token);

    const publicUser = getUserProfileById(userId, onlineUserIds, false)!;
    const privateUser = getUserProfileById(userId, onlineUserIds, true)!;
    broadcastAll({ type: 'user:updated', user: publicUser });
    res.json({ user: privateUser, token });
  });

  app.post('/api/auth/guest', (req: Request, res: Response) => {
    const suffix = crypto.randomBytes(3).toString('hex');
    const id = `usr_${crypto.randomUUID()}`;
    const username = `misafir_${suffix}`;
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim().length >= 2
        ? req.body.displayName.trim().slice(0, 32)
        : `Misafir ${suffix.toUpperCase()}`;
    const randomPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = hashPassword(randomPassword);
    const now = Date.now();
    const avatarUrl = '/src/assets/images/avatar_neon_abstract_1796558130754.jpg';

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, avatar_url, bio, created_at)
       VALUES (?, ?, ?, ?, ?, 'Kora sohbet üyesi', ?)`,
    ).run(id, username, displayName, passwordHash, avatarUrl, now);

    ensureDefaultMembership(id);
    const { token } = createSession(id);
    setSessionCookie(res, token);

    const user = getUserProfileById(id, onlineUserIds)!;
    broadcastAll({ type: 'user:updated', user });
    res.status(201).json({ user, token });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.authToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const token = extractToken(req);
    if (!token) {
      res.json({ authenticated: false, user: null, token: null });
      return;
    }
    const user = getUserBySessionToken(token, onlineUserIds);
    if (!user) {
      res.json({ authenticated: false, user: null, token: null });
      return;
    }
    res.json({ authenticated: true, user, token });
  });

  app.patch('/api/users/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 40) : user.displayName;
    const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 160) : user.bio;
    const avatarUrl =
      typeof req.body?.avatarUrl === 'string' || req.body?.avatarUrl === null
        ? req.body.avatarUrl
        : user.avatarUrl;
    const bannerColor =
      typeof req.body?.bannerColor === 'string' &&
      (/^[a-z0-9-]+$/i.test(req.body.bannerColor.trim()) ||
        /^#[0-9a-fA-F]{6}$/.test(req.body.bannerColor.trim()))
        ? req.body.bannerColor.trim().slice(0, 32)
        : user.bannerColor || '#1F2430';
    const bannerUrl =
      typeof req.body?.bannerUrl === 'string' || req.body?.bannerUrl === null
        ? req.body.bannerUrl
        : user.bannerUrl ?? null;
    const customStatus =
      typeof req.body?.customStatus === 'string'
        ? req.body.customStatus.trim().slice(0, 80)
        : user.customStatus || '';
    const rawPresence = typeof req.body?.presenceStatus === 'string' ? req.body.presenceStatus : user.presenceStatus;
    const presenceStatus =
      rawPresence === 'busy' || rawPresence === 'dnd' || rawPresence === 'invisible'
        ? rawPresence
        : 'online';
    const accentColor =
      typeof req.body?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.accentColor.trim())
        ? req.body.accentColor.trim()
        : user.accentColor || '#E8A33D';

    if (displayName.length < 2) {
      res.status(400).json({ error: 'Görünen ad en az 2 karakter olmalıdır.' });
      return;
    }

    const isValidAssetUrl = (u: string | null | undefined) =>
      !u ||
      u.startsWith('/api/files/') ||
      u.startsWith('/src/assets/images/') ||
      u.startsWith('https://');

    if (!isValidAssetUrl(avatarUrl)) {
      res.status(400).json({ error: 'Geçersiz profil görseli adresi.' });
      return;
    }
    if (!isValidAssetUrl(bannerUrl)) {
      res.status(400).json({ error: 'Geçersiz kapak görseli adresi.' });
      return;
    }

    db.prepare(
      `UPDATE users
       SET display_name = ?, bio = ?, avatar_url = ?, banner_color = ?, banner_url = ?, custom_status = ?, presence_status = ?, accent_color = ?
       WHERE id = ?`,
    ).run(
      displayName,
      bio,
      avatarUrl,
      bannerColor,
      bannerUrl,
      customStatus,
      presenceStatus,
      accentColor,
      user.id,
    );

    if (presenceStatus === 'invisible') {
      onlineUserIds.delete(user.id);
    } else if ((clientsByUser.get(user.id)?.size ?? 0) > 0) {
      onlineUserIds.add(user.id);
    }

    const publicUpdated = getUserProfileById(user.id, onlineUserIds, false)!;
    const privateUpdated = getUserProfileById(user.id, onlineUserIds, true)!;
    broadcastAll({ type: 'user:updated', user: publicUpdated });
    broadcastAll({ type: 'presence:update', userId: user.id, online: publicUpdated.online });
    res.json({ user: privateUpdated });
  });

  // --- WORKSPACE ROUTES ---
  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    ensureDefaultMembership(user.id);
    const servers = listUserServers(user.id);
    const dmThreads = listUserDmThreads(user.id, onlineUserIds);
    const directoryUsers = listDirectoryUsers(onlineUserIds);
    const friends = listUserFriends(user.id, onlineUserIds);
    const voiceParticipants = getVoiceParticipantsForUser(user.id);
    res.json({
      user,
      servers,
      dmThreads,
      directoryUsers,
      friends,
      onlineUserIds: [...onlineUserIds],
      voiceParticipants,
    });
  });

  // --- FRIENDS ROUTES ---
  app.get('/api/friends', requireAuth, (req: AuthedRequest, res: Response) => {
    const friends = listUserFriends(req.user!.id, onlineUserIds);
    res.json({ friends });
  });

  app.post('/api/friends/request', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.user!;
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().replace(/^@/, '') : '';
    const targetUserId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';

    let target: { id: string } | undefined;
    if (targetUserId) {
      target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId) as { id: string } | undefined;
    } else if (rawUsername) {
      target = db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
        .get(rawUsername) as { id: string } | undefined;
    } else {
      res.status(400).json({ error: 'Arkadaş eklemek için kullanıcı adı girin.' });
      return;
    }

    if (!target) {
      res.status(404).json({ error: 'Bu kullanıcı adına sahip kimse bulunamadı.' });
      return;
    }
    if (target.id === me.id) {
      res.status(400).json({ error: 'Kendinizi arkadaş olarak ekleyemezsiniz.' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT id, requester_id, addressee_id, status
         FROM friendships
         WHERE (requester_id = ? AND addressee_id = ?)
            OR (requester_id = ? AND addressee_id = ?)`,
      )
      .get(me.id, target.id, target.id, me.id) as
      | { id: string; requester_id: string; addressee_id: string; status: string }
      | undefined;

    const now = Date.now();
    if (existing) {
      if (existing.status === 'accepted') {
        res.status(409).json({ error: 'Bu kullanıcıyla zaten arkadaşsınız.' });
        return;
      }
      if (existing.requester_id === target.id) {
        // Reverse pending request exists -> accept automatically!
        db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").run(now, existing.id);
        broadcastToUsers([me.id, target.id], { type: 'friends:refresh' });
        res.json({ friends: listUserFriends(me.id, onlineUserIds), autoAccepted: true });
        return;
      }
      res.status(409).json({ error: 'Zaten arkadaşlık isteği gönderildi.' });
      return;
    }

    const id = `fr_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO friendships (id, requester_id, addressee_id, status, created_at, updated_at)
       VALUES (?, ?, ?, 'pending', ?, ?)`,
    ).run(id, me.id, target.id, now, now);

    broadcastToUsers([me.id, target.id], { type: 'friends:refresh' });
    res.status(201).json({ friends: listUserFriends(me.id, onlineUserIds) });
  });

  app.post('/api/friends/:id/accept', requireAuth, (req: AuthedRequest, res: Response) => {
    const row = db
      .prepare('SELECT id, requester_id, addressee_id, status FROM friendships WHERE id = ?')
      .get(req.params.id) as
      | { id: string; requester_id: string; addressee_id: string; status: string }
      | undefined;

    if (!row || row.addressee_id !== req.user!.id) {
      res.status(404).json({ error: 'Arkadaşlık isteği bulunamadı.' });
      return;
    }

    db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").run(Date.now(), row.id);
    broadcastToUsers([row.requester_id, row.addressee_id], { type: 'friends:refresh' });
    res.json({ friends: listUserFriends(req.user!.id, onlineUserIds) });
  });

  app.delete('/api/friends/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const row = db
      .prepare('SELECT id, requester_id, addressee_id FROM friendships WHERE id = ?')
      .get(req.params.id) as
      | { id: string; requester_id: string; addressee_id: string }
      | undefined;

    if (!row || (row.requester_id !== req.user!.id && row.addressee_id !== req.user!.id)) {
      res.status(404).json({ error: 'Arkadaşlık kaydı bulunamadı.' });
      return;
    }

    db.prepare('DELETE FROM friendships WHERE id = ?').run(row.id);
    broadcastToUsers([row.requester_id, row.addressee_id], { type: 'friends:refresh' });
    res.json({ friends: listUserFriends(req.user!.id, onlineUserIds) });
  });

  app.post('/api/servers', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const iconColor =
      typeof req.body?.iconColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.iconColor)
        ? req.body.iconColor
        : '#E8A33D';

    if (name.length < 2 || name.length > 50) {
      res.status(400).json({ error: 'Sunucu adı 2 ile 50 karakter arasında olmalıdır.' });
      return;
    }

    const server = createServerForUser(req.user!.id, name, iconColor);
    res.status(201).json({ server });
  });

  app.post('/api/servers/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const code =
      typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
    if (!code) {
      res.status(400).json({ error: 'Davet kodu girin.' });
      return;
    }

    const serverRow = db
      .prepare('SELECT id FROM servers WHERE UPPER(invite_code) = ?')
      .get(code) as { id: string } | undefined;
    if (!serverRow) {
      res.status(404).json({ error: 'Bu davet koduna sahip bir sunucu bulunamadı.' });
      return;
    }

    db.prepare(
      `INSERT OR IGNORE INTO server_members (server_id, user_id, role, joined_at)
       VALUES (?, ?, 'member', ?)`,
    ).run(serverRow.id, req.user!.id, Date.now());

    const servers = listUserServers(req.user!.id);
    const joined = servers.find((s) => s.id === serverRow.id)!;
    res.json({ server: joined });
  });

  app.get('/api/servers/:serverId/members', requireAuth, (req: AuthedRequest, res: Response) => {
    const serverId = req.params.serverId;
    const isMember = db
      .prepare('SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?')
      .get(serverId, req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'Bu sunucuya erişiminiz yok.' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio,
                u.banner_color, u.banner_url, u.custom_status, u.presence_status, u.accent_color,
                u.created_at
         FROM server_members sm
         JOIN users u ON u.id = sm.user_id
         WHERE sm.server_id = ?
         ORDER BY u.display_name ASC`,
      )
      .all(serverId) as DbUserRow[];

    const members: UserProfile[] = rows.map((r) => mapDbUserRow(r, onlineUserIds, false));

    res.json({ members });
  });

  app.post('/api/servers/:serverId/channels', requireAuth, (req: AuthedRequest, res: Response) => {
    const serverId = req.params.serverId;
    const isMember = db
      .prepare('SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?')
      .get(serverId, req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'Bu sunucuya erişiminiz yok.' });
      return;
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const cleanName = rawName
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9çğıöşü-]/gi, '')
      .slice(0, 36);
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 120) : '';
    const type = normalizeChannelType(req.body?.type);

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Kanal adı en az 2 geçerli karakter olmalıdır.' });
      return;
    }

    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM channels WHERE server_id = ?')
      .get(serverId) as { cnt: number };
    const id = `ch_${crypto.randomUUID()}`;
    const now = Date.now();

    db.prepare(
      `INSERT INTO channels (id, server_id, name, topic, type, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, serverId, cleanName, topic, type, countRow.cnt, now);

    const channel = {
      id,
      serverId,
      name: cleanName,
      topic,
      type,
      position: countRow.cnt,
      createdAt: now,
    };

    const memberIds = getServerMemberIds(serverId);
    broadcastToUsers(memberIds, { type: 'channel:created', channel });
    res.status(201).json({ channel });
  });

  app.post('/api/dms', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetUserId = typeof req.body?.userId === 'string' ? req.body.userId : '';
    if (!targetUserId || targetUserId === req.user!.id) {
      res.status(400).json({ error: 'Geçerli bir kullanıcı seçin.' });
      return;
    }

    const targetUser = getUserProfileById(targetUserId, onlineUserIds);
    if (!targetUser) {
      res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
      return;
    }

    const [u1, u2] = [req.user!.id, targetUserId].sort();
    let existing = db
      .prepare('SELECT id, created_at FROM dm_threads WHERE user1_id = ? AND user2_id = ?')
      .get(u1, u2) as { id: string; created_at: number } | undefined;

    if (!existing) {
      const id = `dm_${crypto.randomUUID()}`;
      const now = Date.now();
      db.prepare('INSERT INTO dm_threads (id, user1_id, user2_id, created_at) VALUES (?, ?, ?, ?)').run(
        id,
        u1,
        u2,
        now,
      );
      existing = { id, created_at: now };

      const dmForTarget = {
        id,
        peer: req.user!,
        lastMessage: null,
        createdAt: now,
      };
      broadcastToUsers([targetUserId], {
        type: 'dm:created',
        dmThread: dmForTarget,
        participantIds: [u1, u2],
      });
    }

    const dmThread = {
      id: existing.id,
      peer: targetUser,
      lastMessage: null,
      createdAt: existing.created_at,
    };
    res.json({ dmThread });
  });

  // --- UNLIMITED STREAMING CHUNKED UPLOAD ROUTES ---
  app.post('/api/uploads/init', requireAuth, (req: AuthedRequest, res: Response) => {
    const rawName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'dosya';
    const fileName = sanitizeFileName(rawName);
    const mimeType =
      typeof req.body?.mimeType === 'string' && req.body.mimeType.trim()
        ? req.body.mimeType.trim()
        : 'application/octet-stream';

    const uploadId = crypto.randomUUID();
    const tmpPath = path.resolve(UPLOAD_TMP_DIR, uploadId);
    if (!tmpPath.startsWith(UPLOAD_TMP_DIR + path.sep)) {
      res.status(400).json({ error: 'Geçersiz yükleme yolu.' });
      return;
    }

    fs.writeFileSync(tmpPath, Buffer.alloc(0));
    activeUploads.set(uploadId, {
      id: uploadId,
      userId: req.user!.id,
      fileName,
      mimeType,
      tmpPath,
      receivedBytes: 0,
      createdAt: Date.now(),
    });

    res.status(201).json({ uploadId, fileName });
  });

  app.put('/api/uploads/:uploadId/chunk', requireAuth, (req: AuthedRequest, res: Response) => {
    const uploadId = req.params.uploadId;
    const upload = activeUploads.get(uploadId);
    if (!upload || upload.userId !== req.user!.id) {
      res.status(404).json({ error: 'Yükleme oturumu bulunamadı.' });
      return;
    }

    const writeStream = fs.createWriteStream(upload.tmpPath, { flags: 'a' });
    let chunkBytes = 0;

    req.on('data', (chunk: Buffer) => {
      chunkBytes += chunk.length;
    });

    req.pipe(writeStream);

    writeStream.on('finish', () => {
      upload.receivedBytes += chunkBytes;
      res.json({ ok: true, receivedBytes: upload.receivedBytes });
    });

    writeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Dosya parçası diske yazılamadı.' });
      }
    });

    req.on('error', () => {
      writeStream.destroy();
    });
  });

  app.post('/api/uploads/:uploadId/complete', requireAuth, (req: AuthedRequest, res: Response) => {
    const uploadId = req.params.uploadId;
    const upload = activeUploads.get(uploadId);
    if (!upload || upload.userId !== req.user!.id) {
      res.status(404).json({ error: 'Yükleme oturumu bulunamadı.' });
      return;
    }

    activeUploads.delete(uploadId);

    let sizeBytes = 0;
    try {
      sizeBytes = fs.statSync(upload.tmpPath).size;
    } catch {
      res.status(500).json({ error: 'Yüklenen dosya bulunamadı.' });
      return;
    }

    const attachmentId = `att_${crypto.randomUUID()}`;
    const ext = path.extname(upload.fileName).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 16);
    const storedName = `${attachmentId}${ext}`;
    const finalPath = path.resolve(UPLOAD_DIR, storedName);

    if (!finalPath.startsWith(UPLOAD_DIR + path.sep)) {
      fs.rmSync(upload.tmpPath, { force: true });
      res.status(400).json({ error: 'Geçersiz dosya hedefi.' });
      return;
    }

    fs.renameSync(upload.tmpPath, finalPath);

    const resolvedMime = inferMimeTypeFromFileName(upload.mimeType, upload.fileName);
    const kind = classifyAttachmentKind(resolvedMime, upload.fileName);
    const now = Date.now();

    db.prepare(
      `INSERT INTO attachments (id, message_id, uploader_id, file_name, stored_name, mime_type, size_bytes, kind, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(attachmentId, req.user!.id, upload.fileName, storedName, resolvedMime, sizeBytes, kind, now);

    const attachment = mapAttachmentRow({
      id: attachmentId,
      message_id: null,
      file_name: upload.fileName,
      mime_type: resolvedMime,
      size_bytes: sizeBytes,
      kind,
      created_at: now,
    });

    res.json({ attachment });
  });

  app.delete('/api/uploads/:uploadId', requireAuth, (req: AuthedRequest, res: Response) => {
    const uploadId = req.params.uploadId;
    const upload = activeUploads.get(uploadId);
    if (upload && upload.userId === req.user!.id) {
      activeUploads.delete(uploadId);
      fs.rmSync(upload.tmpPath, { force: true });
    }
    res.json({ ok: true });
  });

  // --- HTTP RANGE STREAMING FILE & VIDEO SERVING ---
  app.get('/api/files/:id', (req: Request, res: Response) => {
    const token =
      extractToken(req) || (typeof req.query.token === 'string' ? req.query.token : null);
    if (!token || !getUserBySessionToken(token, onlineUserIds)) {
      res.status(401).json({ error: 'Dosyaya erişmek için oturum açın.' });
      return;
    }

    const row = db
      .prepare('SELECT id, file_name, stored_name, mime_type, size_bytes FROM attachments WHERE id = ?')
      .get(req.params.id) as
      | {
          id: string;
          file_name: string;
          stored_name: string;
          mime_type: string;
          size_bytes: number;
        }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Dosya bulunamadı.' });
      return;
    }

    const filePath = path.resolve(UPLOAD_DIR, row.stored_name);
    if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Dosya diskte bulunamadı.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const isDownload = req.query.download === '1';

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', inferMimeTypeFromFileName(row.mime_type, row.file_name));
    res.setHeader('Cache-Control', 'private, max-age=3600');

    if (isDownload) {
      const encodedName = encodeURIComponent(row.file_name);
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodedName}`);
    }

    const range = parseHttpRange(req.headers.range, total);
    if (range) {
      const chunkSize = range.end - range.start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
      res.setHeader('Content-Length', String(chunkSize));
      fs.createReadStream(filePath, { start: range.start, end: range.end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(filePath).pipe(res);
  });

  // --- WINDOWS DESKTOP INSTALLER DOWNLOAD ---
  app.get('/api/desktop-installer', (req: Request, res: Response) => {
    const installerPath = path.resolve(process.cwd(), 'desktop', 'release', 'Kora-Sohbet-Kurulum-1.0.0.exe');
    if (!fs.existsSync(installerPath)) {
      res.status(404).json({ error: 'Windows kurulum dosyası henüz oluşturulmadı.' });
      return;
    }
    const stat = fs.statSync(installerPath);
    const total = stat.size;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="Kora-Sohbet-Kurulum-1.0.0.exe"');

    const range = parseHttpRange(req.headers.range, total);
    if (range) {
      const chunkSize = range.end - range.start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
      res.setHeader('Content-Length', String(chunkSize));
      fs.createReadStream(installerPath, { start: range.start, end: range.end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(installerPath).pipe(res);
  });

  // --- MESSAGE & REACTION ROUTES ---
  app.get('/api/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = typeof req.query.channelId === 'string' ? req.query.channelId : null;
    const dmThreadId = typeof req.query.dmThreadId === 'string' ? req.query.dmThreadId : null;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if ((!channelId && !dmThreadId) || (channelId && dmThreadId)) {
      res.status(400).json({ error: 'Kanal veya DM seçilmelidir.' });
      return;
    }

    if (channelId) {
      const access = userCanAccessChannel(req.user!.id, channelId);
      if (!access.allowed) {
        res.status(403).json({ error: 'Bu kanala erişiminiz yok.' });
        return;
      }
    } else if (dmThreadId) {
      const access = userCanAccessDm(req.user!.id, dmThreadId);
      if (!access.allowed) {
        res.status(403).json({ error: 'Bu sohbete erişiminiz yok.' });
        return;
      }
    }

    const whereCol = channelId ? 'm.channel_id = ?' : 'm.dm_thread_id = ?';
    const whereVal = (channelId || dmThreadId)!;

    let sql = `
      SELECT m.*, u.username, u.display_name, u.avatar_url
      FROM messages m
      JOIN users u ON u.id = m.user_id
      WHERE ${whereCol}
    `;
    const params: unknown[] = [whereVal];

    if (search) {
      sql += ' AND LOWER(m.content) LIKE ?';
      params.push(`%${search.toLowerCase()}%`);
    }

    sql += ' ORDER BY m.created_at ASC LIMIT 200';

    const rows = db.prepare(sql).all(...params) as Array<{
      id: string;
      channel_id: string | null;
      dm_thread_id: string | null;
      user_id: string;
      content: string;
      reply_to_id: string | null;
      created_at: number;
      edited_at: number | null;
      username: string;
      display_name: string;
      avatar_url: string | null;
    }>;

    const messages = hydrateMessages(rows);
    res.json({ messages });
  });

  app.post('/api/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId : null;
    const dmThreadId = typeof req.body?.dmThreadId === 'string' ? req.body.dmThreadId : null;
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const replyToId = typeof req.body?.replyToId === 'string' ? req.body.replyToId : null;
    const rawGifUrl = typeof req.body?.gifUrl === 'string' ? req.body.gifUrl.trim() : null;
    const rawInviteCode =
      typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : null;
    const attachmentIds: string[] = Array.isArray(req.body?.attachmentIds)
      ? req.body.attachmentIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];

    if ((!channelId && !dmThreadId) || (channelId && dmThreadId)) {
      res.status(400).json({ error: 'Hedef kanal veya DM belirtilmelidir.' });
      return;
    }

    let gifUrl: string | null = null;
    if (rawGifUrl) {
      if (!isValidGifUrl(rawGifUrl)) {
        res.status(400).json({ error: 'Geçersiz GIF adresi.' });
        return;
      }
      gifUrl = rawGifUrl;
    }

    let inviteCode: string | null = null;
    if (rawInviteCode) {
      const card = getServerInviteCardByCode(rawInviteCode);
      if (!card) {
        res.status(404).json({ error: 'Davet kodu bulunamadı.' });
        return;
      }
      inviteCode = card.inviteCode;
    }

    if (!content && attachmentIds.length === 0 && !gifUrl && !inviteCode) {
      res.status(400).json({ error: 'Boş mesaj gönderilemez.' });
      return;
    }

    let recipients: string[] = [];
    if (channelId) {
      const access = userCanAccessChannel(req.user!.id, channelId);
      if (!access.allowed || !access.serverId) {
        res.status(403).json({ error: 'Bu kanala mesaj gönderme yetkiniz yok.' });
        return;
      }
      recipients = getServerMemberIds(access.serverId);
    } else if (dmThreadId) {
      const access = userCanAccessDm(req.user!.id, dmThreadId);
      if (!access.allowed || !access.participantIds) {
        res.status(403).json({ error: 'Bu sohbete mesaj gönderme yetkiniz yok.' });
        return;
      }
      recipients = access.participantIds;
    }

    const messageId = `msg_${crypto.randomUUID()}`;
    const now = Date.now();

    db.transaction(() => {
      db.prepare(
        `INSERT INTO messages (id, channel_id, dm_thread_id, user_id, content, gif_url, invite_code, reply_to_id, created_at, edited_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      ).run(messageId, channelId, dmThreadId, req.user!.id, content, gifUrl, inviteCode, replyToId, now);

      if (attachmentIds.length > 0) {
        const attachStmt = db.prepare(
          'UPDATE attachments SET message_id = ? WHERE id = ? AND uploader_id = ? AND message_id IS NULL',
        );
        for (const attId of attachmentIds) {
          attachStmt.run(messageId, attId, req.user!.id);
        }
      }
    })();

    const message = getMessageById(messageId)!;
    broadcastToUsers(recipients, { type: 'message:created', message });
    res.status(201).json({ message });
  });

  app.patch('/api/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content) {
      res.status(400).json({ error: 'Mesaj içeriği boş olamaz.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, user_id, channel_id, dm_thread_id FROM messages WHERE id = ?')
      .get(req.params.id) as
      | {
          id: string;
          user_id: string;
          channel_id: string | null;
          dm_thread_id: string | null;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }
    if (existing.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Yalnızca kendi mesajlarınızı düzenleyebilirsiniz.' });
      return;
    }

    db.prepare('UPDATE messages SET content = ?, edited_at = ? WHERE id = ?').run(
      content,
      Date.now(),
      existing.id,
    );

    const updated = getMessageById(existing.id)!;
    let recipients: string[] = [];
    if (existing.channel_id) {
      const access = userCanAccessChannel(req.user!.id, existing.channel_id);
      if (access.serverId) recipients = getServerMemberIds(access.serverId);
    } else if (existing.dm_thread_id) {
      const access = userCanAccessDm(req.user!.id, existing.dm_thread_id);
      if (access.participantIds) recipients = access.participantIds;
    }
    broadcastToUsers(recipients, { type: 'message:updated', message: updated });
    res.json({ message: updated });
  });

  app.delete('/api/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const existing = db
      .prepare('SELECT id, user_id, channel_id, dm_thread_id FROM messages WHERE id = ?')
      .get(req.params.id) as
      | {
          id: string;
          user_id: string;
          channel_id: string | null;
          dm_thread_id: string | null;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }
    if (existing.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Yalnızca kendi mesajlarınızı silebilirsiniz.' });
      return;
    }

    const attRows = db
      .prepare('SELECT stored_name FROM attachments WHERE message_id = ?')
      .all(existing.id) as Array<{ stored_name: string }>;

    db.prepare('DELETE FROM messages WHERE id = ?').run(existing.id);

    for (const att of attRows) {
      const filePath = path.resolve(UPLOAD_DIR, att.stored_name);
      if (filePath.startsWith(UPLOAD_DIR + path.sep)) {
        fs.rmSync(filePath, { force: true });
      }
    }

    let recipients: string[] = [];
    if (existing.channel_id) {
      const access = userCanAccessChannel(req.user!.id, existing.channel_id);
      if (access.serverId) recipients = getServerMemberIds(access.serverId);
    } else if (existing.dm_thread_id) {
      const access = userCanAccessDm(req.user!.id, existing.dm_thread_id);
      if (access.participantIds) recipients = access.participantIds;
    }

    broadcastToUsers(recipients, {
      type: 'message:deleted',
      messageId: existing.id,
      channelId: existing.channel_id,
      dmThreadId: existing.dm_thread_id,
    });
    res.json({ ok: true });
  });

  app.post('/api/messages/:id/reactions', requireAuth, (req: AuthedRequest, res: Response) => {
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim().slice(0, 12) : '';
    if (!emoji) {
      res.status(400).json({ error: 'Geçerli bir tepki seçin.' });
      return;
    }

    const msg = db
      .prepare('SELECT id, channel_id, dm_thread_id FROM messages WHERE id = ?')
      .get(req.params.id) as
      | { id: string; channel_id: string | null; dm_thread_id: string | null }
      | undefined;
    if (!msg) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }

    let recipients: string[] = [];
    if (msg.channel_id) {
      const access = userCanAccessChannel(req.user!.id, msg.channel_id);
      if (!access.allowed || !access.serverId) {
        res.status(403).json({ error: 'Bu mesaja tepki ekleyemezsiniz.' });
        return;
      }
      recipients = getServerMemberIds(access.serverId);
    } else if (msg.dm_thread_id) {
      const access = userCanAccessDm(req.user!.id, msg.dm_thread_id);
      if (!access.allowed || !access.participantIds) {
        res.status(403).json({ error: 'Bu mesaja tepki ekleyemezsiniz.' });
        return;
      }
      recipients = access.participantIds;
    }

    const exists = db
      .prepare('SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?')
      .get(msg.id, req.user!.id, emoji);

    if (exists) {
      db.prepare('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(
        msg.id,
        req.user!.id,
        emoji,
      );
    } else {
      db.prepare(
        'INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)',
      ).run(msg.id, req.user!.id, emoji, Date.now());
    }

    const reactions = getReactionsForMessage(msg.id);
    broadcastToUsers(recipients, {
      type: 'reaction:updated',
      messageId: msg.id,
      channelId: msg.channel_id,
      dmThreadId: msg.dm_thread_id,
      reactions,
    });
    res.json({ reactions });
  });

  // --- POLL CHANNEL ROUTES ---
  app.get('/api/channels/:channelId/polls', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = req.params.channelId;
    const access = userCanAccessChannel(req.user!.id, channelId);
    if (!access.allowed) {
      res.status(403).json({ error: 'Bu kanala erişiminiz yok.' });
      return;
    }
    const polls = listPollsForChannel(channelId);
    res.json({ polls });
  });

  app.post('/api/channels/:channelId/polls', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = req.params.channelId;
    const access = userCanAccessChannel(req.user!.id, channelId);
    if (!access.allowed || !access.serverId) {
      res.status(403).json({ error: 'Bu kanala erişiminiz yok.' });
      return;
    }
    const ch = getChannelById(channelId);
    if (!ch || ch.type !== 'poll') {
      res.status(400).json({ error: 'Bu kanal anket kanalı değil.' });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 180) : '';
    const allowMultiple = Boolean(req.body?.allowMultiple);
    const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
    const options = rawOptions
      .filter((o: unknown): o is string => typeof o === 'string')
      .map((o: string) => o.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 8);

    if (question.length < 3) {
      res.status(400).json({ error: 'Anket sorusu en az 3 karakter olmalıdır.' });
      return;
    }
    if (options.length < 2) {
      res.status(400).json({ error: 'En az 2 seçenek eklemelisiniz.' });
      return;
    }

    const poll = createPoll({
      channelId,
      userId: req.user!.id,
      question,
      options,
      allowMultiple,
    });
    const memberIds = getServerMemberIds(access.serverId);
    broadcastToUsers(memberIds, { type: 'poll:created', poll });
    res.status(201).json({ poll });
  });

  app.post('/api/polls/:pollId/vote', requireAuth, (req: AuthedRequest, res: Response) => {
    const pollId = req.params.pollId;
    const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId : '';
    const existing = getPollById(pollId);
    if (!existing) {
      res.status(404).json({ error: 'Anket bulunamadı.' });
      return;
    }
    const access = userCanAccessChannel(req.user!.id, existing.channelId);
    if (!access.allowed || !access.serverId) {
      res.status(403).json({ error: 'Bu ankete oy verme yetkiniz yok.' });
      return;
    }
    const updated = voteOnPoll(pollId, optionId, req.user!.id);
    if (!updated) {
      res.status(400).json({ error: 'Geçersiz seçenek veya kapalı anket.' });
      return;
    }
    const memberIds = getServerMemberIds(access.serverId);
    broadcastToUsers(memberIds, { type: 'poll:updated', poll: updated });
    res.json({ poll: updated });
  });

  // --- FORUM CHANNEL ROUTES ---
  app.get('/api/channels/:channelId/forum', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = req.params.channelId;
    const access = userCanAccessChannel(req.user!.id, channelId);
    if (!access.allowed) {
      res.status(403).json({ error: 'Bu foruma erişiminiz yok.' });
      return;
    }
    const posts = listForumPostsForChannel(channelId, req.user!.id);
    res.json({ posts });
  });

  app.post('/api/channels/:channelId/forum', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = req.params.channelId;
    const access = userCanAccessChannel(req.user!.id, channelId);
    if (!access.allowed || !access.serverId) {
      res.status(403).json({ error: 'Bu foruma konu açma yetkiniz yok.' });
      return;
    }
    const ch = getChannelById(channelId);
    if (!ch || ch.type !== 'forum') {
      res.status(400).json({ error: 'Bu kanal forum kanalı değil.' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 4000) : '';
    const tag =
      typeof req.body?.tag === 'string' && req.body.tag.trim()
        ? req.body.tag.trim().slice(0, 24)
        : 'Genel';

    if (title.length < 3 || content.length < 3) {
      res.status(400).json({ error: 'Başlık ve içerik en az 3 karakter olmalıdır.' });
      return;
    }

    const post = createForumPost({
      channelId,
      userId: req.user!.id,
      title,
      content,
      tag,
    });
    const memberIds = getServerMemberIds(access.serverId);
    broadcastToUsers(memberIds, { type: 'forum:post-created', post });
    res.status(201).json({ post });
  });

  app.post('/api/forum/:postId/like', requireAuth, (req: AuthedRequest, res: Response) => {
    const postId = req.params.postId;
    const existing = getForumPostById(postId, req.user!.id);
    if (!existing) {
      res.status(404).json({ error: 'Konu bulunamadı.' });
      return;
    }
    const access = userCanAccessChannel(req.user!.id, existing.channelId);
    if (!access.allowed || !access.serverId) {
      res.status(403).json({ error: 'Bu konuya erişiminiz yok.' });
      return;
    }
    const updated = toggleForumPostLike(postId, req.user!.id);
    if (!updated) {
      res.status(404).json({ error: 'Konu bulunamadı.' });
      return;
    }
    const memberIds = getServerMemberIds(access.serverId);
    broadcastToUsers(memberIds, { type: 'forum:post-updated', post: updated });
    res.json({ post: updated });
  });

  app.get('/api/forum/:postId/replies', requireAuth, (req: AuthedRequest, res: Response) => {
    const postId = req.params.postId;
    const existing = getForumPostById(postId, req.user!.id);
    if (!existing) {
      res.status(404).json({ error: 'Konu bulunamadı.' });
      return;
    }
    const access = userCanAccessChannel(req.user!.id, existing.channelId);
    if (!access.allowed) {
      res.status(403).json({ error: 'Bu konuya erişiminiz yok.' });
      return;
    }
    const replies = listForumReplies(postId);
    res.json({ replies });
  });

  app.post('/api/forum/:postId/replies', requireAuth, (req: AuthedRequest, res: Response) => {
    const postId = req.params.postId;
    const existing = getForumPostById(postId, req.user!.id);
    if (!existing) {
      res.status(404).json({ error: 'Konu bulunamadı.' });
      return;
    }
    const access = userCanAccessChannel(req.user!.id, existing.channelId);
    if (!access.allowed || !access.serverId) {
      res.status(403).json({ error: 'Bu konuya yanıt yazma yetkiniz yok.' });
      return;
    }
    const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 2000) : '';
    if (!content) {
      res.status(400).json({ error: 'Yanıt metni boş olamaz.' });
      return;
    }
    const reply = createForumReply({ postId, userId: req.user!.id, content });
    if (!reply) {
      res.status(404).json({ error: 'Konu bulunamadı.' });
      return;
    }
    const updatedPost = getForumPostById(postId, req.user!.id)!;
    const memberIds = getServerMemberIds(access.serverId);
    broadcastToUsers(memberIds, {
      type: 'forum:reply-created',
      reply,
      postId,
      channelId: existing.channelId,
    });
    broadcastToUsers(memberIds, { type: 'forum:post-updated', post: updatedPost });
    res.status(201).json({ reply, post: updatedPost });
  });

  const server = http.createServer(app);
  // Allow unlimited upload request timeouts for multi-GB videos/files
  server.requestTimeout = 0;
  server.headersTimeout = 60_000;

  // --- VITE OR STATIC FRONTEND ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws',
          enforce: 'post',
          transform(code, id) {
            if (id.replace(/\\/g, '/').endsWith('vite/dist/client/client.mjs')) {
              const startMarker = 'const transport = normalizeModuleRunnerTransport((() => {';
              const endMarker = '})());';
              const startIdx = code.indexOf(startMarker);
              const endIdx = startIdx !== -1 ? code.indexOf(endMarker, startIdx) : -1;
              if (startIdx !== -1 && endIdx !== -1) {
                return {
                  code:
                    code.slice(0, startIdx) +
                    'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, async send() {} });' +
                    code.slice(endIdx + endMarker.length),
                  map: null,
                };
              }
            }
            return undefined;
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const queryToken = url.searchParams.get('token');
    const cookies = parseCookies(req.headers.cookie);
    const token = queryToken || cookies[COOKIE_NAME] || '';
    const user = getUserBySessionToken(token, onlineUserIds);

    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    let userSockets = clientsByUser.get(user.id);
    const wasOffline = !userSockets || userSockets.size === 0;
    if (!userSockets) {
      userSockets = new Set();
      clientsByUser.set(user.id, userSockets);
    }
    userSockets.add(ws);
    const isVisibleOnline = user.presenceStatus !== 'invisible';
    if (isVisibleOnline) {
      onlineUserIds.add(user.id);
    } else {
      onlineUserIds.delete(user.id);
    }

    sendWs(ws, { type: 'presence:sync', onlineUserIds: [...onlineUserIds] });
    sendWs(ws, { type: 'voice:sync', participants: getVoiceParticipantsForUser(user.id) });
    if (wasOffline && isVisibleOnline) {
      broadcastAll({ type: 'presence:update', userId: user.id, online: true });
    }

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as {
          type?: string;
          channelId?: string | null;
          dmThreadId?: string | null;
          isTyping?: boolean;
          muted?: boolean;
          deafened?: boolean;
          speaking?: boolean;
          toUserId?: string;
          signal?: WebRtcSignalPayload;
        };
        if (parsed.type === 'typing') {
          const channelId = parsed.channelId ?? null;
          const dmThreadId = parsed.dmThreadId ?? null;
          const isTyping = Boolean(parsed.isTyping);
          let recipients: string[] = [];

          if (channelId) {
            const access = userCanAccessChannel(user.id, channelId);
            if (access.allowed && access.serverId) {
              recipients = getServerMemberIds(access.serverId).filter((id) => id !== user.id);
            }
          } else if (dmThreadId) {
            const access = userCanAccessDm(user.id, dmThreadId);
            if (access.allowed && access.participantIds) {
              recipients = access.participantIds.filter((id) => id !== user.id);
            }
          }

          if (recipients.length > 0) {
            broadcastToUsers(recipients, {
              type: 'typing:update',
              channelId,
              dmThreadId,
              userId: user.id,
              displayName: user.displayName,
              isTyping,
            });
          }
          return;
        }

        if (parsed.type === 'voice:join') {
          const channelId = typeof parsed.channelId === 'string' ? parsed.channelId : '';
          if (!channelId) return;
          const ch = getChannelById(channelId);
          if (!ch || ch.type !== 'voice') {
            sendWs(ws, { type: 'voice:error', error: 'Sesli kanal bulunamadı.' });
            return;
          }
          const access = userCanAccessChannel(user.id, channelId);
          if (!access.allowed || !access.serverId) {
            sendWs(ws, { type: 'voice:error', error: 'Bu ses kanalına erişim yetkiniz yok.' });
            return;
          }

          const prevChannelId = userVoiceChannel.get(user.id);
          if (prevChannelId && prevChannelId !== channelId) {
            leaveVoiceChannelForUser(user.id);
          }

          const freshProfile = getUserProfileById(user.id, onlineUserIds, false) ?? user;
          let room = voiceRooms.get(channelId);
          if (!room) {
            room = new Map();
            voiceRooms.set(channelId, room);
          }
          const existingParticipant = room.get(user.id);
          const muted = Boolean(parsed.muted);
          const deafened = Boolean(parsed.deafened);

          room.set(user.id, {
            userId: user.id,
            username: freshProfile.username,
            displayName: freshProfile.displayName,
            avatarUrl: freshProfile.avatarUrl,
            channelId,
            serverId: access.serverId,
            muted,
            deafened,
            speaking: false,
            joinedAt: existingParticipant?.joinedAt ?? Date.now(),
          });
          userVoiceChannel.set(user.id, channelId);
          voiceSocketByUser.set(user.id, ws);
          broadcastVoiceChannelUpdate(channelId, access.serverId);
          return;
        }

        if (parsed.type === 'voice:leave') {
          leaveVoiceChannelForUser(user.id);
          return;
        }

        if (parsed.type === 'voice:state') {
          const channelId = userVoiceChannel.get(user.id);
          if (!channelId) return;
          const room = voiceRooms.get(channelId);
          const participant = room?.get(user.id);
          if (!participant) return;

          if (typeof parsed.muted === 'boolean') participant.muted = parsed.muted;
          if (typeof parsed.deafened === 'boolean') participant.deafened = parsed.deafened;
          if (typeof parsed.speaking === 'boolean') {
            participant.speaking = participant.muted || participant.deafened ? false : parsed.speaking;
          }
          if (participant.muted || participant.deafened) {
            participant.speaking = false;
          }
          broadcastVoiceChannelUpdate(channelId, participant.serverId);
          return;
        }

        if (parsed.type === 'voice:signal') {
          const channelId = typeof parsed.channelId === 'string' ? parsed.channelId : '';
          const toUserId = typeof parsed.toUserId === 'string' ? parsed.toUserId : '';
          const signal = parsed.signal;
          if (!channelId || !toUserId || toUserId === user.id || !signal || typeof signal !== 'object') {
            return;
          }

          const room = voiceRooms.get(channelId);
          if (!room || !room.has(user.id) || !room.has(toUserId)) {
            return;
          }

          const targetSocket = voiceSocketByUser.get(toUserId);
          if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
            sendWs(targetSocket, {
              type: 'voice:signal',
              fromUserId: user.id,
              channelId,
              signal,
            });
          } else {
            broadcastToUsers([toUserId], {
              type: 'voice:signal',
              fromUserId: user.id,
              channelId,
              signal,
            });
          }
          return;
        }

        if (parsed.type === 'voice:audio') {
          const rawParsed = parsed as {
            channelId?: unknown;
            sampleRate?: unknown;
            pcm?: unknown;
          };
          const channelId = typeof rawParsed.channelId === 'string' ? rawParsed.channelId : '';
          const pcm = typeof rawParsed.pcm === 'string' ? rawParsed.pcm : '';
          const sampleRate =
            typeof rawParsed.sampleRate === 'number' &&
            Number.isFinite(rawParsed.sampleRate) &&
            rawParsed.sampleRate >= 8000 &&
            rawParsed.sampleRate <= 48000
              ? Math.round(rawParsed.sampleRate)
              : 16000;

          if (!channelId || !pcm || pcm.length > 32000) return;
          const room = voiceRooms.get(channelId);
          const meInRoom = room?.get(user.id);
          if (!room || !meInRoom || meInRoom.muted || meInRoom.deafened) return;

          for (const [peerId, participant] of room.entries()) {
            if (peerId === user.id || participant.deafened) continue;
            const targetSocket = voiceSocketByUser.get(peerId);
            if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
              sendWs(targetSocket, {
                type: 'voice:audio',
                fromUserId: user.id,
                channelId,
                sampleRate,
                pcm,
              });
            }
          }
          return;
        }

        if (parsed.type === 'voice:reaction') {
          const rawParsed = parsed as { channelId?: unknown; emoji?: unknown };
          const channelId = typeof rawParsed.channelId === 'string' ? rawParsed.channelId : '';
          const emoji = typeof rawParsed.emoji === 'string' ? rawParsed.emoji.trim().slice(0, 12) : '';
          if (!channelId || !emoji) return;
          const room = voiceRooms.get(channelId);
          if (!room || !room.has(user.id)) return;
          for (const peerId of room.keys()) {
            const targetSocket = voiceSocketByUser.get(peerId);
            if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
              sendWs(targetSocket, {
                type: 'voice:reaction',
                channelId,
                userId: user.id,
                emoji,
              });
            }
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      if (voiceSocketByUser.get(user.id) === ws) {
        leaveVoiceChannelForUser(user.id);
      }
      const sockets = clientsByUser.get(user.id);
      if (sockets) {
        sockets.delete(ws);
        if (sockets.size === 0) {
          clientsByUser.delete(user.id);
          onlineUserIds.delete(user.id);
          broadcastAll({ type: 'presence:update', userId: user.id, online: false });
        }
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Kora server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
