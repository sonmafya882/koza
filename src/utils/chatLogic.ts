import type {
  AppPreferences,
  AttachmentKind,
  Channel,
  ChannelType,
  ChatMessage,
  PollOption,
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
export const MAX_CHUNKED_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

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
