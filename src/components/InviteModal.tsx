import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Send, Users, X } from 'lucide-react';
import { motion } from 'motion/react';
import type { DmThread, FriendRelation, ServerSummary } from '../types/chat';
import { Avatar } from './Avatar';

interface InviteModalProps {
  open: boolean;
  server: ServerSummary | null;
  friends: FriendRelation[];
  dmThreads: DmThread[];
  onClose: () => void;
  onSendInviteToUser: (userId: string, inviteCode: string) => Promise<void>;
  onSendInviteToCurrentChat?: (inviteCode: string) => Promise<void>;
}

export function InviteModal({
  open,
  server,
  friends,
  dmThreads,
  onClose,
  onSendInviteToUser,
  onSendInviteToCurrentChat,
}: InviteModalProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sentUserIds, setSentUserIds] = useState<Set<string>>(new Set());
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [sentCurrentChat, setSentCurrentChat] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCopiedCode(false);
      setCopiedLink(false);
      setSentUserIds(new Set());
      setSentCurrentChat(false);
      setError(null);
    }
  }, [open, server?.id]);

  if (!open || !server) return null;

  const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(server.inviteCode)}`;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(server.inviteCode);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  // Deduplicate accepted friends + DM peers for 1-click invite cards
  const candidateMap = new Map<
    string,
    { id: string; displayName: string; username: string; avatarUrl: string | null; online: boolean }
  >();
  for (const fr of friends) {
    if (fr.status === 'accepted') {
      candidateMap.set(fr.peer.id, fr.peer);
    }
  }
  for (const dm of dmThreads) {
    if (!candidateMap.has(dm.peer.id)) {
      candidateMap.set(dm.peer.id, dm.peer);
    }
  }
  const inviteTargets = [...candidateMap.values()];

  const handleSendToPeer = async (userId: string) => {
    setSendingTo(userId);
    setError(null);
    try {
      await onSendInviteToUser(userId, server.inviteCode);
      setSentUserIds((prev) => new Set(prev).add(userId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Davet gönderilemedi.');
    } finally {
      setSendingTo(null);
    }
  };

  const handleSendCurrent = async () => {
    if (!onSendInviteToCurrentChat) return;
    setSendingTo('__current__');
    setError(null);
    try {
      await onSendInviteToCurrentChat(server.inviteCode);
      setSentCurrentChat(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Davet kartı gönderilemedi.');
    } finally {
      setSendingTo(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${server.name} Sunucusuna Davet Et`}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-md rounded-2xl bg-[#15171C] border border-white/10 p-5 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl overflow-hidden flex items-center justify-center font-display font-bold text-xs text-white shrink-0 border border-white/10"
              style={{ backgroundColor: server.iconColor }}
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
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                {server.name} Daveti
              </h2>
              <p className="text-xs text-zinc-400">
                Arkadaşlarınızı sunucuya davet edin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Davet penceresini kapat"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Invite Code + Copy */}
        <div className="space-y-3">
          <div>
            <span className="block text-xs font-medium text-zinc-300 mb-1.5">Davet Kodu</span>
            <div className="flex items-center gap-2 p-2 rounded-xl bg-[#0C0D10] border border-white/10">
              <span className="flex-1 px-2 font-mono-nums text-sm font-bold tracking-wider text-[#F8D082]">
                {server.inviteCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="px-3 py-1.5 rounded-lg bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Kopyalandı</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Kodu Kopyala</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-300 mb-1.5">
              Paylaşılabilir Bağlantı
            </span>
            <div className="flex items-center gap-2 p-2 rounded-xl bg-[#0C0D10] border border-white/10">
              <Link2 className="w-4 h-4 text-zinc-500 ml-1 shrink-0" />
              <input
                type="text"
                readOnly
                value={inviteUrl}
                aria-label="Davet bağlantısı"
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 bg-transparent text-xs text-zinc-300 focus:outline-none min-w-0"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-3 py-1.5 rounded-lg bg-[#1E212A] hover:bg-[#282C38] border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#2EC486]" />
                    <span>Kopyalandı</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Bağlantıyı Kopyala</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Send Invite Card directly */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#2EC486]" />
              <span>Davet Kartı Gönder</span>
            </span>
            {onSendInviteToCurrentChat && (
              <button
                type="button"
                onClick={handleSendCurrent}
                disabled={sendingTo === '__current__' || sentCurrentChat}
                className="px-2.5 py-1 rounded-lg bg-[#2EC486]/15 hover:bg-[#2EC486]/25 border border-[#2EC486]/35 text-[#7CE5B5] text-[11px] font-semibold flex items-center gap-1 transition-colors"
              >
                <Send className="w-3 h-3" />
                <span>{sentCurrentChat ? 'Sohbete Gönderildi' : 'Açık Sohbete At'}</span>
              </button>
            )}
          </div>

          {inviteTargets.length === 0 ? (
            <div className="p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.07] text-xs text-zinc-400 text-center">
              Henüz doğrudan davet gönderebileceğiniz arkadaş veya DM sohbeti yok. Yukarıdaki kodu veya bağlantıyı paylaşabilirsiniz.
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {inviteTargets.map((target) => {
                const alreadySent = sentUserIds.has(target.id);
                return (
                  <div
                    key={target.id}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#0E1014] border border-white/[0.06]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={target.displayName}
                        avatarUrl={target.avatarUrl}
                        size="sm"
                        online={target.online}
                        showPresence
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {target.displayName}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          @{target.username}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadySent || sendingTo === target.id}
                      onClick={() => void handleSendToPeer(target.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                        alreadySent
                          ? 'bg-[#2EC486]/15 text-[#7CE5B5]'
                          : 'bg-[#1E212A] hover:bg-[#E8A33D] hover:text-[#0C0D10] text-zinc-200 border border-white/10'
                      }`}
                    >
                      {alreadySent ? 'Gönderildi' : sendingTo === target.id ? '...' : 'Davet Et'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>
      </motion.div>
    </div>
  );
}
