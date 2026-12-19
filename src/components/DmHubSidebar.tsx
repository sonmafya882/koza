import { useMemo, useState } from 'react';
import {
  HeadphoneOff,
  Headphones,
  MessageSquarePlus,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Search,
  Settings,
  Sparkles,
  UserPlus,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { ActiveVoiceChannelInfo, VoiceConnectionState } from '../hooks/useVoiceChat';
import type {
  DmThread,
  FriendRelation,
  UserProfile,
  VoiceParticipant,
  VoiceTonePreset,
} from '../types/chat';
import { getVoiceTonePresetDef } from '../utils/voiceDsp';
import { Avatar } from './Avatar';

interface DmHubSidebarProps {
  currentUser: UserProfile;
  dmThreads: DmThread[];
  friends: FriendRelation[];
  onlineUserIds: Set<string>;
  activeDmThreadId: string | null;
  friendsViewActive: boolean;
  voiceStageActive: boolean;
  voiceParticipantsByChannel: Record<string, VoiceParticipant[]>;
  activeVoiceChannel: ActiveVoiceChannelInfo | null;
  voiceConnectionState: VoiceConnectionState;
  muted: boolean;
  deafened: boolean;
  selfMonitor: boolean;
  voiceTonePreset: VoiceTonePreset;
  localMicLevel: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSelectFriends: () => void;
  onSelectDmThread: (threadId: string) => void;
  onJoinThreadVoice: (thread: DmThread) => void;
  onOpenCreateGroup: () => void;
  onOpenAddFriend: () => void;
  onStartDmByUsername: (username: string) => Promise<void> | void;
  onOpenVoiceStage: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleSelfMonitor: () => void;
  onCycleVoiceTone: () => void;
  onLeaveVoice: () => void;
  onOpenSettings: (tab?: 'profile' | 'voice') => void;
}

export function DmHubSidebar({
  currentUser,
  dmThreads,
  friends,
  onlineUserIds,
  activeDmThreadId,
  friendsViewActive,
  voiceStageActive,
  voiceParticipantsByChannel,
  activeVoiceChannel,
  voiceConnectionState,
  muted,
  deafened,
  selfMonitor,
  voiceTonePreset,
  localMicLevel,
  mobileOpen = false,
  onCloseMobile,
  onSelectFriends,
  onSelectDmThread,
  onJoinThreadVoice,
  onOpenCreateGroup,
  onOpenAddFriend,
  onStartDmByUsername,
  onOpenVoiceStage,
  onToggleMute,
  onToggleDeafen,
  onToggleSelfMonitor,
  onCycleVoiceTone,
  onLeaveVoice,
  onOpenSettings,
}: DmHubSidebarProps) {
  const [filter, setFilter] = useState('');
  const [startingByHandle, setStartingByHandle] = useState(false);

  const pendingIncomingCount = useMemo(
    () => friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length,
    [friends],
  );

  const acceptedOnlineFriends = useMemo(
    () =>
      friends.filter(
        (f) => f.status === 'accepted' && (onlineUserIds.has(f.peer.id) || f.peer.online),
      ).length,
    [friends, onlineUserIds],
  );

  const q = filter.trim().toLowerCase();

  const { groupThreads, directThreads } = useMemo(() => {
    const groups: DmThread[] = [];
    const directs: DmThread[] = [];
    for (const thread of dmThreads) {
      const title = thread.isGroup
        ? (thread.groupName || 'Grup Sohbeti').toLowerCase()
        : thread.peer.displayName.toLowerCase();
      const handle = thread.isGroup ? '' : thread.peer.username.toLowerCase();
      if (q && !title.includes(q) && !handle.includes(q)) continue;
      if (thread.isGroup) groups.push(thread);
      else directs.push(thread);
    }
    return { groupThreads: groups, directThreads: directs };
  }, [dmThreads, q]);

  const toneDef = getVoiceTonePresetDef(voiceTonePreset);

  const handleQuickStartByUsername = async () => {
    const clean = filter.trim().replace(/^@/, '');
    if (clean.length < 3) return;
    setStartingByHandle(true);
    try {
      await onStartDmByUsername(clean);
      setFilter('');
      onCloseMobile?.();
    } finally {
      setStartingByHandle(false);
    }
  };

  const renderThreadRow = (thread: DmThread) => {
    const isSelected = !friendsViewActive && !voiceStageActive && activeDmThreadId === thread.id;
    const liveCallUsers = voiceParticipantsByChannel[thread.id] ?? [];
    const hasLiveCall = liveCallUsers.length > 0;
    const isMyCall = activeVoiceChannel?.id === thread.id;
    const title = thread.isGroup
      ? thread.groupName || 'Grup Sohbeti'
      : thread.peer.displayName;
    const isOnline =
      !thread.isGroup && (onlineUserIds.has(thread.peer.id) || thread.peer.online);
    const preview = hasLiveCall
      ? `Seste · ${liveCallUsers.length} kişi`
      : thread.lastMessage
        ? thread.lastMessage.content || (thread.lastMessage.hasAttachments ? 'Ek gönderildi' : '')
        : thread.isGroup
          ? `${thread.participantIds?.length ?? thread.participantProfiles?.length ?? 2} üye`
          : `@${thread.peer.username}`;

    return (
      <div
        key={thread.id}
        className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-xl transition-colors ${
          isSelected
            ? 'bg-[var(--kora-elevated)] text-white border border-[var(--kora-accent)]/35'
            : isMyCall
              ? 'bg-[var(--kora-secondary-soft)]/55 text-white border border-[var(--kora-secondary)]/30'
              : 'border border-transparent text-zinc-300 hover:bg-white/[0.05] hover:text-white'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectDmThread(thread.id);
            onCloseMobile?.();
          }}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          {thread.isGroup ? (
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-[var(--kora-accent-fg)] font-bold shadow-sm relative"
              style={{ backgroundColor: thread.groupAvatarColor || 'var(--kora-accent)' }}
            >
              <Users className="w-4 h-4" />
              {hasLiveCall && (
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--kora-secondary)] border-2 border-[var(--kora-rail)]" />
              )}
            </div>
          ) : (
            <Avatar
              name={thread.peer.displayName}
              avatarUrl={thread.peer.avatarUrl}
              size="sm"
              online={isOnline}
              showPresence
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[13px] font-semibold truncate">{title}</span>
              {hasLiveCall && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--kora-secondary)] shrink-0 animate-pulse" />
              )}
            </div>
            <div
              className={`text-[11px] truncate ${
                hasLiveCall ? 'text-[var(--kora-secondary)] font-semibold' : 'text-zinc-400'
              }`}
            >
              {preview}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onJoinThreadVoice(thread);
            onCloseMobile?.();
          }}
          title={isMyCall ? 'Sesli sohbete dön' : hasLiveCall ? 'Sese katıl' : 'Sesli ara'}
          aria-label={`${title} sesli sohbet`}
          className={`p-1.5 rounded-lg transition-all cursor-pointer shrink-0 ${
            isMyCall || hasLiveCall
              ? 'bg-[var(--kora-secondary)] text-[var(--kora-secondary-fg)] opacity-100'
              : 'opacity-0 group-hover:opacity-100 focus:opacity-100 bg-white/[0.06] hover:bg-[var(--kora-secondary-soft)] text-zinc-300 hover:text-[var(--kora-secondary)]'
          }`}
        >
          <Phone className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const sidebarContent = (
    <aside className="w-[292px] max-w-[86vw] h-full flex flex-col bg-[var(--kora-rail)] border-r border-[var(--kora-hairline)] shrink-0">
      {/* Clean DM-First Brand Header */}
      <div className="px-4 py-3.5 border-b border-[var(--kora-hairline)] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectFriends();
            onCloseMobile?.();
          }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-[var(--kora-accent)] flex items-center justify-center shadow-lg shrink-0">
            <span className="font-display font-black text-[var(--kora-accent-fg)] text-base">K</span>
          </div>
          <div className="text-left min-w-0">
            <div className="font-display text-sm font-bold text-white leading-tight truncate">
              Kora Sohbet
            </div>
            <div className="text-[11px] text-zinc-400 leading-tight truncate">
              Mesajlar & Stüdyo Ses
            </div>
          </div>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              onOpenCreateGroup();
              onCloseMobile?.();
            }}
            title="Yeni grup kur"
            aria-label="Yeni grup kur"
            className="p-2 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] hover:bg-[var(--kora-accent)] hover:border-[var(--kora-accent)] hover:text-[var(--kora-accent-fg)] text-zinc-200 transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenAddFriend();
              onCloseMobile?.();
            }}
            title="Arkadaş ekle"
            aria-label="Arkadaş ekle"
            className="p-2 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] hover:bg-[var(--kora-accent)] hover:border-[var(--kora-accent)] hover:text-[var(--kora-accent-fg)] text-zinc-200 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
          </button>
          {mobileOpen && onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Menüyü kapat"
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] lg:hidden cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Search / Quick Start DM */}
      <div className="px-3 pt-3 pb-2 shrink-0 space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Sohbet, grup veya @kullanıcı ara..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] focus:border-[var(--kora-accent)] focus:outline-none text-xs text-white placeholder:text-zinc-500"
          />
        </div>
        {filter.trim().replace(/^@/, '').length >= 3 && (
          <button
            type="button"
            disabled={startingByHandle}
            onClick={() => void handleQuickStartByUsername()}
            className="w-full px-3 py-2 rounded-xl bg-[var(--kora-accent-soft)] hover:bg-[var(--kora-accent)]/25 border border-[var(--kora-accent)]/35 text-[var(--kora-accent)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>
              {startingByHandle ? 'Açılıyor...' : `@${filter.trim().replace(/^@/, '')} ile sohbet aç`}
            </span>
          </button>
        )}
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-5">
        {/* Friends Primary Nav */}
        <button
          type="button"
          onClick={() => {
            onSelectFriends();
            onCloseMobile?.();
          }}
          className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer ${
            friendsViewActive && !voiceStageActive
              ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] font-bold'
              : 'bg-[var(--kora-surface)] border border-[var(--kora-hairline)] text-zinc-200 hover:border-white/20 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4" />
            <span className="text-xs font-bold">Arkadaşlar</span>
          </div>
          <div className="flex items-center gap-1.5">
            {pendingIncomingCount > 0 ? (
              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold font-mono-nums">
                {pendingIncomingCount}
              </span>
            ) : (
              <span
                className={`text-[10px] font-mono-nums ${
                  friendsViewActive && !voiceStageActive ? 'text-[var(--kora-accent-fg)] opacity-80' : 'text-zinc-400'
                }`}
              >
                {acceptedOnlineFriends} çevrimiçi
              </span>
            )}
          </div>
        </button>

        {/* Groups Section */}
        <section className="space-y-1.5">
          <div className="px-2 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Gruplar ({groupThreads.length})
            </span>
            <button
              type="button"
              onClick={() => {
                onOpenCreateGroup();
                onCloseMobile?.();
              }}
              className="text-[10px] font-semibold text-[var(--kora-accent)] hover:underline cursor-pointer"
            >
              + Grup Kur
            </button>
          </div>
          {groupThreads.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                onOpenCreateGroup();
                onCloseMobile?.();
              }}
              className="w-full px-3 py-3 rounded-xl border border-dashed border-[var(--kora-hairline)] hover:border-[var(--kora-accent)]/50 text-left text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
            >
              Arkadaşlarınla bir grup sohbeti kur ve birlikte sese gir.
            </button>
          ) : (
            <div className="space-y-1">{groupThreads.map(renderThreadRow)}</div>
          )}
        </section>

        {/* Direct Messages Section */}
        <section className="space-y-1.5">
          <div className="px-2 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Direkt Mesajlar ({directThreads.length})
            </span>
            <button
              type="button"
              onClick={() => {
                onOpenAddFriend();
                onCloseMobile?.();
              }}
              className="text-[10px] font-semibold text-[var(--kora-accent)] hover:underline cursor-pointer"
            >
              + Arkadaş Ekle
            </button>
          </div>
          {directThreads.length === 0 ? (
            <div className="px-3 py-4 rounded-xl bg-[var(--kora-canvas)]/70 border border-[var(--kora-hairline)] text-[11px] text-zinc-400 text-center">
              Henüz direkt mesaj yok. Arkadaş ekleyerek hemen konuşmaya başla.
            </div>
          ) : (
            <div className="space-y-1">{directThreads.map(renderThreadRow)}</div>
          )}
        </section>
      </div>

      {/* Active Voice Call Mini Card */}
      {activeVoiceChannel && (
        <div className="mx-2.5 mb-2 p-2.5 rounded-2xl bg-[var(--kora-secondary-soft)]/70 border border-[var(--kora-secondary)]/40 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenVoiceStage();
                onCloseMobile?.();
              }}
              className="text-left min-w-0 flex-1 cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--kora-secondary)]">
                <span className="w-2 h-2 rounded-full bg-[var(--kora-secondary)] animate-pulse shrink-0" />
                <span>
                  {voiceConnectionState === 'connecting'
                    ? 'Bağlanıyor...'
                    : voiceConnectionState === 'reconnecting'
                      ? 'Yeniden bağlanıyor...'
                      : 'Ses Bağlı'}
                </span>
              </div>
              <div className="text-xs font-semibold text-white truncate">
                {activeVoiceChannel.name}
              </div>
            </button>
            <button
              type="button"
              onClick={onLeaveVoice}
              title="Görüşmeden ayrıl"
              aria-label="Görüşmeden ayrıl"
              className="p-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white transition-colors cursor-pointer shrink-0"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleSelfMonitor}
              className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                selfMonitor
                  ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                  : 'bg-black/25 text-zinc-200 hover:bg-black/40'
              }`}
            >
              <Volume2 className="w-3 h-3" />
              <span>{selfMonitor ? 'Sesimi Duy: Açık' : 'Sesimi Duy'}</span>
            </button>
            <button
              type="button"
              onClick={onCycleVoiceTone}
              title="Stüdyo ses tonunu değiştir"
              className="py-1.5 px-2.5 rounded-lg bg-black/25 hover:bg-black/40 text-[var(--kora-accent)] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>{toneDef.shortLabel}</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact User Dock */}
      <div className="px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] border-t border-[var(--kora-hairline)] bg-[var(--kora-header)] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenSettings('profile');
            onCloseMobile?.();
          }}
          className="flex items-center gap-2 min-w-0 flex-1 text-left hover:bg-white/[0.05] p-1 rounded-xl transition-colors cursor-pointer"
        >
          <Avatar
            name={currentUser.displayName}
            avatarUrl={currentUser.avatarUrl}
            size="sm"
            online
            showPresence
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">{currentUser.displayName}</div>
            <div className="text-[10px] text-zinc-400 truncate flex items-center gap-1">
              <span>@{currentUser.username}</span>
              {activeVoiceChannel && !muted && !deafened && localMicLevel > 4 && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--kora-secondary)] inline-block" />
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Mikrofonu aç' : 'Mikrofonu kapat'}
            title={muted ? 'Mikrofonu aç' : 'Mikrofonu kapat'}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              muted
                ? 'bg-rose-500/20 text-rose-300'
                : 'text-zinc-300 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleDeafen}
            aria-label={deafened ? 'Kulaklığı aç' : 'Kulaklığı kapat'}
            title={deafened ? 'Kulaklığı aç' : 'Kulaklığı kapat'}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              deafened
                ? 'bg-rose-500/20 text-rose-300'
                : 'text-zinc-300 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenSettings('voice');
              onCloseMobile?.();
            }}
            aria-label="Ses ve profil ayarları"
            title="Ayarlar"
            className="p-2 rounded-xl text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:flex h-full shrink-0">{sidebarContent}</div>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden bg-black/65 backdrop-blur-xs"
          onClick={onCloseMobile}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
