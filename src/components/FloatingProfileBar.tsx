import { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  Globe,
  HeadphoneOff,
  Headphones,
  Lock,
  Mic,
  MicOff,
  Palette,
  Settings,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getStatusLabel, LANGUAGE_OPTIONS, t } from '../i18n/translations';
import type {
  AppLanguage,
  KoraColorPalette,
  PresenceStatus,
  UserProfile,
} from '../types/chat';
import { isAdminEmail, KORA_COLOR_PALETTES } from '../utils/chatLogic';
import { Avatar } from './Avatar';
import type { SettingsTabId } from './SettingsModal';

interface FloatingProfileBarProps {
  currentUser: UserProfile;
  wsConnected: boolean;
  language: AppLanguage;
  colorPalette: KoraColorPalette;
  showQuickActions?: boolean;
  variant?: 'sidebar-dock' | 'header-pill';
  inVoice?: boolean;
  voiceMuted?: boolean;
  voiceDeafened?: boolean;
  onToggleVoiceMute?: () => void;
  onToggleVoiceDeafen?: () => void;
  onSelectPalette: (palette: KoraColorPalette) => void;
  onSelectLanguage: (lang: AppLanguage) => void;
  onChangePresence?: (status: PresenceStatus) => Promise<void> | void;
  onOpenQuickProfile?: () => void;
  onOpenSettingsModal: (tab?: SettingsTabId) => void;
}

const PRESENCE_ITEMS: Array<{ value: PresenceStatus; dotClass: string }> = [
  { value: 'online', dotClass: 'bg-emerald-400' },
  { value: 'busy', dotClass: 'bg-amber-400' },
  { value: 'dnd', dotClass: 'bg-rose-500' },
  { value: 'invisible', dotClass: 'bg-zinc-500' },
];

export function FloatingProfileBar({
  currentUser,
  wsConnected,
  language,
  colorPalette,
  showQuickActions = true,
  variant = 'sidebar-dock',
  inVoice = false,
  voiceMuted = false,
  voiceDeafened = false,
  onToggleVoiceMute,
  onToggleVoiceDeafen,
  onSelectPalette,
  onSelectLanguage,
  onChangePresence,
  onOpenQuickProfile,
  onOpenSettingsModal,
}: FloatingProfileBarProps) {
  const [trayOpen, setTrayOpen] = useState(false);
  const [presenceBusy, setPresenceBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activePresence: PresenceStatus = currentUser.presenceStatus || 'online';
  const statusDisplay = currentUser.customStatus
    ? `${currentUser.statusEmoji ? `${currentUser.statusEmoji} ` : ''}${currentUser.customStatus}`
    : currentUser.profileTitle
      ? currentUser.profileTitle
      : getStatusLabel(language, activePresence);

  useEffect(() => {
    if (!trayOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTrayOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const el = containerRef.current;
      if (el && !el.contains(e.target as Node)) {
        setTrayOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [trayOpen]);

  const handlePresencePick = async (status: PresenceStatus) => {
    if (!onChangePresence || presenceBusy || status === activePresence) return;
    setPresenceBusy(true);
    try {
      await onChangePresence(status);
    } finally {
      setPresenceBusy(false);
    }
  };

  const renderFloatingStudioTray = (placement: 'above' | 'below') => (
    <AnimatePresence>
      {trayOpen && (
        <motion.div
          role="dialog"
          aria-label={t(language, 'floatingQuickStudio')}
          data-testid="floating-studio-popover"
          initial={{ opacity: 0, y: placement === 'above' ? 10 : -10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: placement === 'above' ? 8 : -8, scale: 0.97 }}
          transition={{ duration: 0.16 }}
          className={`absolute z-40 w-[296px] max-w-[calc(100vw-24px)] rounded-2xl bg-[var(--kora-surface)]/95 backdrop-blur-2xl border border-[var(--kora-hairline)] shadow-[0_24px_64px_-14px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.04)] p-3.5 space-y-3 ${
            placement === 'above'
              ? 'bottom-full left-0 right-0 mx-auto mb-2.5'
              : 'top-full right-0 mt-2.5'
          }`}
        >
          {/* Mini User Banner Header */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                name={currentUser.displayName}
                avatarUrl={currentUser.avatarUrl}
                size="sm"
                online={wsConnected && activePresence !== 'invisible'}
                presenceStatus={activePresence}
                showPresence
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-[11px] text-zinc-400 truncate">
                  @{currentUser.username}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTrayOpen(false);
                if (onOpenQuickProfile) onOpenQuickProfile();
                else onOpenSettingsModal('profile');
              }}
              className="px-2.5 py-1 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {t(language, 'floatingQuickProfile')}
            </button>
          </div>

          {/* Presence Switcher */}
          {onChangePresence && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <UserCheck className="w-3 h-3 text-[var(--kora-secondary)]" />
                <span>{t(language, 'floatingStatusTitle')}</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {PRESENCE_ITEMS.map((item) => {
                  const active = activePresence === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      disabled={presenceBusy}
                      onClick={() => void handlePresencePick(item.value)}
                      className={`px-2 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white'
                          : 'border-white/[0.08] bg-[var(--kora-canvas)]/70 text-zinc-300 hover:text-white hover:border-white/20'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`} />
                      <span className="truncate">{getStatusLabel(language, item.value)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Vibrant Palette Quick Switcher */}
          {showQuickActions && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Palette className="w-3 h-3 text-[var(--kora-accent)]" />
                  <span>{t(language, 'floatingPaletteTitle')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTrayOpen(false);
                    onOpenSettingsModal('appearance');
                  }}
                  className="text-[10px] font-semibold text-[var(--kora-accent)] hover:underline cursor-pointer"
                >
                  {t(language, 'floatingThemeBadge')}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {KORA_COLOR_PALETTES.map((pal) => {
                  const active = pal.id === colorPalette;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      data-testid={`floating-palette-${pal.id}`}
                      onClick={() => onSelectPalette(pal.id)}
                      title={pal.names[language]}
                      aria-label={pal.names[language]}
                      aria-pressed={active}
                      className={`h-8 rounded-xl border flex items-center justify-center gap-0.5 p-1 transition-all cursor-pointer ${
                        active
                          ? 'border-white ring-2 ring-[var(--kora-accent)] scale-105 bg-[var(--kora-elevated)]'
                          : 'border-white/12 bg-[var(--kora-canvas)] hover:border-white/30'
                      }`}
                    >
                      <span
                        className="w-2.5 h-4 rounded-l-md"
                        style={{ backgroundColor: pal.accent }}
                      />
                      <span
                        className="w-2.5 h-4 rounded-r-md"
                        style={{ backgroundColor: pal.secondary }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Language Switcher */}
          {showQuickActions && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Globe className="w-3 h-3 text-[var(--kora-accent)]" />
                  <span>{t(language, 'floatingLanguageTitle')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTrayOpen(false);
                    onOpenSettingsModal('language');
                  }}
                  className="text-[10px] font-semibold text-[var(--kora-accent)] hover:underline cursor-pointer"
                >
                  {LANGUAGE_OPTIONS.find((l) => l.code === language)?.nativeName}
                </button>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = opt.code === language;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      data-testid={`floating-lang-${opt.code}`}
                      onClick={() => onSelectLanguage(opt.code)}
                      title={opt.nativeName}
                      aria-label={opt.nativeName}
                      aria-pressed={active}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                          : 'bg-[var(--kora-canvas)] text-zinc-300 hover:text-white border border-white/[0.08]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Footer Actions */}
          <div className="pt-2 border-t border-white/[0.08] flex items-center gap-1.5">
            {inVoice && onToggleVoiceMute && onToggleVoiceDeafen && (
              <>
                <button
                  type="button"
                  onClick={onToggleVoiceMute}
                  className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                    voiceMuted
                      ? 'bg-rose-500/20 border-rose-500/35 text-rose-200'
                      : 'bg-[var(--kora-canvas)] border-white/10 text-zinc-300 hover:text-white'
                  }`}
                  title={voiceMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}
                >
                  {voiceMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onToggleVoiceDeafen}
                  className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                    voiceDeafened
                      ? 'bg-rose-500/20 border-rose-500/35 text-rose-200'
                      : 'bg-[var(--kora-canvas)] border-white/10 text-zinc-300 hover:text-white'
                  }`}
                  title={voiceDeafened ? 'Kulaklığı Aç' : 'Kulaklığı Kapat'}
                >
                  {voiceDeafened ? (
                    <HeadphoneOff className="w-3.5 h-3.5" />
                  ) : (
                    <Headphones className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setTrayOpen(false);
                onOpenSettingsModal('profile');
              }}
              className="flex-1 py-2 px-3 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.08] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
              <span>{t(language, 'floatingFullSettings')}</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (variant === 'header-pill') {
    return (
      <div ref={containerRef} className="relative shrink-0">
        {renderFloatingStudioTray('below')}

        <div
          data-testid="floating-header-profile-pill"
          className="flex items-center gap-1 p-1 rounded-full kora-floating-dock backdrop-blur-xl"
        >
          <button
            type="button"
            onClick={() =>
              onOpenQuickProfile ? onOpenQuickProfile() : onOpenSettingsModal('profile')
            }
            aria-label={t(language, 'floatingQuickProfile')}
            className="flex items-center gap-2 pl-1 pr-2 py-0.5 rounded-full hover:bg-white/[0.07] transition-colors cursor-pointer"
          >
            <Avatar
              name={currentUser.displayName}
              avatarUrl={currentUser.avatarUrl}
              size="xs"
              online={wsConnected && activePresence !== 'invisible'}
              presenceStatus={activePresence}
              showPresence
            />
            <span className="hidden sm:inline text-xs font-semibold text-white max-w-[90px] truncate">
              {currentUser.displayName}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTrayOpen((v) => !v)}
            aria-label={t(language, 'floatingQuickStudio')}
            aria-expanded={trayOpen}
            title={t(language, 'floatingQuickStudio')}
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              trayOpen
                ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSettingsModal('profile')}
            aria-label={t(language, 'settingsTitle')}
            title={t(language, 'settingsTitle')}
            className="p-1.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative mx-2.5 mb-2.5 shrink-0">
      {renderFloatingStudioTray('above')}

      <div
        data-testid="floating-profile-dock"
        className="p-2 rounded-2xl kora-floating-dock backdrop-blur-xl flex items-center justify-between gap-1.5 transition-all"
      >
        <motion.button
          type="button"
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={() =>
            onOpenQuickProfile ? onOpenQuickProfile() : onOpenSettingsModal('profile')
          }
          aria-label={t(language, 'floatingQuickProfile')}
          data-testid="sidebar-profile-trigger"
          className="flex items-center gap-2.5 min-w-0 flex-1 p-1 rounded-xl hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
        >
          <div className="relative shrink-0">
            <Avatar
              name={currentUser.displayName}
              avatarUrl={currentUser.avatarUrl}
              size="sm"
              online={wsConnected && activePresence !== 'invisible'}
              presenceStatus={activePresence}
              showPresence
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">
              {currentUser.displayName}
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              {statusDisplay}
            </div>
          </div>
        </motion.button>

        <div className="flex items-center gap-1 shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => setTrayOpen((v) => !v)}
            aria-label={t(language, 'floatingQuickStudio')}
            aria-expanded={trayOpen}
            title={t(language, 'floatingQuickStudio')}
            data-testid="floating-bar-studio-toggle"
            className={`p-2 rounded-xl transition-all cursor-pointer ${
              trayOpen
                ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)] shadow-[0_6px_18px_-4px_var(--kora-accent-glow)]'
                : 'text-zinc-300 hover:text-[var(--kora-accent)] hover:bg-white/[0.08]'
            }`}
          >
            <ChevronUp
              className={`w-4 h-4 transition-transform duration-150 ${trayOpen ? 'rotate-180' : ''}`}
            />
          </motion.button>

          {isAdminEmail(currentUser.email, Boolean(currentUser.emailVerified)) && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => onOpenSettingsModal('access')}
              aria-label={t(language, 'tabAccess')}
              title={t(language, 'tabAccess')}
              className="p-2 rounded-xl text-[var(--kora-secondary)] hover:bg-[var(--kora-secondary-soft)] transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </motion.button>
          )}

          <motion.button
            type="button"
            whileHover={{ rotate: 24 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => onOpenSettingsModal('profile')}
            aria-label={t(language, 'settingsTitle')}
            title={t(language, 'settingsTitle')}
            data-testid="sidebar-settings-trigger"
            className="p-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
