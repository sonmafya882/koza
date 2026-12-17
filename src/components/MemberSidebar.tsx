import { Ban, Download, File as FileIcon, MessageSquare, PhoneOff, Shield, X } from 'lucide-react';
import type { Attachment, ChatMessage, DmThread, ServerRole, UserProfile } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { formatFileSize, resolveMemberRoles } from '../utils/chatLogic';
import { Avatar } from './Avatar';

function MemberSharedFileRow({
  att,
  authorName,
  createdAt,
  onOpenAttachment,
}: {
  att: Attachment;
  authorName: string;
  createdAt: number;
  onOpenAttachment?: (attachment: Attachment, authorName: string, createdAt: number) => void;
}) {
  const resolvedUrl = useResolvedFileUrl(att.url);
  return (
    <div className="flex items-center gap-1.5 pr-1.5 rounded-xl bg-[#1C1E25] border border-white/[0.06] overflow-hidden">
      <button
        type="button"
        onClick={() => onOpenAttachment?.(att, authorName, createdAt)}
        className="flex items-center gap-2.5 p-2 flex-1 min-w-0 text-left hover:bg-[#242730] transition-colors"
      >
        <FileIcon className="w-4 h-4 text-[#E8A33D] shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-zinc-200 truncate">{att.fileName}</div>
          <div className="text-[10px] font-mono-nums text-zinc-400">
            {formatFileSize(att.sizeBytes)}
          </div>
        </div>
      </button>
      {resolvedUrl && (
        <a
          href={resolvedUrl}
          download={att.fileName}
          aria-label={`İndir: ${att.fileName}`}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
        </a>
      )}
    </div>
  );
}

interface MemberSidebarProps {
  activeMode: 'dm' | 'server';
  members: UserProfile[];
  serverRoles?: ServerRole[];
  canManageRoles?: boolean;
  canKickVoice?: boolean;
  canBanMembers?: boolean;
  canModerateUser?: (targetUserId: string) => boolean;
  voiceParticipantIds?: Set<string>;
  onKickFromVoice?: (userId: string) => Promise<void> | void;
  onRequestBan?: (user: UserProfile) => void;
  onOpenRolesModal?: () => void;
  currentUserId: string;
  dmThread: DmThread | null;
  messages: ChatMessage[];
  onStartDm: (userId: string) => void;
  onOpenProfile?: (user: UserProfile) => void;
  onOpenAttachment?: (attachment: Attachment, authorName: string, createdAt: number) => void;
  isMobileDrawer?: boolean;
  onCloseMobile?: () => void;
}

export function MemberSidebar({
  activeMode,
  members,
  serverRoles = [],
  canManageRoles = false,
  canKickVoice = false,
  canBanMembers = false,
  canModerateUser,
  voiceParticipantIds,
  onKickFromVoice,
  onRequestBan,
  onOpenRolesModal,
  currentUserId,
  dmThread,
  messages,
  onStartDm,
  onOpenProfile,
  onOpenAttachment,
  isMobileDrawer = false,
  onCloseMobile,
}: MemberSidebarProps) {
  const resolvedBannerSrc = useResolvedFileUrl(
    activeMode === 'dm' && dmThread ? dmThread.peer.bannerUrl : null,
  );

  const containerClass = isMobileDrawer
    ? 'fixed inset-y-0 right-0 z-40 w-64 bg-[#15171C] border-l border-white/[0.08] p-4 space-y-5 overflow-y-auto shadow-2xl lg:hidden'
    : 'hidden lg:block w-60 shrink-0 bg-[#15171C] border-l border-white/[0.08] p-4 space-y-5 overflow-y-auto';

  if (activeMode === 'dm' && dmThread) {
    const sharedFiles = messages
      .flatMap((m) =>
        m.attachments.map((att) => ({
          att,
          authorName: m.author.displayName,
          createdAt: m.createdAt,
        })),
      )
      .slice(-8)
      .reverse();

    return (
      <aside aria-label="Sohbet Bilgileri" className={containerClass}>
        {isMobileDrawer && (
          <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
            <span className="text-xs font-semibold text-zinc-300">Sohbet Bilgileri</span>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Paneli kapat"
                className="p-1 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => onOpenProfile?.(dmThread.peer)}
          className="w-full text-left rounded-2xl overflow-hidden bg-[#191C24] border border-white/[0.07] hover:border-white/15 transition-colors"
        >
          <div
            className="h-16 border-b border-white/[0.06]"
            style={{
              backgroundColor: dmThread.peer.bannerColor || '#171A21',
              backgroundImage: resolvedBannerSrc ? `url(${resolvedBannerSrc})` : undefined,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          />
          <div className="px-3.5 pb-3.5 -mt-6 space-y-2.5">
            <div
              className="inline-block rounded-2xl p-0.5 bg-[#191C24]"
              style={{ boxShadow: `0 0 0 2px ${dmThread.peer.accentColor || '#E8A33D'}` }}
            >
              <Avatar
                name={dmThread.peer.displayName}
                avatarUrl={dmThread.peer.avatarUrl}
                size="lg"
                online={dmThread.peer.online}
                presenceStatus={dmThread.peer.presenceStatus}
                showPresence
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="font-display text-base font-bold text-white truncate">
                  {dmThread.peer.displayName}
                </h3>
                {dmThread.peer.profileTitle && (
                  <span
                    className="px-1.5 py-0.5 rounded bg-[#12141A] border border-white/10 text-[10px] font-semibold"
                    style={{ color: dmThread.peer.accentColor || '#E8A33D' }}
                  >
                    {dmThread.peer.profileTitle}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400">@{dmThread.peer.username}</p>
              {dmThread.peer.customStatus && (
                <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-[#12141A] border border-white/[0.06] text-xs text-zinc-200 flex items-center gap-1.5">
                  {dmThread.peer.statusEmoji && <span>{dmThread.peer.statusEmoji}</span>}
                  <span className="truncate">{dmThread.peer.customStatus}</span>
                </div>
              )}
            </div>
            {dmThread.peer.bio && (
              <p className="text-xs text-zinc-300 leading-relaxed">{dmThread.peer.bio}</p>
            )}
          </div>
        </button>

        <div>
          <h4 className="text-xs font-medium text-zinc-400 mb-2.5">Paylaşılan Son Dosyalar</h4>
          {sharedFiles.length === 0 ? (
            <p className="text-xs text-zinc-500">Henüz dosya paylaşılmadı.</p>
          ) : (
            <div className="space-y-2">
              {sharedFiles.map(({ att, authorName, createdAt }) => (
                <MemberSharedFileRow
                  key={att.id}
                  att={att}
                  authorName={authorName}
                  createdAt={createdAt}
                  onOpenAttachment={onOpenAttachment}
                />
              ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  const onlineMembers = members.filter((m) => m.online);
  const offlineMembers = members.filter((m) => !m.online);

  return (
    <aside aria-label="Sunucu Üyeleri" className={containerClass}>
      <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-white">Sunucu Üyeleri</span>
          <span className="text-[11px] font-mono-nums text-zinc-400">{members.length}</span>
        </div>
        {isMobileDrawer && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Paneli kapat"
            className="p-1 rounded-lg text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {canManageRoles && onOpenRolesModal && (
        <button
          type="button"
          onClick={onOpenRolesModal}
          className="w-full px-3 py-1.5 rounded-xl bg-[#1A1D25] hover:bg-[#232734] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5 transition-all active:scale-[0.97]"
        >
          <Shield className="w-3.5 h-3.5 text-[#2EC486]" />
          <span>Rolleri Yönet</span>
        </button>
      )}

      <div>
        <div className="px-2 mb-2 text-xs font-medium text-zinc-400">
          Çevrimiçi — <span className="font-mono-nums">{onlineMembers.length}</span>
        </div>
        <div className="space-y-1">
          {onlineMembers.map((member) => {
            const memberRoles = resolveMemberRoles(member.roleIds, serverRoles);
            const topRole = memberRoles[0] ?? null;
            return (
              <div
                key={member.id}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-white/[0.04] group"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile?.(member)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                >
                  <Avatar
                    name={member.displayName}
                    avatarUrl={member.avatarUrl}
                    size="sm"
                    online
                    presenceStatus={member.presenceStatus}
                    showPresence
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="text-xs font-medium truncate"
                        style={{ color: topRole ? topRole.color : '#F4F4F5' }}
                      >
                        {member.displayName}
                      </span>
                      {topRole && (
                        <span
                          className="text-[10px] font-semibold truncate shrink-0 max-w-[78px]"
                          style={{ color: topRole.color }}
                        >
                          · {topRole.name}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {member.customStatus ? member.customStatus : `@${member.username}`}
                    </div>
                  </div>
                </button>
                {member.id !== currentUserId && (
                  <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    {canModerateUser?.(member.id) &&
                      canKickVoice &&
                      voiceParticipantIds?.has(member.id) &&
                      onKickFromVoice && (
                        <button
                          type="button"
                          onClick={() => void onKickFromVoice(member.id)}
                          aria-label={`${member.displayName} üyesini sesten at`}
                          title="Sesten At"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-300 hover:bg-amber-500/15 transition-all active:scale-90"
                        >
                          <PhoneOff className="w-3.5 h-3.5" />
                        </button>
                      )}
                    {canModerateUser?.(member.id) && canBanMembers && onRequestBan && (
                      <button
                        type="button"
                        onClick={() => onRequestBan(member)}
                        aria-label={`${member.displayName} üyesini yasakla`}
                        title="Sunucudan Yasakla"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition-all active:scale-90"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onStartDm(member.id)}
                      aria-label={`${member.displayName} ile mesajlaş`}
                      title="Direkt mesaj gönder"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-[#F5C56B] hover:bg-white/10 transition-all active:scale-90"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {offlineMembers.length > 0 && (
        <div>
          <div className="px-2 mb-2 text-xs font-medium text-zinc-500">
            Çevrimdışı — <span className="font-mono-nums">{offlineMembers.length}</span>
          </div>
          <div className="space-y-1 opacity-75">
            {offlineMembers.map((member) => {
              const memberRoles = resolveMemberRoles(member.roleIds, serverRoles);
              const topRole = memberRoles[0] ?? null;
              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-white/[0.04] group"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(member)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <Avatar
                      name={member.displayName}
                      avatarUrl={member.avatarUrl}
                      size="sm"
                      online={false}
                      presenceStatus={member.presenceStatus}
                      showPresence
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-xs font-medium truncate"
                          style={{ color: topRole ? topRole.color : '#D4D4D8' }}
                        >
                          {member.displayName}
                        </span>
                        {topRole && (
                          <span
                            className="text-[10px] font-semibold truncate shrink-0 max-w-[78px]"
                            style={{ color: topRole.color }}
                          >
                            · {topRole.name}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 truncate">@{member.username}</div>
                    </div>
                  </button>
                  {member.id !== currentUserId && (
                    <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      {canModerateUser?.(member.id) && canBanMembers && onRequestBan && (
                        <button
                          type="button"
                          onClick={() => onRequestBan(member)}
                          aria-label={`${member.displayName} üyesini yasakla`}
                          title="Sunucudan Yasakla"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition-all active:scale-90"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onStartDm(member.id)}
                        aria-label={`${member.displayName} ile mesajlaş`}
                        title="Direkt mesaj gönder"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-[#F5C56B] hover:bg-white/10 transition-all active:scale-90"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
