import { useState, type FormEvent } from 'react';
import { BarChart3, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import type { Channel, PollItem, UserProfile } from '../types/chat';
import { computePollOptionPercentages, formatMessageTimestamp } from '../utils/chatLogic';
import { createPollInFirestore, votePollInFirestore } from '../utils/firebaseData';
import { Avatar } from './Avatar';

interface PollChannelViewProps {
  channel: Channel;
  polls: PollItem[];
  loading: boolean;
  currentUser: UserProfile;
  timeFormat?: '24h' | '12h';
  onPollCreated: (poll: PollItem) => void;
  onPollUpdated: (poll: PollItem) => void;
  onOpenProfile: (userId: string) => void;
}

export function PollChannelView({
  channel,
  polls,
  loading,
  currentUser,
  timeFormat = '24h',
  onPollCreated,
  onPollUpdated,
  onOpenProfile,
}: PollChannelViewProps) {
  const currentUserId = currentUser.id;
  const [composerOpen, setComposerOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [votingKey, setVotingKey] = useState<string | null>(null);

  const handleAddOption = () => {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreatePoll = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanQ = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (cleanQ.length < 3) {
      setError('Anket sorusu en az 3 karakter olmalıdır.');
      return;
    }
    if (cleanOpts.length < 2) {
      setError('En az 2 seçenek girmelisiniz.');
      return;
    }
    setSubmitting(true);
    try {
      const poll = await createPollInFirestore({
        serverId: channel.serverId,
        channelId: channel.id,
        author: currentUser,
        question: cleanQ,
        options: cleanOpts,
        allowMultiple,
      });
      onPollCreated(poll);
      setQuestion('');
      setOptions(['', '']);
      setAllowMultiple(false);
      setComposerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anket oluşturulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (pollId: string, optionId: string) => {
    const key = `${pollId}:${optionId}`;
    setVotingKey(key);
    try {
      const poll = await votePollInFirestore({
        serverId: channel.serverId,
        channelId: channel.id,
        pollId,
        optionId,
        userId: currentUser.id,
      });
      if (poll) {
        onPollUpdated(poll);
      }
    } catch {
      // ignore transient error
    } finally {
      setVotingKey(null);
    }
  };

  return (
    <div data-testid="poll-channel-view" className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-3xl w-full mx-auto space-y-5">
        {/* Channel Intro Banner & Create CTA */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#161920] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/30 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-[#2EC486]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                #{channel.name}
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                {channel.topic || 'Topluluk anketleri oluşturun ve anlık oy kullanın.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="px-4 py-2 rounded-xl bg-[#2EC486] hover:bg-[#38D493] text-[#08120E] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {composerOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{composerOpen ? 'Vazgeç' : 'Yeni Anket Başlat'}</span>
          </button>
        </div>

        {/* Create Poll Form */}
        {composerOpen && (
          <form
            onSubmit={handleCreatePoll}
            className="p-5 rounded-2xl bg-[#161920] border border-[#2EC486]/35 space-y-4 shadow-xl"
          >
            <div>
              <label htmlFor="poll-question" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Anket Sorusu
              </label>
              <input
                id="poll-question"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Örn: Hafta sonu etkinliğinde ne oynayalım?"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">Seçenekler</span>
                {options.length < 6 && (
                  <button
                    type="button"
                    onClick={handleAddOption}
                    className="text-xs font-semibold text-[#7CE5B5] hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Seçenek Ekle</span>
                  </button>
                )}
              </div>

              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Seçenek ${idx + 1}`}
                    aria-label={`Seçenek ${idx + 1}`}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOption(idx)}
                      aria-label="Seçeneği sil"
                      className="p-2 rounded-xl bg-[#1C2029] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={allowMultiple}
                onChange={(e) => setAllowMultiple(e.target.checked)}
                className="w-4 h-4 accent-[#2EC486]"
              />
              <span>Katılımcılar birden fazla seçeneğe oy verebilsin</span>
            </label>

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-50 text-[#08120E] text-xs font-bold"
              >
                {submitting ? 'Paylaşılıyor...' : 'Anketi Yayınla'}
              </button>
            </div>
          </form>
        )}

        {/* Poll List */}
        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-400">Anketler yükleniyor...</div>
        ) : polls.length === 0 ? (
          <div className="py-14 text-center rounded-2xl bg-[#15171D] border border-white/[0.06] space-y-2">
            <BarChart3 className="w-8 h-8 text-zinc-500 mx-auto" />
            <p className="text-sm font-medium text-zinc-300">Henüz anket başlatılmadı.</p>
            <p className="text-xs text-zinc-500">
              Yukarıdaki “Yeni Anket Başlat” düğmesiyle ilk oylamayı açabilirsiniz.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {polls.map((poll) => {
              const computed = computePollOptionPercentages(poll.options);
              return (
                <div
                  key={poll.id}
                  data-testid="poll-card"
                  className="p-5 rounded-2xl bg-[#161920] border border-white/[0.08] space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(poll.author.id)}
                        className="shrink-0"
                      >
                        <Avatar
                          name={poll.author.displayName}
                          avatarUrl={poll.author.avatarUrl}
                          size="sm"
                        />
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => onOpenProfile(poll.author.id)}
                            className="font-semibold text-white hover:text-[#F8D082] truncate"
                          >
                            {poll.author.displayName}
                          </button>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-400 font-mono-nums">
                            {formatMessageTimestamp(poll.createdAt, Date.now(), timeFormat)}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-bold text-white mt-1">
                          {poll.question}
                        </h3>
                      </div>
                    </div>

                    <span className="text-[11px] font-medium text-zinc-400 whitespace-nowrap shrink-0">
                      {poll.allowMultiple ? 'Çoklu Seçim' : 'Tek Seçim'}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {computed.map((opt) => {
                      const voted = opt.voterIds.includes(currentUserId);
                      const isVoting = votingKey === `${poll.id}:${opt.id}`;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={Boolean(votingKey)}
                          onClick={() => void handleVote(poll.id, opt.id)}
                          className={`relative w-full text-left rounded-xl overflow-hidden border transition-colors ${
                            voted
                              ? 'border-[#2EC486] bg-[#13221C]'
                              : 'border-white/10 bg-[#0E1014] hover:border-white/25'
                          }`}
                        >
                          <div
                            className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                              voted ? 'bg-[#2EC486]/25' : 'bg-white/[0.06]'
                            }`}
                            style={{ width: `${opt.percent}%` }}
                          />
                          <div className="relative px-3.5 py-2.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <CheckCircle2
                                className={`w-4 h-4 shrink-0 ${
                                  voted ? 'text-[#2EC486]' : 'text-zinc-600'
                                }`}
                              />
                              <span className="text-sm font-medium text-white truncate">
                                {opt.text}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-xs font-mono-nums shrink-0">
                              <span className="text-zinc-400">
                                {isVoting ? '...' : `${opt.voteCount} oy`}
                              </span>
                              <span className={voted ? 'text-[#7CE5B5] font-bold' : 'text-zinc-300'}>
                                %{opt.percent}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-[11px] text-zinc-400 font-mono-nums">
                    Toplam {poll.totalVotes} oy kullanıldı
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
