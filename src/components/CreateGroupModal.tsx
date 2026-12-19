import { useMemo, useState, type FormEvent } from 'react';
import { Check, Search, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { FriendRelation, UserProfile } from '../types/chat';
import { Avatar } from './Avatar';

const GROUP_COLORS = [
  '#22D3EE',
  '#34D399',
  '#F43F5E',
  '#FBBF24',
  '#FF6B4A',
  '#60A5FA',
  '#A78BFA',
  '#F472B6',
];

interface CreateGroupModalProps {
  open: boolean;
  friends: FriendRelation[];
  onClose: () => void;
  onCreateGroup: (input: {
    groupName: string;
    groupAvatarColor: string;
    members: UserProfile[];
  }) => Promise<void>;
  onOpenAddFriend?: () => void;
}

export function CreateGroupModal({
  open,
  friends,
  onClose,
  onCreateGroup,
  onOpenAddFriend,
}: CreateGroupModalProps) {
  const [groupName, setGroupName] = useState('');
  const [color, setColor] = useState(GROUP_COLORS[0]);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const acceptedFriends = useMemo(
    () => friends.filter((f) => f.status === 'accepted'),
    [friends],
  );

  const filteredFriends = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return acceptedFriends;
    return acceptedFriends.filter(
      (f) =>
        f.peer.displayName.toLowerCase().includes(q) ||
        f.peer.username.toLowerCase().includes(q),
    );
  }, [acceptedFriends, search]);

  const toggleFriend = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid].slice(0, 31),
    );
    setError(null);
  };

  const resetAndClose = () => {
    setGroupName('');
    setSearch('');
    setSelectedIds([]);
    setError(null);
    setSubmitting(false);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const chosen = acceptedFriends
      .filter((f) => selectedIds.includes(f.peer.id))
      .map((f) => f.peer);
    if (chosen.length === 0) {
      setError('Grup kurmak için en az 1 arkadaş seçin.');
      return;
    }
    const fallbackName = chosen
      .slice(0, 3)
      .map((m) => m.displayName.split(' ')[0])
      .join(', ');
    const finalName = groupName.trim() || fallbackName || 'Yeni Grup';

    setSubmitting(true);
    setError(null);
    try {
      await onCreateGroup({
        groupName: finalName,
        groupAvatarColor: color,
        members: chosen,
      });
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Grup oluşturulamadı.');
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={resetAndClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16 }}
            className="w-full max-w-md rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--kora-hairline)] bg-[var(--kora-header)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--kora-accent-fg)] shadow-sm"
                  style={{ backgroundColor: color }}
                >
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-bold text-white">Yeni Grup Kur</h2>
                  <p className="text-[11px] text-zinc-400">
                    Arkadaşlarını seçip mesajlaşma ve sesli sohbet başlat.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Kapat"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-200 block">Grup Adı</label>
                <input
                  type="text"
                  maxLength={64}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Örn: Akşam Oyunu, Tayfa..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] focus:border-[var(--kora-accent)] focus:outline-none text-sm text-white placeholder:text-zinc-500"
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-zinc-200 block">Grup Rengi</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {GROUP_COLORS.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      aria-label={`Renk ${swatch}`}
                      className={`w-7 h-7 rounded-lg transition-transform cursor-pointer flex items-center justify-center ${
                        color === swatch ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: swatch }}
                    >
                      {color === swatch && <Check className="w-3.5 h-3.5 text-slate-950 drop-shadow-[0_0_2px_rgba(255,255,255,0.6)]" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200">Arkadaş Seç</span>
                  <span className="text-[11px] text-zinc-400 font-mono-nums">
                    {selectedIds.length} seçili
                  </span>
                </div>

                {acceptedFriends.length > 0 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Arkadaş ara..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] focus:border-[var(--kora-accent)] focus:outline-none text-xs text-white placeholder:text-zinc-500"
                    />
                  </div>
                )}

                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {acceptedFriends.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-center space-y-2">
                      <p className="text-xs text-zinc-400">
                        Henüz eklenmiş arkadaşın yok. Önce arkadaş ekleyerek grup kurabilirsin.
                      </p>
                      {onOpenAddFriend && (
                        <button
                          type="button"
                          onClick={() => {
                            resetAndClose();
                            onOpenAddFriend();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] text-xs font-bold cursor-pointer"
                        >
                          Arkadaş Ekle
                        </button>
                      )}
                    </div>
                  ) : filteredFriends.length === 0 ? (
                    <p className="text-xs text-zinc-500 text-center py-4">Eşleşen arkadaş bulunamadı.</p>
                  ) : (
                    filteredFriends.map((rel) => {
                      const selected = selectedIds.includes(rel.peer.id);
                      return (
                        <button
                          key={rel.peer.id}
                          type="button"
                          onClick={() => toggleFriend(rel.peer.id)}
                          className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[var(--kora-accent-soft)] border-[var(--kora-accent)]/50 text-white'
                              : 'bg-[var(--kora-canvas)] border-[var(--kora-hairline)] text-zinc-300 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              name={rel.peer.displayName}
                              avatarUrl={rel.peer.avatarUrl}
                              size="sm"
                              online={rel.peer.online}
                              showPresence
                            />
                            <div className="text-left min-w-0">
                              <div className="text-xs font-semibold truncate">{rel.peer.displayName}</div>
                              <div className="text-[11px] text-zinc-400 truncate">@{rel.peer.username}</div>
                            </div>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              selected
                                ? 'bg-[var(--kora-accent)] border-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                                : 'border-white/20 bg-white/[0.03]'
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--kora-hairline)]">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:bg-white/[0.06] cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={submitting || selectedIds.length === 0}
                  className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-40 text-[var(--kora-accent-fg)] text-xs font-bold cursor-pointer"
                >
                  {submitting ? 'Kuruluyor...' : 'Grubu Kur'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
