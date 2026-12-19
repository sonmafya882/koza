import { useEffect, useMemo, useState } from 'react';
import { Check, LogOut, Phone, UserPlus, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { DmThread, FriendRelation } from '../types/chat';
import { Avatar } from './Avatar';

interface GroupMembersModalProps {
  open: boolean;
  thread: DmThread | null;
  currentUserId: string;
  friends: FriendRelation[];
  onlineUserIds: Set<string>;
  onClose: () => void;
  onRenameGroup: (threadId: string, name: string) => Promise<void>;
  onAddMembers: (threadId: string, memberIds: string[]) => Promise<void>;
  onLeaveGroup: (threadId: string) => Promise<void>;
  onOpenProfile: (userId: string) => void;
  onStartVoiceCall: (thread: DmThread) => void;
}

export function GroupMembersModal({
  open,
  thread,
  currentUserId,
  friends,
  onlineUserIds,
  onClose,
  onRenameGroup,
  onAddMembers,
  onLeaveGroup,
  onOpenProfile,
  onStartVoiceCall,
}: GroupMembersModalProps) {
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (open && thread?.isGroup) {
      setNameDraft(thread.groupName || thread.peer.displayName);
    }
  }, [open, thread]);

  const participantIdSet = useMemo(
    () => new Set(thread?.participantIds || []),
    [thread?.participantIds],
  );

  const addableFriends = useMemo(
    () =>
      friends.filter(
        (f) => f.status === 'accepted' && !participantIdSet.has(f.peer.id),
      ),
    [friends, participantIdSet],
  );

  const members = useMemo(() => thread?.participantProfiles || [], [thread?.participantProfiles]);

  if (!thread || !thread.isGroup) return null;

  const handleSaveName = async () => {
    const clean = nameDraft.trim();
    if (!clean || clean === thread.groupName) return;
    setSavingName(true);
    try {
      await onRenameGroup(thread.id, clean);
    } finally {
      setSavingName(false);
    }
  };

  const handleAddFriend = async (uid: string) => {
    setAddingId(uid);
    try {
      await onAddMembers(thread.id, [uid]);
    } finally {
      setAddingId(null);
    }
  };

  const handleLeave = async () => {
    setLeaving(true);
    try {
      await onLeaveGroup(thread.id);
      onClose();
    } finally {
      setLeaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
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
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--kora-accent-fg)] shrink-0"
                  style={{ backgroundColor: thread.groupAvatarColor || 'var(--kora-accent)' }}
                >
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-bold text-white truncate">
                    {thread.groupName || 'Grup Sohbeti'}
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    {(thread.participantIds?.length ?? members.length)} üye
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Kapat"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Quick rename */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Grup Adı
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={64}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] focus:border-[var(--kora-accent)] focus:outline-none text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={savingName || !nameDraft.trim() || nameDraft.trim() === thread.groupName}
                    onClick={() => void handleSaveName()}
                    className="px-3 py-2 rounded-xl bg-[var(--kora-accent)] disabled:opacity-40 text-[var(--kora-accent-fg)] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Kaydet</span>
                  </button>
                </div>
              </div>

              {/* Quick voice call CTA */}
              <button
                type="button"
                onClick={() => {
                  onStartVoiceCall(thread);
                  onClose();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--kora-secondary)] hover:opacity-90 text-[var(--kora-secondary-fg)] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>Grupta Sesli Sohbet Başlat</span>
              </button>

              {/* Current members */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Üyeler ({members.length})
                </h3>
                <div className="space-y-1.5">
                  {members.map((m) => {
                    const isOnline = m.id === currentUserId || onlineUserIds.has(m.id) || m.online;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onOpenProfile(m.id);
                          onClose();
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] hover:border-white/20 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                      >
                        <Avatar
                          name={m.displayName}
                          avatarUrl={m.avatarUrl}
                          size="sm"
                          online={isOnline}
                          showPresence
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">
                            {m.displayName} {m.id === currentUserId ? '(Sen)' : ''}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">@{m.username}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add more friends */}
              {addableFriends.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Arkadaş Ekle
                  </h3>
                  <div className="space-y-1.5">
                    {addableFriends.map((rel) => (
                      <div
                        key={rel.peer.id}
                        className="px-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={rel.peer.displayName}
                            avatarUrl={rel.peer.avatarUrl}
                            size="sm"
                            online={onlineUserIds.has(rel.peer.id) || rel.peer.online}
                            showPresence
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {rel.peer.displayName}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              @{rel.peer.username}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={addingId === rel.peer.id}
                          onClick={() => void handleAddFriend(rel.peer.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--kora-accent-soft)] hover:bg-[var(--kora-accent)]/25 border border-[var(--kora-accent)]/40 text-[var(--kora-accent)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>{addingId === rel.peer.id ? '...' : 'Ekle'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[var(--kora-hairline)]">
                <button
                  type="button"
                  disabled={leaving}
                  onClick={() => void handleLeave()}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{leaving ? 'Ayrılınıyor...' : 'Gruptan Ayrıl'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
