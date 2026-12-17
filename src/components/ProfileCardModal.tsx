import { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Settings,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { FriendRelation, ServerRole, UserProfile, VoiceParticipant } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { resolveMemberRoles } from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface ProfileCardModalProps {
  profile: UserProfile | null;
  serverRoles?: ServerRole[];
  currentUserId: string;
  friends: FriendRelation[];
  voiceParticipant?: VoiceParticipant | null;
  canModerate?: boolean;
  canKickVoice?: boolean;
  canMuteVoice?: boolean;
  canBanMembers?: boolean;
  onKickFromVoice?: (userId: string) => Promise<void> | void;
  onToggleVoiceServerMute?: (userId: string, nextServerMuted: boolean) => Promise<void> | void;
  onKickFromServer?: (userId: string) => Promise<void> | void;
  onRequestBan?: (user: UserProfile) => void;
  onClose: () => void;
  onStartDm: (userId: string) => void;
  onEditOwnProfile: () => void;
  onSendFriendRequest: (userId: string) => Promise<void> | void;
  onAcceptFriend: (relationId: string) => Promise<void> | void;
}

const PRESENCE_LABEL: Record<string, string> = {
  online: 'Çevrimiçi',
  busy: 'Meşgul',
  dnd: 'Rahatsız Etmeyin',
  invisible: 'Çevrimdışı',
};

export function ProfileCardModal({
  profile,
  serverRoles = [],
  currentUserId,
  friends,
  voiceParticipant = null,
  canModerate = false,
  canKickVoice = false,
  canMuteVoice = false,
  canBanMembers = false,
  onKickFromVoice,
  onToggleVoiceServerMute,
  onKickFromServer,
  onRequestBan,
  onClose,
  onStartDm,
  onEditOwnProfile,
  onSendFriendRequest,
  onAcceptFriend,
}: ProfileCardModalProps) {
  const resolvedBannerSrc = useResolvedFileUrl(profile?.bannerUrl);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setActionBusy(false);
    setActionError(null);
  }, [profile?.id]);

  if (!profile) return null;

  const isSelf = profile.id === currentUserId;
  const relation = friends.find((f) => f.peer.id === profile.id) ?? null;
  const memberRoles = resolveMemberRoles(profile.roleIds, serverRoles);

  const handleFriendAction = async (fn: () => Promise<void> | void) => {
    if (actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'İşlem tamamlanamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const bannerColor = profile.bannerColor || '#171A21';
  const accentColor = profile.accentColor || '#E8A33D';

  const statusText = profile.online
    ? PRESENCE_LABEL[profile.presenceStatus || 'online'] || 'Çevrimiçi'
    : 'Çevrimdışı';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${profile.displayName} Profili`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-md rounded-2xl bg-[#15171C] border border-white/12 overflow-hidden shadow-2xl"
      >
        {/* Banner */}
        <div
          className="h-28 relative border-b border-white/[0.06]"
          style={{
            backgroundColor: bannerColor,
            backgroundImage: resolvedBannerSrc ? `url(${resolvedBannerSrc})` : undefined,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Profil kartını kapat"
            className="absolute top-3 right-3 p-1.5 rounded-xl bg-black/60 hover:bg-black/80 text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pb-5">
          <div className="flex items-end justify-between gap-3 -mt-10 mb-3 relative">
            <div
              className="rounded-2xl p-1 bg-[#15171C]"
              style={{ boxShadow: `0 0 0 2px ${accentColor}` }}
            >
              <Avatar
                name={profile.displayName}
                avatarUrl={profile.avatarUrl}
                size="xl"
                online={profile.online}
                presenceStatus={profile.presenceStatus}
                showPresence
              />
            </div>

            <span className="px-2.5 py-1 rounded-lg bg-[#1C1F27] border border-white/10 text-[11px] font-medium text-zinc-300">
              {statusText}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-lg font-bold text-white">{profile.displayName}</h2>
              {profile.profileTitle && (
                <span
                  className="px-2 py-0.5 rounded-md bg-[#111319] border border-white/10 text-[11px] font-semibold"
                  style={{ color: accentColor }}
                >
                  {profile.profileTitle}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">@{profile.username}</p>
            {profile.customStatus && (
              <div className="mt-1.5 px-3 py-2 rounded-xl bg-[#0E1014] border border-white/[0.07] flex items-center gap-2 text-xs">
                {profile.statusEmoji && <span className="text-sm shrink-0">{profile.statusEmoji}</span>}
                <span className="font-medium text-zinc-200">{profile.customStatus}</span>
              </div>
            )}
          </div>

          <div className="mt-4 p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.07]">
            <div className="text-[11px] font-semibold text-zinc-400 mb-1">Hakkında</div>
            <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {profile.bio?.trim() ? profile.bio : 'Henüz hakkında bilgisi eklenmemiş.'}
            </p>
          </div>

          {memberRoles.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {memberRoles.map((role) => (
                <span
                  key={role.id}
                  className="px-2 py-0.5 rounded-md bg-[#0E1014] border text-[11px] font-semibold inline-flex items-center gap-1.5"
                  style={{ borderColor: `${role.color}55`, color: role.color }}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: role.color }}
                  />
                  <span>{role.name}</span>
                </span>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {isSelf ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  onClose();
                  onEditOwnProfile();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                <span>Profili Düzenle</span>
              </motion.button>
            ) : (
              <>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    onClose();
                    onStartDm(profile.id);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Mesaj Gönder</span>
                </motion.button>

                {relation?.status === 'accepted' ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/30 text-[#7CE5B5] text-xs font-semibold flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4" />
                    <span>Arkadaşsınız</span>
                  </div>
                ) : relation?.direction === 'incoming' ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    disabled={actionBusy}
                    onClick={() => void handleFriendAction(() => onAcceptFriend(relation.id))}
                    className="px-3.5 py-2.5 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-55 text-[#08120E] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{actionBusy ? 'Kabul ediliyor...' : 'İsteği Kabul Et'}</span>
                  </motion.button>
                ) : relation?.direction === 'outgoing' ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#1D2028] border border-white/10 text-zinc-300 text-xs font-medium">
                    İstek Gönderildi
                  </div>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    disabled={actionBusy}
                    onClick={() => void handleFriendAction(() => onSendFriendRequest(profile.id))}
                    className="px-3.5 py-2.5 rounded-xl bg-[#1D2028] hover:bg-[#272B36] disabled:opacity-55 border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-[#2EC486]" />
                    <span>{actionBusy ? 'Gönderiliyor...' : 'Arkadaş Ekle'}</span>
                  </motion.button>
                )}
              </>
            )}
          </div>

          {!isSelf && canModerate && (canKickVoice || canMuteVoice || canBanMembers) && (
            <div className="mt-3 p-3 rounded-xl bg-[#0E1014] border border-white/[0.08] space-y-2">
              <div className="text-[11px] font-semibold text-zinc-400">Yetkili İşlemleri</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {voiceParticipant && canMuteVoice && onToggleVoiceServerMute && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void handleFriendAction(() =>
                        onToggleVoiceServerMute(profile.id, !voiceParticipant.serverMuted),
                      )
                    }
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      voiceParticipant.serverMuted
                        ? 'bg-[#2EC486]/15 hover:bg-[#2EC486]/25 border-[#2EC486]/35 text-[#7CE5B5]'
                        : 'bg-[#1A1D25] hover:bg-white/10 border-white/10 text-zinc-200'
                    }`}
                  >
                    {voiceParticipant.serverMuted ? (
                      <Mic className="w-3.5 h-3.5" />
                    ) : (
                      <MicOff className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span>
                      {voiceParticipant.serverMuted ? 'Seste Susturmayı Kaldır' : 'Seste Sustur'}
                    </span>
                  </button>
                )}

                {voiceParticipant && canKickVoice && onKickFromVoice && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void handleFriendAction(() => onKickFromVoice(profile.id))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>Sesten At</span>
                  </button>
                )}

                {canBanMembers && onKickFromServer && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void handleFriendAction(async () => {
                        await onKickFromServer(profile.id);
                        onClose();
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>Sunucudan At</span>
                  </button>
                )}

                {canBanMembers && onRequestBan && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => {
                      onClose();
                      onRequestBan(profile);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Yasakla</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {actionError && (
            <div
              role="status"
              className="mt-3 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200"
            >
              {actionError}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
