import type {
  AppPreferences,
  AttachmentKind,
  Channel,
  ChannelType,
  ChatMessage,
  PollOption,
  RememberedAccount,
  VoiceParticipant,
  VoiceSettings,
} from '../types/chat';

export interface MessageGroup {
  id: string;
  userId: string;
  author: ChatMessage['author'];
  startedAt: number;
  messages: ChatMessage[];
}

const IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'avif',
  'svg',
  'bmp',
  'ico',
  'heic',
]);

const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'webm',
  'mov',
  'mkv',
  'avi',
  'm4v',
  'ogv',
  '3gp',
]);

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'ogg',
  'm4a',
  'flac',
  'aac',
  'opus',
]);

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'log',
  'xml',
  'yaml',
  'yml',
  'js',
  'jsx',
  'ts',
  'tsx',
  'css',
  'html',
  'htm',
  'py',
  'sh',
  'sql',
  'ini',
  'conf',
  'toml',
  'env',
]);

export type AttachmentPreviewMode = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'download';

export function resolveAttachmentPreviewMode(
  kind: AttachmentKind,
  mimeType: string,
  fileName: string,
): AttachmentPreviewMode {
  if (kind === 'image' || kind === 'video' || kind === 'audio') {
    return kind;
  }
  const mime = (mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return 'text';
  }
  return 'download';
}

export function inferMimeTypeFromFileName(mimeType: string, fileName: string): string {
  const normalized = (mimeType || '').trim();
  if (normalized && normalized.toLowerCase() !== 'application/octet-stream') {
    return normalized;
  }
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    txt: 'text/plain; charset=utf-8',
    log: 'text/plain; charset=utf-8',
    md: 'text/markdown; charset=utf-8',
    csv: 'text/csv; charset=utf-8',
    json: 'application/json; charset=utf-8',
    xml: 'application/xml; charset=utf-8',
  };
  return map[ext] || normalized || 'application/octet-stream';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unitIdx]}`;
}

export function classifyAttachmentKind(mimeType: string, fileName: string): AttachmentKind {
  const mime = (mimeType || '').toLowerCase().trim();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';

  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio';
  return 'file';
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() || 'dosya';
  const cleaned = base.replace(/[\x00-\x1f\x7f<>:"|?*]/g, '_').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 180) : 'dosya';
}

export function parseHttpRange(
  rangeHeader: string | undefined,
  fileSize: number,
): { start: number; end: number } | null {
  if (!rangeHeader || fileSize <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;

  let start = 0;
  let end = fileSize - 1;

  if (rawStart === '') {
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, fileSize - suffixLength);
  } else {
    start = Number.parseInt(rawStart, 10);
    if (rawEnd !== '') {
      end = Math.min(fileSize - 1, Number.parseInt(rawEnd, 10));
    }
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= fileSize) {
    return null;
  }

  return { start, end };
}

export function groupMessages(messages: ChatMessage[], maxGapMs = 5 * 60 * 1000): MessageGroup[] {
  const groups: MessageGroup[] = [];

  for (const msg of messages) {
    const lastGroup = groups[groups.length - 1];
    const canAppend =
      lastGroup &&
      lastGroup.userId === msg.userId &&
      !msg.replyToId &&
      msg.createdAt - lastGroup.messages[lastGroup.messages.length - 1].createdAt <= maxGapMs;

    if (canAppend) {
      lastGroup.messages.push(msg);
    } else {
      groups.push({
        id: msg.id,
        userId: msg.userId,
        author: msg.author,
        startedAt: msg.createdAt,
        messages: [msg],
      });
    }
  }

  return groups;
}

export function upsertMessageIdempotent(messages: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  const idx = messages.findIndex((m) => m.id === incoming.id);
  if (idx !== -1) {
    const copy = messages.slice();
    copy[idx] = incoming;
    return copy;
  }
  const next = [...messages, incoming];
  next.sort((a, b) => a.createdAt - b.createdAt);
  return next;
}

export function validateAuthInput(
  mode: 'login' | 'register',
  input: { username: string; password: string; displayName?: string },
): string | null {
  const username = input.username.trim();
  const password = input.password;
  const displayName = (input.displayName || '').trim();

  if (username.length < 3) {
    return 'Kullanıcı adı en az 3 karakter olmalıdır.';
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
    return 'Kullanıcı adı yalnızca harf, rakam, nokta, alt çizgi ve tire içerebilir.';
  }
  if (mode === 'register' && displayName.length < 2) {
    return 'Görünen ad en az 2 karakter olmalıdır.';
  }
  if (password.length < 6) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  return null;
}

export function isValidEmailAddress(rawEmail: string): boolean {
  const email = rawEmail.trim();
  if (email.length < 5 || email.length > 254) return false;
  if (/\s/.test(email)) return false;
  const atIdx = email.indexOf('@');
  if (atIdx <= 0 || atIdx !== email.lastIndexOf('@')) return false;
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  if (local.length === 0 || local.length > 64) return false;
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) return false;
  const labels = domain.split('.');
  return labels.every((lbl) => lbl.length > 0 && /^[a-zA-Z0-9-]+$/.test(lbl));
}

export function deriveUsernameFromEmail(email: string, preferred?: string): string {
  const rawBase =
    preferred && preferred.trim().length >= 3
      ? preferred.trim()
      : (email.split('@')[0] || 'kora_uye');
  const sanitized = rawBase
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .slice(0, 28);
  if (sanitized.length >= 3) return sanitized;
  return `kora_${sanitized || 'uye'}`;
}

export function validateEmailAuthInput(
  mode: 'login' | 'register',
  input: {
    identifierOrEmail: string;
    password: string;
    username?: string;
    displayName?: string;
  },
): string | null {
  const identifier = input.identifierOrEmail.trim();
  const password = input.password;
  const username = (input.username || '').trim();
  const displayName = (input.displayName || '').trim();

  if (mode === 'register') {
    if (!isValidEmailAddress(identifier)) {
      return 'Geçerli bir e-posta adresi girin.';
    }
    if (username.length < 3) {
      return 'Kullanıcı adı en az 3 karakter olmalıdır.';
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
      return 'Kullanıcı adı yalnızca harf, rakam, nokta, alt çizgi ve tire içerebilir.';
    }
    if (displayName.length < 2) {
      return 'Görünen ad en az 2 karakter olmalıdır.';
    }
  } else {
    if (!identifier) {
      return 'E-posta adresinizi veya kullanıcı adınızı girin.';
    }
    if (identifier.includes('@')) {
      if (!isValidEmailAddress(identifier)) {
        return 'Geçerli bir e-posta adresi girin.';
      }
    } else {
      if (identifier.length < 3) {
        return 'Kullanıcı adı en az 3 karakter olmalıdır.';
      }
      if (!/^[a-zA-Z0-9._-]+$/.test(identifier)) {
        return 'Kullanıcı adı yalnızca harf, rakam, nokta, alt çizgi ve tire içerebilir.';
      }
    }
  }

  if (password.length < 6) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  return null;
}

export function formatShortTime(timestamp: number, timeFormat: '24h' | '12h' = '24h'): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  });
}

export function formatMessageTimestamp(
  timestamp: number,
  now = Date.now(),
  timeFormat: '24h' | '12h' = '24h',
): string {
  const date = new Date(timestamp);
  const current = new Date(now);
  const startOfToday = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const timeStr = formatShortTime(timestamp, timeFormat);

  if (timestamp >= startOfToday) {
    return `Bugün ${timeStr}`;
  }
  if (timestamp >= startOfYesterday) {
    return `Dün ${timeStr}`;
  }
  return `${date.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'short',
  })} ${timeStr}`;
}

export function makeServerInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'KR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export const SIDEBAR_MIN_WIDTH = 252;
export const SIDEBAR_DEFAULT_WIDTH = 296;
export const SIDEBAR_MAX_WIDTH = 380;
export const SIDEBAR_COLLAPSE_THRESHOLD = 140;

export interface ChannelCategories {
  textChannels: Channel[];
  announcementChannels: Channel[];
  pollChannels: Channel[];
  forumChannels: Channel[];
  mediaChannels: Channel[];
  voiceChannels: Channel[];
}

export function normalizeChannelType(raw: unknown): ChannelType {
  if (
    raw === 'voice' ||
    raw === 'media' ||
    raw === 'announcement' ||
    raw === 'poll' ||
    raw === 'forum'
  ) {
    return raw;
  }
  return 'text';
}

export function categorizeChannels(channels: Channel[]): ChannelCategories {
  const textChannels: Channel[] = [];
  const announcementChannels: Channel[] = [];
  const pollChannels: Channel[] = [];
  const forumChannels: Channel[] = [];
  const mediaChannels: Channel[] = [];
  const voiceChannels: Channel[] = [];
  for (const channel of channels) {
    if (channel.type === 'voice') {
      voiceChannels.push(channel);
    } else if (channel.type === 'media') {
      mediaChannels.push(channel);
    } else if (channel.type === 'announcement') {
      announcementChannels.push(channel);
    } else if (channel.type === 'poll') {
      pollChannels.push(channel);
    } else if (channel.type === 'forum') {
      forumChannels.push(channel);
    } else {
      textChannels.push(channel);
    }
  }
  return {
    textChannels,
    announcementChannels,
    pollChannels,
    forumChannels,
    mediaChannels,
    voiceChannels,
  };
}

export function shouldInitiateWebRtcPeer(localUserId: string, remoteUserId: string): boolean {
  if (!localUserId || !remoteUserId || localUserId === remoteUserId) return false;
  return localUserId.localeCompare(remoteUserId) < 0;
}

export function groupVoiceParticipantsByChannel(
  participants: VoiceParticipant[],
): Record<string, VoiceParticipant[]> {
  const grouped: Record<string, VoiceParticipant[]> = {};
  for (const p of participants) {
    if (!grouped[p.channelId]) grouped[p.channelId] = [];
    grouped[p.channelId].push(p);
  }
  for (const list of Object.values(grouped)) {
    list.sort((a, b) => a.joinedAt - b.joinedAt);
  }
  return grouped;
}

export function clampChannelSidebarWidth(rawWidth: number): {
  width: number;
  shouldCollapse: boolean;
} {
  if (!Number.isFinite(rawWidth)) {
    return { width: SIDEBAR_DEFAULT_WIDTH, shouldCollapse: false };
  }
  if (rawWidth < SIDEBAR_COLLAPSE_THRESHOLD) {
    return { width: SIDEBAR_DEFAULT_WIDTH, shouldCollapse: true };
  }
  const clamped = Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(rawWidth)));
  return { width: clamped, shouldCollapse: false };
}

export function shouldOpenPullDrawer(deltaX: number, velocityPxPerMs = 0): boolean {
  if (!Number.isFinite(deltaX) || deltaX <= 0) return false;
  if (deltaX >= 56) return true;
  if (Number.isFinite(velocityPxPerMs) && deltaX >= 24 && velocityPxPerMs >= 0.35) {
    return true;
  }
  return false;
}

export function isValidGifUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return false;
  if (val.startsWith('/gifs/') || val.startsWith('kora-blob://')) {
    return !val.includes('..') && !/[\s<>"'`]/.test(val);
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('invite=')) {
    try {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://kora.app/${trimmed}`);
      const code = url.searchParams.get('invite');
      if (code) return code.trim().toUpperCase();
    } catch {
      const match = /invite=([a-zA-Z0-9_-]+)/i.exec(trimmed);
      if (match?.[1]) return match[1].toUpperCase();
    }
  }
  return trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export type GifCategoryId = 'kutlama' | 'tepkiler' | 'selam' | 'oyun' | 'komik' | 'gunluk';

export interface GifCatalogItem {
  id: string;
  title: string;
  url: string;
  category: GifCategoryId;
  trending?: boolean;
  keywords: string[];
}

export interface GifCategoryCard {
  id: GifCategoryId;
  label: string;
  previewUrl: string;
}

export const GIF_CATEGORIES: GifCategoryCard[] = [
  { id: 'kutlama', label: 'Kutlama & Parti', previewUrl: '/gifs/parti.gif' },
  { id: 'tepkiler', label: 'Tepkiler', previewUrl: '/gifs/ates.gif' },
  { id: 'oyun', label: 'Oyun & GG', previewUrl: '/gifs/gg.gif' },
  { id: 'selam', label: 'Selam & Sevgi', previewUrl: '/gifs/kalp.gif' },
  { id: 'komik', label: 'Komik & Mizah', previewUrl: '/gifs/kahkaha.gif' },
  { id: 'gunluk', label: 'Günlük & Ruh Hali', previewUrl: '/gifs/kahve.gif' },
];

export const GIF_CATALOG: GifCatalogItem[] = [
  { id: 'alkis', title: 'Alkış!', url: '/gifs/alkis.gif', category: 'kutlama', trending: true, keywords: ['alkış', 'alkis', 'tebrik', 'clap', 'bravo'] },
  { id: 'harika', title: 'Harika!', url: '/gifs/harika.gif', category: 'tepkiler', trending: true, keywords: ['harika', 'super', 'süper', 'muhtesem', 'great', 'nice'] },
  { id: 'ates', title: 'Ateş!', url: '/gifs/ates.gif', category: 'tepkiler', trending: true, keywords: ['ates', 'ateş', 'fire', 'lit', 'yanıyor'] },
  { id: 'roket', title: 'Roket!', url: '/gifs/roket.gif', category: 'kutlama', trending: true, keywords: ['roket', 'rocket', 'ucus', 'hızlı', 'go'] },
  { id: 'parti', title: 'Parti!', url: '/gifs/parti.gif', category: 'kutlama', trending: true, keywords: ['parti', 'party', 'kutlama', 'konfeti', 'celebrate'] },
  { id: 'kalp', title: 'Sevgiler', url: '/gifs/kalp.gif', category: 'selam', trending: true, keywords: ['kalp', 'sevgi', 'ask', 'heart', 'love'] },
  { id: 'kahkaha', title: 'Hahaha!', url: '/gifs/kahkaha.gif', category: 'komik', trending: true, keywords: ['kahkaha', 'komik', 'gulme', 'haha', 'lol'] },
  { id: 'dans', title: 'Dans!', url: '/gifs/dans.gif', category: 'kutlama', keywords: ['dans', 'muzik', 'müzik', 'dance', 'vibe'] },
  { id: 'selam', title: 'Selam!', url: '/gifs/selam.gif', category: 'selam', trending: true, keywords: ['selam', 'merhaba', 'hi', 'hello', 'hey'] },
  { id: 'onay', title: 'Tamam!', url: '/gifs/onay.gif', category: 'selam', keywords: ['tamam', 'onay', 'ok', 'evet', 'yes'] },
  { id: 'efsane', title: 'Efsane!', url: '/gifs/efsane.gif', category: 'oyun', keywords: ['efsane', 'legend', 'kral', 'pro'] },
  { id: 'saskin', title: 'Ne?!', url: '/gifs/saskin.gif', category: 'tepkiler', keywords: ['saskin', 'şaşkın', 'ne', 'what', 'wow'] },
  { id: 'gg', title: 'GG WP!', url: '/gifs/gg.gif', category: 'oyun', trending: true, keywords: ['gg', 'wp', 'oyun', 'maç', 'game', 'win'] },
  { id: 'zafer', title: 'Zafer!', url: '/gifs/zafer.gif', category: 'oyun', keywords: ['zafer', 'victory', 'kazandık', 'birinci'] },
  { id: 'kral', title: 'Kral!', url: '/gifs/kral.gif', category: 'oyun', keywords: ['kral', 'king', 'mvp', 'boss'] },
  { id: 'hype', title: 'Hype!', url: '/gifs/hype.gif', category: 'tepkiler', trending: true, keywords: ['hype', 'heyecan', 'gaz', 'boost'] },
  { id: 'kahve', title: 'Kahve Molası', url: '/gifs/kahve.gif', category: 'gunluk', keywords: ['kahve', 'coffee', 'mola', 'çay', 'sabah'] },
  { id: 'uyku', title: 'Uykum Var', url: '/gifs/uyku.gif', category: 'gunluk', keywords: ['uyku', 'sleep', 'zzz', 'gece', 'yorgun'] },
  { id: 'bravo', title: 'Bravo!', url: '/gifs/bravo.gif', category: 'kutlama', keywords: ['bravo', 'helal', 'tebrikler', 'alkış'] },
  { id: 'tesekkur', title: 'Sağol!', url: '/gifs/tesekkur.gif', category: 'selam', keywords: ['sagol', 'sağol', 'teşekkür', 'tesekkur', 'thanks'] },
  { id: 'hosgeldin', title: 'Hoşgeldin', url: '/gifs/hosgeldin.gif', category: 'selam', keywords: ['hosgeldin', 'hoşgeldin', 'welcome', 'selam'] },
  { id: 'baybay', title: 'Görüşürüz', url: '/gifs/baybay.gif', category: 'selam', keywords: ['baybay', 'görüşürüz', 'bye', 'hoşçakal'] },
  { id: 'dusunuyor', title: 'Hmmm?', url: '/gifs/dusunuyor.gif', category: 'komik', keywords: ['düşünüyor', 'hmm', 'think', 'acaba'] },
  { id: 'yildiz', title: 'Yıldız!', url: '/gifs/yildiz.gif', category: 'kutlama', keywords: ['yıldız', 'yildiz', 'star', 'parlak'] },
  { id: 'gol', title: 'Goool!', url: '/gifs/gol.gif', category: 'oyun', keywords: ['gol', 'goal', 'futbol', 'maç'] },
  { id: 'muzik', title: 'Vibe!', url: '/gifs/muzik.gif', category: 'gunluk', keywords: ['müzik', 'muzik', 'vibe', 'şarkı', 'kulaklık'] },
  { id: 'kodlama', title: 'Kodla!', url: '/gifs/kodlama.gif', category: 'gunluk', keywords: ['kod', 'kodlama', 'dev', 'yazılım', 'code'] },
  { id: 'saka', title: 'Şaka!', url: '/gifs/saka.gif', category: 'komik', keywords: ['şaka', 'saka', 'komik', 'troll', 'joke'] },
  { id: 'cildir', title: 'OMG!', url: '/gifs/cildir.gif', category: 'tepkiler', keywords: ['omg', 'çıldır', 'inanılmaz', 'şok'] },
  { id: 'opucuk', title: 'Öpücük', url: '/gifs/opucuk.gif', category: 'selam', keywords: ['öpücük', 'mwah', 'kalp', 'sevgi'] },
  { id: 'nazar', title: 'Nazar Değmesin', url: '/gifs/nazar.gif', category: 'komik', keywords: ['nazar', 'maşallah', 'boncuk'] },
  { id: 'tamam_pro', title: 'Süper!', url: '/gifs/tamam_pro.gif', category: 'tepkiler', keywords: ['süper', 'super', 'mükemmel', 'tamam'] },
  { id: 'bekle', title: 'Bekle!', url: '/gifs/bekle.gif', category: 'gunluk', keywords: ['bekle', 'wait', 'az kaldı', 'geliyorum'] },
  { id: 'basari', title: '+100 XP', url: '/gifs/basari.gif', category: 'oyun', keywords: ['xp', 'level', 'başarı', 'seviye'] },
  { id: 'sinir', title: 'Sinirli', url: '/gifs/sinir.gif', category: 'komik', keywords: ['sinir', 'kızgın', 'grrr', 'angry'] },
  { id: 'imkansiz', title: 'Yok Artık!', url: '/gifs/imkansiz.gif', category: 'tepkiler', keywords: ['yok artık', 'imkansız', 'oha', 'wtf'] },
];

export function filterGifCatalog(
  items: GifCatalogItem[],
  query: string,
  category: 'all' | 'trending' | GifCategoryId = 'all',
  favoriteIds?: Set<string>,
  onlyFavorites = false,
): GifCatalogItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (onlyFavorites && favoriteIds && !favoriteIds.has(item.id)) return false;
    if (category === 'trending' && !item.trending) return false;
    if (category !== 'all' && category !== 'trending' && item.category !== category) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  });
}

export function computePollOptionPercentages(options: PollOption[]): Array<PollOption & { percent: number }> {
  const total = options.reduce((acc, o) => acc + o.voteCount, 0);
  return options.map((opt) => ({
    ...opt,
    percent: total > 0 ? Math.round((opt.voteCount / total) * 100) : 0,
  }));
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  inputDeviceId: 'default',
  outputDeviceId: 'default',
  inputVolume: 100,
  outputVolume: 100,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  vadSensitivity: 0.022,
  inputMode: 'vad',
  pttKey: 'Space',
};

export const DEFAULT_APP_PREFS: AppPreferences = {
  soundEffects: true,
  compactMode: false,
  enterToSend: true,
  fontSize: 'md',
  timeFormat: '24h',
  showAvatars: true,
  largeMediaPreview: true,
  sendTypingIndicator: true,
  themeSurface: 'obsidian',
  dmNotifications: true,
  mentionSound: true,
  voiceJoinSound: true,
  autoOpenVoiceStage: true,
  showSpotifyEdgeHandle: true,
};

export function clampVoiceVolume(value: number, max = 200): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function buildDeterministicPairId(prefix: string, uidA: string, uidB: string): string {
  const [first, second] = [uidA.trim(), uidB.trim()].sort();
  return `${prefix}_${first}_${second}`.slice(0, 128);
}

export function parseKoraBlobUri(rawUrl: string): {
  scopeType: 'server' | 'dm';
  scopeId: string;
  blobId: string;
} | null {
  if (!rawUrl || !rawUrl.startsWith('kora-blob://')) return null;
  const parts = rawUrl.slice('kora-blob://'.length).split('/').filter(Boolean);
  if (parts.length !== 3) return null;
  const [scopeType, scopeId, blobId] = parts;
  if ((scopeType !== 'server' && scopeType !== 'dm') || !scopeId || !blobId) {
    return null;
  }
  return { scopeType, scopeId, blobId };
}

export function clampTextField(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

export function sanitizeHexColor(raw: unknown, fallback = '#E8A33D'): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

export const OWNER_ADMIN_EMAIL = 'sonmafya882@gmail.com';

export function normalizeAccessEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isAdminEmail(rawEmail: string | null | undefined, emailVerified = true): boolean {
  if (!emailVerified || typeof rawEmail !== 'string') return false;
  return normalizeAccessEmail(rawEmail) === OWNER_ADMIN_EMAIL;
}

export function normalizeAccessInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function generateAccessInviteCode(prefix = 'KORA'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint8Array(8);
    globalThis.crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length; i += 1) {
      suffix += alphabet[buf[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 8; i += 1) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  const cleanPrefix = prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'KORA';
  return `${cleanPrefix}-${suffix}`;
}

export const INLINE_BLOB_MAX_CHARS = 700_000;
export const BLOB_CHUNK_CHAR_SIZE = 500_000;
export const MAX_CHUNKED_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

export function splitStringIntoChunks(raw: string, chunkSize = BLOB_CHUNK_CHAR_SIZE): string[] {
  if (!raw) return [];
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: string[] = [];
  for (let offset = 0; offset < raw.length; offset += safeSize) {
    chunks.push(raw.slice(offset, offset + safeSize));
  }
  return chunks;
}

export function joinChunkStrings(chunks: Array<{ chunkIndex: number; data: string }>): string {
  if (chunks.length === 0) return '';
  return chunks
    .slice()
    .sort((a, b) => a.chunkIndex - b.chunkIndex)
    .map((c) => c.data)
    .join('');
}

export function normalizeRoleIds(raw: unknown, maxRoles = 15): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= maxRoles) break;
  }
  return result;
}

export function sortServerRoles<T extends { position: number; createdAt?: number; name: string }>(roles: T[]): T[] {
  return roles.slice().sort((a, b) => {
    if (a.position !== b.position) return b.position - a.position;
    if ((a.createdAt ?? 0) !== (b.createdAt ?? 0)) return (a.createdAt ?? 0) - (b.createdAt ?? 0);
    return a.name.localeCompare(b.name, 'tr');
  });
}

export function resolveMemberRoles<T extends { id: string; position: number; createdAt?: number; name: string }>(
  roleIds: string[] | undefined,
  serverRoles: T[],
): T[] {
  if (!roleIds || roleIds.length === 0 || serverRoles.length === 0) return [];
  const allowed = new Set(roleIds);
  return sortServerRoles(serverRoles.filter((role) => allowed.has(role.id)));
}

export function mergeServerCoMembers<T extends { id: string; displayName: string }>(
  selfUserId: string,
  membersByServer: Record<string, T[]>,
): T[] {
  const byId = new Map<string, T>();
  for (const memberList of Object.values(membersByServer)) {
    for (const member of memberList) {
      if (!member.id || member.id === selfUserId) continue;
      if (!byId.has(member.id)) {
        byId.set(member.id, member);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.displayName.localeCompare(b.displayName, 'tr'));
}

export interface ServerTemplatePreset {
  id: 'community' | 'gaming' | 'studio' | 'friends';
  title: string;
  subtitle: string;
  defaultColor: string;
  channels: Array<{ name: string; topic: string; type: ChannelType }>;
}

export const SERVER_TEMPLATES: ServerTemplatePreset[] = [
  {
    id: 'community',
    title: 'Topluluk Merkezi',
    subtitle: 'Duyuru, anket, sohbet ve ses odalarıyla tam Kora düzeni.',
    defaultColor: '#E8A33D',
    channels: [
      { name: 'duyurular', topic: 'Resmi topluluk duyuruları ve güncellemeler.', type: 'announcement' },
      { name: 'genel', topic: 'Sunucu genel sohbet kanalı.', type: 'text' },
      { name: 'oylamalar', topic: 'Topluluk kararları ve hızlı anketler.', type: 'poll' },
      { name: 'medya', topic: 'Fotoğraf, video ve ekran görüntüleri.', type: 'media' },
      { name: 'sesli-sohbet', topic: 'Canlı sesli sohbet odası.', type: 'voice' },
    ],
  },
  {
    id: 'gaming',
    title: 'Oyun & Yayın',
    subtitle: 'Ekip bulma, klip paylaşımı ve düşük gecikmeli ses lobisi.',
    defaultColor: '#2EC486',
    channels: [
      { name: 'genel-lobi', topic: 'Oyun sohbeti ve takım toplama alanı.', type: 'text' },
      { name: 'klipler', topic: 'En iyi anlar, videolar ve ekran görüntüleri.', type: 'media' },
      { name: 'turnuva-duyuru', topic: 'Etkinlik ve maç saatleri.', type: 'announcement' },
      { name: 'oyun-sesi', topic: 'Takım içi canlı sesli iletişim.', type: 'voice' },
    ],
  },
  {
    id: 'studio',
    title: 'Tasarım & Üretim',
    subtitle: 'Fikir forumu, medya vitrini ve ekip değerlendirme odaları.',
    defaultColor: '#38BDF8',
    channels: [
      { name: 'genel', topic: 'Günlük koordinasyon ve hızlı notlar.', type: 'text' },
      { name: 'fikir-forumu', topic: 'Başlık açıp proje kararlarını tartışın.', type: 'forum' },
      { name: 'vitrin', topic: 'Tasarımlar, çıktılar ve medya dosyaları.', type: 'media' },
      { name: 'toplanti-sesi', topic: 'Hızlı sesli değerlendirme odası.', type: 'voice' },
    ],
  },
  {
    id: 'friends',
    title: 'Arkadaş Grubu',
    subtitle: 'Sade, samimi ve hızlı günlük sohbet alanı.',
    defaultColor: '#F43F5E',
    channels: [
      { name: 'sohbet', topic: 'Günlük muhabbet ve paylaşımlar.', type: 'text' },
      { name: 'ani-galerisi', topic: 'Fotoğraflar, GIFler ve videolar.', type: 'media' },
      { name: 'muhabbet-sesi', topic: 'Takılmalık sesli oda.', type: 'voice' },
    ],
  },
];

export type SlashCommandScope = 'all' | 'server';

export interface KoraSlashCommandDef {
  command: string;
  usage: string;
  description: string;
  badge: string;
  scope: SlashCommandScope;
}

export const KORA_SLASH_COMMANDS: KoraSlashCommandDef[] = [
  {
    command: 'duyuru',
    usage: '/duyuru <mesaj>',
    description: '@everyone etiketiyle öne çıkan topluluk duyurusu gönderir.',
    badge: 'DUYURU',
    scope: 'server',
  },
  {
    command: 'bilgi',
    usage: '/bilgi <mesaj>',
    description: 'Mavi vurgulu resmi bilgilendirme notu yayınlar.',
    badge: 'BİLGİ',
    scope: 'all',
  },
  {
    command: 'uyari',
    usage: '/uyari <mesaj>',
    description: '@here etiketiyle dikkat çeken önemli uyarı paylaşır.',
    badge: 'UYARI',
    scope: 'all',
  },
  {
    command: 'kural',
    usage: '/kural <kural metni>',
    description: 'Sunucu veya sohbet kuralı hatırlatması gönderir.',
    badge: 'KURAL',
    scope: 'server',
  },
  {
    command: 'etkinlik',
    usage: '/etkinlik <başlık ve saat>',
    description: '@everyone bildirimiyle topluluk etkinliği duyurur.',
    badge: 'ETKİNLİK',
    scope: 'server',
  },
  {
    command: 'oylama',
    usage: '/oylama <soru>',
    description: 'Sohbet içinde hızlı oylama kartı başlatır.',
    badge: 'OYLAMA',
    scope: 'all',
  },
  {
    command: 'davet',
    usage: '/davet',
    description: 'Bulunduğunuz sunucunun davet kartını sohbete gönderir.',
    badge: 'DAVET',
    scope: 'server',
  },
  {
    command: 'zar',
    usage: '/zar [üst sınır]',
    description: '1 ile 6 (veya belirttiğiniz sayı) arasında rastgele zar atar.',
    badge: 'ZAR',
    scope: 'all',
  },
  {
    command: 'sec',
    usage: '/sec <seçenek1, seçenek2, ...>',
    description: 'Virgülle ayrılan seçeneklerden birini rastgele seçer.',
    badge: 'SEÇİM',
    scope: 'all',
  },
  {
    command: 'yardim',
    usage: '/yardim',
    description: 'Kullanılabilir tüm Kora topluluk komutlarını gösterir.',
    badge: 'YARDIM',
    scope: 'all',
  },
  {
    command: 'temizle',
    usage: '/temizle',
    description: 'Yazı alanındaki taslak metni anında temizler.',
    badge: 'ARAÇ',
    scope: 'all',
  },
];

export type ParsedSlashCommandResult =
  | { kind: 'message'; content: string; autoReactions?: string[] }
  | { kind: 'invite' }
  | { kind: 'help' }
  | { kind: 'clear' }
  | { kind: 'error'; message: string };

export function parseSlashCommand(
  rawInput: string,
  options?: { rng?: () => number },
): ParsedSlashCommandResult | null {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('/')) return null;
  const firstSpace = trimmed.search(/\s/);
  const cmd = (firstSpace === -1 ? trimmed.slice(1) : trimmed.slice(1, firstSpace)).toLowerCase();
  const rest = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();
  const rng = options?.rng ?? Math.random;

  if (!cmd) return null;

  if (cmd === 'duyuru') {
    if (!rest) return { kind: 'error', message: 'Kullanım: /duyuru <duyuru metni>' };
    return { kind: 'message', content: `[DUYURU] @everyone\n${rest}` };
  }

  if (cmd === 'bilgi') {
    if (!rest) return { kind: 'error', message: 'Kullanım: /bilgi <bilgilendirme metni>' };
    return { kind: 'message', content: `[BİLGİ]\n${rest}` };
  }

  if (cmd === 'uyari') {
    if (!rest) return { kind: 'error', message: 'Kullanım: /uyari <uyarı metni>' };
    return { kind: 'message', content: `[UYARI] @here\n${rest}` };
  }

  if (cmd === 'kural') {
    if (!rest) return { kind: 'error', message: 'Kullanım: /kural <kural açıklaması>' };
    return { kind: 'message', content: `[KURAL]\n${rest}` };
  }

  if (cmd === 'etkinlik') {
    if (!rest) return { kind: 'error', message: 'Kullanım: /etkinlik <etkinlik adı ve zamanı>' };
    return { kind: 'message', content: `[ETKİNLİK] @everyone\n${rest}` };
  }

  if (cmd === 'oylama') {
    if (!rest) return { kind: 'error', message: 'Kullanım: /oylama <oylama sorusu>' };
    return {
      kind: 'message',
      content: `[OYLAMA]\n${rest}`,
      autoReactions: ['👍', '👎'],
    };
  }

  if (cmd === 'davet') {
    return { kind: 'invite' };
  }

  if (cmd === 'zar') {
    const parsedMax = rest ? Number.parseInt(rest, 10) : 6;
    const max = Number.isFinite(parsedMax) && parsedMax >= 2 && parsedMax <= 10000 ? parsedMax : 6;
    const rolled = Math.floor(rng() * max) + 1;
    return { kind: 'message', content: `[ZAR]\n1-${max} arası zar atıldı: ${rolled}` };
  }

  if (cmd === 'sec') {
    const items = rest
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (items.length < 2) {
      return { kind: 'error', message: 'En az 2 seçenek girin. Örn: /sec Valorant, CS2, Minecraft' };
    }
    const picked = items[Math.floor(rng() * items.length)] ?? items[0];
    return {
      kind: 'message',
      content: `[SEÇİM]\nSeçenekler: ${items.join(' · ')}\nSeçilen: ${picked}`,
    };
  }

  if (cmd === 'yardim' || cmd === 'komutlar' || cmd === 'help') {
    return { kind: 'help' };
  }

  if (cmd === 'temizle' || cmd === 'clear') {
    return { kind: 'clear' };
  }

  return null;
}

export type MessageCalloutType =
  | 'yayin'
  | 'duyuru'
  | 'bilgi'
  | 'uyari'
  | 'kural'
  | 'etkinlik'
  | 'oylama'
  | 'zar'
  | 'secim';

export interface ParsedCalloutMessage {
  calloutType: MessageCalloutType | null;
  label: string | null;
  body: string;
}

const CALLOUT_TAG_MAP: Record<string, { type: MessageCalloutType; label: string }> = {
  '[YAYIN]': { type: 'yayin', label: 'Canlı Yayın Başladı' },
  '[DUYURU]': { type: 'duyuru', label: 'Topluluk Duyurusu' },
  '[BİLGİ]': { type: 'bilgi', label: 'Bilgilendirme' },
  '[BILGI]': { type: 'bilgi', label: 'Bilgilendirme' },
  '[UYARI]': { type: 'uyari', label: 'Önemli Uyarı' },
  '[KURAL]': { type: 'kural', label: 'Topluluk Kuralı' },
  '[ETKİNLİK]': { type: 'etkinlik', label: 'Etkinlik Duyurusu' },
  '[ETKINLIK]': { type: 'etkinlik', label: 'Etkinlik Duyurusu' },
  '[OYLAMA]': { type: 'oylama', label: 'Hızlı Oylama' },
  '[ZAR]': { type: 'zar', label: 'Zar Sonucu' },
  '[SEÇİM]': { type: 'secim', label: 'Rastgele Seçim' },
  '[SECIM]': { type: 'secim', label: 'Rastgele Seçim' },
};

export function extractCalloutBlock(content: string): ParsedCalloutMessage {
  const trimmed = content.trim();
  for (const [tag, meta] of Object.entries(CALLOUT_TAG_MAP)) {
    if (trimmed.startsWith(tag)) {
      const remainder = trimmed.slice(tag.length).replace(/^\s+/, '');
      return {
        calloutType: meta.type,
        label: meta.label,
        body: remainder,
      };
    }
  }
  return { calloutType: null, label: null, body: content };
}

export type MessageToken =
  | { type: 'text'; value: string }
  | { type: 'mention'; kind: 'everyone' | 'here' | 'user'; value: string; handle: string };

export function parseMessageSegments(text: string): MessageToken[] {
  if (!text) return [];
  const regex = /(^|[\s(])(@(?:everyone|here|[a-zA-Z0-9._çğıöşüÇĞİÖŞÜ-]{2,32}))/g;
  const tokens: MessageToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const prefix = match[1];
    const fullMention = match[2];
    const mentionStart = match.index + prefix.length;

    if (mentionStart > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, mentionStart) });
    }

    const handle = fullMention.slice(1).toLowerCase();
    const kind = handle === 'everyone' ? 'everyone' : handle === 'here' ? 'here' : 'user';
    tokens.push({ type: 'mention', kind, value: fullMention, handle });
    lastIndex = mentionStart + fullMention.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

export function doesMessageMentionUser(
  content: string,
  username: string | null | undefined,
): boolean {
  if (!content) return false;
  const tokens = parseMessageSegments(content);
  const myHandle = (username || '').trim().toLowerCase();
  return tokens.some(
    (t) =>
      t.type === 'mention' &&
      (t.kind === 'everyone' || t.kind === 'here' || (myHandle && t.handle === myHandle)),
  );
}

export type StreamQualityPreset = '480p30' | '720p30' | '1080p60';

export function getStreamQualityConfig(preset: StreamQualityPreset): {
  width: number;
  height: number;
  frameRate: number;
  label: string;
} {
  if (preset === '1080p60') {
    return { width: 1920, height: 1080, frameRate: 60, label: '1080p · 60 FPS' };
  }
  if (preset === '480p30') {
    return { width: 854, height: 480, frameRate: 30, label: '480p · 30 FPS' };
  }
  return { width: 1280, height: 720, frameRate: 30, label: '720p · 30 FPS' };
}

export function sanitizeStreamTitle(raw: unknown, fallback = 'Ekran Paylaşımı'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function formatStreamDuration(startedAt: number | null | undefined, now = Date.now()): string {
  if (!startedAt || !Number.isFinite(startedAt) || startedAt <= 0) return '00:00';
  const totalSec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export const DEFAULT_PROTECTED_SERVER_ID = 'srv_kora_topluluk';

export function canDeleteServer(
  server: { id: string; ownerId: string } | null | undefined,
  currentUserId: string | null | undefined,
): boolean {
  if (!server || !currentUserId) return false;
  if (server.id === DEFAULT_PROTECTED_SERVER_ID) return false;
  return server.ownerId === currentUserId;
}

export function matchesServerDeleteConfirmation(input: string, serverName: string): boolean {
  const expected = serverName.trim();
  if (!expected) return false;
  return input.trim() === expected;
}

export function pickNextActiveServerId<T extends { id: string }>(
  servers: T[],
  deletedServerId: string,
): string | null {
  const remaining = servers.filter((srv) => srv.id !== deletedServerId);
  return remaining[0]?.id ?? null;
}

export const REMEMBER_SESSION_STORAGE_KEY = 'kora_remember_session';
export const REMEMBERED_ACCOUNTS_STORAGE_KEY = 'kora_remembered_accounts';
export const MAX_REMEMBERED_ACCOUNTS = 3;

export function shouldRememberSession(rawValue: string | null | undefined): boolean {
  return rawValue !== 'false';
}

export function sanitizeRememberedAccount(raw: unknown): RememberedAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const uid = typeof obj.uid === 'string' ? obj.uid.trim().slice(0, 128) : '';
  const email = typeof obj.email === 'string' ? obj.email.trim().slice(0, 254) : '';
  if (!uid || !email || !isValidEmailAddress(email)) return null;

  const username = deriveUsernameFromEmail(
    email,
    typeof obj.username === 'string' ? obj.username : undefined,
  );
  const rawDisplayName = typeof obj.displayName === 'string' ? obj.displayName.trim() : '';
  const displayName = (rawDisplayName.length >= 2 ? rawDisplayName : username).slice(0, 40);
  const avatarUrl =
    typeof obj.avatarUrl === 'string' && obj.avatarUrl.trim().length > 0
      ? obj.avatarUrl.trim().slice(0, 2048)
      : null;
  const provider = obj.provider === 'google.com' ? 'google.com' : 'password';
  const lastUsedAt =
    typeof obj.lastUsedAt === 'number' && Number.isFinite(obj.lastUsedAt) && obj.lastUsedAt > 0
      ? obj.lastUsedAt
      : 0;

  return {
    uid,
    email,
    username,
    displayName,
    avatarUrl,
    provider,
    lastUsedAt,
  };
}

export function parseRememberedAccounts(rawJson: string | null | undefined): RememberedAccount[] {
  if (!rawJson || typeof rawJson !== 'string') return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const byUid = new Map<string, RememberedAccount>();
    for (const item of parsed) {
      const clean = sanitizeRememberedAccount(item);
      if (!clean) continue;
      const existing = byUid.get(clean.uid);
      if (!existing || clean.lastUsedAt >= existing.lastUsedAt) {
        byUid.set(clean.uid, clean);
      }
    }
    return Array.from(byUid.values())
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
      .slice(0, MAX_REMEMBERED_ACCOUNTS);
  } catch {
    return [];
  }
}

export function upsertRememberedAccount(
  existing: RememberedAccount[],
  incoming: RememberedAccount,
  maxAccounts = MAX_REMEMBERED_ACCOUNTS,
): RememberedAccount[] {
  const cleanIncoming = sanitizeRememberedAccount(incoming);
  if (!cleanIncoming) return existing;
  const filtered = existing.filter((acc) => acc.uid !== cleanIncoming.uid);
  return [cleanIncoming, ...filtered]
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    .slice(0, Math.max(1, maxAccounts));
}

export function removeRememberedAccount(
  existing: RememberedAccount[],
  uid: string,
): RememberedAccount[] {
  return existing.filter((acc) => acc.uid !== uid);
}

export type ScreenShareErrorReason =
  | 'policy'
  | 'system_permission'
  | 'gesture'
  | 'cancelled'
  | 'not_found'
  | 'unsupported'
  | 'unknown';

export interface ScreenShareErrorClassification {
  reason: ScreenShareErrorReason;
  message: string;
  showNewTabHint: boolean;
}

export function classifyScreenShareError(
  err: unknown,
  options: {
    source: 'screen' | 'camera';
    inIframe: boolean;
    policyDisallowed?: boolean;
  },
): ScreenShareErrorClassification {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message)
        : '';

  if (
    options.policyDisallowed ||
    /permissions?\s*policy|feature\s*policy|disallowed\s+by\s+(permissions|feature)\s*policy/i.test(
      rawMessage,
    )
  ) {
    return {
      reason: 'policy',
      message: options.inIframe
        ? 'Tarayıcı gömülü önizleme çerçevesi (iframe) ekran paylaşımı iznini kısıtlıyor. "Uygulamayı Yeni Sekmede Aç" butonuna tıklayarak ekran paylaşımını başlatabilirsiniz.'
        : 'Tarayıcı güvenlik politikası ekran paylaşımını engelliyor.',
      showNewTabHint: options.inIframe,
    };
  }

  if (/permission denied by system|system permission/i.test(rawMessage)) {
    return {
      reason: 'system_permission',
      message:
        options.source === 'screen'
          ? 'İşletim sisteminizde tarayıcı ekran kaydı izni kapalı. Sistem Ayarları → Gizlilik ve Güvenlik → Ekran Kaydı bölümünden izin verin.'
          : 'İşletim sisteminizde kamera izni kapalı. Sistem gizlilik ayarlarından izin verin.',
      showNewTabHint: false,
    };
  }

  if (/transient activation|user gesture/i.test(rawMessage)) {
    return {
      reason: 'gesture',
      message:
        'Tarayıcı ekran seçimi için doğrudan buton tıklaması istedi. Lütfen tekrar "Ekranı Paylaş" butonuna tıklayın.',
      showNewTabHint: false,
    };
  }

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'AbortError'
  ) {
    if (options.source === 'camera') {
      return {
        reason: 'cancelled',
        message: 'Kamera izni verilmedi. Tarayıcı adres çubuğundan kamera iznini kontrol edin.',
        showNewTabHint: options.inIframe,
      };
    }
    return {
      reason: 'cancelled',
      message: options.inIframe
        ? 'Ekran paylaşımı izni verilmedi, pencere seçimi iptal edildi veya gömülü çerçeve (iframe) paylaşımı engelledi. Sorun sürerse uygulamayı yeni sekmede açıp deneyin.'
        : 'Ekran paylaşımı izni verilmedi veya pencere seçimi iptal edildi.',
      showNewTabHint: options.inIframe,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      reason: 'not_found',
      message:
        options.source === 'screen'
          ? 'Paylaşılacak ekran veya pencere bulunamadı.'
          : 'Bağlı bir kamera cihazı bulunamadı.',
      showNewTabHint: false,
    };
  }

  if (name === 'NotSupportedError') {
    return {
      reason: 'unsupported',
      message:
        options.source === 'screen'
          ? 'Bu tarayıcı ortamı ekran paylaşımını desteklemiyor.'
          : 'Kamera erişimi bu tarayıcı ortamında desteklenmiyor.',
      showNewTabHint: options.inIframe,
    };
  }

  return {
    reason: 'unknown',
    message: rawMessage || 'Canlı yayın başlatılamadı.',
    showNewTabHint: options.inIframe && options.source === 'screen',
  };
}


