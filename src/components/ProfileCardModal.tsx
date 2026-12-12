import { Check, MessageSquare, Settings, UserCheck, UserPlus, X } from 'lucide-react';
import type { FriendRelation, UserProfile } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { Avatar } from './Avatar';

interface ProfileCardModalProps {
  profile: UserProfile | null;
  currentUserId: string;
  friends: FriendRelation[];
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
  currentUserId,
  friends,
  onClose,
  onStartDm,
  onEditOwnProfile,
  onSendFriendRequest,
  onAcceptFriend,
}: ProfileCardModalProps) {
  const resolvedBannerSrc = useResolvedFileUrl(profile?.bannerUrl);

  if (!profile) return null;

  const isSelf = profile.id === currentUserId;
  const relation = friends.find((f) => f.peer.id === profile.id) ?? null;

  const bannerColor = profile.bannerColor || '#1F2430';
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
      <div className="w-full max-w-md rounded-2xl bg-[#15171C] border border-white/12 overflow-hidden shadow-2xl">
        {/* Banner */}
        <div
          className="h-28 relative"
          style={{
            backgroundColor: bannerColor,
            backgroundImage: resolvedBannerSrc
              ? `url(${resolvedBannerSrc})`
              : `linear-gradient(135deg, ${bannerColor} 0%, ${accentColor}38 100%)`,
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
            <h2 className="font-display text-lg font-bold text-white">{profile.displayName}</h2>
            <p className="text-xs text-zinc-400">@{profile.username}</p>
            {profile.customStatus && (
              <p className="text-xs font-medium pt-0.5" style={{ color: accentColor }}>
                “{profile.customStatus}”
              </p>
            )}
          </div>

          <div className="mt-4 p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.07]">
            <div className="text-[11px] font-semibold text-zinc-400 mb-1">Hakkında</div>
            <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {profile.bio?.trim() ? profile.bio : 'Henüz hakkında bilgisi eklenmemiş.'}
            </p>
          </div>

          {/* Actions */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {isSelf ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditOwnProfile();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Settings className="w-4 h-4" />
                <span>Profili Düzenle</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartDm(profile.id);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Mesaj Gönder</span>
                </button>

                {relation?.status === 'accepted' ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/30 text-[#7CE5B5] text-xs font-semibold flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4" />
                    <span>Arkadaşsınız</span>
                  </div>
                ) : relation?.direction === 'incoming' ? (
                  <button
                    type="button"
                    onClick={() => void onAcceptFriend(relation.id)}
                    className="px-3.5 py-2.5 rounded-xl bg-[#2EC486] hover:bg-[#38D493] text-[#08120E] text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    <span>İsteği Kabul Et</span>
                  </button>
                ) : relation?.direction === 'outgoing' ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#1D2028] border border-white/10 text-zinc-300 text-xs font-medium">
                    İstek Gönderildi
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onSendFriendRequest(profile.id)}
                    className="px-3.5 py-2.5 rounded-xl bg-[#1D2028] hover:bg-[#272B36] border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <UserPlus className="w-4 h-4 text-[#2EC486]" />
                    <span>Arkadaş Ekle</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
