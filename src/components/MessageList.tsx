import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  Dices,
  Download,
  File as FileIcon,
  Info,
  Maximize2,
  Megaphone,
  Pencil,
  Radio,
  Reply,
  SmilePlus,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getLanguageOption, t } from '../i18n/translations';
import type { AppLanguage, Attachment, ChannelType, ChatMessage, ServerSummary } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import {
  extractCalloutBlock,
  formatFileSize,
  formatMessageTimestamp,
  formatShortTime,
  groupMessages,
  parseMessageSegments,
  type MessageCalloutType,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';

function MessageAttachmentCard({
  att,
  authorName,
  createdAt,
  largeMediaPreview,
  onOpenLightbox,
}: {
  att: Attachment;
  authorName: string;
  createdAt: number;
  largeMediaPreview: boolean;
  onOpenLightbox: (attachment: Attachment, authorName: string, createdAt: number) => void;
}) {
  const resolvedUrl = useResolvedFileUrl(att.url);

  if (att.kind === 'image') {
    return (
      <div className="relative group/media rounded-2xl overflow-hidden border border-white/10 bg-[#090B10] max-w-sm">
        <button
          type="button"
          onClick={() => onOpenLightbox(att, authorName, createdAt)}
          aria-label={`Görseli büyüt: ${att.fileName}`}
          className="block w-full min-w-[180px] min-h-[120px] bg-[#0D1017] flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0AA43]"
        >
          {resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={att.fileName}
              referrerPolicy="no-referrer"
              className={`${largeMediaPreview ? 'max-h-80' : 'max-h-44'} w-full object-contain`}
            />
          ) : (
            <div className="w-44 h-28 animate-pulse bg-white/5" />
          )}
        </button>
        <div className="px-3 py-1.5 bg-[#111520] border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs text-zinc-400">
          <button
            type="button"
            onClick={() => onOpenLightbox(att, authorName, createdAt)}
            className="truncate max-w-[165px] text-left hover:text-white transition-colors"
          >
            {att.fileName}
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono-nums">{formatFileSize(att.sizeBytes)}</span>
            {resolvedUrl && (
              <a
                href={resolvedUrl}
                download={att.fileName}
                aria-label={`Görseli indir: ${att.fileName}`}
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (att.kind === 'video') {
    return (
      <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#090B10] w-full max-w-lg">
        {resolvedUrl ? (
          <video
            src={resolvedUrl}
            controls
            preload="metadata"
            playsInline
            className="w-full max-h-80 bg-black"
          />
        ) : (
          <div className="w-full h-44 animate-pulse bg-white/5" />
        )}
        <div className="px-3 py-2 bg-[#111520] border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 flex items-center gap-2 text-zinc-300">
            <span className="truncate font-medium">{att.fileName}</span>
            <span className="text-zinc-500" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-nums text-zinc-400 shrink-0">
              {formatFileSize(att.sizeBytes)}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onOpenLightbox(att, authorName, createdAt)}
              aria-label={`Videoyu tam ekran aç: ${att.fileName}`}
              className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            {resolvedUrl && (
              <a
                href={resolvedUrl}
                download={att.fileName}
                aria-label={`Videoyu indir: ${att.fileName}`}
                className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (att.kind === 'audio') {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#111520] p-3 w-full max-w-md space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-zinc-200 truncate">{att.fileName}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono-nums text-zinc-400">{formatFileSize(att.sizeBytes)}</span>
            {resolvedUrl && (
              <a
                href={resolvedUrl}
                download={att.fileName}
                aria-label={`Sesi indir: ${att.fileName}`}
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
        {resolvedUrl ? (
          <audio src={resolvedUrl} controls preload="metadata" className="w-full h-9" />
        ) : (
          <div className="w-full h-9 rounded-lg animate-pulse bg-white/5" />
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 pr-2 rounded-2xl bg-[#111520] border border-white/10 max-w-sm overflow-hidden">
      <button
        type="button"
        onClick={() => onOpenLightbox(att, authorName, createdAt)}
        aria-label={`Eki aç: ${att.fileName}`}
        className="flex items-center gap-3 px-3.5 py-2.5 flex-1 min-w-0 text-left hover:bg-[#161B28] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F0AA43]"
      >
        <div className="w-10 h-10 rounded-xl bg-[#F0AA43]/15 border border-[#F0AA43]/25 flex items-center justify-center shrink-0">
          <FileIcon className="w-5 h-5 text-[#F0AA43]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-white truncate">{att.fileName}</div>
          <div className="text-xs font-mono-nums text-zinc-400">
            {formatFileSize(att.sizeBytes)} · Açmak için tıkla
          </div>
        </div>
      </button>
      {resolvedUrl && (
        <a
          href={resolvedUrl}
          download={att.fileName}
          aria-label={`Dosyayı indir: ${att.fileName}`}
          title="Dosyayı indir"
          className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
        >
          <Download className="w-4 h-4" />
        </a>
      )}
    </div>
  );
}

interface MessageListProps {
  messages: ChatMessage[];
  currentUserId: string;
  servers?: ServerSummary[];
  loading: boolean;
  emptyTitle: string;
  emptySubtitle: string;
  typingUsers: string[];
  compactMode?: boolean;
  channelType?: ChannelType;
  fontSize?: 'sm' | 'md' | 'lg';
  timeFormat?: '24h' | '12h';
  showAvatars?: boolean;
  largeMediaPreview?: boolean;
  canModerateMessages?: boolean;
  language?: AppLanguage;
  onReply: (message: ChatMessage) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onOpenLightbox: (attachment: Attachment, authorName: string, createdAt: number) => void;
  onOpenProfile?: (userId: string) => void;
  onJoinInvite?: (inviteCode: string, serverId: string) => void;
}

const QUICK_REACTIONS = [
  '❤️',
  '🔥',
  '👍',
  '👎',
  '😂',
  '😮',
  '😢',
  '👏',
  '🎉',
  '💯',
  '🚀',
  '🙏',
  '👀',
  '✅',
  '✨',
  '🤝',
  '🫡',
  '🥳',
];

const CALLOUT_STYLES: Record<
  MessageCalloutType,
  {
    wrapper: string;
    titleColor: string;
    icon: typeof Info;
  }
> = {
  yayin: {
    wrapper: 'bg-[#211319] border-rose-500/40',
    titleColor: 'text-rose-300',
    icon: Radio,
  },
  duyuru: {
    wrapper: 'bg-[#1B1712] border-[#E8A33D]/35',
    titleColor: 'text-[#F8D082]',
    icon: Megaphone,
  },
  bilgi: {
    wrapper: 'bg-[#121923] border-[#38BDF8]/35',
    titleColor: 'text-[#7DD3FC]',
    icon: Info,
  },
  uyari: {
    wrapper: 'bg-[#211518] border-rose-500/40',
    titleColor: 'text-rose-300',
    icon: AlertTriangle,
  },
  kural: {
    wrapper: 'bg-[#131C18] border-[#2EC486]/35',
    titleColor: 'text-[#7CE5B5]',
    icon: BookOpen,
  },
  etkinlik: {
    wrapper: 'bg-[#191625] border-[#A78BFA]/35',
    titleColor: 'text-[#C4B5FD]',
    icon: CalendarDays,
  },
  oylama: {
    wrapper: 'bg-[#131C19] border-[#2EC486]/35',
    titleColor: 'text-[#7CE5B5]',
    icon: BarChart3,
  },
  zar: {
    wrapper: 'bg-[#171922] border-[#E8A33D]/30',
    titleColor: 'text-[#F8D082]',
    icon: Dices,
  },
  secim: {
    wrapper: 'bg-[#161923] border-[#38BDF8]/30',
    titleColor: 'text-[#7DD3FC]',
    icon: Sparkles,
  },
};

function renderFormattedTokens(text: string) {
  const tokens = parseMessageSegments(text);
  return tokens.map((token, idx) => {
    if (token.type === 'text') {
      return <span key={idx}>{token.value}</span>;
    }
    if (token.kind === 'everyone' || token.kind === 'here') {
      return (
        <span
          key={idx}
          className="inline-block px-1.5 py-0.5 rounded-md bg-[#E8A33D]/20 text-[#F8D082] font-semibold"
        >
          {token.value}
        </span>
      );
    }
    return (
      <span
        key={idx}
        className="inline-block px-1.5 py-0.5 rounded-md bg-[#2EC486]/15 text-[#7CE5B5] font-medium"
      >
        {token.value}
      </span>
    );
  });
}

export function MessageList({
  messages,
  currentUserId,
  servers = [],
  loading,
  emptyTitle,
  emptySubtitle,
  typingUsers,
  compactMode = false,
  channelType = 'text',
  fontSize = 'md',
  timeFormat = '24h',
  showAvatars = true,
  largeMediaPreview = true,
  canModerateMessages = false,
  language = 'tr',
  onReply,
  onToggleReaction,
  onEditMessage,
  onDeleteMessage,
  onOpenLightbox,
  onOpenProfile,
  onJoinInvite,
}: MessageListProps) {
  const locale = getLanguageOption(language).locale;
  const isAnnouncement = channelType === 'announcement';
  const bodySizeClass =
    fontSize === 'sm' ? 'text-[13px]' : fontSize === 'lg' ? 'text-[17px]' : 'text-[15px]';
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (!reactionPickerFor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReactionPickerFor(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-reaction-popover="true"]')) return;
      setReactionPickerFor(null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [reactionPickerFor]);

  const groups = groupMessages(messages);

  const startEdit = (msg: ChatMessage) => {
    setEditingId(msg.id);
    setEditDraft(msg.content);
  };

  const submitEdit = async (messageId: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    await onEditMessage(messageId, trimmed);
    setEditingId(null);
    setEditDraft('');
  };

  const triggerDelete = async (messageId: string) => {
    if (deletingId === messageId) return;
    setDeletingId(messageId);
    try {
      await onDeleteMessage(messageId);
    } finally {
      setDeletingId((prev) => (prev === messageId ? null : prev));
    }
  };

  if (loading) {
    return (
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="flex items-start gap-3 animate-pulse">
            <div className="w-10 h-10 rounded-xl bg-white/10 shrink-0" />
            <div className="space-y-2 flex-1 max-w-lg">
              <div className="h-3.5 w-36 bg-white/10 rounded" />
              <div className="h-4 w-full bg-white/[0.06] rounded" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`flex-1 overflow-y-auto px-4 sm:px-6 ${compactMode ? 'py-2 space-y-0.5' : 'py-4 space-y-1'}`}>
      {isAnnouncement && (
        <div className="mb-4 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-accent-ring)] px-4 py-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--kora-accent-soft)] border border-[var(--kora-accent-ring)] flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4 text-[var(--kora-accent)]" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--kora-accent)]">Duyuru Kanalı</div>
            <p className="text-xs text-zinc-400 truncate">
              Önemli topluluk haberleri, güncellemeler ve duyurular burada yayınlanır.
            </p>
          </div>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-[0_12px_30px_rgba(0,0,0,0.35)] flex items-center justify-center mb-4">
            {isAnnouncement ? (
              <Megaphone className="w-6 h-6 text-[var(--kora-accent)]" />
            ) : (
              <FileIcon className="w-6 h-6 text-[var(--kora-accent)]" />
            )}
          </div>
          <h3 className="font-display text-lg font-bold text-white tracking-tight">{emptyTitle}</h3>
          <p className="text-sm text-zinc-400 mt-1.5 max-w-md">{emptySubtitle}</p>
        </div>
      ) : (
        groups.map((group) => (
          <div key={group.id} className={compactMode ? 'pt-2 first:pt-0.5' : 'pt-4 first:pt-1'}>
            {group.messages.map((msg, idx) => {
              const isHead = idx === 0;
              const isOwn = msg.userId === currentUserId;
              const isEditing = editingId === msg.id;

              return (
                <div
                  key={msg.id}
                  data-testid="chat-message"
                  className={`group relative rounded-xl transition-colors ${
                    isAnnouncement && isHead
                      ? 'bg-[#111520] border border-[#F0AA43]/18 px-3.5 py-2.5'
                      : `px-3 -mx-3 hover:bg-white/[0.025] ${compactMode ? 'py-0.5' : 'py-1.5'}`
                  } ${isHead ? 'mt-1' : ''}`}
                >
                  {/* Hover action toolbar */}
                  {!isEditing && (
                    <div
                      data-reaction-popover="true"
                      className={`${reactionPickerFor === msg.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'} transition-opacity absolute right-2 -top-3 z-10 flex items-center gap-0.5 p-0.5 rounded-xl bg-[#111520] border border-white/12 shadow-[0_10px_28px_rgba(0,0,0,0.5)]`}
                    >
                      <button
                        type="button"
                        data-testid="message-add-reaction-btn"
                        onClick={() =>
                          setReactionPickerFor(reactionPickerFor === msg.id ? null : msg.id)
                        }
                        aria-label="Tepki ekle"
                        title="Tepki ekle"
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          reactionPickerFor === msg.id
                            ? 'text-[#F9D89C] bg-[#F0AA43]/15'
                            : 'text-zinc-300 hover:text-[#F9D89C] hover:bg-white/10'
                        }`}
                      >
                        <SmilePlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onReply(msg)}
                        aria-label="Mesajı yanıtla"
                        title="Yanıtla"
                        className="p-1.5 rounded-lg text-zinc-300 hover:text-[#F9D89C] hover:bg-white/10 cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {isOwn && msg.content && (
                        <button
                          type="button"
                          onClick={() => startEdit(msg)}
                          aria-label="Mesajı düzenle"
                          title="Düzenle"
                          className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {(isOwn || canModerateMessages) && (
                        <button
                          type="button"
                          disabled={deletingId === msg.id}
                          onClick={() => void triggerDelete(msg.id)}
                          aria-label="Mesajı sil"
                          title="Sil"
                          className="p-1.5 rounded-lg text-zinc-300 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Quick reaction picker popover */}
                  {reactionPickerFor === msg.id && (
                    <div
                      data-reaction-popover="true"
                      data-testid="message-reaction-picker"
                      role="menu"
                      aria-label="Mesaja tepki seç"
                      className="absolute right-2 top-6 z-20 grid grid-cols-6 gap-1 p-2 rounded-2xl bg-[#111520] border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.65)]"
                    >
                      {QUICK_REACTIONS.map((emoji) => {
                        const alreadyReacted = msg.reactions.some(
                          (r) => r.emoji === emoji && r.userIds.includes(currentUserId),
                        );
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onToggleReaction(msg.id, emoji);
                              setReactionPickerFor(null);
                            }}
                            aria-label={`Tepki ver: ${emoji}`}
                            aria-pressed={alreadyReacted}
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-base transition-transform hover:scale-110 cursor-pointer ${
                              alreadyReacted
                                ? 'bg-[#E8A33D]/25 border border-[#E8A33D]/55'
                                : 'hover:bg-white/10'
                            }`}
                          >
                            {emoji}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Reply context */}
                  {msg.replyTo && (
                    <div className="flex items-center gap-2 text-xs text-zinc-400 pl-12 mb-1">
                      <Reply className="w-3.5 h-3.5 text-[#E8A33D] shrink-0" />
                      <span className="font-medium text-zinc-200">{msg.replyTo.authorName}</span>
                      <span className="truncate max-w-md">
                        {msg.replyTo.content || 'Medya / Dosya eki'}
                      </span>
                    </div>
                  )}

                  <div className="flex items-start gap-3">
                    {showAvatars ? (
                      isHead ? (
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(msg.author.id)}
                          aria-label={`${msg.author.displayName} profilini aç`}
                          className="mt-0.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] shrink-0"
                        >
                          <Avatar
                            name={msg.author.displayName}
                            avatarUrl={msg.author.avatarUrl}
                            size={compactMode ? 'sm' : 'md'}
                          />
                        </button>
                      ) : (
                        <div className={`${compactMode ? 'w-8' : 'w-10'} shrink-0 flex items-center justify-end pr-1 pt-1`}>
                          <span className="opacity-0 group-hover:opacity-100 text-[10px] font-mono-nums text-zinc-500">
                            {formatShortTime(msg.createdAt, timeFormat, locale)}
                          </span>
                        </div>
                      )
                    ) : null}

                    <div className="min-w-0 flex-1">
                      {isHead && (
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-0.5">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenProfile?.(msg.author.id)}
                              className="font-display text-sm font-semibold text-white hover:text-[var(--kora-accent)] hover:underline truncate max-w-[160px] sm:max-w-none text-left transition-colors"
                            >
                              {msg.author.displayName}
                            </button>
                            <span className="text-xs text-zinc-500 truncate max-w-[120px] sm:max-w-none">
                              @{msg.author.username}
                            </span>
                            <span className="text-[11px] font-mono-nums text-zinc-500 whitespace-nowrap shrink-0">
                              {formatMessageTimestamp(msg.createdAt, Date.now(), timeFormat, locale)}
                            </span>
                          </div>
                          {!isEditing && (
                            <button
                              type="button"
                              data-reaction-popover="true"
                              onClick={() =>
                                setReactionPickerFor(reactionPickerFor === msg.id ? null : msg.id)
                              }
                              aria-label="Mesaja tepki ekle"
                              className="sm:hidden p-1 rounded-lg text-zinc-400 hover:text-[#F5C56B] hover:bg-white/10"
                            >
                              <SmilePlus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Message text or inline editor */}
                      {isEditing ? (
                        <div className="mt-1 space-y-2 max-w-xl">
                          <input
                            type="text"
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                submitEdit(msg.id);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            aria-label="Düzenlenen mesaj metni"
                            autoFocus
                            className="w-full px-3 py-2 rounded-xl bg-[#0C0D10] border border-[#E8A33D]/60 text-sm text-white focus:outline-none"
                          />
                          <div className="flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => submitEdit(msg.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#E8A33D] text-[#0C0D10] font-semibold flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Kaydet</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 rounded-lg bg-white/10 text-zinc-300 flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>İptal</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        msg.content && (() => {
                          const callout = extractCalloutBlock(msg.content);
                          if (callout.calloutType && callout.label) {
                            const style = CALLOUT_STYLES[callout.calloutType];
                            const CalloutIcon = style.icon;
                            return (
                              <div className={`mt-1.5 rounded-xl border px-3.5 py-2.5 space-y-1.5 max-w-2xl ${style.wrapper}`}>
                                <div className={`flex items-center gap-1.5 text-xs font-bold ${style.titleColor}`}>
                                  <CalloutIcon className="w-3.5 h-3.5 shrink-0" />
                                  <span>{callout.label}</span>
                                </div>
                                <p className={`${bodySizeClass} text-zinc-100 leading-relaxed whitespace-pre-wrap break-words`}>
                                  {renderFormattedTokens(callout.body)}
                                  {msg.editedAt && (
                                    <span className="text-[11px] text-zinc-500 ml-1.5">(düzenlendi)</span>
                                  )}
                                </p>
                              </div>
                            );
                          }
                          return (
                            <p className={`${bodySizeClass} text-zinc-200 leading-relaxed whitespace-pre-wrap break-words`}>
                              {renderFormattedTokens(msg.content)}
                              {msg.editedAt && (
                                <span className="text-[11px] text-zinc-500 ml-1.5">(düzenlendi)</span>
                              )}
                            </p>
                          );
                        })()
                      )}

                      {/* Animated GIF */}
                      {msg.gifUrl && msg.gifUrl.trim() && (
                        <div className="mt-2 inline-block rounded-2xl overflow-hidden border border-white/10 bg-[#0C0D10] max-w-xs">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenLightbox(
                                {
                                  id: `gif_${msg.id}`,
                                  messageId: msg.id,
                                  fileName: 'animasyon.gif',
                                  mimeType: 'image/gif',
                                  sizeBytes: 0,
                                  kind: 'image',
                                  url: msg.gifUrl!.trim(),
                                  createdAt: msg.createdAt,
                                },
                                msg.author.displayName,
                                msg.createdAt,
                              )
                            }
                            aria-label="GIF önizlemesini büyüt"
                            className="block relative group/gif focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                          >
                            <img
                              src={msg.gifUrl.trim()}
                              alt="GIF"
                              referrerPolicy="no-referrer"
                              className={`${largeMediaPreview ? 'max-h-60' : 'max-h-40'} w-auto object-contain bg-[#14161B]`}
                            />
                            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-[#F5C56B]">
                              GIF
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Rich Server Invite Card */}
                      {msg.invite && (
                        <div className="mt-2 w-full max-w-sm rounded-2xl bg-[#111520] border border-[#F0AA43]/25 p-3.5 space-y-3 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#F9D89C]">
                            Sunucu Daveti
                          </div>
                          <div className="flex items-center gap-3">
                            <div
                              className="w-12 h-12 rounded-xl overflow-hidden flex items-center justify-center font-display font-bold text-sm text-white shrink-0 border border-white/10"
                              style={{ backgroundColor: msg.invite.iconColor }}
                            >
                              {msg.invite.avatarUrl && msg.invite.avatarUrl.trim() ? (
                                <img
                                  src={msg.invite.avatarUrl.trim()}
                                  alt={msg.invite.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span>{msg.invite.iconText}</span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="font-display text-sm font-bold text-white truncate">
                                {msg.invite.name}
                              </div>
                              <div className="flex items-center gap-2 text-xs text-zinc-400 mt-0.5">
                                <span className="inline-flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5 text-[#2EC486]" />
                                  <span className="font-mono-nums">{msg.invite.memberCount} üye</span>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-nums text-zinc-300">
                                  {msg.invite.inviteCode}
                                </span>
                              </div>
                            </div>
                          </div>
                          {onJoinInvite && (
                            <button
                              type="button"
                              onClick={() => onJoinInvite(msg.invite!.inviteCode, msg.invite!.serverId)}
                              className="w-full py-2 px-3 rounded-xl bg-[#2EC486] hover:bg-[#38D493] text-[#08120E] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <span>
                                {servers.some((s) => s.id === msg.invite!.serverId)
                                  ? 'Sunucuya Git'
                                  : 'Sunucuya Katıl'}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Attachments */}
                      {msg.attachments.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-3">
                          {msg.attachments.map((att) => (
                            <MessageAttachmentCard
                              key={att.id}
                              att={att}
                              authorName={msg.author.displayName}
                              createdAt={msg.createdAt}
                              largeMediaPreview={largeMediaPreview}
                              onOpenLightbox={onOpenLightbox}
                            />
                          ))}
                        </div>
                      )}

                      {/* Reactions */}
                      {msg.reactions.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {msg.reactions.map((r) => {
                            const reacted = r.userIds.includes(currentUserId);
                            return (
                              <button
                                key={r.emoji}
                                type="button"
                                data-testid="message-reaction-chip"
                                onClick={() => onToggleReaction(msg.id, r.emoji)}
                                aria-label={`Tepki ${r.emoji}, ${r.count} kişi`}
                                aria-pressed={reacted}
                                className={`px-2 py-0.5 rounded-lg text-xs flex items-center gap-1.5 border transition-colors cursor-pointer ${
                                  reacted
                                    ? 'bg-[var(--kora-accent-soft)] border-[var(--kora-accent-ring)] text-white'
                                    : 'bg-[var(--kora-surface)] border-[var(--kora-hairline)] text-zinc-300 hover:border-white/25'
                                }`}
                              >
                                <span>{r.emoji}</span>
                                <span className="font-mono-nums text-[11px]">{r.count}</span>
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            data-reaction-popover="true"
                            onClick={() =>
                              setReactionPickerFor(reactionPickerFor === msg.id ? null : msg.id)
                            }
                            aria-label="Başka tepki ekle"
                            title="Başka tepki ekle"
                            className="px-2 py-0.5 rounded-lg text-xs flex items-center justify-center bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-zinc-400 hover:text-[var(--kora-accent)] hover:border-[var(--kora-accent-ring)] transition-colors cursor-pointer"
                          >
                            <SmilePlus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))
      )}

      {/* Typing indicator */}
      {typingUsers.length > 0 && (
        <div className="px-2 pt-2 text-xs text-zinc-400">
          {typingUsers.join(', ')} {t(language, 'typingSuffix')}
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
