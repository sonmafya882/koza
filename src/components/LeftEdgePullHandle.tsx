import { useRef, type PointerEvent } from 'react';
import { ChevronRight, MessageCircle } from 'lucide-react';
import type { ServerSummary } from '../types/chat';

interface LeftEdgePullHandleProps {
  activeMode: 'dm' | 'server';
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
      className={`group w-6 sm:w-8 h-full shrink-0 bg-[#0C0D10] hover:bg-[#14161B] border-r border-white/[0.08] hover:border-[#E8A33D]/50 flex flex-col items-center justify-between py-3.5 select-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E8A33D] ${
        isDragging ? 'cursor-grabbing bg-[#14161B]' : 'cursor-grab'
      }`}
    >
      {/* Active workspace miniature indicator */}
      <div className="w-5 h-5 rounded-lg overflow-hidden bg-[#1A1C22] border border-white/10 flex items-center justify-center shrink-0">
        {activeMode === 'dm' ? (
          <MessageCircle className="w-3 h-3 text-[#E8A33D]" />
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
        <ChevronRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-[#E8A33D] group-hover:translate-x-0.5 transition-all duration-150" />
        <span
          aria-hidden="true"
          className="w-1 h-12 rounded-full bg-zinc-700/80 group-hover:bg-[#E8A33D] transition-colors duration-150"
        />
      </div>

      {/* Live WebSocket status dot */}
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full ${
          wsConnected ? 'bg-[#2EC486]' : 'bg-zinc-600'
        }`}
      />
    </button>
  );
}
