import { MessageCircle, PanelLeftClose, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import type { ServerSummary } from '../types/chat';

interface ServerRailProps {
  servers: ServerSummary[];
  activeMode: 'dm' | 'server';
  activeServerId: string | null;
  onSelectDmHome: () => void;
  onSelectServer: (serverId: string) => void;
  onOpenServerModal: () => void;
  onCollapsePanel?: () => void;
}

/**
 * Horizontal Kora Workspace Switcher placed inside the top of the unified drawer.
 * Replaces the Discord-style vertical bubble rail with crisp squircle monogram tiles.
 */
export function ServerRail({
  servers,
  activeMode,
  activeServerId,
  onSelectDmHome,
  onSelectServer,
  onOpenServerModal,
  onCollapsePanel,
}: ServerRailProps) {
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
          return (
            <motion.button
              key={server.id}
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => onSelectServer(server.id)}
              aria-label={`Sunucu: ${server.name}`}
              title={server.name}
              aria-pressed={isActive}
              className={`relative w-9 h-9 rounded-xl overflow-hidden shrink-0 flex items-center justify-center font-display font-bold text-xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D] cursor-pointer ${
                isActive
                  ? 'ring-2 ring-[#E8A33D] bg-[#22252F] text-white'
                  : 'bg-[#191B22] hover:bg-[#232630] text-zinc-300 border border-white/[0.06]'
              }`}
            >
              {server.avatarUrl ? (
                <img
                  src={server.avatarUrl}
                  alt={server.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{server.iconText}</span>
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
