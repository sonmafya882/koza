import { useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Pencil,
  PhoneOff,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { RolePermissions, ServerRole, ServerSummary, UserProfile } from '../types/chat';
import {
  canModerateTargetMember,
  DEFAULT_SERVER_ROLE_PRESETS,
  EMPTY_ROLE_PERMISSIONS,
  isAdminEmail,
  isSeededOrDemoMemberRecord,
  normalizeRolePermissions,
  resolveMemberRoles,
  ROLE_PERMISSION_DEFINITIONS,
} from '../utils/chatLogic';
import {
  assignMemberRolesInFirestore,
  createServerRoleInFirestore,
  deleteServerRoleInFirestore,
  ensurePresetRolesInFirestore,
  updateServerRoleInFirestore,
} from '../utils/firebaseData';
import { Avatar } from './Avatar';

interface ServerRolesPanelProps {
  server: ServerSummary;
  members: UserProfile[];
  currentUser: UserProfile;
  resetKey?: string | boolean;
  actorPermissions?: RolePermissions;
  voiceParticipantIds?: Set<string>;
  onKickFromVoice?: (targetUserId: string) => Promise<void> | void;
  onKickFromServer?: (targetUserId: string) => Promise<void> | void;
  onRequestBan?: (targetUser: UserProfile) => void;
  onCleanupDemoMembers?: () => Promise<{ removedMembers: number; removedMessages: number }>;
}

interface ServerRolesModalProps {
  open: boolean;
  server: ServerSummary | null;
  members: UserProfile[];
  currentUser: UserProfile;
  actorPermissions?: RolePermissions;
  voiceParticipantIds?: Set<string>;
  onKickFromVoice?: (targetUserId: string) => Promise<void> | void;
  onKickFromServer?: (targetUserId: string) => Promise<void> | void;
  onRequestBan?: (targetUser: UserProfile) => void;
  onCleanupDemoMembers?: () => Promise<{ removedMembers: number; removedMessages: number }>;
  onClose: () => void;
}

const ROLE_COLOR_PRESETS = [
  '#F59E0B',
  '#EF4444',
  '#38BDF8',
  '#2EC486',
  '#A78BFA',
  '#FB923C',
  '#EC4899',
  '#94A3B8',
];

function summarizePermissions(perms: RolePermissions | undefined): string[] {
  const norm = normalizeRolePermissions(perms);
  if (norm.administrator) return ['Tüm Yetkiler'];
  return ROLE_PERMISSION_DEFINITIONS.filter(
    (def) => def.key !== 'administrator' && norm[def.key],
  ).map((def) => def.label);
}

function RolePermissionChecklist({
  value,
  onChange,
  allowAdminGrant,
  disabled,
}: {
  value: RolePermissions;
  onChange: (next: RolePermissions) => void;
  allowAdminGrant: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
      {ROLE_PERMISSION_DEFINITIONS.map((def) => {
        const restricted =
          !allowAdminGrant && (def.key === 'administrator' || def.key === 'manageRoles');
        const checked = Boolean(value[def.key]);
        return (
          <label
            key={def.key}
            className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors ${
              checked
                ? 'bg-[#E8A33D]/10 border-[#E8A33D]/35'
                : 'bg-[#15171C] border-white/[0.08] hover:border-white/15'
            } ${disabled || restricted ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <input
              type="checkbox"
              checked={checked}
              disabled={disabled || restricted}
              onChange={(e) =>
                onChange({
                  ...value,
                  [def.key]: e.target.checked,
                })
              }
              className="mt-0.5 accent-[#E8A33D] shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white leading-tight">{def.label}</div>
              <div className="text-[10px] text-zinc-400 leading-snug mt-0.5">
                {restricted ? 'Yalnızca Kurucu / Tam Yetkili değiştirebilir.' : def.description}
              </div>
            </div>
          </label>
        );
      })}
    </div>
  );
}

export function ServerRolesPanel({
  server,
  members,
  currentUser,
  resetKey,
  actorPermissions,
  voiceParticipantIds,
  onKickFromVoice,
  onKickFromServer,
  onRequestBan,
  onCleanupDemoMembers,
}: ServerRolesPanelProps) {
  const [tab, setTab] = useState<'roles' | 'members'>('roles');
  const [roleName, setRoleName] = useState('');
  const [roleColor, setRoleColor] = useState(ROLE_COLOR_PRESETS[2]);
  const [rolePosition, setRolePosition] = useState(30);
  const [roleHoist, setRoleHoist] = useState(true);
  const [rolePermissions, setRolePermissions] = useState<RolePermissions>({
    ...EMPTY_ROLE_PERMISSIONS,
  });

  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(ROLE_COLOR_PRESETS[0]);
  const [editPosition, setEditPosition] = useState(20);
  const [editHoist, setEditHoist] = useState(true);
  const [editPermissions, setEditPermissions] = useState<RolePermissions>({
    ...EMPTY_ROLE_PERMISSIONS,
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setTab('roles');
    setEditingRoleId(null);
    setFeedback(null);
  }, [server.id, resetKey]);

  const isRootOwnerOrAdmin =
    server.ownerId === currentUser.id ||
    (server.id === 'srv_kora_topluluk' &&
      isAdminEmail(currentUser.email, Boolean(currentUser.emailVerified)));
  const canGrantAdmin = isRootOwnerOrAdmin || Boolean(actorPermissions?.administrator);
  const canManageRoles = canGrantAdmin || Boolean(actorPermissions?.manageRoles);
  const canKickVoice = canGrantAdmin || Boolean(actorPermissions?.kickVoice);
  const canBanMembers = canGrantAdmin || Boolean(actorPermissions?.banMembers);

  const roles = server.roles ?? [];
  const missingPresetCount = DEFAULT_SERVER_ROLE_PRESETS.filter(
    (p) => !roles.some((r) => r.id === p.id || r.name.toLowerCase() === p.name.toLowerCase()),
  ).length;
  const demoMembersPresent = members.some(
    (m) => m.id !== currentUser.id && isSeededOrDemoMemberRecord(m),
  );

  const handleLoadPresets = async () => {
    if (!canManageRoles || busyKey) return;
    setBusyKey('presets');
    setFeedback(null);
    try {
      await ensurePresetRolesInFirestore(server, currentUser, { forceRestore: true });
      setFeedback({
        type: 'ok',
        text: 'Kurucu, Admin, Yönetici ve Üye rolleri varsayılan yetkileriyle yüklendi.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Hazır roller yüklenemedi.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageRoles || busyKey) return;
    if (!roleName.trim()) {
      setFeedback({ type: 'err', text: 'Lütfen bir rol adı girin.' });
      return;
    }
    setBusyKey('create');
    setFeedback(null);
    try {
      const safePerms = canGrantAdmin
        ? rolePermissions
        : { ...rolePermissions, administrator: false, manageRoles: false };
      const created = await createServerRoleInFirestore(server.id, {
        name: roleName.trim(),
        color: roleColor,
        position: rolePosition,
        hoist: roleHoist,
        permissions: safePerms,
      });
      setRoleName('');
      setRolePermissions({ ...EMPTY_ROLE_PERMISSIONS });
      setFeedback({ type: 'ok', text: `"${created.name}" rolü yetkileriyle oluşturuldu.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Rol oluşturulamadı.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const startEditRole = (role: ServerRole) => {
    setEditingRoleId(role.id);
    setEditName(role.name);
    setEditColor(role.color);
    setEditPosition(role.position);
    setEditHoist(Boolean(role.hoist));
    setEditPermissions(normalizeRolePermissions(role.permissions));
    setFeedback(null);
  };

  const handleSaveEditRole = async (roleId: string) => {
    if (!canManageRoles || busyKey) return;
    setBusyKey(`edit:${roleId}`);
    setFeedback(null);
    try {
      const safePerms = canGrantAdmin
        ? editPermissions
        : { ...editPermissions, administrator: false, manageRoles: false };
      await updateServerRoleInFirestore(
        server.id,
        roleId,
        {
          name: editName.trim(),
          color: editColor,
          position: editPosition,
          hoist: editHoist,
          permissions: safePerms,
        },
        { serverOwnerId: server.ownerId, roles },
      );
      setEditingRoleId(null);
      setFeedback({ type: 'ok', text: 'Rol ve yetki ayarları güncellendi.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Rol güncellenemedi.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteRole = async (role: ServerRole) => {
    if (!canManageRoles || busyKey) return;
    setBusyKey(`del:${role.id}`);
    setFeedback(null);
    try {
      await deleteServerRoleInFirestore(server.id, role.id, {
        serverOwnerId: server.ownerId,
        roles,
      });
      if (editingRoleId === role.id) setEditingRoleId(null);
      setFeedback({ type: 'ok', text: `"${role.name}" rolü silindi.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Rol silinemedi.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleMemberRole = async (member: UserProfile, roleId: string) => {
    if (!canManageRoles || busyKey) return;
    const targetRole = roles.find((r) => r.id === roleId);
    if (
      !canGrantAdmin &&
      (targetRole?.permissions?.administrator || targetRole?.permissions?.manageRoles)
    ) {
      setFeedback({
        type: 'err',
        text: 'Yönetici veya rol düzenleme yetkisi içeren rolleri yalnızca Kurucu atayabilir.',
      });
      return;
    }
    const currentIds = member.roleIds ?? [];
    const exists = currentIds.includes(roleId);
    const nextIds = exists ? currentIds.filter((id) => id !== roleId) : [...currentIds, roleId];
    setBusyKey(`member:${member.id}:${roleId}`);
    setFeedback(null);
    try {
      await assignMemberRolesInFirestore(server.id, member.id, nextIds, {
        serverOwnerId: server.ownerId,
        roles,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Üye rolü güncellenemedi.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePurgeDemo = async () => {
    if (!onCleanupDemoMembers || busyKey) return;
    setBusyKey('purge-demo');
    setFeedback(null);
    try {
      const res = await onCleanupDemoMembers();
      if (res.removedMembers === 0 && res.removedMessages === 0) {
        setFeedback({
          type: 'ok',
          text: 'Sunucuda temizlenecek deneme/test kaydı bulunamadı.',
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `${res.removedMembers} deneme üyesi ve ${res.removedMessages} eski test mesajı kaldırıldı.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Temizlik işlemi tamamlanamadı.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
        <div className="flex items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setTab('roles')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'roles'
                ? 'bg-[#E8A33D] text-[#0C0D10]'
                : 'bg-[#0E1014] text-zinc-400 hover:text-white border border-white/[0.06]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Roller & Yetkiler ({roles.length})</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setTab('members')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'members'
                ? 'bg-[#2EC486] text-[#08120E]'
                : 'bg-[#0E1014] text-zinc-400 hover:text-white border border-white/[0.06]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Üyeler & Rol Atama ({members.length})</span>
          </motion.button>
        </div>

        {canManageRoles && missingPresetCount > 0 && (
          <button
            type="button"
            disabled={busyKey === 'presets'}
            onClick={() => void handleLoadPresets()}
            className="px-3 py-1.5 rounded-xl bg-[#E8A33D]/15 hover:bg-[#E8A33D]/25 border border-[#E8A33D]/35 text-[#F8D082] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {busyKey === 'presets'
                ? 'Yükleniyor...'
                : 'Kurucu / Admin / Yönetici Rollerini Yükle'}
            </span>
          </button>
        )}
      </div>

      {!canManageRoles && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
          Bu sunucuda rol ve yetki ayarlarını yalnızca Kurucu veya Rol Yönetimi yetkisine sahip
          üyeler değiştirebilir.
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-xl border text-xs ${
            feedback.type === 'ok'
              ? 'bg-[#2EC486]/15 border-[#2EC486]/35 text-[#7CE5B5]'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'roles' ? (
        <div className="space-y-4">
          {canManageRoles && (
            <form
              onSubmit={handleCreateRole}
              className="p-4 rounded-2xl bg-[#0E1014] border border-white/10 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-white">Yeni Rol Oluştur</div>
                {missingPresetCount === 0 && (
                  <button
                    type="button"
                    disabled={busyKey === 'presets'}
                    onClick={() => void handleLoadPresets()}
                    className="text-[11px] font-medium text-zinc-400 hover:text-[#F8D082] transition-colors cursor-pointer"
                  >
                    {busyKey === 'presets'
                      ? 'Yenileniyor...'
                      : 'Varsayılan rol yetkilerini sıfırla'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  maxLength={32}
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                  placeholder="Örn: Moderatör, Ses Yetkilisi, VIP"
                  className="sm:col-span-6 px-3 py-2 rounded-xl bg-[#15171C] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                />
                <div className="sm:col-span-3 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#15171C] border border-white/10">
                  <span className="text-[11px] text-zinc-400 shrink-0">Öncelik</span>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={rolePosition}
                    onChange={(e) => setRolePosition(Number(e.target.value) || 0)}
                    className="w-full bg-transparent text-xs text-white focus:outline-none"
                  />
                </div>
                <motion.button
                  type="submit"
                  disabled={busyKey === 'create'}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-55 text-[#0C0D10] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Rol Ekle</span>
                </motion.button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {ROLE_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setRoleColor(c)}
                      aria-label={`Rol rengi: ${c}`}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-lg transition-transform active:scale-90 ${
                        roleColor === c ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={roleColor}
                    onChange={(e) => setRoleColor(e.target.value)}
                    aria-label="Özel rol rengi"
                    className="w-6 h-6 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={roleHoist}
                    onChange={(e) => setRoleHoist(e.target.checked)}
                    className="accent-[#E8A33D]"
                  />
                  <span>Üye listesinde rengi vurgula</span>
                </label>
              </div>

              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <div className="text-[11px] font-semibold text-zinc-300">
                  Bu Role Verilecek Yetkiler
                </div>
                <RolePermissionChecklist
                  value={rolePermissions}
                  onChange={setRolePermissions}
                  allowAdminGrant={canGrantAdmin}
                  disabled={busyKey === 'create'}
                />
              </div>
            </form>
          )}

          {roles.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-2xl bg-[#0E1014] border border-white/[0.07] space-y-3">
              <div className="text-xs text-zinc-400">
                Bu sunucuda henüz rol oluşturulmamış. Hazır Kurucu, Admin, Yönetici ve Üye
                rollerini tek tıkla yükleyebilirsiniz.
              </div>
              {canManageRoles && (
                <button
                  type="button"
                  disabled={busyKey === 'presets'}
                  onClick={() => void handleLoadPresets()}
                  className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Hazır Rolleri Yükle</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {roles.map((role) => {
                const permBadges = summarizePermissions(role.permissions);
                const isEditing = editingRoleId === role.id;
                const lockedForSubAdmin =
                  !canGrantAdmin &&
                  Boolean(role.permissions?.administrator || role.permissions?.manageRoles);
                return (
                  <div
                    key={role.id}
                    className="p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] space-y-3"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="color"
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value)}
                            className="w-7 h-7 rounded-lg bg-transparent border border-white/15 cursor-pointer shrink-0"
                          />
                          <input
                            type="text"
                            maxLength={32}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg bg-[#15171C] border border-white/10 text-xs text-white focus:outline-none"
                          />
                          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#15171C] border border-white/10">
                            <span className="text-[11px] text-zinc-400">Öncelik</span>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              value={editPosition}
                              onChange={(e) => setEditPosition(Number(e.target.value) || 0)}
                              className="w-14 bg-transparent text-xs text-white focus:outline-none"
                            />
                          </div>
                          <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer px-2">
                            <input
                              type="checkbox"
                              checked={editHoist}
                              onChange={(e) => setEditHoist(e.target.checked)}
                              className="accent-[#E8A33D]"
                            />
                            <span>Vurgula</span>
                          </label>
                        </div>

                        <div className="pt-2 border-t border-white/[0.06] space-y-2">
                          <div className="text-[11px] font-semibold text-zinc-300">
                            Rol Yetkileri ({editName || role.name})
                          </div>
                          <RolePermissionChecklist
                            value={editPermissions}
                            onChange={setEditPermissions}
                            allowAdminGrant={canGrantAdmin}
                            disabled={busyKey === `edit:${role.id}`}
                          />
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingRoleId(null)}
                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-zinc-300 cursor-pointer"
                          >
                            İptal
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEditRole(role.id)}
                            disabled={busyKey === `edit:${role.id}`}
                            className="px-3.5 py-1.5 rounded-lg bg-[#2EC486] hover:bg-[#38D493] text-[#08120E] text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{busyKey === `edit:${role.id}` ? 'Kaydediliyor...' : 'Kaydet'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0"
                              style={{ backgroundColor: role.color }}
                            />
                            <span
                              className="text-sm font-semibold truncate"
                              style={{ color: role.color }}
                            >
                              {role.name}
                            </span>
                            <span className="text-[11px] font-mono-nums text-zinc-500">
                              Öncelik: {role.position}
                            </span>
                          </div>

                          {canManageRoles && !lockedForSubAdmin && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditRole(role)}
                                aria-label={`${role.name} rolünü ve yetkilerini düzenle`}
                                className="px-2.5 py-1 rounded-lg bg-[#181B22] hover:bg-white/10 text-[11px] font-semibold text-zinc-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Yetkileri Düzenle</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteRole(role)}
                                disabled={busyKey === `del:${role.id}`}
                                aria-label={`${role.name} rolünü sil`}
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {permBadges.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {permBadges.map((label) => (
                              <span
                                key={label}
                                className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[10px] font-medium text-zinc-300"
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[11px] text-zinc-500">
                            Standart üye (ek moderasyon yetkisi yok)
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {canManageRoles && onCleanupDemoMembers && (demoMembersPresent || server.id === 'srv_kora_topluluk') && (
            <div className="p-3 rounded-xl bg-[#0E1014] border border-white/10 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  Gerçek Üye Doğrulaması & Deneme Kaydı Temizliği
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Eski deneme / bot hesaplarını (ör. Deneme Kullanıcısı, Koreli) sunucudan kalıcı
                  olarak kaldırın.
                </p>
              </div>
              <button
                type="button"
                disabled={busyKey === 'purge-demo'}
                onClick={() => void handlePurgeDemo()}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {busyKey === 'purge-demo'
                    ? 'Temizleniyor...'
                    : 'Deneme / Test Kayıtlarını Temizle'}
                </span>
              </button>
            </div>
          )}

          {members.length === 0 ? (
            <div className="py-12 text-center rounded-2xl bg-[#0E1014] border border-white/[0.07] text-xs text-zinc-400">
              Henüz kayıtlı üye bulunmuyor.
            </div>
          ) : (
            members.map((member) => {
              const assigned = resolveMemberRoles(member.roleIds, roles);
              const assignedIds = new Set(assigned.map((r) => r.id));
              const effectiveActorPerms = isRootOwnerOrAdmin
                ? {
                    ...EMPTY_ROLE_PERMISSIONS,
                    administrator: true,
                    manageServer: true,
                    manageRoles: true,
                    manageChannels: true,
                    kickVoice: true,
                    muteVoice: true,
                    banMembers: true,
                    manageMessages: true,
                    createInvites: true,
                  }
                : (actorPermissions ?? EMPTY_ROLE_PERMISSIONS);
              const canKickTargetVoice = canModerateTargetMember({
                actorId: currentUser.id,
                targetId: member.id,
                serverOwnerId: server.ownerId,
                actorPerms: effectiveActorPerms,
                action: 'kickVoice',
              });
              const canBanTarget = canModerateTargetMember({
                actorId: currentUser.id,
                targetId: member.id,
                serverOwnerId: server.ownerId,
                actorPerms: effectiveActorPerms,
                action: 'banMembers',
              });
              const inVoice = Boolean(voiceParticipantIds?.has(member.id));

              return (
                <div
                  key={member.id}
                  className="p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={member.displayName}
                        avatarUrl={member.avatarUrl}
                        size="sm"
                        online={member.online}
                        presenceStatus={member.presenceStatus}
                        showPresence
                      />
                      <div className="min-w-0">
                        <div
                          className="text-xs font-semibold truncate"
                          style={{ color: assigned[0]?.color || '#F4F4F5' }}
                        >
                          {member.displayName}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          @{member.username}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {server.ownerId === member.id && (
                        <span className="px-2 py-0.5 rounded-md bg-[#E8A33D]/15 text-[#F8D082] text-[10px] font-semibold">
                          Sunucu Sahibi
                        </span>
                      )}

                      {canKickTargetVoice && inVoice && canKickVoice && onKickFromVoice && (
                        <button
                          type="button"
                          onClick={() => void onKickFromVoice(member.id)}
                          className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <PhoneOff className="w-3 h-3" />
                          <span>Sesten At</span>
                        </button>
                      )}

                      {canBanTarget && canBanMembers && onKickFromServer && (
                        <button
                          type="button"
                          onClick={() => void onKickFromServer(member.id)}
                          className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserMinus className="w-3 h-3" />
                          <span>At</span>
                        </button>
                      )}

                      {canBanTarget && canBanMembers && onRequestBan && (
                        <button
                          type="button"
                          onClick={() => onRequestBan(member)}
                          className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Yasakla</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {roles.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {roles.map((role) => {
                        const has = assignedIds.has(role.id);
                        return (
                          <motion.button
                            key={role.id}
                            type="button"
                            disabled={!canManageRoles || busyKey !== null}
                            whileTap={canManageRoles ? { scale: 0.94 } : undefined}
                            onClick={() => void handleToggleMemberRole(member, role.id)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
                              has
                                ? 'bg-white/[0.08] text-white'
                                : 'bg-[#15171C] text-zinc-400 hover:text-zinc-200 border-white/10'
                            } ${canManageRoles ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                            style={has ? { borderColor: role.color, color: role.color } : undefined}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: role.color }}
                            />
                            <span>{role.name}</span>
                            {has && <Check className="w-3 h-3 shrink-0" />}
                          </motion.button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function ServerRolesModal({
  open,
  server,
  members,
  currentUser,
  actorPermissions,
  voiceParticipantIds,
  onKickFromVoice,
  onKickFromServer,
  onRequestBan,
  onCleanupDemoMembers,
  onClose,
}: ServerRolesModalProps) {
  if (!open || !server) return null;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${server.name} Rolleri`}
        data-testid="server-roles-modal"
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-[#101216] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#E8A33D]/15 border border-[#E8A33D]/35 flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4 text-[#E8A33D]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-white truncate">
                  {server.name} · Roller & Yetkiler
                </h2>
                <p className="text-[11px] text-zinc-400 truncate">
                  Kurucu, Admin, Yönetici rolleri ve sesten atma / susturma / yasaklama yetkileri
                </p>
              </div>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={onClose}
              aria-label="Rol penceresini kapat"
              className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </motion.button>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            <ServerRolesPanel
              server={server}
              members={members}
              currentUser={currentUser}
              actorPermissions={actorPermissions}
              voiceParticipantIds={voiceParticipantIds}
              onKickFromVoice={onKickFromVoice}
              onKickFromServer={onKickFromServer}
              onRequestBan={onRequestBan}
              onCleanupDemoMembers={onCleanupDemoMembers}
              resetKey={open}
            />
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
