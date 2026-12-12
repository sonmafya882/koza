import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Heart,
  MessageSquare,
  MessagesSquare,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import type { Channel, ForumPost, ForumReply, UserProfile } from '../types/chat';
import { formatMessageTimestamp } from '../utils/chatLogic';
import {
  createForumPostInFirestore,
  createForumReplyInFirestore,
  toggleForumLikeInFirestore,
} from '../utils/firebaseData';
import { Avatar } from './Avatar';

interface ForumChannelViewProps {
  channel: Channel;
  currentUser: UserProfile;
  posts: ForumPost[];
  repliesByPost: Record<string, ForumReply[]>;
  loading: boolean;
  timeFormat?: '24h' | '12h';
  onPostCreated: (post: ForumPost) => void;
  onPostUpdated: (post: ForumPost) => void;
  onReplyCreated: (postId: string, reply: ForumReply, updatedPost?: ForumPost) => void;
  onLoadReplies: (postId: string) => void;
  onOpenProfile: (userId: string) => void;
}

const FORUM_TAGS = ['Tümü', 'Genel', 'Soru', 'Öneri', 'Rehber', 'Duyuru'];

export function ForumChannelView({
  channel,
  currentUser,
  posts,
  repliesByPost,
  loading,
  timeFormat = '24h',
  onPostCreated,
  onPostUpdated,
  onReplyCreated,
  onLoadReplies,
  onOpenProfile,
}: ForumChannelViewProps) {
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState('Tümü');

  // Create thread form
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tag, setTag] = useState('Genel');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reply composer
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    setSelectedPostId(null);
    setComposerOpen(false);
  }, [channel.id]);

  const selectedPost = useMemo(
    () => posts.find((p) => p.id === selectedPostId) ?? null,
    [posts, selectedPostId],
  );

  useEffect(() => {
    if (selectedPostId) {
      onLoadReplies(selectedPostId);
    }
  }, [selectedPostId, onLoadReplies]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (activeTag !== 'Tümü' && p.tag !== activeTag) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.author.displayName.toLowerCase().includes(q)
      );
    });
  }, [posts, activeTag, searchQuery]);

  const handleCreatePost = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 3 || content.trim().length < 3) {
      setError('Başlık ve içerik en az 3 karakter olmalıdır.');
      return;
    }
    setSubmitting(true);
    try {
      const post = await createForumPostInFirestore({
        serverId: channel.serverId,
        channelId: channel.id,
        author: currentUser,
        title: title.trim(),
        content: content.trim(),
        tag,
      });
      onPostCreated(post);
      setTitle('');
      setContent('');
      setTag('Genel');
      setComposerOpen(false);
      setSelectedPostId(post.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Konu açılamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    const existing = posts.find((p) => p.id === postId);
    if (existing) {
      const nextLiked = !existing.likedByMe;
      onPostUpdated({
        ...existing,
        likedByMe: nextLiked,
        likeCount: Math.max(0, existing.likeCount + (nextLiked ? 1 : -1)),
      });
    }
    try {
      await toggleForumLikeInFirestore({
        serverId: channel.serverId,
        channelId: channel.id,
        postId,
        userId: currentUser.id,
      });
    } catch {
      // ignore error; onSnapshot reconciles
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPost || !replyText.trim()) return;
    setSendingReply(true);
    try {
      const reply = await createForumReplyInFirestore({
        serverId: channel.serverId,
        channelId: channel.id,
        postId: selectedPost.id,
        author: currentUser,
        content: replyText.trim(),
      });
      onReplyCreated(selectedPost.id, reply, {
        ...selectedPost,
        replyCount: selectedPost.replyCount + 1,
        updatedAt: reply.createdAt,
      });
      setReplyText('');
    } finally {
      setSendingReply(false);
    }
  };

  if (selectedPost) {
    const replies = repliesByPost[selectedPost.id] ?? [];
    return (
      <div data-testid="forum-thread-detail" className="flex-1 flex flex-col min-h-0">
        {/* Thread Detail Header */}
        <div className="px-4 sm:px-6 py-3 border-b border-white/[0.08] bg-[#14161B] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedPostId(null)}
            className="px-3 py-1.5 rounded-xl bg-[#1C2029] hover:bg-[#252A36] text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Konulara Dön</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleLike(selectedPost.id)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              selectedPost.likedByMe
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                : 'bg-[#181B22] border-white/10 text-zinc-300 hover:border-white/20'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${selectedPost.likedByMe ? 'fill-rose-400 text-rose-400' : ''}`} />
            <span className="font-mono-nums">{selectedPost.likeCount}</span>
          </button>
        </div>

        {/* Thread Body & Replies */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="p-5 rounded-2xl bg-[#161920] border border-white/[0.08] space-y-3">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="px-2 py-0.5 rounded-md bg-[#38BDF8]/15 text-[#7DD3FC] font-semibold">
                  {selectedPost.tag}
                </span>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => onOpenProfile(selectedPost.author.id)}
                  className="font-semibold text-zinc-200 hover:text-white"
                >
                  {selectedPost.author.displayName}
                </button>
                <span>·</span>
                <span className="font-mono-nums">
                  {formatMessageTimestamp(selectedPost.createdAt, Date.now(), timeFormat)}
                </span>
              </div>

              <h2 className="font-display text-lg font-bold text-white">{selectedPost.title}</h2>
              <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                {selectedPost.content}
              </p>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-zinc-400">
                Yanıtlar ({replies.length})
              </div>
              {replies.length === 0 ? (
                <p className="text-xs text-zinc-500 py-4">
                  Henüz yanıt yazılmamış. İlk yanıtı siz paylaşın.
                </p>
              ) : (
                replies.map((reply) => (
                  <div
                    key={reply.id}
                    className="p-4 rounded-xl bg-[#15171D] border border-white/[0.06] flex items-start gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(reply.author.id)}
                      className="shrink-0"
                    >
                      <Avatar
                        name={reply.author.displayName}
                        avatarUrl={reply.author.avatarUrl}
                        size="sm"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenProfile(reply.author.id)}
                          className="font-semibold text-white hover:text-[#F8D082]"
                        >
                          {reply.author.displayName}
                        </button>
                        <span className="text-zinc-500 font-mono-nums">
                          {formatMessageTimestamp(reply.createdAt, Date.now(), timeFormat)}
                        </span>
                      </div>
                      <p className="text-sm text-zinc-200 mt-1 whitespace-pre-wrap">
                        {reply.content}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Reply Composer */}
        <form
          onSubmit={handleSendReply}
          className="p-3.5 sm:px-6 border-t border-white/[0.08] bg-[#121418] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Bu konuya yanıt yazın..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          />
          <button
            type="submit"
            disabled={sendingReply || !replyText.trim()}
            className="px-4 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#60CCF9] disabled:opacity-40 text-[#071521] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Yanıtla</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div data-testid="forum-channel-view" className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-4xl w-full mx-auto space-y-5">
        {/* Header Bar */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#161920] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center shrink-0">
              <MessagesSquare className="w-5 h-5 text-[#38BDF8]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                #{channel.name}
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                {channel.topic || 'Başlık açın, fikirleri tartışın ve toplulukla paylaşın.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="px-4 py-2 rounded-xl bg-[#38BDF8] hover:bg-[#60CCF9] text-[#071521] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {composerOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{composerOpen ? 'Vazgeç' : 'Yeni Konu Aç'}</span>
          </button>
        </div>

        {/* New Thread Form */}
        {composerOpen && (
          <form
            onSubmit={handleCreatePost}
            className="p-5 rounded-2xl bg-[#161920] border border-[#38BDF8]/35 space-y-4 shadow-xl"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="forum-title" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Konu Başlığı
                </label>
                <input
                  id="forum-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Örn: Sesli sohbet ipuçları ve öneriler"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                />
              </div>

              <div>
                <label htmlFor="forum-tag" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Etiket
                </label>
                <select
                  id="forum-tag"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white"
                >
                  {FORUM_TAGS.filter((t) => t !== 'Tümü').map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="forum-content" className="block text-xs font-medium text-zinc-300 mb-1.5">
                İçerik
              </label>
              <textarea
                id="forum-content"
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Konu hakkında detayları yazın..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              />
            </div>

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-[#38BDF8] hover:bg-[#60CCF9] disabled:opacity-50 text-[#071521] text-xs font-bold"
              >
                {submitting ? 'Yayınlanıyor...' : 'Konuyu Paylaş'}
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {FORUM_TAGS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTag(t)}
                className={`px-3 py-1 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTag === t
                    ? 'bg-[#38BDF8] text-[#071521] font-semibold'
                    : 'bg-[#161920] text-zinc-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Konularda ara..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#0E1014] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            />
          </div>
        </div>

        {/* Thread Cards */}
        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-400">Forum başlıkları yükleniyor...</div>
        ) : filteredPosts.length === 0 ? (
          <div className="py-14 text-center rounded-2xl bg-[#15171D] border border-white/[0.06] space-y-2">
            <MessagesSquare className="w-8 h-8 text-zinc-500 mx-auto" />
            <p className="text-sm font-medium text-zinc-300">Henüz konu başlığı bulunmuyor.</p>
            <p className="text-xs text-zinc-500">
              “Yeni Konu Aç” düğmesine tıklayarak ilk tartışmayı başlatabilirsiniz.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPosts.map((post) => (
              <div
                key={post.id}
                data-testid="forum-post-card"
                className="p-4 rounded-2xl bg-[#161920] border border-white/[0.08] hover:border-[#38BDF8]/40 transition-colors flex items-start justify-between gap-4"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPostId(post.id)}
                  className="min-w-0 flex-1 text-left space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <span className="px-2 py-0.5 rounded-md bg-[#38BDF8]/15 text-[#7DD3FC] font-semibold">
                      {post.tag}
                    </span>
                    <span className="text-zinc-300 font-medium">{post.author.displayName}</span>
                    <span>·</span>
                    <span className="font-mono-nums">
                      {formatMessageTimestamp(post.updatedAt, Date.now(), timeFormat)}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-white hover:text-[#7DD3FC] transition-colors">
                    {post.title}
                  </h3>
                  <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                    {post.content}
                  </p>
                </button>

                <div className="flex flex-col items-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleLike(post.id)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-mono-nums flex items-center gap-1 transition-colors ${
                      post.likedByMe
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                        : 'bg-[#101216] border-white/10 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${post.likedByMe ? 'fill-rose-400 text-rose-400' : ''}`} />
                    <span>{post.likeCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedPostId(post.id)}
                    className="px-2.5 py-1 rounded-lg bg-[#101216] border border-white/10 text-xs font-mono-nums text-zinc-300 flex items-center gap-1 hover:border-white/25"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>{post.replyCount}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
