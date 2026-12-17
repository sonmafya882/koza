import { useEffect, useState, type FormEvent } from 'react';
import {
  AudioLines,
  BarChart3,
  Film,
  Lock,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Channel, ChannelType } from '../types/chat';
import {
  sanitizeChannelNameSlug,
  sanitizeVoiceLimit,
  VOICE_LIMIT_MAX,
  VOICE_LIMIT_MIN,
  VOICE_LIMIT_PRESETS,
} from '../utils/chatLogic';
import { deleteChannelInFirestore, updateChannelInFirestore } from '../utils/firebaseData';

interface ChannelSettingsModalProps {
  open: boolean;
  channel: Channel | null;
  serverName?: string;
  totalChannelCount: number;
  canManageChannels: boolean;
  onClose: () => void;
  onChannelUpdated: (
    channelId: string,
    patch: {
      name: string;
      topic: string;
      type: ChannelType;
      readOnly: boolean;
      voiceLimit: number | null;
    },
  ) => void;
  onChannelDeleted: (channelId: string) => void;
}

const CHANNEL_TYPE_OPTIONS: Array<{
  id: ChannelType;
  title: string;
  desc: string;
  icon: typeof MessageSquareText;
  accent: string;
  activeBorder: string;
}> = [
  {
    id: 'text',
    title: 'Tür Yok (Normal)',
    desc: 'Herkesin yazabileceği standart oda',
    icon: MessageSquareText,
    accent: 'text-[#E8A33D]',
    activeBorder: 'bg-[#E8A33D]/12 border-[#E8A33D]',
  },
  {
    id: 'announcement',
    title: 'Duyuru',
    desc: 'Önemli duyuru ve güncellemeler',
    icon: Megaphone,
    accent: 'text-[#E8A33D]',
    activeBorder: 'bg-[#E8A33D]/12 border-[#E8A33D]',
  },
  {
    id: 'poll',
    title: 'Anket',
    desc: 'Topluluk oylaması odası',
    icon: BarChart3,
    accent: 'text-[#2EC486]',
    activeBorder: 'bg-[#2EC486]/12 border-[#2EC486]',
  },
  {
    id: 'forum',
    title: 'Forum',
    desc: 'Başlık ve tartışma akışı',
    icon: MessagesSquare,
    accent: 'text-[#38BDF8]',
    activeBorder: 'bg-[#38BDF8]/12 border-[#38BDF8]',
  },
  {
    id: 'media',
    title: 'Medya',
    desc: 'Fotoğraf ve video odası',
    icon: Film,
    accent: 'text-[#E8A33D]',
    activeBorder: 'bg-[#E8A33D]/12 border-[#E8A33D]',
  },
  {
    id: 'voice',
    title: 'Sesli',
    desc: 'Canlı ses ve ekran paylaşımı',
    icon: AudioLines,
    accent: 'text-[#2EC486]',
    activeBorder: 'bg-[#2EC486]/12 border-[#2EC486]',
  },
];

export function ChannelSettingsModal({
  open,
  channel,
  serverName,
  totalChannelCount,
  canManageChannels,
  onClose,
  onChannelUpdated,
  onChannelDeleted,
}: ChannelSettingsModalProps) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [type, setType] = useState<ChannelType>('text');
  const [readOnly, setReadOnly] = useState(false);
  const [voiceLimit, setVoiceLimit] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (open && channel) {
      setName(channel.name);
      setTopic(channel.topic || '');
      setType(channel.type);
      setReadOnly(Boolean(channel.readOnly));
      setVoiceLimit(channel.type === 'voice' ? sanitizeVoiceLimit(channel.voiceLimit) : null);
      setConfirmDelete(false);
      setFeedback(null);
    }
  }, [open, channel]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !channel) return null;

  const slugPreview = sanitizeChannelNameSlug(name);
  const canDelete = canManageChannels && totalChannelCount > 1;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageChannels || saving || deleting) return;
    setFeedback(null);
    if (slugPreview.length < 2) {
      setFeedback({ type: 'err', text: 'Kanal adı en az 2 geçerli karakter olmalıdır.' });
      return;
    }

    const nextReadOnly = type === 'voice' ? false : readOnly;
    const nextVoiceLimit = type === 'voice' ? sanitizeVoiceLimit(voiceLimit) : null;
    setSaving(true);
    try {
      await updateChannelInFirestore(channel.serverId, channel.id, {
        name: slugPreview,
        topic: topic.trim(),
        type,
        readOnly: nextReadOnly,
        voiceLimit: nextVoiceLimit,
      });
      onChannelUpdated(channel.id, {
        name: slugPreview,
        topic: topic.trim(),
        type,
        readOnly: nextReadOnly,
        voiceLimit: nextVoiceLimit,
      });
      setFeedback({ type: 'ok', text: 'Kanal ayarları kaydedildi.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kanal ayarları güncellenemedi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || deleting || saving) return;
    setFeedback(null);
    setDeleting(true);
    try {
      await deleteChannelInFirestore(channel.serverId, channel.id);
      onChannelDeleted(channel.id);
      onClose();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kanal silinemedi.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Kanal Ayarları — #${channel.name}`}
        data-testid="channel-settings-modal"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.18 }}
          className="w-full max-w-lg rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        >
          <div className="px-5 py-4 bg-[#101216] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                Kanal Ayarları — #{channel.name}
              </h2>
              {serverName && (
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">{serverName}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Kanal ayarlarını kapat"
              className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
            <div>
              <span className="block text-xs font-medium text-zinc-300 mb-2">Kanal Türü</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CHANNEL_TYPE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = type === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!canManageChannels}
                      onClick={() => setType(opt.id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors disabled:opacity-60 ${
                        active
                          ? `${opt.activeBorder} text-white`
                          : 'bg-[#0C0D10] border-white/10 text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      <Icon className={`w-4 h-4 mb-1 ${active ? opt.accent : 'text-zinc-400'}`} />
                      <div className="text-xs font-semibold">{opt.title}</div>
                      <div className="text-[10px] text-zinc-400 leading-snug mt-0.5">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="edit-ch-name" className="text-xs font-medium text-zinc-300">
                  Kanal Adı
                </label>
                {slugPreview && slugPreview !== name.trim() && (
                  <span className="text-[11px] font-mono text-zinc-400">#{slugPreview}</span>
                )}
              </div>
              <input
                id="edit-ch-name"
                type="text"
                maxLength={36}
                disabled={!canManageChannels}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn: genel-sohbet"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
              />
            </div>

            <div>
              <label htmlFor="edit-ch-topic" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Kanal Açıklaması
              </label>
              <textarea
                id="edit-ch-topic"
                rows={2}
                maxLength={140}
                disabled={!canManageChannels}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Üyelerin kanal hakkında göreceği kısa açıklama..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 resize-none disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
              />
            </div>

            {type === 'voice' ? (
              <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Sesli Katılım Limiti (Kişi Sayısı)
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Turnuva veya ekip odaları için aynı anda katılabilecek kişi sayısını sınırlandırın.
                    </div>
                  </div>
                  <span className="text-xs font-mono-nums text-[#7CE5B5] font-semibold shrink-0">
                    {voiceLimit ? `${voiceLimit} kişi` : 'Sınırsız'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={!canManageChannels}
                    onClick={() => setVoiceLimit(null)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                      voiceLimit === null
                        ? 'bg-[#2EC486] text-[#08120E]'
                        : 'bg-[#17191F] border border-white/10 text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    Sınırsız
                  </button>
                  {VOICE_LIMIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canManageChannels}
                      onClick={() => setVoiceLimit(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-nums font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                        voiceLimit === preset
                          ? 'bg-[#E8A33D] text-[#0C0D10]'
                          : 'bg-[#17191F] border border-white/10 text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <label htmlFor="edit-ch-voice-limit" className="text-[11px] text-zinc-400 shrink-0">
                    Özel Sayı:
                  </label>
                  <input
                    id="edit-ch-voice-limit"
                    type="number"
                    min={VOICE_LIMIT_MIN}
                    max={VOICE_LIMIT_MAX}
                    disabled={!canManageChannels}
                    value={voiceLimit ?? ''}
                    onChange={(e) =>
                      setVoiceLimit(e.target.value ? sanitizeVoiceLimit(e.target.value) : null)
                    }
                    placeholder="Boş = Sınırsız (1-500)"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0C0D10] border border-white/10 text-xs font-mono-nums text-white placeholder:text-zinc-500 disabled:opacity-60 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#2EC486]"
                  />
                </div>
              </div>
            ) : (
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] cursor-pointer hover:border-white/15">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Lock className="w-4 h-4 text-[#E8A33D] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Salt Okunur (Yalnızca Yetkililer Yazsın)
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Açık olduğunda normal üyeler bu kanala mesaj yazamaz; kapalıyken herkes yazabilir.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={!canManageChannels}
                  checked={readOnly}
                  onChange={(e) => setReadOnly(e.target.checked)}
                  className="w-4 h-4 accent-[#E8A33D] shrink-0"
                />
              </label>
            )}

            {feedback && (
              <div
                role="status"
                className={`px-3 py-2 rounded-xl border text-xs ${
                  feedback.type === 'ok'
                    ? 'bg-[#2EC486]/15 border-[#2EC486]/35 text-[#7CE5B5]'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {canManageChannels && (
              <div className="pt-3 border-t border-white/[0.08] space-y-3">
                {!confirmDelete ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={!canDelete || deleting || saving}
                      onClick={() => setConfirmDelete(true)}
                      title={
                        totalChannelCount <= 1 ? 'Sunucudaki son kanal silinemez.' : 'Kanalı sil'
                      }
                      className="px-3 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 disabled:opacity-45 disabled:cursor-not-allowed border border-rose-500/25 text-xs font-semibold text-rose-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>
                        {totalChannelCount <= 1 ? 'Son Kanal Silinemez' : 'Kanalı Sil'}
                      </span>
                    </button>

                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 cursor-pointer"
                      >
                        Kapat
                      </button>
                      <button
                        type="submit"
                        disabled={saving || deleting}
                        className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-50 text-xs font-bold text-[#0C0D10] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{saving ? 'Kaydediliyor...' : 'Kaydet'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-rose-500/[0.09] border border-rose-500/30 space-y-2.5">
                    <p className="text-xs text-rose-200 font-medium">
                      <strong>#{channel.name}</strong> kanalını silmek istediğinize emin misiniz?
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(false)}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/10 text-xs text-zinc-300 cursor-pointer"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void handleDelete()}
                        className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                      >
                        {deleting ? 'Siliniyor...' : 'Evet, Kanalı Sil'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
