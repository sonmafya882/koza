import type {
  AppLanguage,
  AppPreferences,
  AttachmentKind,
  Channel,
  ChannelType,
  ChatMessage,
  FeaturedChannelSummary,
  FeaturedRoleSummary,
  FeaturedServerEntry,
  KoraColorPalette,
  PollOption,
  PresenceStatus,
  ReactionGroup,
  RememberedAccount,
  RolePermissions,
  ServerRole,
  ServerSummary,
  ServerVisibility,
  ShowcasePackageEntitlement,
  UserProfile,
  VoiceParticipant,
  VoiceSettings,
} from '../types/chat';
import { normalizeAppLanguage } from '../i18n/translations';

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

export function formatShortTime(
  timestamp: number,
  timeFormat: '24h' | '12h' = '24h',
  locale = 'tr-TR',
): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  });
}

export function formatMessageTimestamp(
  timestamp: number,
  now = Date.now(),
  timeFormat: '24h' | '12h' = '24h',
  locale = 'tr-TR',
): string {
  const date = new Date(timestamp);
  const current = new Date(now);
  const startOfToday = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const timeStr = formatShortTime(timestamp, timeFormat, locale);
  const todayLabel =
    locale.startsWith('en')
      ? 'Today'
      : locale.startsWith('de')
        ? 'Heute'
        : locale.startsWith('es')
          ? 'Hoy'
          : locale.startsWith('fr')
            ? "Aujourd'hui"
            : locale.startsWith('ja')
              ? '今日'
              : 'Bugün';
  const yesterdayLabel =
    locale.startsWith('en')
      ? 'Yesterday'
      : locale.startsWith('de')
        ? 'Gestern'
        : locale.startsWith('es')
          ? 'Ayer'
          : locale.startsWith('fr')
            ? 'Hier'
            : locale.startsWith('ja')
              ? '昨日'
              : 'Dün';

  if (timestamp >= startOfToday) {
    return `${todayLabel} ${timeStr}`;
  }
  if (timestamp >= startOfYesterday) {
    return `${yesterdayLabel} ${timeStr}`;
  }
  return `${date.toLocaleDateString(locale, {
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
  inputVolume: 125,
  outputVolume: 100,
  echoCancellation: true,
  noiseSuppression: true,
  noiseSuppressionLevel: 'strong',
  autoGainControl: false,
  vadSensitivity: 0.026,
  inputMode: 'vad',
  pttKey: 'Space',
  selfMonitor: false,
  selfMonitorVolume: 72,
  voiceClarity: true,
  voiceTonePreset: 'radio',
};

export interface KoraColorPaletteDef {
  id: KoraColorPalette;
  names: Record<AppLanguage, string>;
  accent: string;
  accentHover: string;
  accentContrast: string;
  secondary: string;
  canvas: string;
  rail: string;
  surface: string;
  elevated: string;
  header: string;
}

export const KORA_COLOR_PALETTES: KoraColorPaletteDef[] = [
  {
    id: 'cobalt',
    names: {
      tr: 'Elektrik Kobalt',
      en: 'Electric Cobalt',
      de: 'Elektro-Kobalt',
      es: 'Cobalto Eléctrico',
      fr: 'Cobalt Électrique',
      ja: 'エレクトリック・コバルト',
    },
    accent: '#22D3EE',
    accentHover: '#4CE3FA',
    accentContrast: '#04141C',
    secondary: '#34D399',
    canvas: '#070B14',
    rail: '#0A0F1D',
    surface: '#0E1627',
    elevated: '#152036',
    header: '#0B111F',
  },
  {
    id: 'coral',
    names: {
      tr: 'Solar Mercan',
      en: 'Solar Coral',
      de: 'Solar-Koralle',
      es: 'Coral Solar',
      fr: 'Corail Solaire',
      ja: 'ソーラー・コーラル',
    },
    accent: '#FF6B4A',
    accentHover: '#FF866B',
    accentContrast: '#1A0703',
    secondary: '#FBBF24',
    canvas: '#0D080C',
    rail: '#120B10',
    surface: '#191016',
    elevated: '#241720',
    header: '#130C11',
  },
  {
    id: 'jade',
    names: {
      tr: 'Neon Zümrüt',
      en: 'Jade Volt',
      de: 'Jade-Volt',
      es: 'Jade Volt',
      fr: 'Jade Volt',
      ja: 'ジェイド・ボルト',
    },
    accent: '#10B981',
    accentHover: '#34D399',
    accentContrast: '#031911',
    secondary: '#A3E635',
    canvas: '#060E0B',
    rail: '#08130F',
    surface: '#0D1C16',
    elevated: '#142920',
    header: '#091511',
  },
  {
    id: 'ruby',
    names: {
      tr: 'Yakut Altın',
      en: 'Ruby Gold',
      de: 'Rubin-Gold',
      es: 'Rubí Dorado',
      fr: 'Rubis Or',
      ja: 'ルビー・ゴールド',
    },
    accent: '#F43F5E',
    accentHover: '#FB7185',
    accentContrast: '#FFFFFF',
    secondary: '#FBBF24',
    canvas: '#0E080B',
    rail: '#130B0F',
    surface: '#1B1016',
    elevated: '#271720',
    header: '#140B10',
  },
  {
    id: 'amber',
    names: {
      tr: 'Sıcak Kehribar',
      en: 'Warm Amber',
      de: 'Warmer Bernstein',
      es: 'Ámbar Cálido',
      fr: 'Ambre Chaud',
      ja: 'ウォーム・アンバー',
    },
    accent: '#F0AA43',
    accentHover: '#F7BD63',
    accentContrast: '#090B10',
    secondary: '#2EC486',
    canvas: '#090B10',
    rail: '#0B0E15',
    surface: '#10141D',
    elevated: '#161B26',
    header: '#0C0F16',
  },
];

export function normalizeColorPalette(raw: unknown): KoraColorPalette {
  if (raw === 'cobalt' || raw === 'coral' || raw === 'jade' || raw === 'ruby' || raw === 'amber') {
    return raw;
  }
  return 'cobalt';
}

export function getKoraPaletteDef(palette: KoraColorPalette): KoraColorPaletteDef {
  return KORA_COLOR_PALETTES.find((p) => p.id === palette) ?? KORA_COLOR_PALETTES[0];
}

export const DEFAULT_APP_PREFS: AppPreferences = {
  language: 'tr',
  colorPalette: 'cobalt',
  reduceMotion: false,
  highContrast: false,
  showFloatingQuickActions: true,
  soundEffects: true,
  compactMode: false,
  enterToSend: true,
  fontSize: 'md',
  timeFormat: '24h',
  showAvatars: true,
  largeMediaPreview: true,
  sendTypingIndicator: true,
  themeSurface: 'obsidian',
  sidebarLayout: 'discord',
  dmNotifications: true,
  mentionSound: true,
  voiceJoinSound: true,
  autoOpenVoiceStage: true,
  desktopNotifications: false,
  messagePreviewNotification: true,
  showOnlineStatus: true,
  showStatusInServers: true,
  allowDmFromNonFriends: true,
};

export function clampVoiceVolume(value: number, max = 200): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function sanitizeVoiceSettings(raw: unknown): VoiceSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const vad = typeof obj.vadSensitivity === 'number' && Number.isFinite(obj.vadSensitivity)
    ? Math.max(0.005, Math.min(0.08, obj.vadSensitivity))
    : DEFAULT_VOICE_SETTINGS.vadSensitivity;
  return {
    inputDeviceId:
      typeof obj.inputDeviceId === 'string' && obj.inputDeviceId.trim()
        ? obj.inputDeviceId.trim()
        : DEFAULT_VOICE_SETTINGS.inputDeviceId,
    outputDeviceId:
      typeof obj.outputDeviceId === 'string' && obj.outputDeviceId.trim()
        ? obj.outputDeviceId.trim()
        : DEFAULT_VOICE_SETTINGS.outputDeviceId,
    inputVolume:
      typeof obj.inputVolume === 'number'
        ? clampVoiceVolume(obj.inputVolume, 200)
        : DEFAULT_VOICE_SETTINGS.inputVolume,
    outputVolume:
      typeof obj.outputVolume === 'number'
        ? clampVoiceVolume(obj.outputVolume, 100)
        : DEFAULT_VOICE_SETTINGS.outputVolume,
    echoCancellation:
      typeof obj.echoCancellation === 'boolean'
        ? obj.echoCancellation
        : DEFAULT_VOICE_SETTINGS.echoCancellation,
    noiseSuppression:
      typeof obj.noiseSuppression === 'boolean'
        ? obj.noiseSuppression
        : DEFAULT_VOICE_SETTINGS.noiseSuppression,
    noiseSuppressionLevel:
      obj.noiseSuppressionLevel === 'off' ||
      obj.noiseSuppressionLevel === 'balanced' ||
      obj.noiseSuppressionLevel === 'strong'
        ? obj.noiseSuppressionLevel
        : DEFAULT_VOICE_SETTINGS.noiseSuppressionLevel,
    autoGainControl:
      typeof obj.autoGainControl === 'boolean'
        ? obj.autoGainControl
        : DEFAULT_VOICE_SETTINGS.autoGainControl,
    vadSensitivity: vad,
    inputMode: obj.inputMode === 'ptt' ? 'ptt' : 'vad',
    pttKey:
      typeof obj.pttKey === 'string' && obj.pttKey.trim()
        ? obj.pttKey.trim()
        : DEFAULT_VOICE_SETTINGS.pttKey,
    selfMonitor:
      typeof obj.selfMonitor === 'boolean'
        ? obj.selfMonitor
        : DEFAULT_VOICE_SETTINGS.selfMonitor,
    selfMonitorVolume:
      typeof obj.selfMonitorVolume === 'number'
        ? clampVoiceVolume(obj.selfMonitorVolume, 100)
        : DEFAULT_VOICE_SETTINGS.selfMonitorVolume,
    voiceClarity:
      typeof obj.voiceClarity === 'boolean'
        ? obj.voiceClarity
        : DEFAULT_VOICE_SETTINGS.voiceClarity,
    voiceTonePreset:
      obj.voiceTonePreset === 'natural' ||
      obj.voiceTonePreset === 'radio' ||
      obj.voiceTonePreset === 'crystal' ||
      obj.voiceTonePreset === 'deep'
        ? obj.voiceTonePreset
        : DEFAULT_VOICE_SETTINGS.voiceTonePreset,
  };
}

export function sanitizeAppPreferences(raw: unknown): AppPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APP_PREFS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    language: normalizeAppLanguage(obj.language),
    colorPalette: normalizeColorPalette(obj.colorPalette),
    reduceMotion:
      typeof obj.reduceMotion === 'boolean' ? obj.reduceMotion : DEFAULT_APP_PREFS.reduceMotion,
    highContrast:
      typeof obj.highContrast === 'boolean' ? obj.highContrast : DEFAULT_APP_PREFS.highContrast,
    showFloatingQuickActions:
      typeof obj.showFloatingQuickActions === 'boolean'
        ? obj.showFloatingQuickActions
        : DEFAULT_APP_PREFS.showFloatingQuickActions,
    soundEffects: typeof obj.soundEffects === 'boolean' ? obj.soundEffects : DEFAULT_APP_PREFS.soundEffects,
    compactMode: typeof obj.compactMode === 'boolean' ? obj.compactMode : DEFAULT_APP_PREFS.compactMode,
    enterToSend: typeof obj.enterToSend === 'boolean' ? obj.enterToSend : DEFAULT_APP_PREFS.enterToSend,
    fontSize: obj.fontSize === 'sm' || obj.fontSize === 'lg' ? obj.fontSize : 'md',
    timeFormat: obj.timeFormat === '12h' ? '12h' : '24h',
    showAvatars: typeof obj.showAvatars === 'boolean' ? obj.showAvatars : DEFAULT_APP_PREFS.showAvatars,
    largeMediaPreview:
      typeof obj.largeMediaPreview === 'boolean'
        ? obj.largeMediaPreview
        : DEFAULT_APP_PREFS.largeMediaPreview,
    sendTypingIndicator:
      typeof obj.sendTypingIndicator === 'boolean'
        ? obj.sendTypingIndicator
        : DEFAULT_APP_PREFS.sendTypingIndicator,
    themeSurface:
      obj.themeSurface === 'midnight' || obj.themeSurface === 'charcoal'
        ? obj.themeSurface
        : 'obsidian',
    sidebarLayout: obj.sidebarLayout === 'drawer' ? 'drawer' : 'discord',
    dmNotifications:
      typeof obj.dmNotifications === 'boolean'
        ? obj.dmNotifications
        : DEFAULT_APP_PREFS.dmNotifications,
    mentionSound:
      typeof obj.mentionSound === 'boolean' ? obj.mentionSound : DEFAULT_APP_PREFS.mentionSound,
    voiceJoinSound:
      typeof obj.voiceJoinSound === 'boolean'
        ? obj.voiceJoinSound
        : DEFAULT_APP_PREFS.voiceJoinSound,
    autoOpenVoiceStage:
      typeof obj.autoOpenVoiceStage === 'boolean'
        ? obj.autoOpenVoiceStage
        : DEFAULT_APP_PREFS.autoOpenVoiceStage,
    desktopNotifications:
      typeof obj.desktopNotifications === 'boolean'
        ? obj.desktopNotifications
        : DEFAULT_APP_PREFS.desktopNotifications,
    messagePreviewNotification:
      typeof obj.messagePreviewNotification === 'boolean'
        ? obj.messagePreviewNotification
        : DEFAULT_APP_PREFS.messagePreviewNotification,
    showOnlineStatus:
      typeof obj.showOnlineStatus === 'boolean'
        ? obj.showOnlineStatus
        : DEFAULT_APP_PREFS.showOnlineStatus,
    showStatusInServers:
      typeof obj.showStatusInServers === 'boolean'
        ? obj.showStatusInServers
        : DEFAULT_APP_PREFS.showStatusInServers,
    allowDmFromNonFriends:
      typeof obj.allowDmFromNonFriends === 'boolean'
        ? obj.allowDmFromNonFriends
        : DEFAULT_APP_PREFS.allowDmFromNonFriends,
  };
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

export function mergeServerCoMembers<
  T extends { id: string; displayName: string; lastSeenAt?: number; online?: boolean },
>(
  selfUserId: string,
  membersByServer: Record<string, T[]>,
): T[] {
  const byId = new Map<string, T>();
  for (const memberList of Object.values(membersByServer)) {
    for (const member of memberList) {
      if (!member.id || member.id === selfUserId) continue;
      const prev = byId.get(member.id);
      if (!prev) {
        byId.set(member.id, member);
        continue;
      }
      const prevSeen = typeof prev.lastSeenAt === 'number' ? prev.lastSeenAt : 0;
      const nextSeen = typeof member.lastSeenAt === 'number' ? member.lastSeenAt : 0;
      if (nextSeen > prevSeen || (nextSeen === prevSeen && Boolean(member.online) && !prev.online)) {
        byId.set(member.id, member);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.displayName.localeCompare(b.displayName, 'tr'));
}

export interface StarterChannelDraft {
  name: string;
  topic: string;
  type: ChannelType;
  voiceLimit?: number | null;
}

export interface ServerTemplatePreset {
  id: 'community' | 'tournament' | 'gaming' | 'studio' | 'friends';
  title: string;
  subtitle: string;
  defaultColor: string;
  defaultMemberLimit: number | null;
  channels: StarterChannelDraft[];
}

export const SERVER_TEMPLATES: ServerTemplatePreset[] = [
  {
    id: 'community',
    title: 'Topluluk Merkezi',
    subtitle: 'Duyuru, anket, sohbet ve esnek ses odalarıyla tam Kora düzeni.',
    defaultColor: '#E8A33D',
    defaultMemberLimit: 250,
    channels: [
      { name: 'duyurular', topic: 'Resmi topluluk duyuruları ve güncellemeler.', type: 'announcement' },
      { name: 'genel', topic: 'Sunucu genel sohbet kanalı.', type: 'text' },
      { name: 'oylamalar', topic: 'Topluluk kararları ve hızlı anketler.', type: 'poll' },
      { name: 'medya', topic: 'Fotoğraf, video ve ekran görüntüleri.', type: 'media' },
      { name: 'sesli-sohbet', topic: 'Canlı sesli sohbet odası.', type: 'voice', voiceLimit: null },
    ],
  },
  {
    id: 'tournament',
    title: 'Turnuva & Espor',
    subtitle: 'Fikstür, kayıt forumu, 5v5 takım odaları ve 250+ izleme sahnesi.',
    defaultColor: '#F59E0B',
    defaultMemberLimit: 500,
    channels: [
      { name: 'turnuva-duyuru', topic: 'Maç takvimi, kurallar ve resmi turnuva bildirimleri.', type: 'announcement' },
      { name: 'fikstur-skorlar', topic: 'Eşleşmeler, skor ekran görüntüleri ve maç sonuçları.', type: 'text' },
      { name: 'takim-kayit', topic: 'Takım başvuruları, yedek oyuncu ve hakem itirazları.', type: 'forum' },
      { name: 'harita-oylama', topic: 'Turnuva harita ve format oylamaları.', type: 'poll' },
      { name: 'turnuva-lobi', topic: 'Turnuva öncesi genel bekleme ve hakem alanı.', type: 'voice', voiceLimit: 100 },
      { name: 'takim-a-ses', topic: 'A Takımı maç ses odası (5 kişi).', type: 'voice', voiceLimit: 5 },
      { name: 'takim-b-ses', topic: 'B Takımı maç ses odası (5 kişi).', type: 'voice', voiceLimit: 5 },
      { name: 'final-izleme', topic: 'Büyük final yayını ve kalabalık izleme odası (250 kişi).', type: 'voice', voiceLimit: 250 },
    ],
  },
  {
    id: 'gaming',
    title: 'Oyun & Yayın',
    subtitle: 'Ekip bulma, klip paylaşımı ve düşük gecikmeli ses lobisi.',
    defaultColor: '#2EC486',
    defaultMemberLimit: 100,
    channels: [
      { name: 'genel-lobi', topic: 'Oyun sohbeti ve takım toplama alanı.', type: 'text' },
      { name: 'klipler', topic: 'En iyi anlar, videolar ve ekran görüntüleri.', type: 'media' },
      { name: 'turnuva-duyuru', topic: 'Etkinlik ve maç saatleri.', type: 'announcement' },
      { name: 'oyun-sesi', topic: 'Takım içi canlı sesli iletişim.', type: 'voice', voiceLimit: 10 },
    ],
  },
  {
    id: 'studio',
    title: 'Tasarım & Üretim',
    subtitle: 'Fikir forumu, medya vitrini ve ekip değerlendirme odaları.',
    defaultColor: '#38BDF8',
    defaultMemberLimit: 50,
    channels: [
      { name: 'genel', topic: 'Günlük koordinasyon ve hızlı notlar.', type: 'text' },
      { name: 'fikir-forumu', topic: 'Başlık açıp proje kararlarını tartışın.', type: 'forum' },
      { name: 'vitrin', topic: 'Tasarımlar, çıktılar ve medya dosyaları.', type: 'media' },
      { name: 'toplanti-sesi', topic: 'Hızlı sesli değerlendirme odası.', type: 'voice', voiceLimit: 25 },
    ],
  },
  {
    id: 'friends',
    title: 'Arkadaş Grubu',
    subtitle: 'Sade, samimi ve hızlı günlük sohbet alanı.',
    defaultColor: '#F43F5E',
    defaultMemberLimit: 25,
    channels: [
      { name: 'sohbet', topic: 'Günlük muhabbet ve paylaşımlar.', type: 'text' },
      { name: 'ani-galerisi', topic: 'Fotoğraflar, GIFler ve videolar.', type: 'media' },
      { name: 'muhabbet-sesi', topic: 'Takılmalık sesli oda.', type: 'voice', voiceLimit: 15 },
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

export const EMPTY_ROLE_PERMISSIONS: RolePermissions = {
  administrator: false,
  manageServer: false,
  manageRoles: false,
  manageChannels: false,
  kickVoice: false,
  muteVoice: false,
  banMembers: false,
  manageMessages: false,
  createInvites: false,
};

export const ALL_ROLE_PERMISSIONS: RolePermissions = {
  administrator: true,
  manageServer: true,
  manageRoles: true,
  manageChannels: true,
  kickVoice: true,
  muteVoice: true,
  banMembers: true,
  manageMessages: true,
  createInvites: true,
};

export interface RolePermissionDef {
  key: keyof RolePermissions;
  label: string;
  description: string;
  group: 'moderation' | 'management' | 'general';
}

export const ROLE_PERMISSION_DEFINITIONS: RolePermissionDef[] = [
  {
    key: 'administrator',
    label: 'Yönetici (Tüm Yetkiler)',
    description: 'Sunucudaki tüm ses, üye, kanal ve rol yetkilerini otomatik olarak açar.',
    group: 'general',
  },
  {
    key: 'kickVoice',
    label: 'Sesten At',
    description: 'Üyeleri aktif sesli sohbet odalarından çıkarabilir.',
    group: 'moderation',
  },
  {
    key: 'muteVoice',
    label: 'Seste Sustur (Mute)',
    description: 'Üyelerin ses odasındaki mikrofonunu sunucu genelinde kapatıp açabilir.',
    group: 'moderation',
  },
  {
    key: 'banMembers',
    label: 'Üyeyi Yasakla / At (Ban)',
    description: 'Üyeleri sunucudan atabilir, kalıcı yasaklayabilir ve yasağı kaldırabilir.',
    group: 'moderation',
  },
  {
    key: 'manageMessages',
    label: 'Mesajları Yönet',
    description: 'Kanallardaki diğer üyelerin mesajlarını silebilir.',
    group: 'moderation',
  },
  {
    key: 'manageRoles',
    label: 'Rolleri ve Yetkileri Yönet',
    description: 'Yeni roller oluşturabilir, yetkilerini düzenleyebilir ve üyelere rol atayabilir.',
    group: 'management',
  },
  {
    key: 'manageChannels',
    label: 'Kanalları Yönet',
    description: 'Metin, medya ve ses kanallarını oluşturabilir veya silebilir.',
    group: 'management',
  },
  {
    key: 'manageServer',
    label: 'Sunucu Ayarlarını Yönet',
    description: 'Sunucu adını, simgesini ve temasını değiştirebilir.',
    group: 'management',
  },
  {
    key: 'createInvites',
    label: 'Davet Oluştur',
    description: 'Sunucu davet kodunu görüntüleyebilir ve paylaşabilir.',
    group: 'general',
  },
];

export interface DefaultServerRolePreset {
  id: string;
  name: string;
  color: string;
  position: number;
  hoist: boolean;
  permissions: RolePermissions;
}

export const DEFAULT_SERVER_ROLE_PRESETS: DefaultServerRolePreset[] = [
  {
    id: 'rol_kurucu',
    name: 'Kurucu',
    color: '#E8A33D',
    position: 100,
    hoist: true,
    permissions: { ...ALL_ROLE_PERMISSIONS },
  },
  {
    id: 'rol_admin',
    name: 'Admin',
    color: '#F43F5E',
    position: 80,
    hoist: true,
    permissions: {
      administrator: true,
      manageServer: false,
      manageRoles: true,
      manageChannels: true,
      kickVoice: true,
      muteVoice: true,
      banMembers: true,
      manageMessages: true,
      createInvites: true,
    },
  },
  {
    id: 'rol_yonetici',
    name: 'Yönetici',
    color: '#2EC486',
    position: 60,
    hoist: true,
    permissions: {
      administrator: false,
      manageServer: false,
      manageRoles: false,
      manageChannels: true,
      kickVoice: true,
      muteVoice: true,
      banMembers: true,
      manageMessages: true,
      createInvites: true,
    },
  },
  {
    id: 'rol_uye',
    name: 'Üye',
    color: '#94A3B8',
    position: 10,
    hoist: false,
    permissions: {
      ...EMPTY_ROLE_PERMISSIONS,
      createInvites: true,
    },
  },
];

export function normalizeRolePermissions(raw: unknown): RolePermissions {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_ROLE_PERMISSIONS };
  }
  const obj = raw as Record<string, unknown>;
  const admin = Boolean(obj.administrator);
  if (admin) {
    return {
      administrator: true,
      manageServer: Boolean(obj.manageServer ?? true),
      manageRoles: true,
      manageChannels: true,
      kickVoice: true,
      muteVoice: true,
      banMembers: true,
      manageMessages: true,
      createInvites: true,
    };
  }
  return {
    administrator: false,
    manageServer: Boolean(obj.manageServer),
    manageRoles: Boolean(obj.manageRoles),
    manageChannels: Boolean(obj.manageChannels),
    kickVoice: Boolean(obj.kickVoice),
    muteVoice: Boolean(obj.muteVoice),
    banMembers: Boolean(obj.banMembers),
    manageMessages: Boolean(obj.manageMessages),
    createInvites: Boolean(obj.createInvites),
  };
}

export function resolveMemberPermissions(params: {
  memberId: string;
  memberRoleIds?: string[];
  serverOwnerId: string;
  serverId: string;
  roles?: ServerRole[];
  memberEmail?: string | null;
  memberEmailVerified?: boolean;
}): RolePermissions {
  if (
    params.memberId &&
    (params.memberId === params.serverOwnerId ||
      (params.serverId === DEFAULT_PROTECTED_SERVER_ID &&
        isAdminEmail(params.memberEmail, Boolean(params.memberEmailVerified))))
  ) {
    return { ...ALL_ROLE_PERMISSIONS };
  }

  const assigned = resolveMemberRoles(params.memberRoleIds, params.roles ?? []);
  if (assigned.length === 0) {
    return { ...EMPTY_ROLE_PERMISSIONS };
  }

  const merged: RolePermissions = { ...EMPTY_ROLE_PERMISSIONS };
  for (const role of assigned) {
    const perms = normalizeRolePermissions(role.permissions);
    if (perms.administrator) {
      merged.administrator = true;
      merged.manageServer = merged.manageServer || perms.manageServer;
      merged.manageRoles = true;
      merged.manageChannels = true;
      merged.kickVoice = true;
      merged.muteVoice = true;
      merged.banMembers = true;
      merged.manageMessages = true;
      merged.createInvites = true;
    } else {
      merged.manageServer = merged.manageServer || perms.manageServer;
      merged.manageRoles = merged.manageRoles || perms.manageRoles;
      merged.manageChannels = merged.manageChannels || perms.manageChannels;
      merged.kickVoice = merged.kickVoice || perms.kickVoice;
      merged.muteVoice = merged.muteVoice || perms.muteVoice;
      merged.banMembers = merged.banMembers || perms.banMembers;
      merged.manageMessages = merged.manageMessages || perms.manageMessages;
      merged.createInvites = merged.createInvites || perms.createInvites;
    }
  }
  return merged;
}

export function canModerateTargetMember(params: {
  actorId: string;
  targetId: string;
  serverOwnerId: string;
  actorPerms: RolePermissions;
  action: 'kickVoice' | 'muteVoice' | 'banMembers';
}): boolean {
  if (!params.actorId || !params.targetId) return false;
  if (params.actorId === params.targetId) return false;
  if (params.targetId === params.serverOwnerId) return false;
  return Boolean(params.actorPerms.administrator || params.actorPerms[params.action]);
}

const SEEDED_DEMO_UID_PREFIXES = ['demo_', 'seed_', 'bot_', 'sys_', 'mock_'];
const SEEDED_DEMO_LABELS = new Set([
  'deneme',
  'deneme_kullanici',
  'deneme_kullanicisi',
  'deneme kullanici',
  'deneme kullanıcısı',
  'deneme kullanicisi',
  'koreli',
  'koreli_uye',
  'kora_asistan',
  'kora asistan',
  'kora asistani',
  'kora asistanı',
  'kora_bot',
  'kora bot',
  'test_user',
  'test kullanici',
  'test kullanicisi',
  'test kullanıcısı',
  'ornek kullanici',
  'örnek kullanıcı',
]);

export function isSeededOrDemoMemberRecord(member: {
  id?: string | null;
  uid?: string | null;
  username?: string | null;
  displayName?: string | null;
}): boolean {
  const uid = (member.id ?? member.uid ?? '').trim().toLowerCase();
  if (uid && SEEDED_DEMO_UID_PREFIXES.some((prefix) => uid.startsWith(prefix))) {
    return true;
  }

  const username = (member.username ?? '').trim().toLowerCase();
  const displayName = (member.displayName ?? '').trim().toLowerCase();

  if (username && SEEDED_DEMO_LABELS.has(username)) return true;
  if (displayName && SEEDED_DEMO_LABELS.has(displayName)) return true;

  return false;
}

export const STUDIO_BANNER_COLORS = [
  { id: 'kobalt', label: 'Kobalt Gece', color: '#0B1D36' },
  { id: 'orman', label: 'Orman Yeşili', color: '#102921' },
  { id: 'mercan', label: 'Derin Mercan', color: '#33151B' },
  { id: 'gece', label: 'Gece Mavisi', color: '#1B2230' },
  { id: 'amber', label: 'Sıcak Amber', color: '#282018' },
  { id: 'antrasit', label: 'Antrasit', color: '#171A21' },
] as const;

export const STUDIO_ACCENT_COLORS = [
  { color: '#22D3EE', label: 'Elektrik Camgöbeği' },
  { color: '#FF6B4A', label: 'Solar Mercan' },
  { color: '#10B981', label: 'Neon Zümrüt' },
  { color: '#F43F5E', label: 'Yakut' },
  { color: '#F0AA43', label: 'Kehribar' },
  { color: '#38BDF8', label: 'Buz Mavi' },
] as const;

export function shouldHideServerMembers(
  mode: 'dm' | 'server',
  serverId: string | null | undefined,
): boolean {
  return mode === 'server' && serverId === DEFAULT_PROTECTED_SERVER_ID;
}

export function sanitizeChannelNameSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9çğıöşü-]/gi, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}

export function canUserWriteToChannel(
  channel: Pick<Channel, 'type' | 'readOnly'> | null | undefined,
  permissions?: Partial<RolePermissions> | null,
  isOwnerOrAdmin = false,
): { allowed: boolean; reason: string | null } {
  if (!channel) return { allowed: false, reason: null };
  if (channel.type === 'voice') {
    return { allowed: false, reason: 'Ses kanallarında yazılı mesaj gönderilemez.' };
  }
  if (!channel.readOnly) {
    return { allowed: true, reason: null };
  }
  if (
    isOwnerOrAdmin ||
    permissions?.administrator ||
    permissions?.manageChannels ||
    permissions?.manageMessages
  ) {
    return { allowed: true, reason: null };
  }
  return {
    allowed: false,
    reason: 'Bu kanal salt okunur olarak kilitli. Yalnızca yetkililer mesaj gönderebilir.',
  };
}

export const PRESENCE_HEARTBEAT_INTERVAL_MS = 45_000;
export const PRESENCE_IDLE_TIMEOUT_MS = 90_000;
export const PRESENCE_BLUR_OFFLINE_DELAY_MS = 4_000;
export const PRESENCE_STALE_AFTER_MS = 120_000;

export function isUserEffectivelyOnline(
  user:
    | {
        online?: boolean;
        presenceStatus?: PresenceStatus;
        lastSeenAt?: number;
      }
    | null
    | undefined,
  nowMs: number,
  staleAfterMs = PRESENCE_STALE_AFTER_MS,
): boolean {
  if (!user) return false;
  if (!user.online || user.presenceStatus === 'invisible') return false;
  const lastSeenAt = user.lastSeenAt;
  if (typeof lastSeenAt !== 'number' || !Number.isFinite(lastSeenAt) || lastSeenAt <= 0) {
    return false;
  }
  return nowMs - lastSeenAt <= staleAfterMs;
}

export function toggleReactionInList(
  existing: ReactionGroup[] | undefined | null,
  emoji: string,
  userId: string,
  maxGroups = 25,
): ReactionGroup[] {
  const cleanEmoji = emoji.trim();
  const cleanUserId = userId.trim();
  const source = Array.isArray(existing) ? existing : [];
  const next: ReactionGroup[] = source.map((r) => ({
    emoji: r.emoji,
    count: Array.isArray(r.userIds) ? r.userIds.length : Number(r.count) || 0,
    userIds: Array.isArray(r.userIds) ? [...r.userIds] : [],
  }));
  if (!cleanEmoji || !cleanUserId) {
    return next.slice(0, maxGroups);
  }
  const idx = next.findIndex((r) => r.emoji === cleanEmoji);
  if (idx === -1) {
    if (next.length < maxGroups) {
      next.push({ emoji: cleanEmoji, count: 1, userIds: [cleanUserId] });
    }
  } else {
    const group = next[idx];
    const hasUser = group.userIds.includes(cleanUserId);
    if (hasUser) {
      group.userIds = group.userIds.filter((id) => id !== cleanUserId);
      group.count = group.userIds.length;
      if (group.count === 0) {
        next.splice(idx, 1);
      }
    } else {
      group.userIds.push(cleanUserId);
      group.count = group.userIds.length;
    }
  }
  return next.slice(0, maxGroups);
}

export function computeSelfMonitorGain(volumePercent: number, active: boolean): number {
  if (!active) return 0;
  const clamped = clampVoiceVolume(volumePercent, 100);
  if (clamped <= 0) return 0;
  return Number((0.45 + (clamped / 100) * 2.15).toFixed(3));
}

export const VOICE_LIMIT_MIN = 1;
export const VOICE_LIMIT_MAX = 500;
export const VOICE_LIMIT_PRESETS = [2, 5, 10, 16, 25, 50, 100, 250] as const;

export function sanitizeVoiceLimit(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.max(VOICE_LIMIT_MIN, Math.min(VOICE_LIMIT_MAX, Math.round(parsed)));
}

export function isVoiceChannelFull(
  currentCount: number,
  voiceLimit: number | null | undefined,
  alreadyConnected = false,
): boolean {
  if (alreadyConnected) return false;
  const limit = sanitizeVoiceLimit(voiceLimit);
  if (limit === null) return false;
  return currentCount >= limit;
}

export function formatVoiceCapacityBadge(
  currentCount: number,
  voiceLimit: number | null | undefined,
): string | null {
  const limit = sanitizeVoiceLimit(voiceLimit);
  const safeCount = Math.max(0, Math.round(currentCount));
  if (limit === null) {
    return safeCount > 0 ? String(safeCount) : null;
  }
  return `${safeCount}/${limit}`;
}

export const PUBLIC_DIRECTORY_MIN_MEMBERS = 250;
export const SERVER_MEMBER_LIMIT_MIN = 2;
export const SERVER_MEMBER_LIMIT_MAX = 5000;
export const SERVER_MEMBER_LIMIT_PRESETS = [25, 50, 100, 250, 500, 1000] as const;

export function normalizeServerVisibility(raw: unknown): ServerVisibility {
  return raw === 'public' ? 'public' : 'private';
}

export function sanitizeServerMemberLimit(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.max(SERVER_MEMBER_LIMIT_MIN, Math.min(SERVER_MEMBER_LIMIT_MAX, Math.round(parsed)));
}

export function isPublicCommunityThresholdMet(
  memberLimit: number | null | undefined,
  memberCount = 0,
): boolean {
  if (memberCount >= PUBLIC_DIRECTORY_MIN_MEMBERS) return true;
  if (memberLimit === null || memberLimit === undefined) return true;
  return memberLimit >= PUBLIC_DIRECTORY_MIN_MEMBERS;
}

export const PROFILE_CACHE_STORAGE_PREFIX = 'kora_profile_cache_v1_';

export function buildProfileCacheKey(uid: string): string {
  return `${PROFILE_CACHE_STORAGE_PREFIX}${uid.trim()}`;
}

export function parseCachedUserProfile(
  rawJson: string | null | undefined,
  expectedUid: string,
): UserProfile | null {
  if (!rawJson || typeof rawJson !== 'string' || !expectedUid) return null;
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return null;
    if (obj.id !== expectedUid) return null;
    const username = typeof obj.username === 'string' ? obj.username.trim() : '';
    const displayName = typeof obj.displayName === 'string' ? obj.displayName.trim() : '';
    if (username.length < 3 || displayName.length < 2) return null;
    return {
      id: expectedUid,
      username,
      displayName,
      avatarUrl: typeof obj.avatarUrl === 'string' ? obj.avatarUrl : null,
      bio: typeof obj.bio === 'string' ? obj.bio : '',
      bannerColor: sanitizeHexColor(obj.bannerColor, '#171A21'),
      bannerUrl: typeof obj.bannerUrl === 'string' ? obj.bannerUrl : null,
      customStatus: typeof obj.customStatus === 'string' ? obj.customStatus : '',
      statusEmoji: typeof obj.statusEmoji === 'string' ? obj.statusEmoji : '',
      profileTitle: typeof obj.profileTitle === 'string' ? obj.profileTitle : '',
      presenceStatus:
        obj.presenceStatus === 'busy' ||
        obj.presenceStatus === 'dnd' ||
        obj.presenceStatus === 'invisible'
          ? obj.presenceStatus
          : 'online',
      accentColor: sanitizeHexColor(obj.accentColor, '#E8A33D'),
      email: typeof obj.email === 'string' ? obj.email : null,
      emailVerified: Boolean(obj.emailVerified),
      online: Boolean(obj.online),
      lastSeenAt: typeof obj.lastSeenAt === 'number' ? obj.lastSeenAt : Date.now(),
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function buildFallbackUserProfile(params: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
  emailVerified?: boolean;
}): UserProfile {
  const email = typeof params.email === 'string' ? params.email.trim() : '';
  const username = deriveUsernameFromEmail(email || `${params.uid.slice(0, 8)}@kora.app`);
  const rawName = typeof params.displayName === 'string' ? params.displayName.trim() : '';
  const displayName = (rawName.length >= 2 ? rawName : username).slice(0, 40);
  return {
    id: params.uid,
    username,
    displayName,
    avatarUrl: typeof params.photoURL === 'string' && params.photoURL ? params.photoURL : null,
    bio: '',
    bannerColor: '#171A21',
    bannerUrl: null,
    customStatus: '',
    statusEmoji: '',
    profileTitle: '',
    presenceStatus: 'online',
    accentColor: '#F0AA43',
    email: email || null,
    emailVerified: Boolean(params.emailVerified),
    online: true,
    lastSeenAt: Date.now(),
    createdAt: Date.now(),
  };
}

export interface ProfileDraftState {
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  bannerColor: string;
  bannerUrl: string | null;
  customStatus: string;
  statusEmoji: string;
  profileTitle: string;
  presenceStatus: PresenceStatus;
  accentColor: string;
}

export function hasProfileDraftChanges(
  saved: Pick<
    UserProfile,
    | 'displayName'
    | 'bio'
    | 'avatarUrl'
    | 'bannerColor'
    | 'bannerUrl'
    | 'customStatus'
    | 'statusEmoji'
    | 'profileTitle'
    | 'presenceStatus'
    | 'accentColor'
  >,
  draft: ProfileDraftState,
): boolean {
  return (
    draft.displayName.trim() !== (saved.displayName || '').trim() ||
    draft.bio.trim() !== (saved.bio || '').trim() ||
    (draft.avatarUrl ?? null) !== (saved.avatarUrl ?? null) ||
    draft.bannerColor.toUpperCase() !== (saved.bannerColor || '#171A21').toUpperCase() ||
    (draft.bannerUrl ?? null) !== (saved.bannerUrl ?? null) ||
    draft.customStatus.trim() !== (saved.customStatus || '').trim() ||
    draft.statusEmoji.trim() !== (saved.statusEmoji || '').trim() ||
    draft.profileTitle.trim() !== (saved.profileTitle || '').trim() ||
    draft.presenceStatus !== (saved.presenceStatus || 'online') ||
    draft.accentColor.toUpperCase() !== (saved.accentColor || '#E8A33D').toUpperCase()
  );
}

export function formatMemberSinceDate(
  createdAt: number | null | undefined,
  locale = 'tr-TR',
): string {
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || createdAt <= 0) {
    return '—';
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(createdAt));
  } catch {
    return new Date(createdAt).toLocaleDateString();
  }
}

export const KORA_SHOWCASE_PACKAGE_ID = 'kora_kesif_paketi';
export const DEFAULT_SERVER_BANNER_COLOR = '#171C28';
export const SERVER_BANNER_SWATCHES = [
  '#171C28',
  '#1A2438',
  '#162A2C',
  '#2A1D35',
  '#2E1E19',
  '#1D293B',
] as const;

export function buildShowcasePackageStorageKey(uid: string): string {
  return `kora_showcase_package_v1_${String(uid || '').trim()}`;
}

export function isShowcasePackageUnlocked(
  entitlement: ShowcasePackageEntitlement | null | undefined,
): boolean {
  return Boolean(
    entitlement &&
      entitlement.active === true &&
      entitlement.packageId === KORA_SHOWCASE_PACKAGE_ID,
  );
}

export function formatChannelTypeLabel(type: ChannelType): string {
  switch (type) {
    case 'voice':
      return 'Sesli Oda';
    case 'media':
      return 'Medya';
    case 'announcement':
      return 'Duyuru';
    case 'poll':
      return 'Anket';
    case 'forum':
      return 'Forum';
    default:
      return 'Metin';
  }
}

export function formatVoiceHeaderRoomMeta(
  participantCount: number,
  voiceLimit?: number | null,
): string {
  const safeCount = Math.max(0, Math.floor(participantCount));
  const safeLimit = sanitizeVoiceLimit(voiceLimit);
  return safeLimit ? `${safeCount} / ${safeLimit}` : `${safeCount}`;
}

export function buildFeaturedServerProjection(params: {
  server: ServerSummary;
  memberCount?: number;
}): FeaturedServerEntry {
  const { server } = params;
  const safeMemberCount = Math.max(1, Math.floor(params.memberCount ?? 1));
  const channelsSummary: FeaturedChannelSummary[] = (server.channels ?? [])
    .slice(0, 20)
    .map((ch) => ({
      id: ch.id,
      name: clampTextField(ch.name, 36, 'kanal'),
      type: normalizeChannelType(ch.type),
      topic: clampTextField(ch.topic, 120, ''),
      voiceLimit: ch.type === 'voice' ? sanitizeVoiceLimit(ch.voiceLimit) : null,
      readOnly: Boolean(ch.readOnly),
    }));

  const rolesSummary: FeaturedRoleSummary[] = sortServerRoles(server.roles ?? [])
    .slice(0, 15)
    .map((r) => ({
      id: r.id,
      name: clampTextField(r.name, 32, 'Rol'),
      color: sanitizeHexColor(r.color, '#E8A33D'),
    }));

  return {
    serverId: server.id,
    name: clampTextField(server.name, 50, 'Sunucu'),
    description: clampTextField(server.description, 240, ''),
    iconText: clampTextField(server.iconText, 4, makeServerInitials(server.name)),
    iconColor: sanitizeHexColor(server.iconColor, '#5B6BFF'),
    avatarUrl:
      typeof server.avatarUrl === 'string' &&
      server.avatarUrl.trim().length > 0 &&
      server.avatarUrl.length <= 150_000
        ? server.avatarUrl
        : null,
    bannerUrl:
      typeof server.bannerUrl === 'string' &&
      server.bannerUrl.trim().length > 0 &&
      server.bannerUrl.length <= 200_000
        ? server.bannerUrl
        : null,
    bannerColor: sanitizeHexColor(server.bannerColor, DEFAULT_SERVER_BANNER_COLOR),
    inviteCode: normalizeInviteCode(server.inviteCode),
    ownerId: server.ownerId,
    memberCount: safeMemberCount,
    channelsSummary,
    rolesSummary,
    featured: server.featured !== false,
    createdAt: typeof server.createdAt === 'number' ? server.createdAt : Date.now(),
    updatedAt: Date.now(),
  };
}

export function filterFeaturedServers(
  entries: FeaturedServerEntry[],
  searchQuery: string,
  includeChannelNames = false,
): FeaturedServerEntry[] {
  const q = searchQuery.trim().toLowerCase();
  return entries.filter((entry) => {
    if (entry.featured === false) return false;
    if (!q) return true;
    if (entry.name.toLowerCase().includes(q)) return true;
    if (entry.description.toLowerCase().includes(q)) return true;
    if (includeChannelNames) {
      if (entry.channelsSummary.some((c) => c.name.toLowerCase().includes(q))) return true;
      if (entry.rolesSummary.some((r) => r.name.toLowerCase().includes(q))) return true;
    }
    return false;
  });
}


