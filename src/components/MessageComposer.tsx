import {
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import {
  CheckCircle2,
  File as FileIcon,
  Film,
  Image as ImageIcon,
  Lock,
  Paperclip,
  Reply,
  Send,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { AppLanguage, ChatMessage, StagedUpload } from '../types/chat';
import { formatFileSize } from '../utils/chatLogic';

interface MessageComposerProps {
  placeholder: string;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  stagedUploads: StagedUpload[];
  onFilesSelected: (files: FileList | File[]) => void;
  onRemoveUpload: (localId: string) => void;
  onSendMessage: (content: string) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  enterToSend?: boolean;
  disabledReason?: string | null;
  language?: AppLanguage;
}

export function MessageComposer({
  placeholder,
  replyTo,
  onCancelReply,
  stagedUploads,
  onFilesSelected,
  onRemoveUpload,
  onSendMessage,
  onTypingChange,
  enterToSend = true,
  disabledReason = null,
  language = 'tr',
}: MessageComposerProps) {
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const hasUploading = stagedUploads.some((u) => u.status === 'uploading');
  const readyCount = stagedUploads.filter((u) => u.status === 'ready').length;
  const canSend = !sending && !hasUploading && (content.trim().length > 0 || readyCount > 0);

  const triggerTyping = (val: string) => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    if (val.trim().length > 0) {
      onTypingChange(true);
      typingTimerRef.current = window.setTimeout(() => {
        onTypingChange(false);
      }, 2000);
    } else {
      onTypingChange(false);
    }
  };

  const handleSubmit = async () => {
    if (!canSend) return;
    const trimmed = content.trim();
    if (!trimmed && readyCount === 0) return;

    setSending(true);
    setSendError(null);
    try {
      onTypingChange(false);
      await onSendMessage(trimmed);
      setContent('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Mesaj gönderilemedi.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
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

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      onFilesSelected(files);
    }
  };

  return (
    <div className="px-4 sm:px-6 pb-4 pt-2 bg-[var(--kora-canvas)] shrink-0 relative">
      {sendError && (
        <div className="mb-2 px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{sendError}</span>
          <button
            type="button"
            onClick={() => setSendError(null)}
            className="text-rose-200 hover:text-white cursor-pointer"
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
                  {replyTo.content || 'Medya / Dosya mesajı'}
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelReply}
                aria-label="Yanıtlamayı iptal et"
                className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Staged uploads progress & preview tray */}
          {stagedUploads.length > 0 && (
            <div className="px-3.5 py-2.5 bg-[var(--kora-rail)] border-b border-[var(--kora-hairline)] space-y-2 max-h-48 overflow-y-auto">
              {stagedUploads.map((item) => (
                <div
                  key={item.localId}
                  className="flex items-center gap-3 p-2 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)]"
                >
                  <div className="w-9 h-9 rounded-lg bg-[var(--kora-canvas)] flex items-center justify-center shrink-0 overflow-hidden">
                    {item.previewUrl && item.kind === 'image' ? (
                      <img
                        src={item.previewUrl}
                        alt={item.fileName}
                        className="w-full h-full object-cover"
                      />
                    ) : item.kind === 'video' ? (
                      <Film className="w-4 h-4 text-[var(--kora-accent)]" />
                    ) : item.kind === 'image' ? (
                      <ImageIcon className="w-4 h-4 text-[var(--kora-accent)]" />
                    ) : (
                      <FileIcon className="w-4 h-4 text-[var(--kora-accent)]" />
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
                          className="h-full bg-[var(--kora-accent)] transition-all duration-150"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    )}

                    {item.status === 'ready' && (
                      <div className="flex items-center gap-1 text-[11px] text-[var(--kora-secondary)]">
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
                    className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-rose-400 shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Clean Input Row: Attachment + Message + Send */}
          <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              aria-label="Dosya veya video seç"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Dosya, görsel veya video yükle (25 MB'a kadar)"
              title="Dosya, görsel veya video yükle (25 MB'a kadar)"
              className="p-2 rounded-xl text-zinc-300 hover:text-[var(--kora-accent)] hover:bg-[var(--kora-accent-soft)] transition-all active:scale-90 shrink-0 cursor-pointer"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <textarea
              rows={1}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setSendError(null);
                triggerTyping(e.target.value);
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              aria-label={placeholder}
              placeholder={placeholder}
              className="flex-1 bg-transparent py-2 text-sm leading-5 text-white placeholder:text-zinc-500 placeholder:truncate resize-none max-h-36 focus:outline-none min-w-0"
            />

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
