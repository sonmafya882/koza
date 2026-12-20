import { useState, type FormEvent } from 'react';
import {
  Check,
  MessageSquare,
  MessageSquarePlus,
  Phone,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { FriendRelation, UserProfile } from '../types/chat';
import { Avatar } from './Avatar';

interface FriendsViewProps {
  friends: FriendRelation[];
  directoryUsers: UserProfile[];
  currentUserId: string;
  onSendFriendRequest: (input: { username?: string; userId?: string }) => Promise<void>;
  onAcceptFriend: (relationId: string) => Promise<void>;
  onRemoveFriend: (relationId: string) => Promise<void>;
  onStartDm: (userId: string) => void;
  onStartVoiceCall?: (userId: string) => void;
  onOpenCreateGroup?: () => void;
  onOpenProfile: (user: UserProfile) => void;
}

export function FriendsView({
  friends,
  directoryUsers,
  currentUserId,
  onSendFriendRequest,
  onAcceptFriend,
  onRemoveFriend,
  onStartDm,
  onStartVoiceCall,
  onOpenCreateGroup,
  onOpenProfile,
}: FriendsViewProps) {
  const [tab, setTab] = useState<'online' | 'all' | 'pending' | 'add'>('online');
  const [usernameInput, setUsernameInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyRelationId, setBusyRelationId] = useState<string | null>(null);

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

  const renderAcceptedRow = (rel: FriendRelation) => (
    <div
      key={rel.id}
      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] hover:border-white/20 transition-colors"
    >
      <button
        type="button"
        onClick={() => onOpenProfile(rel.peer)}
        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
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
        {onStartVoiceCall && (
          <button
            type="button"
            onClick={() => onStartVoiceCall(rel.peer.id)}
            aria-label={`${rel.peer.displayName} sesli ara`}
            title="Sesli Ara"
            className="px-3 py-2 rounded-xl bg-[var(--kora-secondary-soft)] hover:bg-[var(--kora-secondary)] text-[var(--kora-secondary)] hover:text-[var(--kora-secondary-fg)] border border-[var(--kora-secondary)]/30 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Phone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ara</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onStartDm(rel.peer.id)}
          aria-label={`${rel.peer.displayName} ile mesajlaş`}
          title="Mesaj Gönder"
          className="px-3 py-2 rounded-xl bg-[var(--kora-elevated)] hover:bg-[var(--kora-accent)] text-zinc-200 hover:text-[var(--kora-accent-fg)] border border-[var(--kora-hairline)] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Mesaj</span>
        </button>
        <button
          type="button"
          onClick={() => void onRemoveFriend(rel.id)}
          aria-label={`${rel.peer.displayName} arkadaşlıktan çıkar`}
          title="Arkadaşlıktan Çıkar"
          className="p-2 rounded-xl bg-[var(--kora-elevated)] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 border border-[var(--kora-hairline)] transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div data-testid="friends-hub-view" className="flex-1 flex flex-col min-h-0 bg-[var(--kora-canvas)]">
      {/* Sub-navigation tabs */}
      <div className="px-4 sm:px-6 py-3 border-b border-[var(--kora-hairline)] bg-[var(--kora-header)]/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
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
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                  : 'bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-zinc-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {onOpenCreateGroup && (
          <button
            type="button"
            onClick={onOpenCreateGroup}
            className="px-3.5 py-2 rounded-xl bg-[var(--kora-accent-soft)] hover:bg-[var(--kora-accent)] text-[var(--kora-accent)] hover:text-[var(--kora-accent-fg)] border border-[var(--kora-accent-ring)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>Grup Kur</span>
          </button>
        )}
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-5">
          {tab === 'add' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handleAddSubmit(e)}
                className="p-5 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] space-y-3"
              >
                <div>
                  <h3 className="font-display text-base font-bold text-white">Arkadaş Ekle</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Kora kullanıcı adını yazarak hemen arkadaşlık isteği gönder, sohbet ve sesli arama başlat.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    id="hub-add-friend-username"
                    type="text"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="Örn: @koza veya koza"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--kora-accent)]"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-50 text-[var(--kora-accent-fg)] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>İstek Gönder</span>
                  </button>
                </div>
                {statusMsg && (
                  <p
                    className={`text-xs ${
                      statusMsg.type === 'ok' ? 'text-[var(--kora-secondary)]' : 'text-rose-400'
                    }`}
                  >
                    {statusMsg.text}
                  </p>
                )}
              </form>

              {suggestions.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-zinc-400">Keşfedebileceğin Kişiler</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {suggestions.slice(0, 12).map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2.5 p-3 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)]"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfile(u)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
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
                          className="px-3 py-1.5 rounded-xl bg-[var(--kora-accent-soft)] hover:bg-[var(--kora-accent)] text-[var(--kora-accent)] hover:text-[var(--kora-accent-fg)] border border-[var(--kora-accent-ring)] text-xs font-semibold flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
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
              <div className="py-16 px-6 text-center space-y-3 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)]">
                <Users className="w-9 h-9 text-[var(--kora-accent)] mx-auto opacity-80" />
                <p className="text-sm font-semibold text-white">Şu anda çevrimiçi arkadaşın yok.</p>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                  Yeni arkadaşlar ekleyerek birebir mesajlaşabilir, grup kurabilir ve stüdyo kalitesinde sesli sohbet başlatabilirsin.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTab('add')}
                    className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Arkadaş Ekle</span>
                  </button>
                  {onOpenCreateGroup && accepted.length > 0 && (
                    <button
                      type="button"
                      onClick={onOpenCreateGroup}
                      className="px-4 py-2 rounded-xl bg-[var(--kora-elevated)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageSquarePlus className="w-4 h-4" />
                      <span>Grup Kur</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">{onlineFriends.map(renderAcceptedRow)}</div>
            ))}

          {tab === 'all' &&
            (accepted.length === 0 ? (
              <div className="py-16 px-6 text-center space-y-3 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)]">
                <Users className="w-9 h-9 text-[var(--kora-accent)] mx-auto opacity-80" />
                <p className="text-sm font-semibold text-white">Henüz arkadaş listen boş.</p>
                <button
                  type="button"
                  onClick={() => setTab('add')}
                  className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
              <div className="py-16 text-center rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-sm text-zinc-400">
                Bekleyen arkadaşlık isteği yok.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pending.map((rel) => (
                  <div
                    key={rel.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(rel.peer)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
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
                          disabled={busyRelationId === rel.id}
                          onClick={() => void handleRelationAction(rel.id, onAcceptFriend)}
                          className="px-3 py-1.5 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-55 text-[var(--kora-accent-fg)] text-xs font-bold flex items-center gap-1 cursor-pointer disabled:cursor-wait"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{busyRelationId === rel.id ? '...' : 'Kabul Et'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyRelationId === rel.id}
                        onClick={() => void handleRelationAction(rel.id, onRemoveFriend)}
                        className="px-3 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-rose-500/20 disabled:opacity-55 text-xs font-medium text-zinc-300 hover:text-rose-300 cursor-pointer disabled:cursor-wait"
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
