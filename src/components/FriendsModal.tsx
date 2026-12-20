import { useState, type FormEvent } from 'react';
import {
  Check,
  MessageSquare,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { FriendRelation, ServerSummary, UserProfile } from '../types/chat';
import { Avatar } from './Avatar';

interface FriendsModalProps {
  open: boolean;
  friends: FriendRelation[];
  directoryUsers: UserProfile[];
  currentUserId: string;
  activeServer: ServerSummary | null;
  onClose: () => void;
  onSendFriendRequest: (input: { username?: string; userId?: string }) => Promise<void>;
  onAcceptFriend: (relationId: string) => Promise<void>;
  onRemoveFriend: (relationId: string) => Promise<void>;
  onStartDm: (userId: string) => void;
  onOpenProfile: (user: UserProfile) => void;
  onInviteToServer?: (userId: string, inviteCode: string) => Promise<void>;
}

export function FriendsModal({
  open,
  friends,
  directoryUsers,
  currentUserId,
  activeServer,
  onClose,
  onSendFriendRequest,
  onAcceptFriend,
  onRemoveFriend,
  onStartDm,
  onOpenProfile,
  onInviteToServer,
}: FriendsModalProps) {
  const [tab, setTab] = useState<'all' | 'online' | 'pending' | 'add'>('all');
  const [usernameInput, setUsernameInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  const [busyRelationId, setBusyRelationId] = useState<string | null>(null);

  if (!open) return null;

  const handleRelationAction = async (
    relationId: string,
    action: (id: string) => Promise<void>,
  ) => {
    if (busyRelationId) return;
    setBusyRelationId(relationId);
    try {
      await action(relationId);
    } finally {
      setBusyRelationId((prev) => (prev === relationId ? null : prev));
    }
  };

  const accepted = friends.filter((f) => f.status === 'accepted');
  const onlineFriends = accepted.filter((f) => f.peer.online);
  const pending = friends.filter((f) => f.status === 'pending');

  const friendIds = new Set(friends.map((f) => f.peer.id));
  const suggestions = directoryUsers.filter(
    (u) => u.id !== currentUserId && !friendIds.has(u.id),
  );

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = usernameInput.trim().replace(/^@/, '');
    if (!cleaned) {
      setStatusMsg({ type: 'err', text: 'Lütfen bir kullanıcı adı yazın.' });
      return;
    }
    setSubmitting(true);
    setStatusMsg(null);
    try {
      await onSendFriendRequest({ username: cleaned });
      setUsernameInput('');
      setStatusMsg({ type: 'ok', text: `@${cleaned} kullanıcısına arkadaşlık isteği gönderildi.` });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Arkadaşlık isteği gönderilemedi.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleInviteFriend = async (userId: string) => {
    if (!activeServer || !onInviteToServer) return;
    await onInviteToServer(userId, activeServer.inviteCode);
    setInvitedIds((prev) => new Set(prev).add(userId));
  };

  const renderAcceptedRow = (rel: FriendRelation) => (
    <div
      key={rel.id}
      className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0E1014] border border-white/[0.07]"
    >
      <button
        type="button"
        onClick={() => onOpenProfile(rel.peer)}
        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
      >
        <Avatar
          name={rel.peer.displayName}
          avatarUrl={rel.peer.avatarUrl}
          size="sm"
          online={rel.peer.online}
          presenceStatus={rel.peer.presenceStatus}
          showPresence
        />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-white truncate">{rel.peer.displayName}</div>
          <div className="text-[11px] text-zinc-400 truncate">
            {rel.peer.customStatus ? rel.peer.customStatus : `@${rel.peer.username}`}
          </div>
        </div>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        {activeServer && onInviteToServer && (
          <button
            type="button"
            disabled={invitedIds.has(rel.peer.id)}
            onClick={() => void handleInviteFriend(rel.peer.id)}
            title={`${activeServer.name} sunucusuna davet et`}
            className="px-2.5 py-1.5 rounded-lg bg-[#1D2028] hover:bg-[#282C38] disabled:opacity-60 text-[11px] font-medium text-zinc-200 flex items-center gap-1"
          >
            <Send className="w-3 h-3 text-[#2EC486]" />
            <span>{invitedIds.has(rel.peer.id) ? 'Davet Edildi' : 'Davet'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onClose();
            onStartDm(rel.peer.id);
          }}
          aria-label={`${rel.peer.displayName} ile mesajlaş`}
          title="Mesaj Gönder"
          className="p-2 rounded-lg bg-[#1D2028] hover:bg-[#E8A33D] hover:text-[#0C0D10] text-zinc-300 transition-colors"
        >
          <MessageSquare className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void onRemoveFriend(rel.id)}
          aria-label={`${rel.peer.displayName} arkadaşlıktan çıkar`}
          title="Arkadaşlıktan Çıkar"
          className="p-2 rounded-lg bg-[#1D2028] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Arkadaşlar"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl max-h-[88vh] rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#17191F] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#E8A33D]" />
            <h2 className="font-display text-base font-bold text-white">Arkadaşlar</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Arkadaşlar penceresini kapat"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {[
            { id: 'all' as const, label: `Tümü (${accepted.length})` },
            { id: 'online' as const, label: `Çevrimiçi (${onlineFriends.length})` },
            { id: 'pending' as const, label: `Bekleyenler (${pending.length})` },
            { id: 'add' as const, label: 'Arkadaş Ekle' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setStatusMsg(null);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.96] ${
                tab === item.id
                  ? item.id === 'add'
                    ? 'bg-[#2EC486] text-[#08120E]'
                    : 'bg-[#E8A33D] text-[#0C0D10]'
                  : 'bg-[#0E1014] text-zinc-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Quick add bar shown in Add tab or when empty */}
          {tab === 'add' && (
            <div className="space-y-4">
              <form onSubmit={handleAddSubmit} className="space-y-2.5">
                <label
                  htmlFor="add-friend-username"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Kullanıcı adıyla arkadaş ekleyin
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="add-friend-username"
                    type="text"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="Örn: @koza veya koza"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2.5 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-50 text-[#08120E] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.96]"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>İstek Gönder</span>
                  </button>
                </div>
                {statusMsg && (
                  <p
                    className={`text-xs ${
                      statusMsg.type === 'ok' ? 'text-[#7CE5B5]' : 'text-rose-400'
                    }`}
                  >
                    {statusMsg.text}
                  </p>
                )}
              </form>

              {suggestions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                  <div className="text-xs font-medium text-zinc-400">Sunuculardaki Kişiler</div>
                  <div className="space-y-1.5">
                    {suggestions.slice(0, 8).map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#0E1014] border border-white/[0.06]"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfile(u)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                        >
                          <Avatar
                            name={u.displayName}
                            avatarUrl={u.avatarUrl}
                            size="sm"
                            online={u.online}
                            presenceStatus={u.presenceStatus}
                            showPresence
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {u.displayName}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">@{u.username}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setStatusMsg(null);
                            try {
                              await onSendFriendRequest({ userId: u.id });
                              setStatusMsg({
                                type: 'ok',
                                text: `@${u.username} kullanıcısına istek gönderildi.`,
                              });
                            } catch (err) {
                              setStatusMsg({
                                type: 'err',
                                text: err instanceof Error ? err.message : 'İstek gönderilemedi.',
                              });
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#1D2028] hover:bg-[#2EC486] hover:text-[#08120E] text-xs font-semibold text-zinc-200 flex items-center gap-1 whitespace-nowrap transition-colors"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Ekle</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'all' &&
            (accepted.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-xs text-zinc-400">Henüz arkadaş listenizde kimse yok.</p>
                <button
                  type="button"
                  onClick={() => setTab('add')}
                  className="px-4 py-2 rounded-xl bg-[#2EC486] text-[#08120E] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Arkadaş Ekle</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">{accepted.map(renderAcceptedRow)}</div>
            ))}

          {tab === 'online' &&
            (onlineFriends.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-400">
                Şu anda çevrimiçi arkadaşınız yok.
              </div>
            ) : (
              <div className="space-y-2">{onlineFriends.map(renderAcceptedRow)}</div>
            ))}

          {tab === 'pending' &&
            (pending.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-400">
                Bekleyen arkadaşlık isteği yok.
              </div>
            ) : (
              <div className="space-y-2">
                {pending.map((rel) => (
                  <div
                    key={rel.id}
                    className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0E1014] border border-white/[0.07]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(rel.peer)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <Avatar
                        name={rel.peer.displayName}
                        avatarUrl={rel.peer.avatarUrl}
                        size="sm"
                        online={rel.peer.online}
                        presenceStatus={rel.peer.presenceStatus}
                        showPresence
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {rel.peer.displayName}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          @{rel.peer.username} ·{' '}
                          {rel.direction === 'incoming' ? 'Gelen istek' : 'Gönderilen istek'}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {rel.direction === 'incoming' && (
                        <button
                          type="button"
                          disabled={busyRelationId === rel.id}
                          onClick={() => void handleRelationAction(rel.id, onAcceptFriend)}
                          className="px-3 py-1.5 rounded-lg bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-55 text-[#08120E] text-xs font-bold flex items-center gap-1 disabled:cursor-wait"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{busyRelationId === rel.id ? '...' : 'Kabul Et'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyRelationId === rel.id}
                        onClick={() => void handleRelationAction(rel.id, onRemoveFriend)}
                        className="px-3 py-1.5 rounded-lg bg-[#1D2028] hover:bg-rose-500/20 disabled:opacity-55 text-xs font-medium text-zinc-300 hover:text-rose-300 disabled:cursor-wait"
                      >
                        {rel.direction === 'incoming' ? 'Reddet' : 'İptal Et'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
