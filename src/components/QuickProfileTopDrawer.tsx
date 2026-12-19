import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { LogOut, Palette, Settings, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getStatusLabel, t } from '../i18n/translations';
import type { AppLanguage, PresenceStatus, UserProfile } from '../types/chat';
import { useResolvedFileUrl } from '../utils/blobCache';
import { STUDIO_ACCENT_COLORS, STUDIO_BANNER_COLORS } from '../utils/chatLogic';
import { updateMyProfileInFirestore } from '../utils/firebaseData';
import { uploadProfileImageDataUrl } from '../utils/uploader';
import { Avatar } from './Avatar';

interface QuickProfileTopDrawerProps {
  open: boolean;
  user: UserProfile;
  joinedServerIds: string[];
  language?: AppLanguage;
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onOpenFullSettings: () => void;
  onLogout: () => Promise<void> | void;
}

const PRESENCE_DOTS: Record<PresenceStatus, string> = {
  online: 'bg-emerald-400',
  busy: 'bg-amber-400',
  dnd: 'bg-rose-500',
  invisible: 'bg-zinc-500',
};

const QUICK_STATUS_EMOJIS = ['', '🎧', '🎮', '💻', '☕', '🔥', '✨'];

export function QuickProfileTopDrawer({
  open,
  user,
  joinedServerIds,
  language = 'tr',
  onClose,
  onUserUpdated,
  onOpenFullSettings,
  onLogout,
}: QuickProfileTopDrawerProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [customStatus, setCustomStatus] = useState(user.customStatus || '');
  const [statusEmoji, setStatusEmoji] = useState(user.statusEmoji || '');
  const [profileTitle, setProfileTitle] = useState(user.profileTitle || '');
  const [bio, setBio] = useState(user.bio || '');
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>(
    user.presenceStatus || 'online',
  );
  const [accentColor, setAccentColor] = useState(user.accentColor || '#E8A33D');
  const [bannerColor, setBannerColor] = useState(user.bannerColor || '#171A21');
  const [bannerUrl, setBannerUrl] = useState<string | null>(user.bannerUrl ?? null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const resolvedBannerSrc = useResolvedFileUrl(bannerUrl);

  useEffect(() => {
    if (open) {
      setDisplayName(user.displayName);
      setCustomStatus(user.customStatus || '');
      setStatusEmoji(user.statusEmoji || '');
      setProfileTitle(user.profileTitle || '');
      setBio(user.bio || '');
      setPresenceStatus(user.presenceStatus || 'online');
      setAccentColor(user.accentColor || '#E8A33D');
      setBannerColor(user.bannerColor || '#171A21');
      setBannerUrl(user.bannerUrl ?? null);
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

  const handleBannerFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setMsg(null);
    try {
      const dataUrl = await uploadProfileImageDataUrl(file, 'banner');
      setBannerUrl(dataUrl);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kapak görseli yüklenemedi.',
      });
    } finally {
      setUploadingBanner(false);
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
          bannerColor,
          bannerUrl,
          customStatus: customStatus.trim(),
          statusEmoji: statusEmoji.trim(),
          profileTitle: profileTitle.trim(),
          presenceStatus,
          accentColor,
        },
        joinedServerIds,
      );
      onUserUpdated(updated);
      setMsg({ type: 'ok', text: 'Profil ayarları kaydedildi.' });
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
          aria-label={t(language, 'floatingQuickProfile')}
          data-testid="quick-profile-top-drawer"
          className="fixed inset-0 z-50 flex flex-col items-center pointer-events-auto"
        >
          <motion.button
            type="button"
            aria-label={t(language, 'closeBtn')}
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
            className="relative z-10 w-full max-w-3xl mx-auto rounded-b-3xl bg-[var(--kora-surface)] border-x border-b border-[var(--kora-hairline)] shadow-[0_28px_70px_-10px_rgba(0,0,0,0.85)] max-h-[88vh] flex flex-col overflow-hidden"
          >
            {/* Top Header */}
            <div className="px-5 py-3.5 bg-[var(--kora-header)] border-b border-[var(--kora-hairline)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-[var(--kora-accent)] shrink-0" />
                <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  {t(language, 'floatingQuickProfile')}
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
                  className="px-3 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                  <span>{t(language, 'floatingFullSettings')}</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={onClose}
                  aria-label={t(language, 'closeBtn')}
                  className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>
            </div>

            {/* Body */}
            <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
              {/* Compact Hero Strip */}
              <div className="rounded-2xl overflow-hidden border border-[var(--kora-hairline)] bg-[var(--kora-canvas)]">
                <div
                  className="h-24 relative border-b border-white/[0.06]"
                  style={{
                    backgroundColor: bannerColor,
                    backgroundImage: resolvedBannerSrc
                      ? `url(${resolvedBannerSrc})`
                      : `linear-gradient(135deg, ${accentColor}26 0%, transparent 72%)`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                >
                  <div className="absolute right-2.5 bottom-2 flex items-center gap-1.5">
                    {bannerUrl && (
                      <button
                        type="button"
                        onClick={() => setBannerUrl(null)}
                        className="px-2 py-1 rounded-lg bg-black/75 hover:bg-black/90 text-[11px] text-zinc-200 hover:text-white cursor-pointer"
                      >
                        {t(language, 'profileBannerRemove')}
                      </button>
                    )}
                    <label className="px-2.5 py-1 rounded-lg bg-black/75 hover:bg-black/90 text-[11px] font-medium text-white cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                      <Upload className="w-3 h-3 text-[var(--kora-accent)]" />
                      <span>
                        {uploadingBanner
                          ? '...'
                          : t(language, 'profileBannerUpload')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBannerFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="relative z-10 px-4 pb-4 -mt-8 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex items-end gap-3 min-w-0">
                    <div
                      className="rounded-2xl p-1 bg-[var(--kora-canvas)] shrink-0"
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
                    <div className="min-w-0 pt-9 pb-0.5 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-base font-bold text-white truncate">
                          {displayName || user.displayName}
                        </span>
                        {profileTitle.trim() && (
                          <span
                            className="px-2 py-0.5 rounded-md bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] text-[10px] font-semibold"
                            style={{ color: accentColor }}
                          >
                            {profileTitle.trim()}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        @{user.username}
                        {customStatus.trim()
                          ? ` · ${statusEmoji ? `${statusEmoji} ` : ''}${customStatus.trim()}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="px-2.5 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-xs font-medium text-white cursor-pointer inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                      <span>
                        {uploadingAvatar ? '...' : t(language, 'profileAvatarChange')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFile}
                        className="hidden"
                      />
                    </label>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl(null)}
                        className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-300" />
                        <span>{t(language, 'profileAvatarRemove')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Presence + Banner & Accent Color */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs font-medium text-zinc-300 mb-2">
                    {t(language, 'floatingStatusTitle')}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['online', 'busy', 'dnd', 'invisible'] as PresenceStatus[]).map((statusVal) => (
                      <motion.button
                        key={statusVal}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setPresenceStatus(statusVal)}
                        className={`px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                          presenceStatus === statusVal
                            ? 'border-[var(--kora-accent)] bg-[var(--kora-accent-soft)] text-white'
                            : 'border-[var(--kora-hairline)] bg-[var(--kora-canvas)] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${PRESENCE_DOTS[statusVal]}`} />
                        <span className="truncate">{getStatusLabel(language, statusVal)}</span>
                      </motion.button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <span className="text-xs font-medium text-zinc-300 mb-2 flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                      <span>Düz Kapak Rengi</span>
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {STUDIO_BANNER_COLORS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setBannerColor(b.color);
                            setBannerUrl(null);
                          }}
                          title={b.label}
                          aria-label={`Kapak rengi: ${b.label}`}
                          style={{ backgroundColor: b.color }}
                          className={`w-7 h-7 rounded-lg border border-white/15 transition-transform active:scale-90 cursor-pointer ${
                            bannerColor === b.color && !bannerUrl
                              ? 'ring-2 ring-white scale-110'
                              : 'opacity-85 hover:opacity-100'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        value={bannerColor}
                        onChange={(e) => {
                          setBannerColor(e.target.value);
                          setBannerUrl(null);
                        }}
                        aria-label="Özel düz kapak rengi"
                        className="w-7 h-7 rounded-lg bg-transparent cursor-pointer border border-white/15"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Vurgu Rengi
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {STUDIO_ACCENT_COLORS.map((c) => (
                        <button
                          key={c.color}
                          type="button"
                          onClick={() => setAccentColor(c.color)}
                          title={c.label}
                          aria-label={`Vurgu rengi: ${c.label}`}
                          style={{ backgroundColor: c.color }}
                          className={`w-7 h-7 rounded-lg transition-transform active:scale-90 cursor-pointer ${
                            accentColor === c.color
                              ? 'ring-2 ring-white scale-110'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        aria-label="Özel vurgu rengi"
                        className="w-7 h-7 rounded-lg bg-transparent cursor-pointer border border-white/15"
                      />
                    </div>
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
                    {t(language, 'authDisplayNameLabel')}
                  </label>
                  <input
                    id="quick-prof-name"
                    type="text"
                    maxLength={40}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="quick-prof-title"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Profil Ünvanı / Etiket
                  </label>
                  <input
                    id="quick-prof-title"
                    type="text"
                    maxLength={40}
                    value={profileTitle}
                    onChange={(e) => setProfileTitle(e.target.value)}
                    placeholder="Örn: Ses Tasarımcısı, Oyuncu..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="quick-prof-status" className="text-xs font-medium text-zinc-300">
                    Özel Durum Mesajı & İfade
                  </label>
                  <div className="flex items-center gap-1">
                    {QUICK_STATUS_EMOJIS.map((em) => (
                      <button
                        key={em || 'none'}
                        type="button"
                        onClick={() => setStatusEmoji(em)}
                        className={`px-1.5 py-0.5 rounded-md text-xs transition-colors cursor-pointer ${
                          statusEmoji === em
                            ? 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-[var(--kora-accent-ring)]'
                            : 'text-zinc-400 hover:bg-white/10'
                        }`}
                      >
                        {em || 'Yok'}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="quick-prof-status"
                  type="text"
                  maxLength={80}
                  value={customStatus}
                  onChange={(e) => setCustomStatus(e.target.value)}
                  placeholder="Örn: Oyunda, Müzik dinliyor..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-prof-bio"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  {t(language, 'profileAboutHeading')}
                </label>
                <textarea
                  id="quick-prof-bio"
                  rows={2}
                  maxLength={200}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Kendinizden kısaca bahsedin..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                />
              </div>

              {msg && (
                <div
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    msg.type === 'ok'
                      ? 'bg-[var(--kora-secondary-soft)] border-[var(--kora-secondary)]/35 text-white'
                      : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                  }`}
                >
                  {msg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--kora-hairline)]">
                <div className="flex items-center gap-2 flex-wrap">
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
                    <span>{t(language, 'logoutBtn')}</span>
                  </motion.button>
                </div>

                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-300 cursor-pointer"
                  >
                    {t(language, 'closeBtn')}
                  </motion.button>
                  <motion.button
                    type="submit"
                    disabled={saving || uploadingAvatar || uploadingBanner}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    className="px-4 py-2 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-50 text-xs font-bold text-[var(--kora-accent-fg)] whitespace-nowrap cursor-pointer"
                  >
                    {saving ? t(language, 'savingBtn') : t(language, 'saveProfileBtn')}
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
