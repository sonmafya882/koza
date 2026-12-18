import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  ExternalLink,
  FolderUp,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, createGoogleAuthProvider } from '../firebase';
import { LANGUAGE_OPTIONS, t } from '../i18n/translations';
import type { AppLanguage, KoraColorPalette, UserProfile } from '../types/chat';
import {
  buildFallbackUserProfile,
  buildProfileCacheKey,
  deriveUsernameFromEmail,
  isValidEmailAddress,
  KORA_COLOR_PALETTES,
  parseRememberedAccounts,
  REMEMBERED_ACCOUNTS_STORAGE_KEY,
  REMEMBER_SESSION_STORAGE_KEY,
  shouldRememberSession,
  upsertRememberedAccount,
  validateEmailAuthInput,
} from '../utils/chatLogic';
import { ensureUserWorkspaceBootstrap, setPendingRegistrationHint } from '../utils/firebaseData';
import { KoraBrandMark } from './KoraBrandMark';
import { PWAInstallButton } from './PWAInstallButton';

export interface BlockedAccessInfo {
  email: string;
  username?: string;
  displayName?: string;
}

interface AuthScreenProps {
  blockedAccess?: BlockedAccessInfo | null;
  lockedUser?: UserProfile | null;
  language?: AppLanguage;
  colorPalette?: KoraColorPalette;
  onSelectLanguage?: (lang: AppLanguage) => void;
  onSelectPalette?: (palette: KoraColorPalette) => void;
  onUnlockSession?: () => void;
  onAccessCleared?: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

interface MappedAuthError {
  message: string;
  needsProviderEnable?: boolean;
  showNewTabHint?: boolean;
}

function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function loadLastSignedInEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    const accounts = parseRememberedAccounts(
      window.localStorage.getItem(REMEMBERED_ACCOUNTS_STORAGE_KEY),
    );
    return accounts[0]?.email ?? '';
  } catch {
    return '';
  }
}

function loadRememberSessionDefault(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return shouldRememberSession(window.localStorage.getItem(REMEMBER_SESSION_STORAGE_KEY));
  } catch {
    return true;
  }
}

function mapFirebaseAuthError(err: unknown): MappedAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const inIframe = isRunningInIframe();

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'Bu giriş yöntemi henüz Firebase Console üzerinden etkinleştirilmemiş. Authentication → Sign-in method bölümünden sağlayıcıyı açın.',
        needsProviderEnable: true,
      };
    case 'auth/internal-error':
      return {
        message: inIframe
          ? 'Google giriş penceresi gömülü önizleme çerçevesi içinde tarayıcı güvenlik kısıtlamasına takıldı. Uygulamayı yeni sekmede açarak Google ile giriş yapabilir veya E-posta/Şifre ile devam edebilirsiniz.'
          : 'Google ile giriş sırasında geçici bir tarayıcı veya üçüncü taraf çerez engeli oluştu. Açılır pencerelere izin verip tekrar deneyin veya E-posta/Şifre ile devam edin.',
        showNewTabHint: inIframe,
      };
    case 'auth/unauthorized-domain':
      return {
        message: inIframe
          ? 'Bu önizleme adresi Firebase Authentication yetkili alan adları listesinde bulunmuyor. Uygulamayı yeni sekmede açın veya E-posta/Şifre ile giriş yapın.'
          : 'Bu alan adı Firebase Authentication yetkili alan adları listesinde tanımlı değil. Firebase Console üzerinden alan adını ekleyin.',
        showNewTabHint: inIframe,
      };
    case 'auth/popup-blocked':
      return {
        message:
          'Tarayıcı Google giriş penceresini engelledi. Açılır pencerelere izin verin veya uygulamayı yeni sekmede açın.',
        showNewTabHint: inIframe,
      };
    case 'auth/cancelled-popup-request':
      return {
        message: 'Önceki Google giriş isteği iptal edildi. Lütfen tekrar deneyin.',
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        message:
          'Bu tarayıcı ortamı Google açılır pencere oturumunu desteklemiyor. Uygulamayı yeni sekmede açın veya E-posta/Şifre ile giriş yapın.',
        showNewTabHint: inIframe,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        message:
          'Bu e-posta adresi farklı bir giriş yöntemiyle (örneğin E-posta/Şifre) kayıtlı. Lütfen o yöntemle giriş yapın.',
      };
    case 'auth/email-already-in-use':
      return { message: 'Bu e-posta adresi zaten kayıtlı. Giriş Yap sekmesini kullanın.' };
    case 'auth/invalid-email':
      return { message: 'Geçerli bir e-posta adresi girin.' };
    case 'auth/weak-password':
      return { message: 'Şifre çok zayıf. En az 6 karakter kullanın.' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'E-posta adresi veya şifre hatalı.' };
    case 'auth/too-many-requests':
      return { message: 'Çok fazla deneme yapıldı. Lütfen kısa bir süre bekleyin.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Google ile giriş penceresi kapatıldı.' };
    case 'auth/network-request-failed':
      return { message: 'Ağ bağlantısı kurulamadı. İnternet bağlantınızı kontrol edin.' };
    default:
      return {
        message: err instanceof Error ? err.message : 'Kimlik doğrulama tamamlanamadı.',
      };
  }
}

export function AuthScreen({
  lockedUser,
  language = 'tr',
  colorPalette = 'cobalt',
  onSelectLanguage,
  onSelectPalette,
  onUnlockSession,
  onAccessCleared,
  onAuthenticated,
}: AuthScreenProps) {
  const [stage, setStage] = useState<'auth' | 'forgot'>('auth');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifierOrEmail, setIdentifierOrEmail] = useState(loadLastSignedInEmail);
  const [resetEmail, setResetEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [rememberSession, setRememberSession] = useState<boolean>(loadRememberSessionDefault);

  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showConsoleHelp, setShowConsoleHelp] = useState(false);
  const [showNewTabHelp, setShowNewTabHelp] = useState(false);
  const [loading, setLoading] = useState(false);

  // If user still holds a live Firebase session or unlocked state, enter immediately without re-asking password
  useEffect(() => {
    if (lockedUser && onUnlockSession) {
      onUnlockSession();
    }
  }, [lockedUser, onUnlockSession]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        REMEMBER_SESSION_STORAGE_KEY,
        rememberSession ? 'true' : 'false',
      );
    } catch {
      // Ignore storage errors
    }
    if (!rememberSession) {
      void setPersistence(auth, browserSessionPersistence).catch(() => {});
    }
  }, [rememberSession]);

  const completeFirebaseSession = async (
    fbUser: FirebaseUser,
    preferredUsername?: string,
    preferredDisplayName?: string,
  ): Promise<boolean> => {
    try {
      await fbUser.getIdToken();
    } catch {
      // Continue with cached/current token if offline
    }
    onAccessCleared?.();
    const email = fbUser.email || '';
    const resolvedUsername = deriveUsernameFromEmail(email, preferredUsername);
    const resolvedDisplayName =
      (preferredDisplayName && preferredDisplayName.trim().length >= 2
        ? preferredDisplayName.trim()
        : fbUser.displayName?.trim() || resolvedUsername
      ).slice(0, 40);

    let userProfile: UserProfile;
    try {
      userProfile = await ensureUserWorkspaceBootstrap(
        fbUser,
        resolvedUsername,
        resolvedDisplayName,
      );
    } catch {
      userProfile = buildFallbackUserProfile({
        uid: fbUser.uid,
        email,
        displayName: resolvedDisplayName,
        photoURL: fbUser.photoURL,
        emailVerified: fbUser.emailVerified,
      });
    }

    try {
      window.localStorage.setItem(
        buildProfileCacheKey(userProfile.id),
        JSON.stringify(userProfile),
      );
      if (rememberSession && userProfile.email) {
        const providerKind = fbUser.providerData.some((p) => p.providerId === 'google.com')
          ? 'google.com'
          : 'password';
        const existing = parseRememberedAccounts(
          window.localStorage.getItem(REMEMBERED_ACCOUNTS_STORAGE_KEY),
        );
        const nextRemembered = upsertRememberedAccount(existing, {
          uid: userProfile.id,
          email: userProfile.email,
          username: userProfile.username,
          displayName: userProfile.displayName,
          avatarUrl: userProfile.avatarUrl,
          provider: providerKind,
          lastUsedAt: Date.now(),
        });
        window.localStorage.setItem(REMEMBERED_ACCOUNTS_STORAGE_KEY, JSON.stringify(nextRemembered));
      }
    } catch {
      // Ignore storage quota errors
    }

    onAuthenticated(userProfile);
    return true;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    setShowConsoleHelp(false);
    setShowNewTabHelp(false);

    if (mode === 'login') {
      const email = identifierOrEmail.trim();
      if (!isValidEmailAddress(email)) {
        setError('Lütfen kayıtlı geçerli e-posta adresinizi girin.');
        return;
      }
    }

    const validationError = validateEmailAuthInput(mode, {
      identifierOrEmail,
      password,
      username,
      displayName,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      auth.languageCode = 'tr';
      if (rememberSession) {
        await setPersistence(auth, browserLocalPersistence).catch(() => {});
      }
      if (mode === 'register') {
        const email = identifierOrEmail.trim();
        const trimmedUsername = username.trim().toLowerCase();
        const trimmedDisplayName = displayName.trim();

        setPendingRegistrationHint({
          email,
          username: trimmedUsername,
          displayName: trimmedDisplayName,
        });
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: trimmedDisplayName });
        await completeFirebaseSession(cred.user, trimmedUsername, trimmedDisplayName);
      } else {
        const email = identifierOrEmail.trim();
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await completeFirebaseSession(auth.currentUser ?? cred.user);
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setShowConsoleHelp(Boolean(mapped.needsProviderEnable));
      setShowNewTabHelp(Boolean(mapped.showNewTabHint));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoNotice(null);
    setShowConsoleHelp(false);
    setShowNewTabHelp(false);
    setLoading(true);
    try {
      auth.languageCode = 'tr';
      if (rememberSession) {
        await setPersistence(auth, browserLocalPersistence).catch(() => {});
      }
      const provider = createGoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      await completeFirebaseSession(cred.user);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setShowConsoleHelp(Boolean(mapped.needsProviderEnable));
      setShowNewTabHelp(Boolean(mapped.showNewTabHint));
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    const email = resetEmail.trim();
    if (!isValidEmailAddress(email)) {
      setError('Lütfen geçerli bir e-posta adresi girin.');
      return;
    }

    setLoading(true);
    try {
      auth.languageCode = 'tr';
      await sendPasswordResetEmail(auth, email);
      setInfoNotice(
        `${email} adresine şifre sıfırlama bağlantısı gönderildi. Gelen kutunuzu ve spam klasörünü kontrol edin.`,
      );
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/user-not-found') {
        setError('Bu e-posta adresiyle kayıtlı bir hesap bulunamadı.');
      } else {
        const mapped = mapFirebaseAuthError(err);
        setError(mapped.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const currentPageHref = typeof window !== 'undefined' ? window.location.href : '#';

  const renderErrorAlert = () => {
    if (!error) return null;
    return (
      <div
        role="alert"
        data-testid="auth-error-alert"
        className="px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-200 space-y-2"
      >
        <p className="leading-relaxed">{error}</p>
        {showConsoleHelp && (
          <p className="text-[11px] text-rose-100/90 leading-relaxed">
            Adımlar: Firebase Console → Authentication → Sign-in method bölümünden ilgili sağlayıcıyı
            etkinleştirip kaydedin.
          </p>
        )}
        {showNewTabHelp && (
          <a
            href={currentPageHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-white font-semibold transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Uygulamayı Yeni Sekmede Aç</span>
          </a>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full bg-[var(--kora-canvas)] kora-studio-grid text-zinc-100 flex flex-col justify-between p-4 sm:p-8 lg:p-12">
      {/* Top Studio Bar */}
      <header className="w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <KoraBrandMark size="md" />
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            {t(language, 'appName')}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onSelectPalette && (
            <div
              className="flex items-center gap-1 p-1 rounded-full kora-floating-dock backdrop-blur-xl"
              aria-label={t(language, 'floatingPaletteTitle')}
            >
              {KORA_COLOR_PALETTES.map((pal) => {
                const active = pal.id === colorPalette;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    data-testid={`auth-palette-${pal.id}`}
                    onClick={() => onSelectPalette(pal.id)}
                    title={pal.names[language]}
                    aria-label={pal.names[language]}
                    aria-pressed={active}
                    className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                      active ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${pal.accent} 55%, ${pal.secondary} 100%)`,
                    }}
                  />
                );
              })}
            </div>
          )}

          {onSelectLanguage && (
            <div
              className="flex items-center gap-0.5 p-1 rounded-full kora-floating-dock backdrop-blur-xl"
              aria-label={t(language, 'floatingLanguageTitle')}
            >
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = opt.code === language;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    data-testid={`auth-lang-${opt.code}`}
                    onClick={() => onSelectLanguage(opt.code)}
                    title={opt.nativeName}
                    aria-pressed={active}
                    className={`px-2 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          )}

          <PWAInstallButton />
        </div>
      </header>

      {/* Main Split Studio Stage */}
      <main className="w-full max-w-5xl mx-auto my-auto grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-8 lg:gap-12 items-stretch py-4">
        {/* Left Brand Showcase (visible on desktop) */}
        <section className="hidden lg:flex flex-col justify-between py-4 pr-4">
          <div className="space-y-6">
            <div className="text-xs font-medium text-zinc-400 flex items-center gap-2">
              <span>{t(language, 'authTagVoice')}</span>
              <span aria-hidden="true">·</span>
              <span>{t(language, 'authTagScreen')}</span>
              <span aria-hidden="true">·</span>
              <span>{t(language, 'authTagTournament')}</span>
            </div>

            <h1
              className="font-display font-bold tracking-tight text-white leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 3.6vw, 3.25rem)', textWrap: 'balance' }}
            >
              {t(language, 'authHeroHeadline')}
            </h1>

            <p className="text-[15px] text-zinc-400 leading-relaxed max-w-lg">
              {t(language, 'authHeroSub')}
            </p>
          </div>

          <div className="pt-8 border-t border-[var(--kora-hairline)] space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] flex items-center justify-center shrink-0 text-[var(--kora-accent)]">
                <AudioLines className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">{t(language, 'authFeat1Title')}</h2>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {t(language, 'authFeat1Desc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] flex items-center justify-center shrink-0 text-[var(--kora-secondary)]">
                <Trophy className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">{t(language, 'authFeat2Title')}</h2>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {t(language, 'authFeat2Desc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--kora-elevated)] border border-[var(--kora-hairline)] flex items-center justify-center shrink-0 text-[var(--kora-accent)]">
                <FolderUp className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">{t(language, 'authFeat3Title')}</h2>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {t(language, 'authFeat3Desc')}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md mx-auto lg:max-w-none kora-surface-card rounded-2xl p-6 sm:p-8 flex flex-col justify-center"
        >
          <AnimatePresence mode="wait">
            {stage === 'forgot' ? (
              <motion.div
                key="forgot"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
                data-testid="forgot-password-panel"
              >
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl font-bold text-white">
                    {t(language, 'authForgotHeading')}
                  </h2>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    {t(language, 'authForgotDesc')}
                  </p>
                </div>

                <form onSubmit={handlePasswordReset} noValidate className="space-y-4">
                  <div>
                    <label
                      htmlFor="reset-email"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      {t(language, 'authEmailLabel')}
                    </label>
                    <input
                      id="reset-email"
                      name="resetEmail"
                      type="email"
                      autoComplete="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="ornek@gmail.com"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                    />
                  </div>

                  {infoNotice && (
                    <div
                      role="status"
                      className="px-3.5 py-2.5 rounded-xl bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/35 text-xs text-emerald-100 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[var(--kora-secondary)]" />
                      <span>{infoNotice}</span>
                    </div>
                  )}

                  {renderErrorAlert()}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-60 text-sm font-semibold text-[var(--kora-accent-fg)] flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer shadow-[0_10px_28px_-8px_var(--kora-accent-glow)]"
                  >
                    <span>
                      {loading ? t(language, 'authSendingBtn') : t(language, 'authSendResetBtn')}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoNotice(null);
                    setShowNewTabHelp(false);
                    setMode('login');
                    setStage('auth');
                  }}
                  className="w-full py-2 px-3 rounded-xl text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t(language, 'authBackToLogin')}</span>
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="auth"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
                data-testid="auth-form-panel"
              >
                <div className="space-y-1">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    {mode === 'login'
                      ? t(language, 'authLoginHeading')
                      : t(language, 'authRegisterHeading')}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {t(language, 'authOneTimeNote')}
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[var(--kora-canvas)] rounded-xl border border-[var(--kora-hairline)]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setInfoNotice(null);
                      setShowConsoleHelp(false);
                      setShowNewTabHelp(false);
                    }}
                    className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'login'
                        ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {t(language, 'authLoginTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                      setInfoNotice(null);
                      setShowConsoleHelp(false);
                      setShowNewTabHelp(false);
                    }}
                    className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'register'
                        ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {t(language, 'authRegisterTab')}
                  </button>
                </div>

                <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      {t(language, 'authEmailLabel')}
                    </label>
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={identifierOrEmail}
                      onChange={(e) => setIdentifierOrEmail(e.target.value)}
                      placeholder="ornek@gmail.com"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                    />
                  </div>

                  {mode === 'register' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="auth-username"
                          className="block text-xs font-medium text-zinc-300 mb-1.5"
                        >
                          {t(language, 'authUsernameLabel')}
                        </label>
                        <input
                          id="auth-username"
                          name="username"
                          type="text"
                          autoComplete="username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="ornek_kullanici"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="auth-displayname"
                          className="block text-xs font-medium text-zinc-300 mb-1.5"
                        >
                          {t(language, 'authDisplayNameLabel')}
                        </label>
                        <input
                          id="auth-displayname"
                          name="displayName"
                          type="text"
                          autoComplete="name"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Adınız Soyadınız"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300">
                        {t(language, 'authPasswordLabel')}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setInfoNotice(null);
                            setShowConsoleHelp(false);
                            setShowNewTabHelp(false);
                            setResetEmail(identifierOrEmail.trim());
                            setStage('forgot');
                          }}
                          className="text-xs font-medium text-[var(--kora-accent)] hover:text-[var(--kora-accent-hover)] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {t(language, 'authForgotPassword')}
                        </button>
                      )}
                    </div>
                    <input
                      id="auth-password"
                      name="password"
                      type="password"
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t(language, 'authPasswordPlaceholder')}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--kora-canvas)] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                    />
                  </div>

                  <label
                    htmlFor="remember-session-checkbox"
                    className="flex items-center gap-2.5 text-xs text-zinc-300 select-none cursor-pointer py-0.5"
                  >
                    <input
                      id="remember-session-checkbox"
                      data-testid="remember-session-checkbox"
                      type="checkbox"
                      checked={rememberSession}
                      onChange={(e) => setRememberSession(e.target.checked)}
                      className="h-4 w-4 rounded border-white/20 bg-[var(--kora-canvas)] cursor-pointer"
                      style={{ accentColor: 'var(--kora-accent)' }}
                    />
                    <span>{t(language, 'authRememberSession')}</span>
                  </label>

                  {renderErrorAlert()}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] disabled:opacity-60 text-sm font-semibold text-[var(--kora-accent-fg)] flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer shadow-[0_10px_28px_-8px_var(--kora-accent-glow)]"
                  >
                    <span>
                      {loading
                        ? t(language, 'authProcessing')
                        : mode === 'login'
                          ? t(language, 'authLoginTab')
                          : t(language, 'authRegisterTab')}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="pt-4 border-t border-[var(--kora-hairline)] space-y-3">
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-white text-zinc-900 hover:bg-zinc-100 disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.25 0-6-2.2-6.99-5.15H1.01v3.14C3.05 21.2 7.21 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.01 14.02c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.16H1.01C.37 7.45 0 8.9 0 11.66s.37 4.21 1.01 5.5l4-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.8 1.01 6.84l4 3.14c.99-2.95 3.74-5.23 6.99-5.23Z"
                      />
                    </svg>
                    <span>{t(language, 'authGoogleBtn')}</span>
                  </button>

                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--kora-secondary)] shrink-0" />
                    <span>{t(language, 'authSessionBadge')}</span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      </main>

      <footer className="w-full max-w-5xl mx-auto pt-4 flex items-center justify-between text-xs text-zinc-500">
        <span>{t(language, 'appName')}</span>
        <span>{t(language, 'appTagline')}</span>
      </footer>
    </div>
  );
}
