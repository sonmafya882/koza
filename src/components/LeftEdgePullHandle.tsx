import { useRef, type PointerEvent } from 'react';
import { ChevronRight, Compass, MessageCircle } from 'lucide-react';
import type { ServerSummary } from '../types/chat';

interface LeftEdgePullHandleProps {
  activeMode: 'dm' | 'server' | 'explore';
  activeServer: ServerSummary | null;
  wsConnected: boolean;
  isDragging: boolean;
  onStartPull: (clientX: number, pointerId: number) => void;
  onClickOpen: () => void;
}

export function LeftEdgePullHandle({
  activeMode,
  activeServer,
  wsConnected,
  isDragging,
  onStartPull,
  onClickOpen,
}: LeftEdgePullHandleProps) {
  const downRef = useRef<{ x: number; moved: boolean } | null>(null);

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    downRef.current = { x: e.clientX, moved: false };
    onStartPull(e.clientX, e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (downRef.current && Math.abs(e.clientX - downRef.current.x) > 5) {
      downRef.current.moved = true;
    }
  };

  const handleClick = () => {
    if (downRef.current?.moved) {
      downRef.current = null;
      return;
    }
    downRef.current = null;
    onClickOpen();
  };

  return (
    <button
      type="button"
      data-testid="left-edge-pull-handle"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onClick={handleClick}
      aria-label="Sunucular ve kanalları çekip aç"
      aria-expanded={false}
      title="Sunucular ve kanalları açmak için sağa çekin veya tıklayın (Ctrl+B)"
      style={{ touchAction: 'none' }}
      className={`group w-6 sm:w-8 h-full shrink-0 bg-[var(--kora-rail)] hover:bg-[var(--kora-surface)] border-r border-[var(--kora-hairline)] hover:border-[var(--kora-accent-ring)] flex flex-col items-center justify-between py-3.5 select-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--kora-accent)] ${
        isDragging ? 'cursor-grabbing bg-[var(--kora-surface)]' : 'cursor-grab'
      }`}
    >
      {/* Active workspace miniature indicator */}
      <div className="w-5 h-5 rounded-lg overflow-hidden bg-[var(--kora-elevated)] border border-white/10 flex items-center justify-center shrink-0">
        {activeMode === 'dm' ? (
          <MessageCircle className="w-3 h-3 text-[var(--kora-accent)]" />
        ) : activeMode === 'explore' ? (
          <Compass className="w-3 h-3 text-[var(--kora-secondary)]" />
        ) : activeServer?.avatarUrl ? (
          <img
            src={activeServer.avatarUrl}
            alt={activeServer.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-[9px] font-display font-bold text-zinc-200 leading-none">
            {activeServer?.iconText ?? 'KR'}
          </span>
        )}
      </div>

      {/* Tactile center drag grip + chevron */}
      <div className="flex flex-col items-center gap-2 pointer-events-none">
        <ChevronRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-[var(--kora-accent)] group-hover:translate-x-0.5 transition-all duration-150" />
        <span
          aria-hidden="true"
          className="w-1 h-12 rounded-full bg-zinc-700/80 group-hover:bg-[var(--kora-accent)] transition-colors duration-150"
        />
      </div>

      {/* Live WebSocket status dot */}
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full ${
          wsConnected ? 'bg-[var(--kora-secondary)]' : 'bg-zinc-600'
        }`}
      />
    </button>
  );
}
