import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MessageSquareText,
  Sparkles,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import type { UserProfile } from '../types/chat';
import {
  deriveUsernameFromEmail,
  isValidEmailAddress,
  validateEmailAuthInput,
} from '../utils/chatLogic';
import { ensureUserWorkspaceBootstrap, setPendingRegistrationHint } from '../utils/firebaseData';

export interface BlockedAccessInfo {
  email: string;
  username?: string;
  displayName?: string;
}

interface AuthScreenProps {
  blockedAccess?: BlockedAccessInfo | null;
  onAccessCleared?: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

function mapFirebaseAuthError(err: unknown): { message: string; needsProviderEnable?: boolean } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'E-posta/Şifre ile kayıt henüz Firebase Console üzerinden etkinleştirilmemiş. Authentication → Sign-in method bölümünden "Email/Password" sağlayıcısını açın.',
        needsProviderEnable: true,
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

export function AuthScreen({ onAccessCleared, onAuthenticated }: AuthScreenProps) {
  const autoStartRequested =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [stage, setStage] = useState<'welcome' | 'auth' | 'forgot'>(
    autoStartRequested ? 'auth' : 'welcome',
  );
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifierOrEmail, setIdentifierOrEmail] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');

  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showConsoleHelp, setShowConsoleHelp] = useState(false);
  const [loading, setLoading] = useState(false);

  const completeFirebaseSession = async (
    fbUser: FirebaseUser,
    preferredUsername?: string,
    preferredDisplayName?: string,
  ): Promise<boolean> => {
    await fbUser.getIdToken(true);
    onAccessCleared?.();
    const email = fbUser.email || '';
    const resolvedUsername = deriveUsernameFromEmail(email, preferredUsername);
    const resolvedDisplayName =
      (preferredDisplayName && preferredDisplayName.trim().length >= 2
        ? preferredDisplayName.trim()
        : fbUser.displayName?.trim() || resolvedUsername
      ).slice(0, 40);

    const userProfile = await ensureUserWorkspaceBootstrap(
      fbUser,
      resolvedUsername,
      resolvedDisplayName,
    );
    onAuthenticated(userProfile);
    return true;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    setShowConsoleHelp(false);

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
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoNotice(null);
    setShowConsoleHelp(false);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await completeFirebaseSession(cred.user);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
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

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#070A12] text-zinc-100 flex items-center justify-center p-4 sm:p-8">
      {/* Vibrant colorful atmospheric animated backdrop */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <motion.div
          animate={{ scale: [1, 1.08, 1], x: [0, 18, 0], y: [0, -14, 0] }}
          transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-32 -left-24 h-[34rem] w-[34rem] rounded-full bg-gradient-to-br from-amber-500/35 via-orange-500/20 to-rose-500/25 blur-3xl"
        />
        <motion.div
          animate={{ scale: [1, 1.1, 1], x: [0, -20, 0], y: [0, 16, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-24 -right-24 h-[32rem] w-[32rem] rounded-full bg-gradient-to-bl from-violet-500/35 via-fuchsia-500/20 to-indigo-600/25 blur-3xl"
        />
        <motion.div
          animate={{ scale: [1, 1.07, 1], y: [0, -18, 0] }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-32 left-1/4 h-[32rem] w-[32rem] rounded-full bg-gradient-to-tr from-emerald-500/30 via-teal-400/20 to-cyan-500/25 blur-3xl"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(56,189,248,0.12),transparent_60%)]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-md rounded-3xl border border-white/15 bg-[#10141F]/80 backdrop-blur-2xl p-7 sm:p-9 shadow-[0_32px_90px_-16px_rgba(0,0,0,0.8)]"
      >
        <div className="flex items-center justify-center gap-3 mb-7">
          <motion.img
            whileHover={{ rotate: -4, scale: 1.05 }}
            src="/src/assets/images/server_community_emblem_1796558130787.jpg"
            alt="Kora amblemi"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-2xl object-cover border border-[#E8A33D]/45 shadow-lg shadow-[#E8A33D]/15"
          />
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">Kora</h1>
        </div>

        <AnimatePresence mode="wait">
          {stage === 'welcome' ? (
            <motion.div
              key="welcome"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="pt-1"
              data-testid="auth-welcome"
            >
              <motion.button
                type="button"
                whileHover={{ scale: 1.02, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  setError(null);
                  setInfoNotice(null);
                  setMode('login');
                  setStage('auth');
                }}
                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-[#E8A33D] via-[#F4BA58] to-[#E98A3A] hover:brightness-105 text-sm font-bold text-[#0C0D10] flex items-center justify-center gap-2 shadow-lg shadow-[#E8A33D]/25 transition-all whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Başla</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            </motion.div>
          ) : stage === 'forgot' ? (
            <motion.div
              key="forgot"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-5"
              data-testid="forgot-password-panel"
            >
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-white">Şifremi Unuttum</h2>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Hesabınıza bağlı e-posta adresini girin, şifre sıfırlama bağlantısı gönderelim.
                </p>
              </div>

              <form onSubmit={handlePasswordReset} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    E-posta Adresi
                  </label>
                  <input
                    id="reset-email"
                    name="resetEmail"
                    type="email"
                    autoComplete="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="ornek@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>

                {infoNotice && (
                  <div
                    role="status"
                    className="px-3.5 py-2.5 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/30 text-xs text-emerald-200 flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#2EC486]" />
                    <span>{infoNotice}</span>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200"
                  >
                    {error}
                  </div>
                )}

                <motion.button
                  type="submit"
                  disabled={loading}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-60 text-sm font-semibold text-[#0C0D10] flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{loading ? 'Gönderiliyor...' : 'Sıfırlama Bağlantısı Gönder'}</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
              </form>

              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  setError(null);
                  setInfoNotice(null);
                  setMode('login');
                  setStage('auth');
                }}
                className="w-full py-2 px-3 rounded-xl text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Giriş Yap ekranına dön</span>
              </motion.button>
            </motion.div>
          ) : (
            <motion.div
              key="auth"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-5"
              data-testid="auth-form-panel"
            >
              <div className="flex items-center justify-between gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setError(null);
                    setInfoNotice(null);
                    setShowConsoleHelp(false);
                    setStage('welcome');
                  }}
                  className="text-xs text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Geri</span>
                </motion.button>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#0C0D10] rounded-xl border border-white/10">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfoNotice(null);
                    setShowConsoleHelp(false);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#E8A33D] text-[#0C0D10] shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Giriş Yap
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setInfoNotice(null);
                    setShowConsoleHelp(false);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#E8A33D] text-[#0C0D10] shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Hesap Oluştur
                </motion.button>
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    E-posta Adresi
                  </label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={identifierOrEmail}
                    onChange={(e) => setIdentifierOrEmail(e.target.value)}
                    placeholder="ornek@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>

                {mode === 'register' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    <div>
                      <label
                        htmlFor="auth-username"
                        className="block text-xs font-medium text-zinc-300 mb-1.5"
                      >
                        Kullanıcı Adı
                      </label>
                      <input
                        id="auth-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="ornek_kullanici"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-displayname"
                        className="block text-xs font-medium text-zinc-300 mb-1.5"
                      >
                        Görünen Ad
                      </label>
                      <input
                        id="auth-displayname"
                        name="displayName"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Adınız Soyadınız"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                      />
                    </div>
                  </motion.div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300">
                      Şifre
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setInfoNotice(null);
                          setShowConsoleHelp(false);
                          setResetEmail(identifierOrEmail.trim());
                          setStage('forgot');
                        }}
                        className="text-xs font-medium text-[#E8A33D] hover:text-[#F2B452] transition-colors whitespace-nowrap active:scale-[0.97]"
                      >
                        Şifremi Unuttum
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
                    placeholder="En az 6 karakter"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 space-y-1.5"
                  >
                    <p>{error}</p>
                    {showConsoleHelp && (
                      <p className="text-[11px] text-rose-100/90 leading-relaxed">
                        Adımlar: Firebase Console → Authentication → Sign-in method → &ldquo;Email/Password&rdquo;
                        seçeneğini etkinleştirip kaydedin.
                      </p>
                    )}
                  </div>
                )}

                <motion.button
                  type="submit"
                  disabled={loading}
                  whileHover={{ scale: 1.015, y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-60 text-sm font-semibold text-[#0C0D10] flex items-center justify-center gap-2 transition-colors whitespace-nowrap shadow-md shadow-[#E8A33D]/20 cursor-pointer"
                >
                  <span>
                    {loading
                      ? 'İşleniyor...'
                      : mode === 'login'
                        ? 'Giriş Yap'
                        : 'Hesap Oluştur'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
              </form>

              <div className="pt-4 border-t border-white/10">
                <motion.button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  whileHover={{ scale: 1.01, y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white text-zinc-900 hover:bg-zinc-100 disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <MessageSquareText className="w-4 h-4 text-[#C67C18]" />
                  <span>Google ile Devam Et</span>
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
