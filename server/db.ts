import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Attachment,
  AttachmentKind,
  Channel,
  ChannelType,
  ChatMessage,
  DmThread,
  ForumPost,
  ForumReply,
  FriendRelation,
  PollItem,
  PollOption,
  PresenceStatus,
  ReactionGroup,
  ServerInviteCard,
  ServerSummary,
  UserProfile,
} from '../src/types/chat';
import { makeServerInitials, normalizeChannelType } from '../src/utils/chatLogic';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
export const UPLOAD_TMP_DIR = path.resolve(UPLOAD_DIR, 'tmp');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_TMP_DIR, { recursive: true });

const DB_PATH = path.resolve(DATA_DIR, 'kora.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_url TEXT,
    bio TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS servers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon_text TEXT NOT NULL,
    icon_color TEXT NOT NULL,
    avatar_url TEXT,
    invite_code TEXT NOT NULL UNIQUE,
    owner_id TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS server_members (
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member',
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (server_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    topic TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT 'text',
    position INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dm_threads (
    id TEXT PRIMARY KEY,
    user1_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user2_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    UNIQUE(user1_id, user2_id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    channel_id TEXT REFERENCES channels(id) ON DELETE CASCADE,
    dm_thread_id TEXT REFERENCES dm_threads(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL DEFAULT '',
    reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    edited_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
    uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    kind TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reactions (
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (message_id, user_id, emoji)
  );

  CREATE TABLE IF NOT EXISTS friendships (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(requester_id, addressee_id)
  );

  CREATE TABLE IF NOT EXISTS polls (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    allow_multiple INTEGER NOT NULL DEFAULT 0,
    closed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS poll_options (
    id TEXT PRIMARY KEY,
    poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    option_id TEXT NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (poll_id, option_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS forum_posts (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT 'Genel',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS forum_likes (
    post_id TEXT NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (post_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS forum_replies (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_messages_dm ON messages(dm_thread_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_attachments_msg ON attachments(message_id);
  CREATE INDEX IF NOT EXISTS idx_friendships_users ON friendships(requester_id, addressee_id);
  CREATE INDEX IF NOT EXISTS idx_polls_channel ON polls(channel_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_forum_channel ON forum_posts(channel_id, updated_at);
`);

function ensureUserFirebaseColumns() {
  const columns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const existing = new Set(columns.map((c) => c.name));
  if (!existing.has('firebase_uid')) {
    db.exec('ALTER TABLE users ADD COLUMN firebase_uid TEXT');
  }
  if (!existing.has('email')) {
    db.exec('ALTER TABLE users ADD COLUMN email TEXT');
  }
  if (!existing.has('email_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
  }
  if (!existing.has('banner_color')) {
    db.exec("ALTER TABLE users ADD COLUMN banner_color TEXT NOT NULL DEFAULT '#1F2430'");
  }
  if (!existing.has('banner_url')) {
    db.exec('ALTER TABLE users ADD COLUMN banner_url TEXT');
  }
  if (!existing.has('custom_status')) {
    db.exec("ALTER TABLE users ADD COLUMN custom_status TEXT NOT NULL DEFAULT ''");
  }
  if (!existing.has('presence_status')) {
    db.exec("ALTER TABLE users ADD COLUMN presence_status TEXT NOT NULL DEFAULT 'online'");
  }
  if (!existing.has('accent_color')) {
    db.exec("ALTER TABLE users ADD COLUMN accent_color TEXT NOT NULL DEFAULT '#E8A33D'");
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
      ON users(firebase_uid)
      WHERE firebase_uid IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_users_email
      ON users(email);
  `);
}

function ensureMessageRichColumns() {
  const columns = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
  const existing = new Set(columns.map((c) => c.name));
  if (!existing.has('gif_url')) {
    db.exec('ALTER TABLE messages ADD COLUMN gif_url TEXT');
  }
  if (!existing.has('invite_code')) {
    db.exec('ALTER TABLE messages ADD COLUMN invite_code TEXT');
  }
}

ensureUserFirebaseColumns();
ensureMessageRichColumns();

export const DEFAULT_SERVER_ID = 'srv_kora_topluluk';

function seedStarterCommunity() {
  const existing = db.prepare('SELECT id FROM servers WHERE id = ?').get(DEFAULT_SERVER_ID);
  if (existing) return;

  const now = Date.now();
  db.prepare(
    `INSERT INTO servers (id, name, icon_text, icon_color, avatar_url, invite_code, owner_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    DEFAULT_SERVER_ID,
    'Kora Topluluk',
    'KT',
    '#5B6BFF',
    '/src/assets/images/server_community_emblem_1796558130787.jpg',
    'KORA2026',
    'system',
    now,
  );

  const insertChannel = db.prepare(
    `INSERT INTO channels (id, server_id, name, topic, type, position, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  insertChannel.run(
    'ch_genel',
    DEFAULT_SERVER_ID,
    'genel',
    'Anlık sohbet, dosya ve video paylaşımı — boyut sınırı yok.',
    'text',
    0,
    now,
  );
  insertChannel.run(
    'ch_medya_akisi',
    DEFAULT_SERVER_ID,
    'medya-akışı',
    'Fotoğraf ve videolar için Instagram tarzı görsel akış kanalı.',
    'media',
    1,
    now + 1,
  );
  insertChannel.run(
    'ch_dosya_merkezi',
    DEFAULT_SERVER_ID,
    'dosya-merkezi',
    'Büyük arşivler, belgeler, projeler ve yüksek kaliteli videolar.',
    'text',
    2,
    now + 2,
  );
  insertChannel.run(
    'ch_sesli_sohbet',
    DEFAULT_SERVER_ID,
    'sesli-sohbet',
    'Canlı sesli sohbet odası — konuşmak için tıklayın.',
    'voice',
    3,
    now + 3,
  );
}

seedStarterCommunity();

function ensureStarterVoiceChannel() {
  const serverExists = db.prepare('SELECT id FROM servers WHERE id = ?').get(DEFAULT_SERVER_ID);
  if (!serverExists) return;
  const hasVoice = db
    .prepare("SELECT 1 FROM channels WHERE server_id = ? AND type = 'voice' LIMIT 1")
    .get(DEFAULT_SERVER_ID);
  if (!hasVoice) {
    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM channels WHERE server_id = ?')
      .get(DEFAULT_SERVER_ID) as { cnt: number };
    db.prepare(
      `INSERT OR IGNORE INTO channels (id, server_id, name, topic, type, position, created_at)
       VALUES (?, ?, ?, ?, 'voice', ?, ?)`,
    ).run(
      'ch_sesli_sohbet',
      DEFAULT_SERVER_ID,
      'sesli-sohbet',
      'Canlı sesli sohbet odası — konuşmak için tıklayın.',
      countRow.cnt,
      Date.now(),
    );
  }
}

ensureStarterVoiceChannel();

function ensureStarterCommunityExtras() {
  const serverExists = db.prepare('SELECT id FROM servers WHERE id = ?').get(DEFAULT_SERVER_ID);
  if (!serverExists) return;

  const extras: Array<{ id: string; name: string; topic: string; type: ChannelType }> = [
    {
      id: 'ch_duyurular',
      name: 'duyurular',
      topic: 'Topluluk güncellemeleri, sürüm notları ve önemli duyurular.',
      type: 'announcement',
    },
    {
      id: 'ch_anketler',
      name: 'anketler',
      topic: 'Topluluk oylamaları — yeni fikirleri birlikte seçelim.',
      type: 'poll',
    },
    {
      id: 'ch_forum',
      name: 'forum',
      topic: 'Konu başlıkları açın, tartışın ve önerilerinizi paylaşın.',
      type: 'forum',
    },
  ];

  const now = Date.now();
  extras.forEach((ch, idx) => {
    const exists = db
      .prepare('SELECT 1 FROM channels WHERE server_id = ? AND type = ? LIMIT 1')
      .get(DEFAULT_SERVER_ID, ch.type);
    if (!exists) {
      const countRow = db
        .prepare('SELECT COUNT(*) AS cnt FROM channels WHERE server_id = ?')
        .get(DEFAULT_SERVER_ID) as { cnt: number };
      db.prepare(
        `INSERT OR IGNORE INTO channels (id, server_id, name, topic, type, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(ch.id, DEFAULT_SERVER_ID, ch.name, ch.topic, ch.type, countRow.cnt + idx, now + idx);
    }
  });
}

ensureStarterCommunityExtras();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function createSession(userId: string): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + 30 * 24 * 60 * 60 * 1000;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    token,
    userId,
    expiresAt,
    now,
  );
  return { token, expiresAt };
}

function normalizePresenceStatus(raw: string | null | undefined): PresenceStatus {
  if (raw === 'busy' || raw === 'dnd' || raw === 'invisible') return raw;
  return 'online';
}

export interface DbUserRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  banner_color: string | null;
  banner_url: string | null;
  custom_status: string | null;
  presence_status: string | null;
  accent_color: string | null;
  email?: string | null;
  email_verified?: number;
  created_at: number;
}

export function mapDbUserRow(
  row: DbUserRow,
  onlineUserIds: Set<string>,
  includePrivateEmail = false,
): UserProfile {
  const presenceStatus = normalizePresenceStatus(row.presence_status);
  const isActuallyOnline = onlineUserIds.has(row.id);
  const publicOnline = presenceStatus === 'invisible' ? false : isActuallyOnline;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    bannerColor: row.banner_color || '#1F2430',
    bannerUrl: row.banner_url ?? null,
    customStatus: row.custom_status || '',
    presenceStatus: includePrivateEmail ? presenceStatus : presenceStatus === 'invisible' ? 'online' : presenceStatus,
    accentColor: row.accent_color || '#E8A33D',
    ...(includePrivateEmail
      ? { email: row.email ?? null, emailVerified: Boolean(row.email_verified) }
      : {}),
    online: includePrivateEmail ? isActuallyOnline && presenceStatus !== 'invisible' : publicOnline,
    createdAt: row.created_at,
  };
}

export function getUserBySessionToken(
  token: string,
  onlineUserIds: Set<string>,
): UserProfile | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio,
              u.banner_color, u.banner_url, u.custom_status, u.presence_status, u.accent_color,
              u.email, u.email_verified, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`,
    )
    .get(token) as (DbUserRow & { expires_at: number }) | undefined;

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  return mapDbUserRow(row, onlineUserIds, true);
}

export function ensureDefaultMembership(userId: string): void {
  const now = Date.now();
  db.prepare(
    `INSERT OR IGNORE INTO server_members (server_id, user_id, role, joined_at)
     VALUES (?, ?, 'member', ?)`,
  ).run(DEFAULT_SERVER_ID, userId, now);
}

export function getUserProfileById(
  userId: string,
  onlineUserIds: Set<string>,
  includePrivateEmail = false,
): UserProfile | null {
  const row = db
    .prepare(
      `SELECT id, username, display_name, avatar_url, bio,
              banner_color, banner_url, custom_status, presence_status, accent_color,
              email, email_verified, created_at
       FROM users WHERE id = ?`,
    )
    .get(userId) as DbUserRow | undefined;
  if (!row) return null;
  return mapDbUserRow(row, onlineUserIds, includePrivateEmail);
}

export function listDirectoryUsers(onlineUserIds: Set<string>): UserProfile[] {
  const rows = db
    .prepare(
      `SELECT id, username, display_name, avatar_url, bio,
              banner_color, banner_url, custom_status, presence_status, accent_color,
              created_at
       FROM users ORDER BY created_at DESC`,
    )
    .all() as DbUserRow[];

  return rows.map((row) => mapDbUserRow(row, onlineUserIds, false));
}

export function listUserFriends(
  userId: string,
  onlineUserIds: Set<string>,
): FriendRelation[] {
  const rows = db
    .prepare(
      `SELECT id, requester_id, addressee_id, status, created_at
       FROM friendships
       WHERE requester_id = ? OR addressee_id = ?
       ORDER BY updated_at DESC`,
    )
    .all(userId, userId) as Array<{
    id: string;
    requester_id: string;
    addressee_id: string;
    status: string;
    created_at: number;
  }>;

  const list: FriendRelation[] = [];
  for (const row of rows) {
    const isRequester = row.requester_id === userId;
    const peerId = isRequester ? row.addressee_id : row.requester_id;
    const peer = getUserProfileById(peerId, onlineUserIds, false);
    if (!peer) continue;
    const status = row.status === 'accepted' ? 'accepted' : 'pending';
    list.push({
      id: row.id,
      status,
      direction: status === 'accepted' ? 'accepted' : isRequester ? 'outgoing' : 'incoming',
      peer,
      createdAt: row.created_at,
    });
  }
  return list;
}

export function getServerInviteCardByCode(inviteCode: string): ServerInviteCard | null {
  const row = db
    .prepare(
      `SELECT s.id, s.name, s.icon_text, s.icon_color, s.avatar_url, s.invite_code,
              (SELECT COUNT(*) FROM server_members sm WHERE sm.server_id = s.id) AS member_count
       FROM servers s
       WHERE UPPER(s.invite_code) = ?`,
    )
    .get(inviteCode.trim().toUpperCase()) as
    | {
        id: string;
        name: string;
        icon_text: string;
        icon_color: string;
        avatar_url: string | null;
        invite_code: string;
        member_count: number;
      }
    | undefined;
  if (!row) return null;
  return {
    serverId: row.id,
    name: row.name,
    iconText: row.icon_text,
    iconColor: row.icon_color,
    avatarUrl: row.avatar_url,
    inviteCode: row.invite_code,
    memberCount: row.member_count,
  };
}

export function listUserServers(userId: string): ServerSummary[] {
  const servers = db
    .prepare(
      `SELECT s.* FROM servers s
       JOIN server_members sm ON sm.server_id = s.id
       WHERE sm.user_id = ?
       ORDER BY s.created_at ASC`,
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    icon_text: string;
    icon_color: string;
    avatar_url: string | null;
    invite_code: string;
    owner_id: string;
    created_at: number;
  }>;

  const channelStmt = db.prepare(
    'SELECT * FROM channels WHERE server_id = ? ORDER BY position ASC, created_at ASC',
  );

  return servers.map((s) => {
    const chRows = channelStmt.all(s.id) as Array<{
      id: string;
      server_id: string;
      name: string;
      topic: string;
      type: string;
      position: number;
      created_at: number;
    }>;
    return {
      id: s.id,
      name: s.name,
      iconText: s.icon_text,
      iconColor: s.icon_color,
      avatarUrl: s.avatar_url,
      inviteCode: s.invite_code,
      ownerId: s.owner_id,
      channels: chRows.map((c) => ({
        id: c.id,
        serverId: c.server_id,
        name: c.name,
        topic: c.topic,
        type: normalizeChannelType(c.type),
        position: c.position,
        createdAt: c.created_at,
      })),
      createdAt: s.created_at,
    };
  });
}

export function listUserDmThreads(
  userId: string,
  onlineUserIds: Set<string>,
): DmThread[] {
  const rows = db
    .prepare(
      `SELECT dt.id, dt.user1_id, dt.user2_id, dt.created_at
       FROM dm_threads dt
       WHERE dt.user1_id = ? OR dt.user2_id = ?
       ORDER BY dt.created_at DESC`,
    )
    .all(userId, userId) as Array<{
    id: string;
    user1_id: string;
    user2_id: string;
    created_at: number;
  }>;

  const lastMsgStmt = db.prepare(
    `SELECT m.id, m.content, m.created_at,
            EXISTS(SELECT 1 FROM attachments a WHERE a.message_id = m.id) AS has_attachments
     FROM messages m
     WHERE m.dm_thread_id = ?
     ORDER BY m.created_at DESC
     LIMIT 1`,
  );

  const threads: DmThread[] = [];
  for (const row of rows) {
    const peerId = row.user1_id === userId ? row.user2_id : row.user1_id;
    const peer = getUserProfileById(peerId, onlineUserIds);
    if (!peer) continue;
    const last = lastMsgStmt.get(row.id) as
      | { id: string; content: string; created_at: number; has_attachments: number }
      | undefined;

    threads.push({
      id: row.id,
      peer,
      lastMessage: last
        ? {
            content: last.content,
            createdAt: last.created_at,
            hasAttachments: Boolean(last.has_attachments),
          }
        : null,
      createdAt: row.created_at,
    });
  }
  return threads;
}

export function createServerForUser(
  ownerId: string,
  name: string,
  iconColor = '#5B6BFF',
): ServerSummary {
  const id = `srv_${crypto.randomUUID()}`;
  const inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const now = Date.now();
  const iconText = makeServerInitials(name);

  db.transaction(() => {
    db.prepare(
      `INSERT INTO servers (id, name, icon_text, icon_color, avatar_url, invite_code, owner_id, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?)`,
    ).run(id, name.trim(), iconText, iconColor, inviteCode, ownerId, now);

    db.prepare(
      `INSERT INTO server_members (server_id, user_id, role, joined_at)
       VALUES (?, ?, 'owner', ?)`,
    ).run(id, ownerId, now);

    db.prepare(
      `INSERT INTO channels (id, server_id, name, topic, type, position, created_at)
       VALUES (?, ?, ?, ?, 'text', 0, ?)`,
    ).run(`ch_${crypto.randomUUID()}`, id, 'genel', 'Sunucu genel sohbet kanalı.', now);

    db.prepare(
      `INSERT INTO channels (id, server_id, name, topic, type, position, created_at)
       VALUES (?, ?, ?, ?, 'media', 1, ?)`,
    ).run(`ch_${crypto.randomUUID()}`, id, 'medya', 'Fotoğraf ve video galerisi.', now + 1);

    db.prepare(
      `INSERT INTO channels (id, server_id, name, topic, type, position, created_at)
       VALUES (?, ?, ?, ?, 'voice', 2, ?)`,
    ).run(`ch_${crypto.randomUUID()}`, id, 'sesli-sohbet', 'Canlı sesli sohbet odası.', now + 2);
  })();

  const servers = listUserServers(ownerId);
  return servers.find((s) => s.id === id)!;
}

export function mapAttachmentRow(row: {
  id: string;
  message_id: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  kind: string;
  created_at: number;
}): Attachment {
  return {
    id: row.id,
    messageId: row.message_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    kind: row.kind as AttachmentKind,
    url: `/api/files/${row.id}`,
    createdAt: row.created_at,
  };
}

export function hydrateMessages(
  rows: Array<{
    id: string;
    channel_id: string | null;
    dm_thread_id: string | null;
    user_id: string;
    content: string;
    gif_url?: string | null;
    invite_code?: string | null;
    reply_to_id: string | null;
    created_at: number;
    edited_at: number | null;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>,
): ChatMessage[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  const attachmentRows = db
    .prepare(
      `SELECT id, message_id, file_name, mime_type, size_bytes, kind, created_at
       FROM attachments WHERE message_id IN (${placeholders}) ORDER BY created_at ASC`,
    )
    .all(...ids) as Array<{
    id: string;
    message_id: string | null;
    file_name: string;
    mime_type: string;
    size_bytes: number;
    kind: string;
    created_at: number;
  }>;

  const attachmentsByMsg = new Map<string, Attachment[]>();
  for (const a of attachmentRows) {
    if (!a.message_id) continue;
    const list = attachmentsByMsg.get(a.message_id) || [];
    list.push(mapAttachmentRow(a));
    attachmentsByMsg.set(a.message_id, list);
  }

  const reactionRows = db
    .prepare(
      `SELECT message_id, user_id, emoji FROM reactions WHERE message_id IN (${placeholders}) ORDER BY created_at ASC`,
    )
    .all(...ids) as Array<{ message_id: string; user_id: string; emoji: string }>;

  const reactionsByMsg = new Map<string, Map<string, string[]>>();
  for (const r of reactionRows) {
    let emojiMap = reactionsByMsg.get(r.message_id);
    if (!emojiMap) {
      emojiMap = new Map();
      reactionsByMsg.set(r.message_id, emojiMap);
    }
    const users = emojiMap.get(r.emoji) || [];
    users.push(r.user_id);
    emojiMap.set(r.emoji, users);
  }

  const replyIds = [...new Set(rows.map((r) => r.reply_to_id).filter(Boolean) as string[])];
  const replyMap = new Map<
    string,
    { id: string; authorName: string; content: string; hasAttachments: boolean }
  >();
  if (replyIds.length > 0) {
    const rPlaceholders = replyIds.map(() => '?').join(',');
    const replyRows = db
      .prepare(
        `SELECT m.id, m.content, u.display_name,
                EXISTS(SELECT 1 FROM attachments a WHERE a.message_id = m.id) AS has_attachments
         FROM messages m
         JOIN users u ON u.id = m.user_id
         WHERE m.id IN (${rPlaceholders})`,
      )
      .all(...replyIds) as Array<{
      id: string;
      content: string;
      display_name: string;
      has_attachments: number;
    }>;
    for (const rr of replyRows) {
      replyMap.set(rr.id, {
        id: rr.id,
        authorName: rr.display_name,
        content: rr.content,
        hasAttachments: Boolean(rr.has_attachments),
      });
    }
  }

  const inviteCodes = [...new Set(rows.map((r) => r.invite_code).filter(Boolean) as string[])];
  const inviteMap = new Map<string, ServerInviteCard>();
  for (const code of inviteCodes) {
    const card = getServerInviteCardByCode(code);
    if (card) inviteMap.set(code.toUpperCase(), card);
  }

  return rows.map((row) => {
    const emojiMap = reactionsByMsg.get(row.id);
    const reactions: ReactionGroup[] = [];
    if (emojiMap) {
      for (const [emoji, userIds] of emojiMap.entries()) {
        reactions.push({ emoji, count: userIds.length, userIds });
      }
    }

    return {
      id: row.id,
      channelId: row.channel_id,
      dmThreadId: row.dm_thread_id,
      userId: row.user_id,
      author: {
        id: row.user_id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: row.avatar_url,
      },
      content: row.content,
      gifUrl: row.gif_url ?? null,
      invite: row.invite_code ? inviteMap.get(row.invite_code.toUpperCase()) ?? null : null,
      replyToId: row.reply_to_id,
      replyTo: row.reply_to_id ? replyMap.get(row.reply_to_id) ?? null : null,
      attachments: attachmentsByMsg.get(row.id) || [],
      reactions,
      createdAt: row.created_at,
      editedAt: row.edited_at,
    };
  });
}

export function getMessageById(messageId: string): ChatMessage | null {
  const row = db
    .prepare(
      `SELECT m.*, u.username, u.display_name, u.avatar_url
       FROM messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.id = ?`,
    )
    .get(messageId) as
    | {
        id: string;
        channel_id: string | null;
        dm_thread_id: string | null;
        user_id: string;
        content: string;
        gif_url?: string | null;
        invite_code?: string | null;
        reply_to_id: string | null;
        created_at: number;
        edited_at: number | null;
        username: string;
        display_name: string;
        avatar_url: string | null;
      }
    | undefined;

  if (!row) return null;
  return hydrateMessages([row])[0] || null;
}

export function getReactionsForMessage(messageId: string): ReactionGroup[] {
  const rows = db
    .prepare('SELECT user_id, emoji FROM reactions WHERE message_id = ? ORDER BY created_at ASC')
    .all(messageId) as Array<{ user_id: string; emoji: string }>;

  const map = new Map<string, string[]>();
  for (const r of rows) {
    const arr = map.get(r.emoji) || [];
    arr.push(r.user_id);
    map.set(r.emoji, arr);
  }
  return [...map.entries()].map(([emoji, userIds]) => ({
    emoji,
    count: userIds.length,
    userIds,
  }));
}

export function userCanAccessChannel(userId: string, channelId: string): {
  allowed: boolean;
  serverId?: string;
} {
  const row = db
    .prepare(
      `SELECT c.server_id
       FROM channels c
       JOIN server_members sm ON sm.server_id = c.server_id
       WHERE c.id = ? AND sm.user_id = ?`,
    )
    .get(channelId, userId) as { server_id: string } | undefined;
  return row ? { allowed: true, serverId: row.server_id } : { allowed: false };
}

export function userCanAccessDm(userId: string, dmThreadId: string): {
  allowed: boolean;
  participantIds?: string[];
} {
  const row = db
    .prepare('SELECT user1_id, user2_id FROM dm_threads WHERE id = ?')
    .get(dmThreadId) as { user1_id: string; user2_id: string } | undefined;
  if (!row) return { allowed: false };
  if (row.user1_id !== userId && row.user2_id !== userId) return { allowed: false };
  return { allowed: true, participantIds: [row.user1_id, row.user2_id] };
}

export function getServerMemberIds(serverId: string): string[] {
  const rows = db
    .prepare('SELECT user_id FROM server_members WHERE server_id = ?')
    .all(serverId) as Array<{ user_id: string }>;
  return rows.map((r) => r.user_id);
}

export function getUserServerIds(userId: string): string[] {
  const rows = db
    .prepare('SELECT server_id FROM server_members WHERE user_id = ?')
    .all(userId) as Array<{ server_id: string }>;
  return rows.map((r) => r.server_id);
}

export function getChannelById(channelId: string): {
  id: string;
  serverId: string;
  name: string;
  type: ChannelType;
} | null {
  const row = db
    .prepare('SELECT id, server_id, name, type FROM channels WHERE id = ?')
    .get(channelId) as
    | { id: string; server_id: string; name: string; type: string }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    serverId: row.server_id,
    name: row.name,
    type: normalizeChannelType(row.type),
  };
}

function hydratePolls(
  rows: Array<{
    id: string;
    channel_id: string;
    user_id: string;
    question: string;
    allow_multiple: number;
    closed: number;
    created_at: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>,
): PollItem[] {
  if (rows.length === 0) return [];
  const pollIds = rows.map((r) => r.id);
  const placeholders = pollIds.map(() => '?').join(',');

  const optionRows = db
    .prepare(
      `SELECT id, poll_id, text, position FROM poll_options WHERE poll_id IN (${placeholders}) ORDER BY position ASC`,
    )
    .all(...pollIds) as Array<{ id: string; poll_id: string; text: string; position: number }>;

  const voteRows = db
    .prepare(`SELECT poll_id, option_id, user_id FROM poll_votes WHERE poll_id IN (${placeholders})`)
    .all(...pollIds) as Array<{ poll_id: string; option_id: string; user_id: string }>;

  const votersByOption = new Map<string, string[]>();
  const uniqueVotersByPoll = new Map<string, Set<string>>();

  for (const v of voteRows) {
    const arr = votersByOption.get(v.option_id) || [];
    arr.push(v.user_id);
    votersByOption.set(v.option_id, arr);

    let set = uniqueVotersByPoll.get(v.poll_id);
    if (!set) {
      set = new Set();
      uniqueVotersByPoll.set(v.poll_id, set);
    }
    set.add(v.user_id);
  }

  const optionsByPoll = new Map<string, PollOption[]>();
  for (const o of optionRows) {
    const voterIds = votersByOption.get(o.id) || [];
    const list = optionsByPoll.get(o.poll_id) || [];
    list.push({
      id: o.id,
      text: o.text,
      voteCount: voterIds.length,
      voterIds,
    });
    optionsByPoll.set(o.poll_id, list);
  }

  return rows.map((r) => {
    const options = optionsByPoll.get(r.id) || [];
    const totalVotes = options.reduce((acc, o) => acc + o.voteCount, 0);
    return {
      id: r.id,
      channelId: r.channel_id,
      question: r.question,
      allowMultiple: Boolean(r.allow_multiple),
      closed: Boolean(r.closed),
      author: {
        id: r.user_id,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
      },
      options,
      totalVotes,
      createdAt: r.created_at,
    };
  });
}

export function listPollsForChannel(channelId: string): PollItem[] {
  const rows = db
    .prepare(
      `SELECT p.*, u.username, u.display_name, u.avatar_url
       FROM polls p
       JOIN users u ON u.id = p.user_id
       WHERE p.channel_id = ?
       ORDER BY p.created_at DESC
       LIMIT 50`,
    )
    .all(channelId) as Array<{
    id: string;
    channel_id: string;
    user_id: string;
    question: string;
    allow_multiple: number;
    closed: number;
    created_at: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>;
  return hydratePolls(rows);
}

export function getPollById(pollId: string): PollItem | null {
  const row = db
    .prepare(
      `SELECT p.*, u.username, u.display_name, u.avatar_url
       FROM polls p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`,
    )
    .get(pollId) as
    | {
        id: string;
        channel_id: string;
        user_id: string;
        question: string;
        allow_multiple: number;
        closed: number;
        created_at: number;
        username: string;
        display_name: string;
        avatar_url: string | null;
      }
    | undefined;
  if (!row) return null;
  return hydratePolls([row])[0] || null;
}

export function createPoll(input: {
  channelId: string;
  userId: string;
  question: string;
  options: string[];
  allowMultiple: boolean;
}): PollItem {
  const pollId = `poll_${crypto.randomUUID()}`;
  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO polls (id, channel_id, user_id, question, allow_multiple, closed, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
    ).run(pollId, input.channelId, input.userId, input.question, input.allowMultiple ? 1 : 0, now);

    const optStmt = db.prepare(
      `INSERT INTO poll_options (id, poll_id, text, position) VALUES (?, ?, ?, ?)`,
    );
    input.options.forEach((optText, idx) => {
      optStmt.run(`opt_${crypto.randomUUID()}`, pollId, optText, idx);
    });
  })();
  return getPollById(pollId)!;
}

export function voteOnPoll(pollId: string, optionId: string, userId: string): PollItem | null {
  const poll = db
    .prepare('SELECT id, allow_multiple, closed FROM polls WHERE id = ?')
    .get(pollId) as { id: string; allow_multiple: number; closed: number } | undefined;
  if (!poll || poll.closed) return null;

  const opt = db
    .prepare('SELECT id FROM poll_options WHERE id = ? AND poll_id = ?')
    .get(optionId, pollId);
  if (!opt) return null;

  const alreadyVotedThisOption = db
    .prepare('SELECT 1 FROM poll_votes WHERE poll_id = ? AND option_id = ? AND user_id = ?')
    .get(pollId, optionId, userId);

  db.transaction(() => {
    if (alreadyVotedThisOption) {
      db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND option_id = ? AND user_id = ?').run(
        pollId,
        optionId,
        userId,
      );
    } else {
      if (!poll.allow_multiple) {
        db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?').run(pollId, userId);
      }
      db.prepare(
        'INSERT INTO poll_votes (poll_id, option_id, user_id, created_at) VALUES (?, ?, ?, ?)',
      ).run(pollId, optionId, userId, Date.now());
    }
  })();

  return getPollById(pollId);
}

function hydrateForumPosts(
  rows: Array<{
    id: string;
    channel_id: string;
    user_id: string;
    title: string;
    content: string;
    tag: string;
    pinned: number;
    created_at: number;
    updated_at: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>,
  viewerUserId: string,
): ForumPost[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  const likeCounts = new Map<string, number>();
  const likedByMe = new Set<string>();
  const likeRows = db
    .prepare(`SELECT post_id, user_id FROM forum_likes WHERE post_id IN (${placeholders})`)
    .all(...ids) as Array<{ post_id: string; user_id: string }>;
  for (const l of likeRows) {
    likeCounts.set(l.post_id, (likeCounts.get(l.post_id) || 0) + 1);
    if (l.user_id === viewerUserId) likedByMe.add(l.post_id);
  }

  const replyCounts = new Map<string, number>();
  const replyRows = db
    .prepare(
      `SELECT post_id, COUNT(*) AS cnt FROM forum_replies WHERE post_id IN (${placeholders}) GROUP BY post_id`,
    )
    .all(...ids) as Array<{ post_id: string; cnt: number }>;
  for (const rr of replyRows) {
    replyCounts.set(rr.post_id, rr.cnt);
  }

  return rows.map((r) => ({
    id: r.id,
    channelId: r.channel_id,
    userId: r.user_id,
    author: {
      id: r.user_id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
    },
    title: r.title,
    content: r.content,
    tag: r.tag || 'Genel',
    pinned: Boolean(r.pinned),
    likeCount: likeCounts.get(r.id) || 0,
    likedByMe: likedByMe.has(r.id),
    replyCount: replyCounts.get(r.id) || 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function listForumPostsForChannel(channelId: string, viewerUserId: string): ForumPost[] {
  const rows = db
    .prepare(
      `SELECT fp.*, u.username, u.display_name, u.avatar_url
       FROM forum_posts fp
       JOIN users u ON u.id = fp.user_id
       WHERE fp.channel_id = ?
       ORDER BY fp.pinned DESC, fp.updated_at DESC
       LIMIT 100`,
    )
    .all(channelId) as Array<{
    id: string;
    channel_id: string;
    user_id: string;
    title: string;
    content: string;
    tag: string;
    pinned: number;
    created_at: number;
    updated_at: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>;
  return hydrateForumPosts(rows, viewerUserId);
}

export function getForumPostById(postId: string, viewerUserId: string): ForumPost | null {
  const row = db
    .prepare(
      `SELECT fp.*, u.username, u.display_name, u.avatar_url
       FROM forum_posts fp
       JOIN users u ON u.id = fp.user_id
       WHERE fp.id = ?`,
    )
    .get(postId) as
    | {
        id: string;
        channel_id: string;
        user_id: string;
        title: string;
        content: string;
        tag: string;
        pinned: number;
        created_at: number;
        updated_at: number;
        username: string;
        display_name: string;
        avatar_url: string | null;
      }
    | undefined;
  if (!row) return null;
  return hydrateForumPosts([row], viewerUserId)[0] || null;
}

export function createForumPost(input: {
  channelId: string;
  userId: string;
  title: string;
  content: string;
  tag: string;
}): ForumPost {
  const id = `fp_${crypto.randomUUID()}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO forum_posts (id, channel_id, user_id, title, content, tag, pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(id, input.channelId, input.userId, input.title, input.content, input.tag, now, now);
  return getForumPostById(id, input.userId)!;
}

export function toggleForumPostLike(postId: string, userId: string): ForumPost | null {
  const exists = db.prepare('SELECT 1 FROM forum_posts WHERE id = ?').get(postId);
  if (!exists) return null;
  const liked = db
    .prepare('SELECT 1 FROM forum_likes WHERE post_id = ? AND user_id = ?')
    .get(postId, userId);
  if (liked) {
    db.prepare('DELETE FROM forum_likes WHERE post_id = ? AND user_id = ?').run(postId, userId);
  } else {
    db.prepare('INSERT INTO forum_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
      postId,
      userId,
      Date.now(),
    );
  }
  return getForumPostById(postId, userId);
}

export function listForumReplies(postId: string): ForumReply[] {
  const rows = db
    .prepare(
      `SELECT fr.*, u.username, u.display_name, u.avatar_url
       FROM forum_replies fr
       JOIN users u ON u.id = fr.user_id
       WHERE fr.post_id = ?
       ORDER BY fr.created_at ASC`,
    )
    .all(postId) as Array<{
    id: string;
    post_id: string;
    user_id: string;
    content: string;
    created_at: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    userId: r.user_id,
    author: {
      id: r.user_id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
    },
    content: r.content,
    createdAt: r.created_at,
  }));
}

export function createForumReply(input: {
  postId: string;
  userId: string;
  content: string;
}): ForumReply | null {
  const post = db.prepare('SELECT id FROM forum_posts WHERE id = ?').get(input.postId);
  if (!post) return null;
  const id = `frp_${crypto.randomUUID()}`;
  const now = Date.now();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO forum_replies (id, post_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(id, input.postId, input.userId, input.content, now);
    db.prepare('UPDATE forum_posts SET updated_at = ? WHERE id = ?').run(now, input.postId);
  })();

  const row = db
    .prepare(
      `SELECT fr.*, u.username, u.display_name, u.avatar_url
       FROM forum_replies fr
       JOIN users u ON u.id = fr.user_id
       WHERE fr.id = ?`,
    )
    .get(id) as {
    id: string;
    post_id: string;
    user_id: string;
    content: string;
    created_at: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
  };

  return {
    id: row.id,
    postId: row.post_id,
    userId: row.user_id,
    author: {
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
    },
    content: row.content,
    createdAt: row.created_at,
  };
}
