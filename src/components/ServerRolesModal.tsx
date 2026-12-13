import { useEffect, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Shield, Trash2, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ServerRole, ServerSummary, UserProfile } from '../types/chat';
import { isAdminEmail, resolveMemberRoles } from '../utils/chatLogic';
import {
  assignMemberRolesInFirestore,
  createServerRoleInFirestore,
  deleteServerRoleInFirestore,
  updateServerRoleInFirestore,
} from '../utils/firebaseData';
import { Avatar } from './Avatar';

interface ServerRolesModalProps {
  open: boolean;
  server: ServerSummary | null;
  members: UserProfile[];
  currentUser: UserProfile;
  onClose: () => void;
}

const ROLE_COLOR_PRESETS = [
  '#E8A33D',
  '#2EC486',
  '#38BDF8',
  '#A78BFA',
  '#F43F5E',
  '#FB923C',
  '#EC4899',
  '#94A3B8',
];

export function ServerRolesModal({
  open,
  server,
  members,
  currentUser,
  onClose,
}: ServerRolesModalProps) {
  const [tab, setTab] = useState<'roles' | 'members'>('roles');
  const [roleName, setRoleName] = useState('');
  const [roleColor, setRoleColor] = useState(ROLE_COLOR_PRESETS[0]);
  const [rolePosition, setRolePosition] = useState(20);
  const [roleHoist, setRoleHoist] = useState(true);

  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(ROLE_COLOR_PRESETS[0]);
  const [editPosition, setEditPosition] = useState(20);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setTab('roles');
      setEditingRoleId(null);
      setFeedback(null);
    }
  }, [open, server?.id]);

  if (!open || !server) return null;

  const canManageRoles =
    server.ownerId === currentUser.id ||
    (server.id === 'srv_kora_topluluk' &&
      isAdminEmail(currentUser.email, Boolean(currentUser.emailVerified)));

  const roles = server.roles ?? [];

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
      const created = await createServerRoleInFirestore(server.id, {
        name: roleName.trim(),
        color: roleColor,
        position: rolePosition,
        hoist: roleHoist,
      });
      setRoleName('');
      setFeedback({ type: 'ok', text: `"${created.name}" rolü oluşturuldu.` });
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
    setFeedback(null);
  };

  const handleSaveEditRole = async (roleId: string) => {
    if (!canManageRoles || busyKey) return;
    setBusyKey(`edit:${roleId}`);
    setFeedback(null);
    try {
      await updateServerRoleInFirestore(server.id, roleId, {
        name: editName.trim(),
        color: editColor,
        position: editPosition,
      });
      setEditingRoleId(null);
      setFeedback({ type: 'ok', text: 'Rol güncellendi.' });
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
      await deleteServerRoleInFirestore(server.id, role.id);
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
    const currentIds = member.roleIds ?? [];
    const exists = currentIds.includes(roleId);
    const nextIds = exists ? currentIds.filter((id) => id !== roleId) : [...currentIds, roleId];
    setBusyKey(`member:${member.id}:${roleId}`);
    setFeedback(null);
    try {
      await assignMemberRolesInFirestore(server.id, member.id, nextIds);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Üye rolü güncellenemedi.',
      });
    } finally {
      setBusyKey(null);
    }
  };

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
          className="w-full max-w-2xl max-h-[88vh] rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-3.5 bg-[#101216] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#E8A33D]/15 border border-[#E8A33D]/35 flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4 text-[#E8A33D]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-white truncate">
                  {server.name} · Roller
                </h2>
                <p className="text-[11px] text-zinc-400 truncate">
                  Özel renkli roller oluşturun ve sunucu üyelerine atayın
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

          {/* Subtabs */}
          <div className="px-5 pt-3 pb-2 border-b border-white/[0.07] flex items-center gap-2 shrink-0 bg-[#13151A]">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setTab('roles')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'roles'
                  ? 'bg-[#E8A33D] text-[#0C0D10]'
                  : 'bg-[#0E1014] text-zinc-400 hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Roller ({roles.length})</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setTab('members')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'members'
                  ? 'bg-[#2EC486] text-[#08120E]'
                  : 'bg-[#0E1014] text-zinc-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Üyelere Rol Ata ({members.length})</span>
            </motion.button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!canManageRoles && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
                Bu sunucuda rolleri yalnızca sunucu sahibi düzenleyebilir. Sol paneldeki{' '}
                <strong>+</strong> düğmesinden kendi sunucunuzu kurup dilediğiniz rolleri
                oluşturabilirsiniz.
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
                    <div className="text-xs font-semibold text-white">Yeni Rol Oluştur</div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <input
                        type="text"
                        maxLength={32}
                        value={roleName}
                        onChange={(e) => setRoleName(e.target.value)}
                        placeholder="Örn: Moderatör, VIP, Tasarımcı"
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
                  </form>
                )}

                {roles.length === 0 ? (
                  <div className="py-12 text-center rounded-2xl bg-[#0E1014] border border-white/[0.07] text-xs text-zinc-400">
                    Bu sunucuda henüz rol oluşturulmamış.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {roles.map((role) => (
                      <div
                        key={role.id}
                        className="p-3 rounded-xl bg-[#0E1014] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5"
                      >
                        {editingRoleId === role.id ? (
                          <div className="w-full flex flex-wrap items-center gap-2">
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
                            <input
                              type="number"
                              min={0}
                              max={999}
                              value={editPosition}
                              onChange={(e) => setEditPosition(Number(e.target.value) || 0)}
                              className="w-20 px-2.5 py-1.5 rounded-lg bg-[#15171C] border border-white/10 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveEditRole(role.id)}
                              disabled={busyKey === `edit:${role.id}`}
                              className="px-3 py-1.5 rounded-lg bg-[#2EC486] text-[#08120E] text-xs font-bold flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Kaydet</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRoleId(null)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/10 text-xs text-zinc-300"
                            >
                              İptal
                            </button>
                          </div>
                        ) : (
                          <>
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

                            {canManageRoles && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => startEditRole(role)}
                                  aria-label={`${role.name} rolünü düzenle`}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteRole(role)}
                                  disabled={busyKey === `del:${role.id}`}
                                  aria-label={`${role.name} rolünü sil`}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {roles.length === 0 ? (
                  <div className="py-12 text-center rounded-2xl bg-[#0E1014] border border-white/[0.07] text-xs text-zinc-400">
                    Önce &ldquo;Roller&rdquo; sekmesinden en az bir rol oluşturun.
                  </div>
                ) : (
                  members.map((member) => {
                    const assigned = resolveMemberRoles(member.roleIds, roles);
                    const assignedIds = new Set(assigned.map((r) => r.id));
                    return (
                      <div
                        key={member.id}
                        className="p-3.5 rounded-xl bg-[#0E1014] border border-white/[0.08] space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2.5">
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
                          {server.ownerId === member.id && (
                            <span className="px-2 py-0.5 rounded-md bg-[#E8A33D]/15 text-[#F8D082] text-[10px] font-semibold">
                              Sunucu Sahibi
                            </span>
                          )}
                        </div>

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
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
