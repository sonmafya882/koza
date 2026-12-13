import { useState, type FormEvent } from 'react';
import {
  Check,
  MessageSquare,
  Send,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { FriendRelation, ServerSummary, UserProfile } from '../types/chat';
import { Avatar } from './Avatar';

interface FriendsViewProps {
  friends: FriendRelation[];
  directoryUsers: UserProfile[];
  currentUserId: string;
  activeServer: ServerSummary | null;
  onSendFriendRequest: (input: { username?: string; userId?: string }) => Promise<void>;
  onAcceptFriend: (relationId: string) => Promise<void>;
  onRemoveFriend: (relationId: string) => Promise<void>;
  onStartDm: (userId: string) => void;
  onOpenProfile: (user: UserProfile) => void;
  onInviteToServer?: (userId: string, inviteCode: string) => Promise<void>;
}

export function FriendsView({
  friends,
  directoryUsers,
  currentUserId,
  activeServer,
  onSendFriendRequest,
  onAcceptFriend,
  onRemoveFriend,
  onStartDm,
  onOpenProfile,
  onInviteToServer,
}: FriendsViewProps) {
  const [tab, setTab] = useState<'online' | 'all' | 'pending' | 'add'>('online');
  const [usernameInput, setUsernameInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());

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
      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#16181E] border border-white/[0.07] hover:border-white/15 transition-colors"
    >
      <button
        type="button"
        onClick={() => onOpenProfile(rel.peer)}
        className="flex items-center gap-3 min-w-0 flex-1 text-left"
      >
        <Avatar
          name={rel.peer.displayName}
          avatarUrl={rel.peer.avatarUrl}
          size="md"
          online={rel.peer.online}
          presenceStatus={rel.peer.presenceStatus}
          showPresence
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-white truncate">{rel.peer.displayName}</div>
          <div className="text-xs text-zinc-400 truncate">
            @{rel.peer.username}
            {rel.peer.customStatus ? ` · ${rel.peer.customStatus}` : ''}
          </div>
        </div>
      </button>

      <div className="flex items-center gap-1.5 shrink-0">
        {activeServer && onInviteToServer && (
          <button
            type="button"
            disabled={invitedIds.has(rel.peer.id)}
            onClick={() => void handleInviteFriend(rel.peer.id)}
            title={`${activeServer.name} sunucusuna davet et`}
            className="px-3 py-1.5 rounded-xl bg-[#1F232D] hover:bg-[#2A2F3C] disabled:opacity-60 text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5 text-[#2EC486]" />
            <span>{invitedIds.has(rel.peer.id) ? 'Davet Edildi' : 'Davet Et'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onStartDm(rel.peer.id)}
          aria-label={`${rel.peer.displayName} ile mesajlaş`}
          title="Mesaj Gönder"
          className="px-3 py-1.5 rounded-xl bg-[#1F232D] hover:bg-[#E8A33D] hover:text-[#0C0D10] text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Mesaj</span>
        </button>
        <button
          type="button"
          onClick={() => void onRemoveFriend(rel.id)}
          aria-label={`${rel.peer.displayName} arkadaşlıktan çıkar`}
          title="Arkadaşlıktan Çıkar"
          className="p-2 rounded-xl bg-[#1F232D] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div data-testid="friends-hub-view" className="flex-1 flex flex-col min-h-0 bg-[#121418]">
      {/* Sub-navigation tabs */}
      <div className="px-4 sm:px-6 py-3 border-b border-white/[0.08] bg-[#14161B] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'online' as const, label: `Çevrimiçi (${onlineFriends.length})` },
            { id: 'all' as const, label: `Tümü (${accepted.length})` },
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
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all active:scale-[0.96] ${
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

        <span className="hidden md:inline text-xs text-zinc-500">
          Arkadaşlarınla direkt sohbete başla veya sunucuna davet et.
        </span>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-5">
          {tab === 'add' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddSubmit}
                className="p-5 rounded-2xl bg-[#16181E] border border-white/10 space-y-3"
              >
                <div>
                  <h3 className="font-display text-base font-bold text-white">Arkadaş Ekle</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Kora kullanıcı adını yazarak doğrudan arkadaşlık isteği gönderebilirsiniz.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    id="hub-add-friend-username"
                    type="text"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="Örn: @koza veya koza"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC486]"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-50 text-[#08120E] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all active:scale-[0.96]"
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
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-zinc-400">Sunuculardaki Kişiler</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {suggestions.slice(0, 12).map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2.5 p-3 rounded-xl bg-[#16181E] border border-white/[0.07]"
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
                                text: `@${u.username} kullanıcısına arkadaşlık isteği gönderildi.`,
                              });
                            } catch (err) {
                              setStatusMsg({
                                type: 'err',
                                text: err instanceof Error ? err.message : 'İstek gönderilemedi.',
                              });
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#1F232D] hover:bg-[#2EC486] hover:text-[#08120E] text-xs font-semibold text-zinc-200 flex items-center gap-1 whitespace-nowrap transition-colors"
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

          {tab === 'online' &&
            (onlineFriends.length === 0 ? (
              <div className="py-16 text-center space-y-3 rounded-2xl bg-[#15171D] border border-white/[0.06]">
                <Users className="w-8 h-8 text-zinc-500 mx-auto" />
                <p className="text-sm text-zinc-300">Şu anda çevrimiçi arkadaşınız yok.</p>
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
              <div className="space-y-2.5">{onlineFriends.map(renderAcceptedRow)}</div>
            ))}

          {tab === 'all' &&
            (accepted.length === 0 ? (
              <div className="py-16 text-center space-y-3 rounded-2xl bg-[#15171D] border border-white/[0.06]">
                <Users className="w-8 h-8 text-zinc-500 mx-auto" />
                <p className="text-sm text-zinc-300">Henüz arkadaş listenizde kimse yok.</p>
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
              <div className="space-y-2.5">{accepted.map(renderAcceptedRow)}</div>
            ))}

          {tab === 'pending' &&
            (pending.length === 0 ? (
              <div className="py-16 text-center rounded-2xl bg-[#15171D] border border-white/[0.06] text-sm text-zinc-400">
                Bekleyen arkadaşlık isteği yok.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pending.map((rel) => (
                  <div
                    key={rel.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#16181E] border border-white/[0.07]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(rel.peer)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      <Avatar
                        name={rel.peer.displayName}
                        avatarUrl={rel.peer.avatarUrl}
                        size="md"
                        online={rel.peer.online}
                        presenceStatus={rel.peer.presenceStatus}
                        showPresence
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {rel.peer.displayName}
                        </div>
                        <div className="text-xs text-zinc-400 truncate">
                          @{rel.peer.username} ·{' '}
                          {rel.direction === 'incoming' ? 'Gelen istek' : 'Gönderilen istek'}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {rel.direction === 'incoming' && (
                        <button
                          type="button"
                          onClick={() => void onAcceptFriend(rel.id)}
                          className="px-3 py-1.5 rounded-xl bg-[#2EC486] hover:bg-[#38D493] text-[#08120E] text-xs font-bold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Kabul Et</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onRemoveFriend(rel.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#1F232D] hover:bg-rose-500/20 text-xs font-medium text-zinc-300 hover:text-rose-300"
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
