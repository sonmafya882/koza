import { useEffect, useState, type FormEvent } from 'react';
import { Ban, ShieldAlert, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { UserProfile } from '../types/chat';
import { Avatar } from './Avatar';

interface BanMemberModalProps {
  open: boolean;
  serverName: string;
  targetUser: UserProfile | null;
  onClose: () => void;
  onConfirmBan: (targetUser: UserProfile, reason: string) => Promise<void>;
}

export function BanMemberModal({
  open,
  serverName,
  targetUser,
  onClose,
  onConfirmBan,
}: BanMemberModalProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setBusy(false);
      setError(null);
    }
  }, [open, targetUser?.id]);

  if (!open || !targetUser) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirmBan(targetUser, reason.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yasaklama işlemi tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${targetUser.displayName} üyesini yasakla`}
        data-testid="ban-member-modal"
        className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.16 }}
          className="w-full max-w-md rounded-2xl bg-[#15171C] border border-rose-500/30 shadow-2xl overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-[#101216] border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                <Ban className="w-4 h-4 text-rose-400" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-white truncate">
                  Üyeyi Sunucudan Yasakla
                </h2>
                <p className="text-[11px] text-zinc-400 truncate">{serverName}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Yasaklama penceresini kapat"
              className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="p-3 rounded-xl bg-[#0E1014] border border-white/[0.08] flex items-center gap-3">
              <Avatar
                name={targetUser.displayName}
                avatarUrl={targetUser.avatarUrl}
                size="sm"
                online={targetUser.online}
                presenceStatus={targetUser.presenceStatus}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white truncate">
                  {targetUser.displayName}
                </div>
                <div className="text-[11px] text-zinc-400 truncate">@{targetUser.username}</div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2 text-xs text-rose-200 leading-relaxed">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>
                Bu üye sunucudan ve aktif ses kanallarından çıkarılır; yasağı kaldırılana kadar
                davet koduyla bile tekrar katılamaz.
              </span>
            </div>

            <div>
              <label
                htmlFor="ban-reason-input"
                className="block text-xs font-semibold text-zinc-300 mb-1.5"
              >
                Yasaklama Nedeni (isteğe bağlı)
              </label>
              <input
                id="ban-reason-input"
                type="text"
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Örn: Ses kanalında rahatsızlık verme veya kural ihlali"
                className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              />
            </div>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-colors cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={busy}
                data-testid="confirm-ban-member-btn"
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-55 text-xs font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>{busy ? 'Yasaklanıyor...' : 'Evet, Yasakla'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
