import { useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from 'react';
import {
  CheckCircle2,
  File as FileIcon,
  Film,
  Image as ImageIcon,
  Paperclip,
  Reply,
  Send,
  Smile,
  X,
} from 'lucide-react';
import type { ChatMessage, StagedUpload } from '../types/chat';
import { formatFileSize } from '../utils/chatLogic';
import { GifPicker } from './GifPicker';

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
}: MessageComposerProps) {
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const gifFileInputRef = useRef<HTMLInputElement | null>(null);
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
    setSending(true);
    try {
      onTypingChange(false);
      await onSendMessage(content.trim());
      setContent('');
      setShowEmoji(false);
      setShowGif(false);
    } finally {
      setSending(false);
    }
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
    if (enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else if (!enterToSend && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSubmit();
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

  return (
    <div className="px-4 sm:px-6 pb-4 pt-2 bg-[#121418] shrink-0 relative">
      {/* Emoji drawer */}
      {showEmoji && (
        <div className="absolute right-6 bottom-20 z-30 p-2 rounded-xl bg-[#1A1C23] border border-white/10 shadow-2xl grid grid-cols-6 gap-1">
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

      <div className="rounded-2xl bg-[#17191F] border border-white/10 focus-within:border-[#E8A33D]/50 transition-colors overflow-hidden">
        {/* Reply banner */}
        {replyTo && (
          <div className="px-3.5 py-2 bg-[#1D2028] border-b border-white/[0.07] flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-zinc-300">
              <Reply className="w-3.5 h-3.5 text-[#E8A33D] shrink-0" />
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
          <div className="px-3.5 py-2.5 bg-[#121419] border-b border-white/[0.07] space-y-2 max-h-48 overflow-y-auto">
            {stagedUploads.map((item) => (
              <div
                key={item.localId}
                className="flex items-center gap-3 p-2 rounded-xl bg-[#1A1C23] border border-white/[0.07]"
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
            aria-label="Dosya, görsel veya video yükle (15 MB'a kadar)"
            title="Dosya, görsel veya video yükle (15 MB'a kadar)"
            className="p-2 rounded-xl text-zinc-300 hover:text-[#F5C56B] hover:bg-white/[0.06] transition-all active:scale-90 shrink-0"
          >
            <Paperclip className="w-5 h-5" />
          </button>

          <textarea
            rows={1}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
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
            onClick={() => {
              setShowGif((v) => !v);
              setShowEmoji(false);
            }}
            aria-label="GIF seç"
            aria-expanded={showGif}
            title="GIF gönder"
            className={`px-2 py-1.5 rounded-xl text-xs font-bold tracking-wide border transition-all active:scale-95 shrink-0 ${
              showGif
                ? 'bg-[#E8A33D]/20 border-[#E8A33D]/50 text-[#F8D082]'
                : 'bg-[#1D2028] border-white/10 text-zinc-300 hover:text-[#F5C56B] hover:border-[#E8A33D]/40'
            }`}
          >
            GIF
          </button>

          <button
            type="button"
            onClick={() => {
              setShowEmoji((v) => !v);
              setShowGif(false);
            }}
            aria-label="Emoji seç"
            aria-expanded={showEmoji}
            title="Emoji seç"
            className={`p-2 rounded-xl transition-all active:scale-90 shrink-0 ${
              showEmoji
                ? 'bg-[#E8A33D]/15 text-[#F5C56B]'
                : 'text-zinc-400 hover:text-[#F5C56B] hover:bg-white/[0.06]'
            }`}
          >
            <Smile className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSend}
            aria-label="Mesajı gönder"
            className="px-3.5 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-40 disabled:hover:bg-[#E8A33D] text-[#0C0D10] text-sm font-semibold flex items-center gap-1.5 transition-all active:scale-95 shrink-0 whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Gönder</span>
          </button>
        </div>
      </div>
    </div>
  );
}
