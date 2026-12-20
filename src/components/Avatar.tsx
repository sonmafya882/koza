import { useEffect, useState } from 'react';
import type { PresenceStatus } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  presenceStatus?: PresenceStatus;
  showPresence?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px] rounded-lg',
  sm: 'w-8 h-8 text-xs rounded-xl',
  md: 'w-10 h-10 text-sm rounded-xl',
  lg: 'w-12 h-12 text-base rounded-2xl',
  xl: 'w-16 h-16 text-xl rounded-2xl',
};

const BG_PALETTE = [
  'bg-[#2C2419] text-[#F4C46D]',
  'bg-[#1B2B27] text-[#5EEAD4]',
  'bg-[#2A2229] text-[#F9A8D4]',
  'bg-[#1F2633] text-[#93C5FD]',
  'bg-[#27241D] text-[#FCD34D]',
  'bg-[#22272D] text-[#D4D4D8]',
];

function getColorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return BG_PALETTE[Math.abs(hash) % BG_PALETTE.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'K';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function Avatar({
  name,
  avatarUrl,
  size = 'md',
  online = false,
  presenceStatus = 'online',
  showPresence = false,
  className = '',
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const rawAvatarUrl = typeof avatarUrl === 'string' && avatarUrl.trim() ? avatarUrl.trim() : null;
  const isLegacyDiamond =
    rawAvatarUrl !== null &&
    (rawAvatarUrl.includes('avatar_neon_abstract_') ||
      rawAvatarUrl.includes('server_community_emblem_'));
  const safeAvatarUrl = isLegacyDiamond ? null : rawAvatarUrl;
  const resolvedSrc = useResolvedFileUrl(safeAvatarUrl);

  const radiusClass =
    size === 'xs' ? 'rounded-lg' : size === 'lg' || size === 'xl' ? 'rounded-2xl' : 'rounded-xl';

  const dotColor =
    !online || presenceStatus === 'invisible'
      ? 'bg-zinc-600'
      : presenceStatus === 'busy'
        ? 'bg-amber-400'
        : presenceStatus === 'dnd'
          ? 'bg-rose-500'
          : 'bg-[#2EC486]';

  const presenceLabel =
    !online || presenceStatus === 'invisible'
      ? 'Çevrimdışı'
      : presenceStatus === 'busy'
        ? 'Meşgul'
        : presenceStatus === 'dnd'
          ? 'Rahatsız Etmeyin'
          : 'Çevrimiçi';

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]} ${className}`}>
      {resolvedSrc && !imgFailed ? (
        <img
          src={resolvedSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full ${radiusClass} object-cover border border-white/10`}
        />
      ) : (
        <div
          className={`w-full h-full ${radiusClass} flex items-center justify-center font-display font-semibold border border-white/10 ${getColorForName(name)}`}
        >
          {getInitials(name)}
        </div>
      )}

      {showPresence && (
        <span
          aria-label={presenceLabel}
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#15171C] ${dotColor}`}
        />
      )}
    </div>
  );
}
