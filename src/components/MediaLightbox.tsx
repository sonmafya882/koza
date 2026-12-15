import { useEffect, useState } from 'react';
import {
  AudioLines,
  Download,
  ExternalLink,
  File as FileIcon,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import type { Attachment } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import {
  formatFileSize,
  formatMessageTimestamp,
  resolveAttachmentPreviewMode,
} from '../utils/chatLogic';

interface MediaLightboxProps {
  item: {
    attachment: Attachment;
    authorName: string;
    createdAt: number;
  } | null;
  onClose: () => void;
}

const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;

export function MediaLightbox({ item, onClose }: MediaLightboxProps) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textTruncated, setTextTruncated] = useState(false);
  const [textLoading, setTextLoading] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [mediaLoadError, setMediaLoadError] = useState(false);

  const previewMode = item
    ? resolveAttachmentPreviewMode(
        item.attachment.kind,
        item.attachment.mimeType,
        item.attachment.fileName,
      )
    : null;

  const resolvedUrl = useResolvedFileUrl(item?.attachment.url);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  useEffect(() => {
    setMediaLoadError(false);
    setTextContent(null);
    setTextTruncated(false);
    setTextError(null);

    if (!item || previewMode !== 'text' || !resolvedUrl) {
      setTextLoading(Boolean(item && previewMode === 'text' && !resolvedUrl));
      return;
    }

    let cancelled = false;
    setTextLoading(true);

    fetch(resolvedUrl)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Dosya açılamadı (${res.status})`);
        }
        const raw = await res.text();
        if (!cancelled) {
          if (raw.length > MAX_TEXT_PREVIEW_BYTES) {
            setTextContent(raw.slice(0, MAX_TEXT_PREVIEW_BYTES));
            setTextTruncated(true);
          } else {
            setTextContent(raw);
            setTextTruncated(false);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTextError(err instanceof Error ? err.message : 'Dosya içeriği okunamadı.');
        }
      })
      .finally(() => {
        if (!cancelled) setTextLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, previewMode, resolvedUrl]);

  if (!item || !previewMode) return null;

  const streamUrl = resolvedUrl;
  const downloadUrl = resolvedUrl;
  const canOpenInNewTab = Boolean(streamUrl && !streamUrl.startsWith('data:'));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ek önizleme: ${item.attachment.fileName}`}
      className="fixed inset-0 z-50 bg-[#08090C]/92 backdrop-blur-sm flex flex-col"
    >
      {/* Top bar */}
      <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-white/10 bg-[#0C0D10]/90 shrink-0">
        <div className="min-w-0">
          <div className="font-display text-sm font-semibold text-white truncate">
            {item.attachment.fileName}
          </div>
          <div className="text-xs text-zinc-400">
            {item.authorName} · {formatMessageTimestamp(item.createdAt)} ·{' '}
            <span className="font-mono-nums">{formatFileSize(item.attachment.sizeBytes)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canOpenInNewTab && (
            <a
              href={streamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-[#1A1C23] hover:bg-[#232630] border border-white/10 text-xs font-medium text-zinc-200 items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Yeni Sekmede Aç</span>
            </a>
          )}
          {downloadUrl && (
            <a
              href={downloadUrl}
              download={item.attachment.fileName}
              className="px-3 py-1.5 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-xs font-semibold text-[#0C0D10] flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>İndir</span>
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Önizlemeyi kapat"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center surface */}
      <div
        className="flex-1 p-4 sm:p-8 flex items-center justify-center overflow-hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {previewMode === 'video' ? (
          mediaLoadError ? (
            <div className="rounded-2xl bg-[#15171C] border border-white/10 p-6 text-center max-w-md space-y-3">
              <p className="text-sm text-zinc-200">Video tarayıcıda oynatılamadı.</p>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={item.attachment.fileName}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E8A33D] text-[#0C0D10] text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>Videoyu İndir</span>
                </a>
              )}
            </div>
          ) : !streamUrl ? (
            <div className="flex flex-col items-center justify-center gap-3 text-sm text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#E8A33D]" />
              <span>Video yükleniyor...</span>
            </div>
          ) : (
            <video
              src={streamUrl}
              controls
              autoPlay
              playsInline
              onError={() => setMediaLoadError(true)}
              className="max-w-full max-h-full rounded-2xl shadow-2xl bg-black"
            />
          )
        ) : previewMode === 'image' ? (
          mediaLoadError ? (
            <div className="rounded-2xl bg-[#15171C] border border-white/10 p-6 text-center max-w-md space-y-3">
              <p className="text-sm text-zinc-200">Görsel önizlemesi yüklenemedi.</p>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={item.attachment.fileName}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E8A33D] text-[#0C0D10] text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>Görseli İndir</span>
                </a>
              )}
            </div>
          ) : !streamUrl ? (
            <div className="flex flex-col items-center justify-center gap-3 text-sm text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#E8A33D]" />
              <span>Görsel yükleniyor...</span>
            </div>
          ) : (
            <img
              src={streamUrl}
              alt={item.attachment.fileName}
              referrerPolicy="no-referrer"
              onError={() => setMediaLoadError(true)}
              className="min-w-[200px] min-h-[200px] max-w-full max-h-full object-contain rounded-2xl shadow-2xl bg-[#14161B]"
            />
          )
        ) : previewMode === 'audio' ? (
          <div className="w-full max-w-lg rounded-2xl bg-[#15171C] border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/30 flex items-center justify-center shrink-0">
                <AudioLines className="w-5 h-5 text-[#2EC486]" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white truncate">
                  {item.attachment.fileName}
                </p>
                <p className="text-xs font-mono-nums text-zinc-400">
                  {formatFileSize(item.attachment.sizeBytes)}
                </p>
              </div>
            </div>
            {streamUrl ? (
              <audio src={streamUrl} controls autoPlay className="w-full" />
            ) : (
              <div className="flex items-center justify-center gap-2 py-3 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#E8A33D]" />
                <span>Ses dosyası yükleniyor...</span>
              </div>
            )}
          </div>
        ) : previewMode === 'pdf' ? (
          streamUrl ? (
            <iframe
              src={streamUrl}
              title={item.attachment.fileName}
              className="w-full h-full max-w-5xl rounded-2xl border border-white/10 bg-white shadow-2xl"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 text-sm text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#E8A33D]" />
              <span>PDF yükleniyor...</span>
            </div>
          )
        ) : previewMode === 'text' ? (
          <div className="w-full h-full max-w-4xl flex flex-col rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#17191F] flex items-center justify-between gap-2 text-xs text-zinc-400 shrink-0">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                <FileText className="w-3.5 h-3.5 text-[#E8A33D]" />
                <span>Metin Önizleme</span>
              </span>
              {textTruncated && (
                <span className="text-[11px] text-[#F5C56B]">İlk 512 KB gösteriliyor</span>
              )}
            </div>
            {textLoading ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-sm text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#E8A33D]" />
                <span>Dosya yükleniyor...</span>
              </div>
            ) : textError ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm text-rose-300">{textError}</p>
                <a
                  href={downloadUrl}
                  download={item.attachment.fileName}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E8A33D] text-[#0C0D10] text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>İndir</span>
                </a>
              </div>
            ) : (
              <pre className="flex-1 overflow-auto p-5 text-xs sm:text-sm font-mono text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
                {textContent ?? ''}
              </pre>
            )}
          </div>
        ) : (
          <div className="w-full max-w-md rounded-2xl bg-[#15171C] border border-white/10 p-6 shadow-2xl text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E8A33D]/15 border border-[#E8A33D]/30 flex items-center justify-center">
              <FileIcon className="w-7 h-7 text-[#E8A33D]" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-white break-all">
                {item.attachment.fileName}
              </h3>
              <p className="text-xs font-mono-nums text-zinc-400">
                {formatFileSize(item.attachment.sizeBytes)} · {item.attachment.mimeType || 'Dosya'}
              </p>
            </div>
            <p className="text-xs text-zinc-400">
              Bu dosya türü doğrudan uygulama içinde önizlenemiyor. Yeni sekmede açabilir veya cihazınıza indirebilirsiniz.
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              {canOpenInNewTab && (
                <a
                  href={streamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-[#20232B] hover:bg-[#2A2E38] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Aç</span>
                </a>
              )}
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={item.attachment.fileName}
                  className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-xs font-semibold text-[#0C0D10] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>İndir</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
