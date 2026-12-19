import { useEffect, useState } from 'react';
import {
  Ban,
  Calendar,
  Check,
  Copy,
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
import { getLanguageOption, getStatusLabel, t } from '../i18n/translations';
import type {
  AppLanguage,
  FriendRelation,
  ServerRole,
  UserProfile,
  VoiceParticipant,
} from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { formatMemberSinceDate, resolveMemberRoles } from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface ProfileCardModalProps {
  profile: UserProfile | null;
  serverRoles?: ServerRole[];
  currentUserId: string;
  friends: FriendRelation[];
  voiceParticipant?: VoiceParticipant | null;
  language?: AppLanguage;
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

export function ProfileCardModal({
  profile,
  serverRoles = [],
  currentUserId,
  friends,
  voiceParticipant = null,
  language = 'tr',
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
  const [copiedUsername, setCopiedUsername] = useState(false);

  useEffect(() => {
    setActionBusy(false);
    setActionError(null);
    setCopiedUsername(false);
  }, [profile?.id]);

  useEffect(() => {
    if (!profile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profile, onClose]);

  if (!profile) return null;

  const isSelf = profile.id === currentUserId;
  const relation = friends.find((f) => f.peer.id === profile.id) ?? null;
  const memberRoles = resolveMemberRoles(profile.roleIds, serverRoles);
  const locale = getLanguageOption(language).locale;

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

  const handleCopyUsername = async () => {
    try {
      await navigator.clipboard.writeText(`@${profile.username}`);
      setCopiedUsername(true);
      window.setTimeout(() => setCopiedUsername(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const bannerColor = profile.bannerColor || '#171A21';
  const accentColor = profile.accentColor || '#E8A33D';

  const statusText = profile.online
    ? getStatusLabel(language, profile.presenceStatus || 'online')
    : t(language, 'offlineMembers');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${profile.displayName}`}
      data-testid="profile-card-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="w-full max-w-md rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] overflow-hidden shadow-[0_32px_80px_-18px_rgba(0,0,0,0.9)]"
      >
        {/* Banner */}
        <div
          className="h-32 relative border-b border-white/[0.06]"
          style={{
            backgroundColor: bannerColor,
            backgroundImage: resolvedBannerSrc
              ? `url(${resolvedBannerSrc})`
              : `linear-gradient(135deg, ${accentColor}26 0%, transparent 72%)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent pointer-events-none" />
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'closeBtn')}
            className="absolute top-3 right-3 p-1.5 rounded-xl bg-black/60 hover:bg-black/80 text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pb-5">
          <div className="flex items-end justify-between gap-3 -mt-11 mb-3 relative">
            <div
              className="rounded-2xl p-1 bg-[var(--kora-surface)]"
              style={{ boxShadow: `0 0 0 2.5px ${accentColor}` }}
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

            <span className="px-2.5 py-1 rounded-lg bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] text-[11px] font-semibold text-zinc-200">
              {statusText}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-lg font-bold text-white">{profile.displayName}</h2>
              {profile.profileTitle && (
                <span
                  className="px-2 py-0.5 rounded-md bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-[11px] font-semibold"
                  style={{ color: accentColor }}
                >
                  {profile.profileTitle}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void handleCopyUsername()}
                title={t(language, 'profileCopyUsername')}
                className="text-xs text-zinc-400 hover:text-[var(--kora-accent)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>@{profile.username}</span>
                {copiedUsername ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--kora-secondary)]">
                    <Check className="w-3 h-3" />
                    <span>{t(language, 'profileUsernameCopied')}</span>
                  </span>
                ) : (
                  <Copy className="w-3 h-3 opacity-60" />
                )}
              </button>
            </div>

            {profile.customStatus && (
              <div className="mt-2 px-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex items-center gap-2 text-xs">
                {profile.statusEmoji && <span className="text-sm shrink-0">{profile.statusEmoji}</span>}
                <span className="font-medium text-zinc-200">{profile.customStatus}</span>
              </div>
            )}
          </div>

          <div className="mt-4 p-3.5 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                {t(language, 'profileAboutHeading')}
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                {profile.bio?.trim() ? profile.bio : t(language, 'profileAboutEmpty')}
              </p>
            </div>

            <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
              <span className="text-zinc-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                <span>{t(language, 'profileMemberSince')}</span>
              </span>
              <span className="font-mono-nums font-medium text-zinc-200">
                {formatMemberSinceDate(profile.createdAt, locale)}
              </span>
            </div>
          </div>

          {memberRoles.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {memberRoles.map((role) => (
                <span
                  key={role.id}
                  className="px-2 py-0.5 rounded-md bg-[var(--kora-canvas)] border text-[11px] font-semibold inline-flex items-center gap-1.5"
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
                className="flex-1 py-2.5 px-4 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                <span>{t(language, 'floatingQuickProfile')}</span>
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
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t(language, 'profileSendDmBtn')}</span>
                </motion.button>

                {relation?.status === 'accepted' ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/35 text-[var(--kora-secondary)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap">
                    <UserCheck className="w-4 h-4" />
                    <span>{t(language, 'friendsLabel')}</span>
                  </div>
                ) : relation?.direction === 'incoming' ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    disabled={actionBusy}
                    onClick={() => void handleFriendAction(() => onAcceptFriend(relation.id))}
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--kora-secondary)] hover:opacity-90 disabled:opacity-55 text-[var(--kora-secondary-fg)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-opacity cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{actionBusy ? '...' : 'Kabul Et'}</span>
                  </motion.button>
                ) : relation?.direction === 'outgoing' ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] text-zinc-300 text-xs font-medium whitespace-nowrap">
                    İstek Gönderildi
                  </div>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    disabled={actionBusy}
                    onClick={() => void handleFriendAction(() => onSendFriendRequest(profile.id))}
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.09] disabled:opacity-55 border border-[var(--kora-hairline)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-[var(--kora-secondary)]" />
                    <span>{actionBusy ? '...' : t(language, 'addFriend')}</span>
                  </motion.button>
                )}
              </>
            )}
          </div>

          {!isSelf && canModerate && (canKickVoice || canMuteVoice || canBanMembers) && (
            <div className="mt-3 p-3 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] space-y-2">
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
                        ? 'bg-[var(--kora-secondary-soft)] border-[var(--kora-secondary)]/35 text-[var(--kora-secondary)]'
                        : 'bg-[var(--kora-elevated)] hover:bg-white/10 border-[var(--kora-hairline)] text-zinc-200'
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
                    onClick={() => void handleFriendAction(() => onKickFromVoice(profile.id))}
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
