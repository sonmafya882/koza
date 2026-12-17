import { useEffect, useRef, useState } from 'react';
import { MessageCircle, PanelLeftClose, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import type { ServerSummary } from '../types/chat';

interface ServerRailProps {
  servers: ServerSummary[];
  activeMode: 'dm' | 'server';
  activeServerId: string | null;
  orientation?: 'horizontal' | 'vertical';
  onSelectDmHome: () => void;
  onSelectServer: (serverId: string) => void;
  onOpenServerModal: () => void;
  onOpenServerSettings?: (serverId: string) => void;
  onCollapsePanel?: () => void;
}

const LONG_PRESS_MS = 450;

/**
 * Kora Workspace Switcher supporting both classic horizontal drawer strip
 * and Discord-style docked 72px vertical left rail.
 * Tap to switch servers; press-and-hold (450ms) or right-click to open Server Settings.
 */
export function ServerRail({
  servers,
  activeMode,
  activeServerId,
  orientation = 'horizontal',
  onSelectDmHome,
  onSelectServer,
  onOpenServerModal,
  onOpenServerSettings,
  onCollapsePanel,
}: ServerRailProps) {
  const [holdingServerId, setHoldingServerId] = useState<string | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const longPressedServerRef = useRef<string | null>(null);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingServerId(null);
  };

  useEffect(() => clearHoldTimer, []);

  const startHold = (serverId: string) => {
    clearHoldTimer();
    longPressedServerRef.current = null;
    setHoldingServerId(serverId);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      setHoldingServerId(null);
      longPressedServerRef.current = serverId;
      onOpenServerSettings?.(serverId);
    }, LONG_PRESS_MS);
  };

  if (orientation === 'vertical') {
    return (
      <nav
        aria-label="Sunucular ve Direkt Mesajlar"
        data-testid="discord-server-rail"
        className="w-[72px] shrink-0 bg-[#0D0F13] border-r border-white/[0.08] py-3 flex flex-col items-center gap-2.5 h-full select-none"
      >
        {/* DM Home */}
        <div className="relative flex items-center justify-center w-full">
          {activeMode === 'dm' && (
            <span
              aria-hidden="true"
              className="absolute left-0 w-1 h-7 rounded-r-full bg-[#E8A33D]"
            />
          )}
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.92 }}
            onClick={onSelectDmHome}
            aria-label="Direkt Mesajlar"
            title="Direkt Mesajlar"
            aria-pressed={activeMode === 'dm'}
            className={`w-11 h-11 flex items-center justify-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] cursor-pointer ${
              activeMode === 'dm'
                ? 'rounded-2xl bg-[#E8A33D] text-[#0C0D10]'
                : 'rounded-[22px] hover:rounded-2xl bg-[#191C24] text-zinc-300 hover:bg-[#232733] hover:text-white border border-white/[0.06]'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
          </motion.button>
        </div>

        <span className="w-8 h-px bg-white/10 shrink-0" aria-hidden="true" />

        {/* Server List */}
        <div className="flex-1 w-full overflow-y-auto no-scrollbar flex flex-col items-center gap-2.5 px-1">
          {servers.map((server) => {
            const isActive = activeMode === 'server' && activeServerId === server.id;
            const isHolding = holdingServerId === server.id;
            return (
              <div key={server.id} className="relative flex items-center justify-center w-full">
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 w-1 h-8 rounded-r-full bg-[#E8A33D]"
                  />
                )}
                <motion.button
                  type="button"
                  data-testid={`server-tile-${server.id}`}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.92 }}
                  onPointerDown={(e) => {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    startHold(server.id);
                  }}
                  onPointerUp={() => clearHoldTimer()}
                  onPointerLeave={() => clearHoldTimer()}
                  onPointerCancel={() => clearHoldTimer()}
                  onContextMenu={(e) => {
                    if (!onOpenServerSettings) return;
                    e.preventDefault();
                    clearHoldTimer();
                    onOpenServerSettings(server.id);
                  }}
                  onClick={(e) => {
                    if (longPressedServerRef.current === server.id) {
                      longPressedServerRef.current = null;
                      e.preventDefault();
                      return;
                    }
                    onSelectServer(server.id);
                  }}
                  aria-label={`Sunucu: ${server.name}`}
                  title={`${server.name} · Ayarlar için basılı tut veya sağ tıkla`}
                  aria-pressed={isActive}
                  className={`w-11 h-11 overflow-hidden shrink-0 flex items-center justify-center font-display font-bold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] cursor-pointer ${
                    isHolding
                      ? 'rounded-2xl ring-2 ring-[#2EC486] scale-95 text-white'
                      : isActive
                        ? 'rounded-2xl ring-2 ring-[#E8A33D] bg-[#22252F] text-white'
                        : 'rounded-[22px] hover:rounded-2xl bg-[#191C24] hover:bg-[#232733] text-zinc-300 border border-white/[0.06]'
                  }`}
                  style={
                    !server.avatarUrl
                      ? { backgroundColor: isActive ? server.iconColor : undefined }
                      : undefined
                  }
                >
                  {server.avatarUrl ? (
                    <img
                      src={server.avatarUrl}
                      alt={server.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    <span className={isActive ? 'text-[#0C0D10]' : ''}>{server.iconText}</span>
                  )}
                </motion.button>
              </div>
            );
          })}

          {/* Create / Join Server Tile */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.06, rotate: 90 }}
            whileTap={{ scale: 0.92 }}
            onClick={onOpenServerModal}
            aria-label="Sunucu Oluştur veya Katıl"
            title="Sunucu Oluştur veya Katıl"
            className="w-11 h-11 rounded-[22px] hover:rounded-2xl shrink-0 bg-[#191B22] hover:bg-[#2EC486]/15 border border-dashed border-white/15 hover:border-[#2EC486]/60 text-zinc-400 hover:text-[#7CE5B5] flex items-center justify-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </motion.button>
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Sunucular ve Direkt Mesajlar"
      className="px-3 py-2.5 bg-[#0F1014] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0"
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
        {/* DM Switcher Tile */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.92 }}
          onClick={onSelectDmHome}
          aria-label="Direkt Mesajlar"
          title="Direkt Mesajlar"
          aria-pressed={activeMode === 'dm'}
          className={`relative w-9 h-9 rounded-xl shrink-0 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] cursor-pointer ${
            activeMode === 'dm'
              ? 'bg-[#E8A33D] text-[#0C0D10]'
              : 'bg-[#191B22] text-zinc-300 hover:bg-[#232630] hover:text-white border border-white/[0.06]'
          }`}
        >
          <MessageCircle className="w-4 h-4" />
        </motion.button>

        <span className="w-px h-5 bg-white/10 shrink-0 mx-0.5" aria-hidden="true" />

        {/* Server Tiles */}
        {servers.map((server) => {
          const isActive = activeMode === 'server' && activeServerId === server.id;
          const isHolding = holdingServerId === server.id;
          return (
            <motion.button
              key={server.id}
              type="button"
              data-testid={`server-tile-${server.id}`}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                startHold(server.id);
              }}
              onPointerUp={() => clearHoldTimer()}
              onPointerLeave={() => clearHoldTimer()}
              onPointerCancel={() => clearHoldTimer()}
              onContextMenu={(e) => {
                if (!onOpenServerSettings) return;
                e.preventDefault();
                clearHoldTimer();
                onOpenServerSettings(server.id);
              }}
              onClick={(e) => {
                if (longPressedServerRef.current === server.id) {
                  longPressedServerRef.current = null;
                  e.preventDefault();
                  return;
                }
                onSelectServer(server.id);
              }}
              aria-label={`Sunucu: ${server.name}`}
              title={`${server.name} · Ayarlar için basılı tut veya sağ tıkla`}
              aria-pressed={isActive}
              className={`relative w-9 h-9 rounded-xl overflow-hidden shrink-0 flex items-center justify-center font-display font-bold text-xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] cursor-pointer select-none ${
                isHolding
                  ? 'ring-2 ring-[#2EC486] scale-95 text-white'
                  : isActive
                    ? 'ring-2 ring-[#E8A33D] bg-[#22252F] text-white'
                    : 'bg-[#191B22] hover:bg-[#232630] text-zinc-300 border border-white/[0.06]'
              }`}
              style={!server.avatarUrl ? { backgroundColor: isActive ? server.iconColor : undefined } : undefined}
            >
              {server.avatarUrl ? (
                <img
                  src={server.avatarUrl}
                  alt={server.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover pointer-events-none"
                />
              ) : (
                <span className={isActive ? 'text-[#0C0D10]' : ''}>{server.iconText}</span>
              )}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-2 h-0.5 rounded-t-full bg-[#E8A33D]"
                />
              )}
            </motion.button>
          );
        })}

        {/* Create / Join Server Tile */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.06, rotate: 90 }}
          whileTap={{ scale: 0.92 }}
          onClick={onOpenServerModal}
          aria-label="Sunucu Oluştur veya Katıl"
          title="Sunucu Oluştur veya Katıl"
          className="w-9 h-9 rounded-xl shrink-0 bg-[#191B22] hover:bg-[#E8A33D]/15 border border-dashed border-white/15 hover:border-[#E8A33D]/60 text-zinc-400 hover:text-[#F5C56B] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </motion.button>
      </div>

      {onCollapsePanel && (
        <button
          type="button"
          onClick={onCollapsePanel}
          aria-label="Sunucu panelini gizle"
          title="Sol kenara gizle (Ctrl+B)"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      )}
    </nav>
  );
}
