import { useEffect, useRef, useState } from 'react';
import { MessageCircle, PanelLeftClose, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import type { ServerSummary } from '../types/chat';
import { KoraBrandMark } from './KoraBrandMark';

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
        className="w-[74px] shrink-0 bg-[#080A0F] border-r border-white/[0.065] py-3.5 flex flex-col items-center gap-2.5 h-full select-none"
      >
        {/* Studio Brand / DM Home */}
        <div className="relative flex items-center justify-center w-full">
          {activeMode === 'dm' && (
            <span
              aria-hidden="true"
              className="absolute left-0 w-1 h-7 rounded-r-full bg-[#F0AA43]"
            />
          )}
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.93 }}
            onClick={onSelectDmHome}
            aria-label="Direkt Mesajlar"
            title="Direkt Mesajlar ve Arkadaşlar"
            aria-pressed={activeMode === 'dm'}
            className={`w-11 h-11 flex items-center justify-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0AA43] cursor-pointer ${
              activeMode === 'dm'
                ? 'rounded-2xl bg-[#F0AA43] text-[#090B10] shadow-[0_8px_22px_-6px_rgba(240,170,67,0.55)]'
                : 'rounded-[18px] hover:rounded-2xl bg-[#131722] text-zinc-300 hover:bg-[#1A202E] hover:text-white border border-white/[0.07]'
            }`}
          >
            {activeMode === 'dm' ? (
              <MessageCircle className="w-5 h-5" />
            ) : (
              <KoraBrandMark size="md" className="!border-0 !bg-transparent !shadow-none" />
            )}
          </motion.button>
        </div>

        <span className="w-7 h-px bg-white/[0.08] shrink-0" aria-hidden="true" />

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
                    className="absolute left-0 w-1 h-8 rounded-r-full bg-[#F0AA43]"
                  />
                )}
                <motion.button
                  type="button"
                  data-testid={`server-tile-${server.id}`}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.93 }}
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
                  className={`w-11 h-11 overflow-hidden shrink-0 flex items-center justify-center font-display font-bold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0AA43] cursor-pointer ${
                    isHolding
                      ? 'rounded-2xl ring-2 ring-[#2EC486] scale-95 text-white'
                      : isActive
                        ? 'rounded-2xl ring-2 ring-[#F0AA43] bg-[#1D2230] text-white shadow-[0_8px_22px_-8px_rgba(240,170,67,0.45)]'
                        : 'rounded-[18px] hover:rounded-2xl bg-[#131722] hover:bg-[#1A202E] text-zinc-300 border border-white/[0.07]'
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
                    <span className={isActive ? 'text-[#090B10]' : ''}>{server.iconText}</span>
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
            className="w-11 h-11 rounded-[18px] hover:rounded-2xl shrink-0 bg-[#121621] hover:bg-[#2EC486]/15 border border-dashed border-white/15 hover:border-[#2EC486]/60 text-zinc-400 hover:text-[#7CE5B5] flex items-center justify-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0AA43] cursor-pointer"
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
      className="px-3 py-2.5 bg-[#0A0D13] border-b border-white/[0.065] flex items-center justify-between gap-2 shrink-0"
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
          className={`relative w-9 h-9 rounded-xl shrink-0 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0AA43] cursor-pointer ${
            activeMode === 'dm'
              ? 'bg-[#F0AA43] text-[#090B10]'
              : 'bg-[#141824] text-zinc-300 hover:bg-[#1C2130] hover:text-white border border-white/[0.07]'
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
              className={`relative w-9 h-9 rounded-xl overflow-hidden shrink-0 flex items-center justify-center font-display font-bold text-xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0AA43] cursor-pointer select-none ${
                isHolding
                  ? 'ring-2 ring-[#2EC486] scale-95 text-white'
                  : isActive
                    ? 'ring-2 ring-[#F0AA43] bg-[#1E2332] text-white'
                    : 'bg-[#141824] hover:bg-[#1C2130] text-zinc-300 border border-white/[0.07]'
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
                <span className={isActive ? 'text-[#090B10]' : ''}>{server.iconText}</span>
              )}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-2 h-0.5 rounded-t-full bg-[#F0AA43]"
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
          className="w-9 h-9 rounded-xl shrink-0 bg-[#141824] hover:bg-[#F0AA43]/15 border border-dashed border-white/15 hover:border-[#F0AA43]/60 text-zinc-400 hover:text-[#F5C56B] flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0AA43] cursor-pointer"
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
