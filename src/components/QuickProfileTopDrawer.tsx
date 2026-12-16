import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Lock, LogOut, Settings, Sparkles, Upload, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { PresenceStatus, UserProfile } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { updateMyProfileInFirestore } from '../utils/firebaseData';
import { uploadProfileImageDataUrl } from '../utils/uploader';
import { Avatar } from './Avatar';

interface QuickProfileTopDrawerProps {
  open: boolean;
  user: UserProfile;
  joinedServerIds: string[];
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onOpenFullSettings: () => void;
  onLockSession?: () => void;
  onLogout: () => Promise<void> | void;
}

const PRESET_AVATARS = [
  '/src/assets/images/avatar_studio_minimal_1796558131593.jpg',
  '/src/assets/images/avatar_creative_portrait_1796558132459.jpg',
  '/src/assets/images/avatar_neon_abstract_1796558130754.jpg',
  '/src/assets/images/server_community_emblem_1796558130787.jpg',
];

const ACCENT_COLORS = ['#E8A33D', '#2EC486', '#38BDF8', '#F43F5E', '#A78BFA', '#FB923C'];

const PRESENCE_OPTIONS: Array<{ value: PresenceStatus; label: string; dot: string }> = [
  { value: 'online', label: 'Çevrimiçi', dot: 'bg-[#2EC486]' },
  { value: 'busy', label: 'Meşgul', dot: 'bg-amber-400' },
  { value: 'dnd', label: 'Rahatsız Etmeyin', dot: 'bg-rose-500' },
  { value: 'invisible', label: 'Görünmez', dot: 'bg-zinc-500' },
];

export function QuickProfileTopDrawer({
  open,
  user,
  joinedServerIds,
  onClose,
  onUserUpdated,
  onOpenFullSettings,
  onLockSession,
  onLogout,
}: QuickProfileTopDrawerProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [customStatus, setCustomStatus] = useState(user.customStatus || '');
  const [bio, setBio] = useState(user.bio || '');
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>(
    user.presenceStatus || 'online',
  );
  const [accentColor, setAccentColor] = useState(user.accentColor || '#E8A33D');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const resolvedBannerSrc = useResolvedFileUrl(user.bannerUrl ?? null);

  useEffect(() => {
    if (open) {
      setDisplayName(user.displayName);
      setCustomStatus(user.customStatus || '');
      setBio(user.bio || '');
      setPresenceStatus(user.presenceStatus || 'online');
      setAccentColor(user.accentColor || '#E8A33D');
      setAvatarUrl(user.avatarUrl);
      setMsg(null);
    }
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleAvatarFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setMsg(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'avatar');
      setAvatarUrl(dataUrl);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Profil görseli yüklenemedi.',
      });
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (displayName.trim().length < 2) {
      setMsg({ type: 'err', text: 'Görünen ad en az 2 karakter olmalıdır.' });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const updated = await updateMyProfileInFirestore(
        user,
        {
          displayName: displayName.trim(),
          bio: bio.trim(),
          avatarUrl,
          bannerColor: user.bannerColor || '#1F2430',
          bannerUrl: user.bannerUrl ?? null,
          customStatus: customStatus.trim(),
          presenceStatus,
          accentColor,
        },
        joinedServerIds,
      );
      onUserUpdated(updated);
      setMsg({ type: 'ok', text: 'Hızlı profil ayarları kaydedildi.' });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Profil güncellenemedi.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hızlı Profil Ayarları"
          data-testid="quick-profile-top-drawer"
          className="fixed inset-0 z-50 flex flex-col items-center pointer-events-auto"
        >
          <motion.button
            type="button"
            aria-label="Hızlı profil çekmecesini kapat"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ y: '-100%', opacity: 0.7 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '-100%', opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="relative z-10 w-full max-w-3xl mx-auto rounded-b-3xl bg-[#15171C] border-x border-b border-white/12 shadow-[0_28px_70px_-10px_rgba(0,0,0,0.85)] max-h-[88vh] flex flex-col overflow-hidden"
          >
            {/* Top Header */}
            <div className="px-5 py-3.5 bg-[#101216] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-[#E8A33D] shrink-0" />
                <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  Hızlı Profil Ayarları
                </h2>
                <span className="hidden sm:inline text-xs text-zinc-400 truncate">
                  @{user.username}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    onClose();
                    onOpenFullSettings();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#1E212B] hover:bg-[#282C38] border border-white/10 text-xs font-semibold text-zinc-100 flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#E8A33D]" />
                  <span>Tam Ayarları Aç</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={onClose}
                  aria-label="Kapat"
                  className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>
            </div>

            {/* Body */}
            <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
              {/* Compact Hero Strip */}
              <div
                className="rounded-2xl overflow-hidden border border-white/10 bg-[#0E1014]"
              >
                <div
                  className="h-20 relative"
                  style={{
                    backgroundColor: user.bannerColor || '#1F2430',
                    backgroundImage: resolvedBannerSrc
                      ? `url(${resolvedBannerSrc})`
                      : `linear-gradient(135deg, ${user.bannerColor || '#1F2430'} 0%, ${accentColor}40 100%)`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                />
                <div className="relative z-10 px-4 pb-4 -mt-8 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex items-end gap-3 min-w-0">
                    <div
                      className="rounded-2xl p-1 bg-[#0E1014] shrink-0"
                      style={{ boxShadow: `0 0 0 2px ${accentColor}` }}
                    >
                      <Avatar
                        name={displayName || user.displayName}
                        avatarUrl={avatarUrl}
                        size="lg"
                        online={presenceStatus !== 'invisible'}
                        presenceStatus={presenceStatus}
                        showPresence
                      />
                    </div>
                    <div className="min-w-0 pt-9 pb-0.5">
                      <div className="font-display text-base font-bold text-white truncate">
                        {displayName || user.displayName}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        @{user.username}
                        {customStatus.trim() ? ` · ${customStatus.trim()}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {PRESET_AVATARS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAvatarUrl(preset)}
                        aria-label="Hazır avatar seç"
                        className={`w-8 h-8 rounded-xl overflow-hidden border transition-all active:scale-95 ${
                          avatarUrl === preset
                            ? 'border-[#E8A33D] ring-2 ring-[#E8A33D]/50'
                            : 'border-white/15 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={preset}
                          alt="Hazır profil görseli"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                    <label className="px-2.5 py-1.5 rounded-xl bg-[#1D2028] hover:bg-[#272B36] border border-white/10 text-xs font-medium text-white cursor-pointer inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5 text-[#E8A33D]" />
                      <span>{uploadingAvatar ? 'Yükleniyor...' : 'Fotoğraf'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Presence + Accent Color */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs font-medium text-zinc-300 mb-2">
                    Durum Göstergesi
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PRESENCE_OPTIONS.map((opt) => (
                      <motion.button
                        key={opt.value}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setPresenceStatus(opt.value)}
                        className={`px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                          presenceStatus === opt.value
                            ? 'border-[#E8A33D] bg-[#E8A33D]/14 text-white'
                            : 'border-white/10 bg-[#0C0D10] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dot}`} />
                        <span className="truncate">{opt.label}</span>
                      </motion.button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-zinc-300 mb-2">Vurgu Rengi</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {ACCENT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setAccentColor(c)}
                        aria-label={`Vurgu rengi: ${c}`}
                        style={{ backgroundColor: c }}
                        className={`w-8 h-8 rounded-xl transition-transform active:scale-90 ${
                          accentColor === c ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      aria-label="Özel vurgu rengi"
                      className="w-8 h-8 rounded-xl bg-transparent cursor-pointer border border-white/15"
                    />
                  </div>
                </div>
              </div>

              {/* Quick Text Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="quick-prof-name"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Görünen Ad
                  </label>
                  <input
                    id="quick-prof-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="quick-prof-status"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Özel Durum Mesajı
                  </label>
                  <input
                    id="quick-prof-status"
                    type="text"
                    maxLength={80}
                    value={customStatus}
                    onChange={(e) => setCustomStatus(e.target.value)}
                    placeholder="Örn: Oyunda, Müzik dinliyor..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="quick-prof-bio"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Hakkında
                </label>
                <textarea
                  id="quick-prof-bio"
                  rows={2}
                  maxLength={200}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Kendinizden kısaca bahsedin..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                />
              </div>

              {msg && (
                <div
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    msg.type === 'ok'
                      ? 'bg-[#2EC486]/15 border-[#2EC486]/35 text-[#7CE5B5]'
                      : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                  }`}
                >
                  {msg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.07]">
                <div className="flex items-center gap-2 flex-wrap">
                  {onLockSession && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      data-testid="quick-lock-session-btn"
                      onClick={() => {
                        onClose();
                        onLockSession();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#E8A33D]/14 hover:bg-[#E8A33D]/24 border border-[#E8A33D]/35 text-xs font-semibold text-[#F4C476] flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Oturumu Kilitle</span>
                    </motion.button>
                  )}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      onClose();
                      void onLogout();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-semibold text-rose-200 flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Çıkış Yap</span>
                  </motion.button>
                </div>

                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-300 cursor-pointer"
                  >
                    Kapat
                  </motion.button>
                  <motion.button
                    type="submit"
                    disabled={saving || uploadingAvatar}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    className="px-4 py-2 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-50 text-xs font-bold text-[#0C0D10] whitespace-nowrap cursor-pointer"
                  >
                    {saving ? 'Kaydediliyor...' : 'Kaydet'}
                  </motion.button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
