import {
  AudioLines,
  Menu,
  Phone,
  Search,
  Users,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { ActiveVoiceChannelInfo } from '../hooks/useVoiceChat';
import type { AppLanguage, DmThread } from '../types/chat';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface ChatHeaderProps {
  dmSubView: 'friends' | 'thread';
  dmThread: DmThread | null;
  activeCallCount?: number;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  onToggleMobileMenu: () => void;
  onStartVoiceCall?: (thread: DmThread) => void;
  onOpenGroupMembers?: () => void;
  activeVoiceChannel?: ActiveVoiceChannelInfo | null;
  voiceStageOpen?: boolean;
  onOpenVoiceStage?: () => void;
  language?: AppLanguage;
}

export function ChatHeader({
  dmSubView,
  dmThread,
  activeCallCount = 0,
  searchQuery,
  onChangeSearchQuery,
  onToggleMobileMenu,
  onStartVoiceCall,
  onOpenGroupMembers,
  activeVoiceChannel,
  voiceStageOpen = false,
  onOpenVoiceStage,
  language = 'tr',
}: ChatHeaderProps) {
  const showSearchInput = !voiceStageOpen && dmSubView === 'thread' && Boolean(dmThread);
  const isThreadInMyCall = Boolean(dmThread && activeVoiceChannel?.id === dmThread.id);

  return (
    <header className="h-14 px-3.5 sm:px-5 border-b border-[var(--kora-hairline)] bg-[var(--kora-header)]/95 backdrop-blur-xl flex items-center justify-between gap-2.5 sm:gap-4 shrink-0 relative z-20">
      {/* Left title & identity */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          aria-label="Sohbet menüsünü aç"
          className="p-2 -ml-1 rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 lg:hidden cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        {dmSubView === 'friends' ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/30 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-[var(--kora-secondary)]" />
            </span>
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
              {t(language, 'friendsLabel')}
            </h1>
          </div>
        ) : dmThread ? (
          <div className="flex items-center gap-2.5 min-w-0">
            {dmThread.isGroup ? (
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--kora-accent-fg)] shrink-0"
                style={{ backgroundColor: dmThread.groupAvatarColor || 'var(--kora-accent)' }}
              >
                <Users className="w-4 h-4" />
              </div>
            ) : (
              <Avatar
                name={dmThread.peer.displayName}
                avatarUrl={dmThread.peer.avatarUrl}
                size="sm"
                online={dmThread.peer.online}
                presenceStatus={dmThread.peer.presenceStatus}
                showPresence
              />
            )}
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-white truncate leading-tight">
                {dmThread.isGroup ? dmThread.groupName || 'Grup Sohbeti' : dmThread.peer.displayName}
              </h1>
              <div className="text-[11px] text-zinc-400 truncate leading-tight">
                {dmThread.isGroup
                  ? `${dmThread.participantIds?.length ?? dmThread.participantProfiles?.length ?? 2} üye`
                  : `@${dmThread.peer.username}${dmThread.peer.online ? ' · Çevrimiçi' : ''}`}
              </div>
            </div>
          </div>
        ) : (
          <h1 className="font-display text-sm font-bold text-white truncate">
            {t(language, 'dmHeading')}
          </h1>
        )}
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {dmSubView === 'thread' && dmThread && onStartVoiceCall && (
          <button
            type="button"
            data-testid="header-voice-call-btn"
            onClick={() => onStartVoiceCall(dmThread)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isThreadInMyCall || activeCallCount > 0
                ? 'bg-[var(--kora-secondary)] text-[var(--kora-secondary-fg)] hover:opacity-90'
                : 'bg-[var(--kora-accent-soft)] border border-[var(--kora-accent-ring)] text-[var(--kora-accent)] hover:bg-[var(--kora-accent)] hover:text-[var(--kora-accent-fg)]'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isThreadInMyCall
                ? 'Sahneye Dön'
                : activeCallCount > 0
                  ? `Sese Katıl (${activeCallCount})`
                  : 'Sesli Ara'}
            </span>
          </button>
        )}

        {dmSubView === 'thread' && dmThread?.isGroup && onOpenGroupMembers && (
          <button
            type="button"
            data-testid="header-group-members-btn"
            onClick={onOpenGroupMembers}
            title="Grup üyeleri ve ayarları"
            aria-label="Grup üyeleri ve ayarları"
            className="p-2 rounded-xl bg-[var(--kora-canvas)] hover:bg-white/[0.08] border border-[var(--kora-hairline)] text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4" />
          </button>
        )}

        {activeVoiceChannel && !voiceStageOpen && !isThreadInMyCall && onOpenVoiceStage && (
          <button
            type="button"
            onClick={onOpenVoiceStage}
            className="px-2.5 py-1.5 rounded-xl bg-[var(--kora-secondary-soft)] hover:opacity-90 border border-[var(--kora-secondary)]/35 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <AudioLines className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
            <span className="hidden sm:inline">Görüşmeye Dön</span>
          </button>
        )}

        {showSearchInput && (
          <div className="hidden lg:flex items-center relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              aria-label={t(language, 'searchMessagesPlaceholder')}
              placeholder={t(language, 'searchMessagesPlaceholder')}
              className="w-36 focus:w-48 transition-all pl-8 pr-7 py-1.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearchQuery('')}
                aria-label="Aramayı temizle"
                className="absolute right-2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <PWAInstallButton />
      </div>
    </header>
  );
}
