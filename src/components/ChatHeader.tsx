import {
  AudioLines,
  BarChart3,
  Command,
  Compass,
  Film,
  Lock,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  PanelLeft,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { ActiveVoiceChannelInfo } from '../hooks/useVoiceChat';
import type {
  AppLanguage,
  Channel,
  DmThread,
  KoraColorPalette,
  PresenceStatus,
  UserProfile,
} from '../types/chat';
import { Avatar } from './Avatar';
import { FloatingProfileBar } from './FloatingProfileBar';
import { PWAInstallButton } from './PWAInstallButton';
import type { SettingsTabId } from './SettingsModal';

interface ChatHeaderProps {
  activeMode: 'dm' | 'server' | 'explore';
  dmSubView?: 'friends' | 'thread';
  channel: Channel | null;
  dmThread: DmThread | null;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  showMemberSidebar: boolean;
  onToggleMemberSidebar: () => void;
  hideMemberToggle?: boolean;
  leftPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  discordDockedDesktop?: boolean;
  canManageChannels?: boolean;
  onOpenChannelSettings?: () => void;
  onOpenQuickSwitcher?: () => void;
  activeVoiceChannel?: ActiveVoiceChannelInfo | null;
  voiceStageOpen?: boolean;
  onOpenVoiceStage?: () => void;
  currentUser?: UserProfile | null;
  wsConnected?: boolean;
  language?: AppLanguage;
  colorPalette?: KoraColorPalette;
  showFloatingQuickActions?: boolean;
  voiceMuted?: boolean;
  voiceDeafened?: boolean;
  onToggleVoiceMute?: () => void;
  onToggleVoiceDeafen?: () => void;
  onSelectPalette?: (palette: KoraColorPalette) => void;
  onSelectLanguage?: (lang: AppLanguage) => void;
  onChangePresence?: (status: PresenceStatus) => Promise<void> | void;
  onOpenQuickProfile?: () => void;
  onOpenSettingsModal?: (tab?: SettingsTabId) => void;
}

function renderChannelHeaderIcon(type: Channel['type']) {
  if (type === 'media') return <Film className="w-4 h-4 text-[var(--kora-accent)]" />;
  if (type === 'announcement') return <Megaphone className="w-4 h-4 text-[var(--kora-accent)]" />;
  if (type === 'poll') return <BarChart3 className="w-4 h-4 text-[var(--kora-secondary)]" />;
  if (type === 'forum') return <MessagesSquare className="w-4 h-4 text-[var(--kora-accent)]" />;
  return <MessageSquareText className="w-4 h-4 text-[var(--kora-accent)]" />;
}

export function ChatHeader({
  activeMode,
  dmSubView = 'thread',
  channel,
  dmThread,
  searchQuery,
  onChangeSearchQuery,
  showMemberSidebar,
  onToggleMemberSidebar,
  hideMemberToggle = false,
  leftPanelOpen,
  onToggleLeftPanel,
  discordDockedDesktop = false,
  canManageChannels = false,
  onOpenChannelSettings,
  onOpenQuickSwitcher,
  activeVoiceChannel,
  voiceStageOpen = false,
  onOpenVoiceStage,
  currentUser,
  wsConnected = false,
  language = 'tr',
  colorPalette = 'cobalt',
  showFloatingQuickActions = true,
  voiceMuted = false,
  voiceDeafened = false,
  onToggleVoiceMute,
  onToggleVoiceDeafen,
  onSelectPalette,
  onSelectLanguage,
  onChangePresence,
  onOpenQuickProfile,
  onOpenSettingsModal,
}: ChatHeaderProps) {
  const showSearchInput =
    !voiceStageOpen &&
    activeMode !== 'explore' &&
    ((activeMode === 'server' &&
      (channel?.type === 'text' || channel?.type === 'media' || channel?.type === 'announcement')) ||
      (activeMode === 'dm' && dmSubView === 'thread' && Boolean(dmThread)));

  return (
    <header className="h-14 px-3.5 sm:px-5 border-b border-[var(--kora-hairline)] bg-[var(--kora-header)]/92 backdrop-blur-xl flex items-center justify-between gap-2.5 sm:gap-4 shrink-0 relative z-20">
      {/* Left title & topic */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        {!leftPanelOpen && (
          <button
            type="button"
            onClick={onToggleLeftPanel}
            aria-label="Sunucu ve kanal panelini aç"
            aria-expanded={false}
            title="Sunucu ve kanalları aç (Ctrl+B)"
            className={`p-2 -ml-1 rounded-xl transition-all active:scale-90 shrink-0 text-zinc-300 hover:text-white hover:bg-white/10 ${
              discordDockedDesktop ? 'md:hidden' : ''
            }`}
          >
            <PanelLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        )}

        {activeMode === 'explore' ? (
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-7 h-7 rounded-lg bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/30 flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4 text-[var(--kora-secondary)]" />
            </span>
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
              Öne Çıkarılanlar
            </h1>
            <span className="hidden md:inline text-zinc-600 shrink-0" aria-hidden="true">
              ·
            </span>
            <p className="hidden md:block text-xs text-zinc-400 truncate">
              Toplulukları keşfet ve tek tıkla katıl
            </p>
          </div>
        ) : activeMode === 'server' && channel ? (
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-7 h-7 rounded-lg bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] flex items-center justify-center shrink-0">
              {renderChannelHeaderIcon(channel.type)}
            </span>
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate max-w-[140px] sm:max-w-[240px] shrink-0">
              {channel.name}
            </h1>
            {channel.readOnly && channel.type !== 'voice' && (
              <span
                title={t(language, 'readOnlyBadge')}
                className="text-[11px] font-medium text-[var(--kora-accent)] inline-flex items-center gap-1 shrink-0"
              >
                <span className="text-zinc-600" aria-hidden="true">·</span>
                <Lock className="w-3 h-3" />
                <span className="hidden sm:inline">{t(language, 'readOnlyBadge')}</span>
              </span>
            )}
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
            <span className="w-7 h-7 rounded-lg bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/30 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-[var(--kora-secondary)]" />
            </span>
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
              {t(language, 'friendsLabel')}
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
            <span className="hidden sm:inline text-xs text-zinc-500 whitespace-nowrap">
              @{dmThread.peer.username}
            </span>
          </div>
        ) : (
          <h1 className="font-display text-sm font-bold text-white truncate">
            {t(language, 'dmHeading')}
          </h1>
        )}
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {activeVoiceChannel && !voiceStageOpen && onOpenVoiceStage && (
          <button
            type="button"
            onClick={onOpenVoiceStage}
            className="px-2.5 py-1.5 rounded-xl bg-[var(--kora-secondary-soft)] hover:opacity-90 border border-[var(--kora-secondary)]/35 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <AudioLines className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
            <span className="hidden sm:inline">{t(language, 'voiceRoomBtn')}</span>
          </button>
        )}

        {/* Quick Switcher (Ctrl+K) */}
        {onOpenQuickSwitcher && (
          <button
            type="button"
            data-testid="header-quick-switcher-btn"
            onClick={onOpenQuickSwitcher}
            aria-label="Hızlı Geçiş (Ctrl+K)"
            title="Hızlı Geçiş (Ctrl+K)"
            className="px-2.5 py-1.5 rounded-xl bg-[var(--kora-canvas)] hover:bg-white/[0.07] border border-[var(--kora-hairline)] text-xs text-zinc-400 hover:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Command className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
            <span className="hidden xl:inline font-medium">Hızlı Geçiş</span>
            <kbd className="hidden xl:inline text-[10px] font-mono-nums text-zinc-500">Ctrl+K</kbd>
          </button>
        )}

        {/* Search input */}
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
                className="absolute right-2 text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Channel Settings button for authorized server managers */}
        {activeMode === 'server' &&
          channel &&
          !voiceStageOpen &&
          canManageChannels &&
          onOpenChannelSettings && (
            <button
              type="button"
              onClick={onOpenChannelSettings}
              aria-label="Kanal ayarları"
              title="Kanal Ayarları"
              data-testid="header-channel-settings-btn"
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-all active:scale-90 shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

        {/* Install PWA / Android */}
        <PWAInstallButton />

        {/* Toggle member sidebar (hidden in Kora Topluluk & Explore mode) */}
        {!hideMemberToggle &&
          activeMode !== 'explore' &&
          (activeMode === 'server' || dmSubView === 'thread') &&
          !voiceStageOpen && (
            <button
              type="button"
              onClick={onToggleMemberSidebar}
              aria-label={
                activeMode === 'server'
                  ? t(language, 'membersHeading')
                  : t(language, 'chatInfoHeading')
              }
              aria-pressed={showMemberSidebar}
              title={
                activeMode === 'server'
                  ? t(language, 'membersHeading')
                  : t(language, 'chatInfoHeading')
              }
              className={`p-2 rounded-xl transition-all active:scale-90 whitespace-nowrap shrink-0 cursor-pointer ${
                showMemberSidebar
                  ? 'bg-[var(--kora-elevated)] text-[var(--kora-accent)] border border-[var(--kora-hairline)]'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              <Users className="w-4 h-4" />
            </button>
          )}

        {/* Floating Header Pill when Sidebar is collapsed */}
        {currentUser && !leftPanelOpen && onOpenSettingsModal && onSelectPalette && onSelectLanguage && (
          <div className={discordDockedDesktop ? 'md:hidden' : ''}>
            <FloatingProfileBar
              currentUser={currentUser}
              wsConnected={wsConnected}
              language={language}
              colorPalette={colorPalette}
              showQuickActions={showFloatingQuickActions}
              variant="header-pill"
              inVoice={Boolean(activeVoiceChannel)}
              voiceMuted={voiceMuted}
              voiceDeafened={voiceDeafened}
              onToggleVoiceMute={onToggleVoiceMute}
              onToggleVoiceDeafen={onToggleVoiceDeafen}
              onSelectPalette={onSelectPalette}
              onSelectLanguage={onSelectLanguage}
              onChangePresence={onChangePresence}
              onOpenQuickProfile={onOpenQuickProfile}
              onOpenSettingsModal={onOpenSettingsModal}
            />
          </div>
        )}
      </div>
    </header>
  );
}
