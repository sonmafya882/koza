import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import {
  AtSign,
  CheckCircle2,
  File as FileIcon,
  Film,
  Image as ImageIcon,
  Lock,
  Paperclip,
  Reply,
  Send,
  Slash,
  Smile,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { AppLanguage, ChatMessage, ServerRole, StagedUpload, UserProfile } from '../types/chat';
import {
  formatFileSize,
  KORA_SLASH_COMMANDS,
  parseSlashCommand,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';
import { GifPicker } from './GifPicker';

interface MentionCandidate {
  id: string;
  handle: string;
  label: string;
  sublabel: string;
  kind: 'everyone' | 'here' | 'role' | 'user';
  color?: string;
  avatarUrl?: string | null;
}

interface MessageComposerProps {
  placeholder: string;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  stagedUploads: StagedUpload[];
  onFilesSelected: (files: FileList | File[]) => void;
  onRemoveUpload: (localId: string) => void;
  onSendMessage: (content: string) => Promise<void>;
  onSendGif: (gifUrl: string) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  enterToSend?: boolean;
  activeMode?: 'dm' | 'server';
  mentionMembers?: UserProfile[];
  mentionRoles?: ServerRole[];
  disabledReason?: string | null;
  language?: AppLanguage;
}

const EMOJI_BANK = ['😀', '😂', '🔥', '❤️', '👏', '🎉', '🙌', '🚀', '✨', '😎', '💯', '🎬'];

export function MessageComposer({
  placeholder,
  replyTo,
  onCancelReply,
  stagedUploads,
  onFilesSelected,
  onRemoveUpload,
  onSendMessage,
  onSendGif,
  onTypingChange,
  enterToSend = true,
  activeMode = 'server',
  mentionMembers = [],
  mentionRoles = [],
  disabledReason = null,
  language = 'tr',
}: MessageComposerProps) {
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [showCommandHelp, setShowCommandHelp] = useState(false);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const gifFileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const hasUploading = stagedUploads.some((u) => u.status === 'uploading');
  const readyCount = stagedUploads.filter((u) => u.status === 'ready').length;
  const canSend = !sending && !hasUploading && (content.trim().length > 0 || readyCount > 0);

  // Detect active `/` command prefix at start of input
  const activeSlashQuery = useMemo(() => {
    if (!content.startsWith('/')) return null;
    if (content.includes('\n')) return null;
    const afterSlash = content.slice(1);
    if (/\s/.test(afterSlash)) return null;
    return afterSlash.toLowerCase();
  }, [content]);

  const slashSuggestions = useMemo(() => {
    if (activeSlashQuery === null) return [];
    return KORA_SLASH_COMMANDS.filter((cmd) => {
      if (activeMode === 'dm' && cmd.scope === 'server') return false;
      return cmd.command.startsWith(activeSlashQuery);
    });
  }, [activeSlashQuery, activeMode]);

  // Detect active `@mention` token right before cursor
  const activeMentionMatch = useMemo(() => {
    const safePos = Math.min(cursorPos, content.length);
    const beforeCursor = content.slice(0, safePos);
    const match = /(^|[\s(])@([a-zA-Z0-9._çğıöşüÇĞİÖŞÜ-]{0,24})$/.exec(beforeCursor);
    if (!match) return null;
    const query = match[2].toLowerCase();
    const startIndex = beforeCursor.length - match[2].length - 1;
    return { query, startIndex, endIndex: safePos };
  }, [content, cursorPos]);

  const mentionCandidates = useMemo((): MentionCandidate[] => {
    if (!activeMentionMatch) return [];
    const list: MentionCandidate[] = [];

    if (activeMode === 'server') {
      list.push({
        id: 'everyone',
        handle: 'everyone',
        label: '@everyone',
        sublabel: 'Sunucudaki tüm üyelere bildirim gönderir',
        kind: 'everyone',
        color: '#E8A33D',
      });
      list.push({
        id: 'here',
        handle: 'here',
        label: '@here',
        sublabel: 'Aktif üyelere dikkat bildirimi gönderir',
        kind: 'here',
        color: '#F59E0B',
      });
      for (const role of mentionRoles) {
        const cleanRoleHandle = role.name.trim().replace(/\s+/g, '_').toLowerCase();
        if (cleanRoleHandle) {
          list.push({
            id: `role_${role.id}`,
            handle: cleanRoleHandle,
            label: `@${role.name}`,
            sublabel: 'Sunucu rolü',
            kind: 'role',
            color: role.color,
          });
        }
      }
    }

    for (const member of mentionMembers) {
      list.push({
        id: member.id,
        handle: member.username,
        label: member.displayName,
        sublabel: `@${member.username}`,
        kind: 'user',
        avatarUrl: member.avatarUrl,
      });
    }

    const q = activeMentionMatch.query;
    return list
      .filter(
        (c) =>
          !q ||
          c.handle.toLowerCase().includes(q) ||
          c.label.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [activeMentionMatch, activeMode, mentionMembers, mentionRoles]);

  const showSlashPopup = activeSlashQuery !== null && slashSuggestions.length > 0;
  const showMentionPopup = !showSlashPopup && activeMentionMatch !== null && mentionCandidates.length > 0;

  const triggerTyping = (val: string) => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    if (val.trim().length > 0 && !val.startsWith('/')) {
      onTypingChange(true);
      typingTimerRef.current = window.setTimeout(() => {
        onTypingChange(false);
      }, 2000);
    } else {
      onTypingChange(false);
    }
  };

  const applySlashCommand = (cmdName: string, runImmediately = false) => {
    const def = KORA_SLASH_COMMANDS.find((c) => c.command === cmdName);
    if (!def) return;
    setCommandError(null);
    if (def.command === 'yardim') {
      setContent('');
      setShowCommandHelp(true);
      textareaRef.current?.focus();
      return;
    }
    if (def.command === 'temizle') {
      setContent('');
      textareaRef.current?.focus();
      return;
    }
    if (def.command === 'davet' && runImmediately) {
      void submitText('/davet');
      return;
    }
    const nextText = def.command === 'davet' || def.command === 'zar' ? `/${def.command}` : `/${def.command} `;
    setContent(nextText);
    setSelectedIndex(0);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextText.length, nextText.length);
        setCursorPos(nextText.length);
      }
    });
  };

  const applyMentionCandidate = (candidate: MentionCandidate) => {
    if (!activeMentionMatch) return;
    const before = content.slice(0, activeMentionMatch.startIndex);
    const after = content.slice(activeMentionMatch.endIndex);
    const insertText = `@${candidate.handle} `;
    const next = `${before}${insertText}${after}`;
    const nextPos = before.length + insertText.length;
    setContent(next);
    setSelectedIndex(0);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
        setCursorPos(nextPos);
      }
    });
  };

  const submitText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed && readyCount === 0) return;

    // Handle local commands immediately before hitting Firestore
    if (trimmed.startsWith('/')) {
      const parsed = parseSlashCommand(trimmed);
      if (parsed?.kind === 'help') {
        setContent('');
        setCommandError(null);
        setShowCommandHelp(true);
        return;
      }
      if (parsed?.kind === 'clear') {
        setContent('');
        setCommandError(null);
        return;
      }
      if (parsed?.kind === 'error') {
        setCommandError(parsed.message);
        return;
      }
      if (parsed?.kind === 'invite' && activeMode !== 'server') {
        setCommandError('/davet komutu yalnızca bir sunucu kanalında kullanılabilir.');
        return;
      }
    }

    setSending(true);
    setCommandError(null);
    try {
      onTypingChange(false);
      await onSendMessage(trimmed);
      setContent('');
      setShowEmoji(false);
      setShowGif(false);
      setShowCommandHelp(false);
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Mesaj gönderilemedi.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async () => {
    if (!canSend) return;
    await submitText(content);
  };

  const handleSelectGif = async (gifUrl: string) => {
    if (sending) return;
    setSending(true);
    try {
      setShowGif(false);
      setShowEmoji(false);
      await onSendGif(gifUrl);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const activeItemsCount = showSlashPopup
      ? slashSuggestions.length
      : showMentionPopup
        ? mentionCandidates.length
        : 0;

    if (activeItemsCount > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((idx) => (idx + 1) % activeItemsCount);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((idx) => (idx - 1 + activeItemsCount) % activeItemsCount);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        const safeIdx = Math.min(selectedIndex, activeItemsCount - 1);
        if (showSlashPopup) {
          applySlashCommand(slashSuggestions[safeIdx].command, e.key === 'Enter');
        } else if (showMentionPopup) {
          applyMentionCandidate(mentionCandidates[safeIdx]);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setContent((prev) => prev.replace(/^\/$/, ''));
        return;
      }
    }

    if (enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    } else if (!enterToSend && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = '';
    }
  };

  const handleGifFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = '';
      setShowGif(false);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      onFilesSelected(files);
    }
  };

  const availableCommands = KORA_SLASH_COMMANDS.filter(
    (c) => activeMode === 'server' || c.scope === 'all',
  );

  return (
    <div className="px-4 sm:px-6 pb-4 pt-2 bg-[var(--kora-canvas)] shrink-0 relative">
      {/* Slash Command Autocomplete Popover */}
      {showSlashPopup && (
        <div
          role="listbox"
          aria-label="Kora Topluluk Komutları"
          data-testid="slash-command-menu"
          className="absolute left-4 right-4 sm:left-6 sm:right-6 bottom-full mb-1 z-30 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden max-h-72 flex flex-col"
        >
          <div className="px-3.5 py-2 bg-[var(--kora-rail)] border-b border-[var(--kora-hairline)] flex items-center justify-between text-[11px]">
            <span className="font-bold text-[var(--kora-accent)] flex items-center gap-1.5">
              <Slash className="w-3.5 h-3.5" />
              <span>Kora Topluluk Komutları</span>
            </span>
            <span className="text-zinc-500">Tab</span>
          </div>
          <div className="overflow-y-auto p-1.5 space-y-0.5">
            {slashSuggestions.map((cmd, idx) => {
              const active = idx === Math.min(selectedIndex, slashSuggestions.length - 1);
              return (
                <button
                  key={cmd.command}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => applySlashCommand(cmd.command, cmd.command === 'davet')}
                  className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[var(--kora-accent-soft)] text-white' : 'text-zinc-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-nums text-xs font-bold text-[var(--kora-accent)]">
                        {cmd.usage}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{cmd.description}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-[10px] font-bold text-zinc-300 shrink-0">
                    {cmd.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* @Mention Autocomplete Popover */}
      {showMentionPopup && (
        <div
          role="listbox"
          aria-label="Bahsetme önerileri"
          data-testid="mention-menu"
          className="absolute left-4 right-4 sm:left-6 sm:right-6 bottom-full mb-1 z-30 rounded-2xl bg-[#111520] border border-white/12 shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden max-h-64 flex flex-col"
        >
          <div className="px-3.5 py-2 bg-[#0D1017] border-b border-white/[0.08] flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#7CE5B5] flex items-center gap-1.5">
              <AtSign className="w-3.5 h-3.5" />
              <span>Kişiler, Roller ve Topluluk Bildirimleri</span>
            </span>
            <span className="text-zinc-500">Enter / Tab ile ekle</span>
          </div>
          <div className="overflow-y-auto p-1.5 space-y-0.5">
            {mentionCandidates.map((cand, idx) => {
              const active = idx === Math.min(selectedIndex, mentionCandidates.length - 1);
              return (
                <button
                  key={cand.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => applyMentionCandidate(cand)}
                  className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[#2EC486]/15 text-white' : 'text-zinc-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {cand.kind === 'user' ? (
                      <Avatar name={cand.label} avatarUrl={cand.avatarUrl ?? null} size="xs" />
                    ) : (
                      <span
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0"
                        style={{
                          backgroundColor: `${cand.color || '#E8A33D'}25`,
                          color: cand.color || '#E8A33D',
                        }}
                      >
                        @
                      </span>
                    )}
                    <div className="min-w-0">
                      <div
                        className="text-xs font-semibold truncate"
                        style={cand.color ? { color: cand.color } : undefined}
                      >
                        {cand.label}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">{cand.sublabel}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold text-zinc-400 uppercase shrink-0">
                    {cand.kind === 'everyone'
                      ? 'Herkes'
                      : cand.kind === 'here'
                        ? 'Aktifler'
                        : cand.kind === 'role'
                          ? 'Rol'
                          : 'Üye'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Command Reference Drawer (opened by /yardim or `/` toolbar button) */}
      {showCommandHelp && (
        <div
          data-testid="command-help-drawer"
          className="absolute left-4 right-4 sm:left-6 sm:right-6 bottom-full mb-2 z-30 rounded-2xl bg-[#111520] border border-[#F0AA43]/35 shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-white">
                Kora Topluluk Komutları &amp; Etiketler
              </h4>
              <p className="text-[11px] text-zinc-400">
                Bir komuta tıklayarak yazım alanına ekleyin; <strong className="text-[#F9D89C]">@everyone</strong> veya <strong className="text-[#F9D89C]">@here</strong> ile bildirim gönderin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCommandHelp(false)}
              aria-label="Komut rehberini kapat"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto">
            {availableCommands.map((cmd) => (
              <button
                key={cmd.command}
                type="button"
                onClick={() => {
                  setShowCommandHelp(false);
                  applySlashCommand(cmd.command, false);
                }}
                className="p-2.5 rounded-xl bg-[#0D1017] hover:bg-[#171C2A] border border-white/[0.06] text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-nums text-xs font-bold text-[#F9D89C]">
                    {cmd.usage}
                  </span>
                  <span className="text-[10px] font-semibold text-zinc-400">{cmd.badge}</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-1">{cmd.description}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Emoji drawer */}
      {showEmoji && (
        <div className="absolute right-6 bottom-20 z-30 p-2 rounded-xl bg-[#111520] border border-white/12 shadow-[0_20px_50px_rgba(0,0,0,0.65)] grid grid-cols-6 gap-1">
          {EMOJI_BANK.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => setContent((prev) => `${prev}${emoji}`)}
              aria-label={`Emoji ekle: ${emoji}`}
              className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-lg"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* GIF picker drawer */}
      {showGif && (
        <GifPicker
          onSelectGif={handleSelectGif}
          onUploadGifClick={() => gifFileInputRef.current?.click()}
          onClose={() => setShowGif(false)}
        />
      )}

      {commandError && (
        <div className="mb-2 px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{commandError}</span>
          <button
            type="button"
            onClick={() => setCommandError(null)}
            className="text-rose-200 hover:text-white"
            aria-label="Hata mesajını kapat"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {disabledReason ? (
        <div
          role="status"
          data-testid="composer-readonly-notice"
          className="rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-400"
        >
          <Lock className="w-4 h-4 text-[var(--kora-accent)] shrink-0" />
          <span>{disabledReason}</span>
        </div>
      ) : (
        <div className="rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-[inset_0_1px_0_rgba(255,255,255,0.03),0_12px_30px_rgba(0,0,0,0.3)] focus-within:border-[var(--kora-accent-ring)] transition-colors overflow-hidden">
          {/* Reply banner */}
          {replyTo && (
            <div className="px-3.5 py-2 bg-[var(--kora-elevated)] border-b border-[var(--kora-hairline)] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-zinc-300">
                <Reply className="w-3.5 h-3.5 text-[var(--kora-accent)] shrink-0" />
                <span className="font-medium text-white shrink-0">
                  {replyTo.author.displayName}
                </span>
                <span className="truncate text-zinc-400">
                  {replyTo.content || (replyTo.gifUrl ? 'GIF mesajı' : 'Medya / Dosya mesajı')}
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelReply}
                aria-label="Yanıtlamayı iptal et"
                className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Staged uploads progress & preview tray */}
          {stagedUploads.length > 0 && (
            <div className="px-3.5 py-2.5 bg-[#0D1017] border-b border-white/[0.07] space-y-2 max-h-48 overflow-y-auto">
              {stagedUploads.map((item) => (
                <div
                  key={item.localId}
                  className="flex items-center gap-3 p-2 rounded-xl bg-[#151A27] border border-white/[0.07]"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#232630] flex items-center justify-center shrink-0 overflow-hidden">
                    {item.previewUrl && item.kind === 'image' ? (
                      <img
                        src={item.previewUrl}
                        alt={item.fileName}
                        className="w-full h-full object-cover"
                      />
                    ) : item.kind === 'video' ? (
                      <Film className="w-4 h-4 text-[#E8A33D]" />
                    ) : item.kind === 'image' ? (
                      <ImageIcon className="w-4 h-4 text-[#E8A33D]" />
                    ) : (
                      <FileIcon className="w-4 h-4 text-[#E8A33D]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-zinc-200 truncate">{item.fileName}</span>
                      <span className="font-mono-nums text-zinc-400 shrink-0">
                        {formatFileSize(item.sizeBytes)}
                        {item.status === 'uploading' && item.speedBytesPerSec > 0
                          ? ` · ${formatFileSize(item.speedBytesPerSec)}/sn`
                          : ''}
                      </span>
                    </div>

                    {item.status === 'uploading' && (
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[#E8A33D] transition-all duration-150"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    )}

                    {item.status === 'ready' && (
                      <div className="flex items-center gap-1 text-[11px] text-[#2EC486]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Yüklendi — gönderilmeye hazır</span>
                      </div>
                    )}

                    {item.status === 'error' && (
                      <p className="text-[11px] text-rose-400">
                        {item.errorMessage || 'Yükleme hatası'}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveUpload(item.localId)}
                    aria-label={`Ek dosyayı kaldır: ${item.fileName}`}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-rose-400 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input row */}
          <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              aria-label="Dosya veya video seç"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={gifFileInputRef}
              type="file"
              accept="image/gif,.gif"
              aria-label="Cihazdan GIF seç"
              onChange={handleGifFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Dosya, görsel veya video yükle (25 MB'a kadar)"
              title="Dosya, görsel veya video yükle (25 MB'a kadar)"
              className="p-2 rounded-xl text-zinc-300 hover:text-[var(--kora-accent)] hover:bg-white/[0.06] transition-all active:scale-90 shrink-0"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setCursorPos(e.target.selectionStart ?? e.target.value.length);
                setCommandError(null);
                setSelectedIndex(0);
                triggerTyping(e.target.value);
              }}
              onClick={(e) => setCursorPos(e.currentTarget.selectionStart ?? content.length)}
              onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart ?? content.length)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              aria-label={placeholder}
              placeholder={`${placeholder} ${t(language, 'composerCommandsHint')}`}
              className="flex-1 bg-transparent py-2 text-sm leading-5 text-white placeholder:text-zinc-500 placeholder:truncate resize-none max-h-36 focus:outline-none min-w-0"
            />

            <button
              type="button"
              onClick={() => {
                setShowCommandHelp((v) => !v);
                setShowGif(false);
                setShowEmoji(false);
              }}
              aria-label="Topluluk komutları"
              aria-expanded={showCommandHelp}
              title="/yardim"
              className={`p-2 rounded-xl transition-all active:scale-90 shrink-0 cursor-pointer ${
                showCommandHelp
                  ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent)]'
                  : 'text-zinc-400 hover:text-[var(--kora-accent)] hover:bg-white/[0.06]'
              }`}
            >
              <Slash className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowGif((v) => !v);
                setShowEmoji(false);
                setShowCommandHelp(false);
              }}
              aria-label="GIF"
              aria-expanded={showGif}
              title="GIF"
              className={`px-2 py-1.5 rounded-xl text-xs font-bold tracking-wide border transition-all active:scale-95 shrink-0 cursor-pointer ${
                showGif
                  ? 'bg-[var(--kora-accent-soft)] border-[var(--kora-accent-ring)] text-white'
                  : 'bg-[var(--kora-elevated)] border-[var(--kora-hairline)] text-zinc-300 hover:text-white hover:border-[var(--kora-accent-ring)]'
              }`}
            >
              GIF
            </button>

            <button
              type="button"
              onClick={() => {
                setShowEmoji((v) => !v);
                setShowGif(false);
                setShowCommandHelp(false);
              }}
              aria-label="Emoji"
              aria-expanded={showEmoji}
              title="Emoji"
              className={`p-2 rounded-xl transition-all active:scale-90 shrink-0 cursor-pointer ${
                showEmoji
                  ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent)]'
                  : 'text-zinc-400 hover:text-[var(--kora-accent)] hover:bg-white/[0.06]'
              }`}
            >
              <Smile className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={!canSend}
              aria-label={t(language, 'sendLabel')}
              className="px-3.5 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-40 disabled:hover:bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] text-sm font-bold flex items-center gap-1.5 transition-all active:scale-95 shrink-0 whitespace-nowrap cursor-pointer shadow-[0_6px_20px_-4px_var(--kora-accent-glow)]"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{t(language, 'sendLabel')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
