import {
  AudioLines,
  BarChart3,
  Film,
  LayoutGrid,
  Megaphone,
  MessageSquare,
  MessagesSquare,
  MessageSquareText,
  PanelLeft,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { ActiveVoiceChannelInfo } from '../hooks/useVoiceChat';
import type { Channel, DmThread } from '../types/chat';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface ChatHeaderProps {
  activeMode: 'dm' | 'server';
  dmSubView?: 'friends' | 'thread';
  channel: Channel | null;
  dmThread: DmThread | null;
  viewMode: 'chat' | 'media';
  onChangeViewMode: (mode: 'chat' | 'media') => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  showMemberSidebar: boolean;
  onToggleMemberSidebar: () => void;
  leftPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  mediaCount: number;
  activeVoiceChannel?: ActiveVoiceChannelInfo | null;
  voiceStageOpen?: boolean;
  onOpenVoiceStage?: () => void;
}

function renderChannelHeaderIcon(type: Channel['type']) {
  if (type === 'media') return <Film className="w-4 h-4 text-[#E8A33D]" />;
  if (type === 'announcement') return <Megaphone className="w-4 h-4 text-[#E8A33D]" />;
  if (type === 'poll') return <BarChart3 className="w-4 h-4 text-[#2EC486]" />;
  if (type === 'forum') return <MessagesSquare className="w-4 h-4 text-[#38BDF8]" />;
  return <MessageSquareText className="w-4 h-4 text-[#E8A33D]" />;
}

export function ChatHeader({
  activeMode,
  dmSubView = 'thread',
  channel,
  dmThread,
  viewMode,
  onChangeViewMode,
  searchQuery,
  onChangeSearchQuery,
  showMemberSidebar,
  onToggleMemberSidebar,
  leftPanelOpen,
  onToggleLeftPanel,
  mediaCount,
  activeVoiceChannel,
  voiceStageOpen = false,
  onOpenVoiceStage,
}: ChatHeaderProps) {
  const showServerMediaToggle =
    activeMode === 'server' &&
    !voiceStageOpen &&
    Boolean(channel) &&
    (channel?.type === 'text' || channel?.type === 'media' || channel?.type === 'announcement');

  const showSearchInput =
    !voiceStageOpen &&
    ((activeMode === 'server' &&
      (channel?.type === 'text' || channel?.type === 'media' || channel?.type === 'announcement')) ||
      (activeMode === 'dm' && dmSubView === 'thread' && Boolean(dmThread)));

  return (
    <header className="h-14 px-4 border-b border-white/[0.08] bg-[#121418] flex items-center justify-between gap-4 shrink-0">
      {/* Left title & topic */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {!leftPanelOpen && (
          <button
            type="button"
            onClick={onToggleLeftPanel}
            aria-label="Sunucu ve kanal panelini aç"
            aria-expanded={false}
            title="Sunucu ve kanalları aç (Ctrl+B)"
            className="p-2 -ml-2 rounded-xl transition-all active:scale-90 shrink-0 text-zinc-300 hover:text-white hover:bg-white/10"
          >
            <PanelLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        )}

        {activeMode === 'server' && channel ? (
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-7 h-7 rounded-lg bg-[#1A1D24] border border-white/[0.08] flex items-center justify-center shrink-0">
              {renderChannelHeaderIcon(channel.type)}
            </span>
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate max-w-[160px] sm:max-w-[220px] shrink-0">
              {channel.name}
            </h1>
            {channel.topic && (
              <>
                <span className="hidden xl:inline text-zinc-600 shrink-0" aria-hidden="true">
                  ·
                </span>
                <p className="hidden xl:block text-xs text-zinc-400 truncate min-w-0 flex-1">
                  {channel.topic}
                </p>
              </>
            )}
          </div>
        ) : activeMode === 'dm' && dmSubView === 'friends' ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#2EC486]/15 border border-[#2EC486]/30 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-[#2EC486]" />
            </span>
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
              Arkadaşlar
            </h1>
          </div>
        ) : dmThread ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar
              name={dmThread.peer.displayName}
              avatarUrl={dmThread.peer.avatarUrl}
              size="sm"
              online={dmThread.peer.online}
              presenceStatus={dmThread.peer.presenceStatus}
              showPresence
            />
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {dmThread.peer.displayName}
              </h1>
            </div>
            <span className="hidden sm:inline text-xs text-zinc-400 whitespace-nowrap">
              @{dmThread.peer.username}
            </span>
          </div>
        ) : (
          <h1 className="font-display text-sm font-bold text-white truncate">Direkt Mesajlar</h1>
        )}
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {activeVoiceChannel && !voiceStageOpen && onOpenVoiceStage && (
          <button
            type="button"
            onClick={onOpenVoiceStage}
            className="px-2.5 py-1.5 rounded-xl bg-[#2EC486]/15 hover:bg-[#2EC486]/25 border border-[#2EC486]/35 text-xs font-semibold text-[#7CE5B5] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <AudioLines className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ses Odası</span>
          </button>
        )}

        {/* View mode toggle: ONLY in server text/media/announcement channels (never in DM) */}
        {showServerMediaToggle && (
          <div
            role="tablist"
            aria-label="Görünüm modu"
            className="flex items-center gap-1 p-1 bg-[#0C0D10] rounded-xl border border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'chat'}
              onClick={() => onChangeViewMode('chat')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap shrink-0 ${
                viewMode === 'chat'
                  ? 'bg-[#E8A33D] text-[#0C0D10]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Sohbet</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'media'}
              onClick={() => onChangeViewMode('media')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap shrink-0 ${
                viewMode === 'media'
                  ? 'bg-[#E8A33D] text-[#0C0D10]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="sm:hidden">Medya</span>
              <span className="hidden sm:inline">Medya Akışı</span>
              {mediaCount > 0 && (
                <span
                  className={`font-mono-nums text-[11px] ${
                    viewMode === 'media' ? 'text-[#0C0D10]/80' : 'text-zinc-400'
                  }`}
                >
                  ({mediaCount})
                </span>
              )}
            </button>
          </div>
        )}

        {/* Search input */}
        {showSearchInput && (
          <div className="hidden lg:flex items-center relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              aria-label="Mesajlarda ara"
              placeholder="Mesaj ara..."
              className="w-32 focus:w-44 transition-all pl-8 pr-7 py-1.5 rounded-xl bg-[#0C0D10] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearchQuery('')}
                aria-label="Aramayı temizle"
                className="absolute right-2 text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Install PWA */}
        <PWAInstallButton />

        {/* Toggle member sidebar */}
        {(activeMode === 'server' || dmSubView === 'thread') && !voiceStageOpen && (
          <button
            type="button"
            onClick={onToggleMemberSidebar}
            aria-label={
              activeMode === 'server'
                ? 'Sunucu üyelerini aç veya kapat'
                : 'Sohbet bilgilerini aç veya kapat'
            }
            aria-pressed={showMemberSidebar}
            title={activeMode === 'server' ? 'Sunucu Üyeleri' : 'Sohbet Bilgileri'}
            className={`p-2 rounded-xl transition-all active:scale-90 whitespace-nowrap shrink-0 ${
              showMemberSidebar
                ? 'bg-[#21242D] text-[#F5C56B]'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.07]'
            }`}
          >
            <Users className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
}
