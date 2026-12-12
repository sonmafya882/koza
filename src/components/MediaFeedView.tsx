import { Download, Film, Image as ImageIcon, Play } from 'lucide-react';
import type { Attachment, ChatMessage } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { formatFileSize, formatMessageTimestamp } from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface MediaFeedItem {
  attachment: Attachment;
  author: ChatMessage['author'];
  caption: string;
  createdAt: number;
}

function MediaFeedCard({
  item,
  onOpenLightbox,
}: {
  item: MediaFeedItem;
  onOpenLightbox: (attachment: Attachment, authorName: string, createdAt: number) => void;
}) {
  const resolvedUrl = useResolvedFileUrl(item.attachment.url);

  return (
    <article className="rounded-2xl border border-white/[0.08] bg-[#17191F] overflow-hidden flex flex-col">
      {/* Author header */}
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Avatar name={item.author.displayName} avatarUrl={item.author.avatarUrl} size="xs" />
          <span className="text-xs font-semibold text-white truncate">{item.author.displayName}</span>
        </div>
        <span className="text-[11px] font-mono-nums text-zinc-400 shrink-0">
          {formatMessageTimestamp(item.createdAt)}
        </span>
      </div>

      {/* Media surface */}
      <button
        type="button"
        onClick={() => onOpenLightbox(item.attachment, item.author.displayName, item.createdAt)}
        aria-label={`Medyayı incele: ${item.attachment.fileName}`}
        className="relative aspect-[4/3] w-full bg-black overflow-hidden group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
      >
        {!resolvedUrl ? (
          <div className="w-full h-full animate-pulse bg-white/5" />
        ) : item.attachment.kind === 'image' ? (
          <img
            src={resolvedUrl}
            alt={item.attachment.fileName}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
          />
        ) : (
          <>
            <video
              src={resolvedUrl}
              preload="metadata"
              muted
              playsInline
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-black/35 flex items-center justify-center group-hover:bg-black/25 transition-colors">
              <div className="w-12 h-12 rounded-2xl bg-[#E8A33D] text-[#0C0D10] flex items-center justify-center shadow-lg">
                <Play className="w-5 h-5 ml-0.5 fill-current" />
              </div>
            </div>
          </>
        )}
      </button>

      {/* Footer metadata & download */}
      <div className="p-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {item.caption ? (
            <p className="text-xs text-zinc-200 truncate">{item.caption}</p>
          ) : (
            <p className="text-xs text-zinc-300 truncate">{item.attachment.fileName}</p>
          )}
          <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
            {item.attachment.kind === 'video' ? (
              <Film className="w-3 h-3 text-[#E8A33D] shrink-0" />
            ) : (
              <ImageIcon className="w-3 h-3 text-[#E8A33D] shrink-0" />
            )}
            <span className="font-mono-nums">{formatFileSize(item.attachment.sizeBytes)}</span>
          </div>
        </div>
        {resolvedUrl && (
          <a
            href={resolvedUrl}
            download={item.attachment.fileName}
            aria-label={`İndir: ${item.attachment.fileName}`}
            className="p-2 rounded-xl bg-[#20232B] hover:bg-[#2A2E38] text-zinc-200 transition-colors shrink-0"
          >
            <Download className="w-4 h-4" />
          </a>
        )}
      </div>
    </article>
  );
}

interface MediaFeedViewProps {
  messages: ChatMessage[];
  onOpenLightbox: (attachment: Attachment, authorName: string, createdAt: number) => void;
}

export function MediaFeedView({ messages, onOpenLightbox }: MediaFeedViewProps) {
  const mediaItems: Array<{
    attachment: Attachment;
    author: ChatMessage['author'];
    caption: string;
    createdAt: number;
  }> = [];

  for (const msg of [...messages].reverse()) {
    for (const att of msg.attachments) {
      if (att.kind === 'image' || att.kind === 'video') {
        mediaItems.push({
          attachment: att,
          author: msg.author,
          caption: msg.content,
          createdAt: msg.createdAt,
        });
      }
    }
    if (msg.gifUrl) {
      mediaItems.push({
        attachment: {
          id: `gif_${msg.id}`,
          messageId: msg.id,
          fileName: 'animasyon.gif',
          mimeType: 'image/gif',
          sizeBytes: 0,
          kind: 'image',
          url: msg.gifUrl,
          createdAt: msg.createdAt,
        },
        author: msg.author,
        caption: msg.content || 'GIF',
        createdAt: msg.createdAt,
      });
    }
  }

  if (mediaItems.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto p-8 flex flex-col items-center justify-center text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#17191F] border border-white/10 flex items-center justify-center mb-4">
          <ImageIcon className="w-6 h-6 text-[#E8A33D]" />
        </div>
        <h3 className="font-display text-lg font-bold text-white">Henüz medya paylaşılmadı</h3>
        <p className="text-sm text-zinc-400 mt-1.5 max-w-sm">
          Bu odaya fotoğraf veya video yüklediğinizde burada galeri olarak sıralanır.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {mediaItems.map((item) => (
          <MediaFeedCard key={item.attachment.id} item={item} onOpenLightbox={onOpenLightbox} />
        ))}
      </div>
    </div>
  );
}
