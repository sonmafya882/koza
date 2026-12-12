import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Film,
  KeyRound,
  Lock,
  MailCheck,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  Users,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import type { UserProfile } from '../types/chat';
import {
  deriveUsernameFromEmail,
  isValidEmailAddress,
  normalizeAccessInviteCode,
  validateEmailAuthInput,
} from '../utils/chatLogic';
import {
  checkUserAccessAllowed,
  ensureUserWorkspaceBootstrap,
  redeemAccessInviteCode,
} from '../utils/firebaseData';
import { downloadWindowsInstaller } from '../utils/installer';
import { PWAInstallButton } from './PWAInstallButton';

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

interface PendingVerificationState {
  email: string;
  username: string;
  displayName: string;
  initialEmailSent: boolean;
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

export function AuthScreen({
  blockedAccess = null,
  onAccessCleared,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [identifierOrEmail, setIdentifierOrEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');

  const [pendingVerification, setPendingVerification] =
    useState<PendingVerificationState | null>(null);
  const [localBlockedAccess, setLocalBlockedAccess] = useState<BlockedAccessInfo | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showConsoleHelp, setShowConsoleHelp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadingExe, setDownloadingExe] = useState(false);
  const [downloadExeError, setDownloadExeError] = useState<string | null>(null);

  const activeBlocked = localBlockedAccess ?? blockedAccess ?? null;

  const handleDownloadExe = async () => {
    if (downloadingExe) return;
    setDownloadingExe(true);
    setDownloadExeError(null);
    try {
      await downloadWindowsInstaller();
    } catch (err) {
      setDownloadExeError(
        err instanceof Error ? err.message : 'Windows kurulum dosyası indirilemedi.',
      );
    } finally {
      setDownloadingExe(false);
    }
  };

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const completeFirebaseSession = async (
    fbUser: FirebaseUser,
    preferredUsername?: string,
    preferredDisplayName?: string,
  ): Promise<boolean> => {
    await fbUser.getIdToken(true);
    const allowed = await checkUserAccessAllowed(fbUser);
    if (!allowed) {
      setPendingVerification(null);
      setLocalBlockedAccess({
        email: fbUser.email || '',
        username: preferredUsername,
        displayName: preferredDisplayName,
      });
      return false;
    }

    setLocalBlockedAccess(null);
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
      if (mode === 'register') {
        auth.languageCode = 'tr';
        const email = identifierOrEmail.trim();
        const trimmedUsername = username.trim().toLowerCase();
        const trimmedDisplayName = displayName.trim();

        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: trimmedDisplayName });
        await sendEmailVerification(cred.user);

        setPendingVerification({
          email,
          username: trimmedUsername,
          displayName: trimmedDisplayName,
          initialEmailSent: true,
        });
        setResendCooldown(60);
        setInfoNotice(`${email} adresine doğrulama bağlantısı gönderildi.`);
      } else {
        const email = identifierOrEmail.trim();
        auth.languageCode = 'tr';
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await cred.user.reload();
        const current = auth.currentUser ?? cred.user;

        if (!current.emailVerified) {
          setPendingVerification({
            email: current.email || email,
            username: deriveUsernameFromEmail(current.email || email),
            displayName: current.displayName || deriveUsernameFromEmail(email),
            initialEmailSent: false,
          });
          setInfoNotice(
            'Bu e-posta adresi henüz doğrulanmamış. Gelen kutunuzu kontrol edin veya yeni bir bağlantı isteyin.',
          );
          return;
        }

        await completeFirebaseSession(current);
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setShowConsoleHelp(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerified = async () => {
    if (!pendingVerification) return;
    setError(null);
    setInfoNotice(null);
    setLoading(true);
    try {
      const current = auth.currentUser;
      if (!current) {
        setPendingVerification(null);
        setError('Oturum süresi doldu. Lütfen tekrar giriş yapın.');
        return;
      }
      await current.reload();
      const reloaded = auth.currentUser ?? current;
      if (!reloaded.emailVerified) {
        setError(
          'E-posta henüz doğrulanmamış görünüyor. E-postanızdaki doğrulama bağlantısına tıkladıktan sonra tekrar deneyin.',
        );
        return;
      }
      await completeFirebaseSession(
        reloaded,
        pendingVerification.username,
        pendingVerification.displayName,
      );
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerification || resendCooldown > 0) return;
    setError(null);
    setInfoNotice(null);
    setLoading(true);
    try {
      const current = auth.currentUser;
      if (!current) {
        setPendingVerification(null);
        setError('Oturum süresi doldu. Lütfen tekrar giriş yapın.');
        return;
      }
      auth.languageCode = 'tr';
      await sendEmailVerification(current);
      setResendCooldown(60);
      setPendingVerification((prev) => (prev ? { ...prev, initialEmailSent: true } : prev));
      setInfoNotice(`Yeni doğrulama e-postası ${pendingVerification.email} adresine gönderildi.`);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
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
      if (!cred.user.emailVerified) {
        setError('Google hesabınızın e-posta doğrulaması eksik görünüyor.');
        return;
      }
      await completeFirebaseSession(cred.user);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRedeemInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBlocked) return;
    setError(null);
    setInfoNotice(null);
    const current = auth.currentUser;
    if (!current) {
      setLocalBlockedAccess(null);
      onAccessCleared?.();
      setError('Oturum süresi doldu. Lütfen tekrar giriş yapın.');
      return;
    }
    const cleanCode = normalizeAccessInviteCode(inviteCodeInput);
    if (cleanCode.length < 6) {
      setError('Lütfen yöneticinin paylaştığı geçerli davet kodunu girin.');
      return;
    }

    setLoading(true);
    try {
      await redeemAccessInviteCode(current, cleanCode);
      setInviteCodeInput('');
      await completeFirebaseSession(
        current,
        activeBlocked.username,
        activeBlocked.displayName,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Davet kodu doğrulanamadı.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecheckAccess = async () => {
    if (!activeBlocked) return;
    setError(null);
    setInfoNotice(null);
    const current = auth.currentUser;
    if (!current) {
      setLocalBlockedAccess(null);
      onAccessCleared?.();
      setError('Oturum süresi doldu. Lütfen tekrar giriş yapın.');
      return;
    }
    setLoading(true);
    try {
      const ok = await completeFirebaseSession(
        current,
        activeBlocked.username,
        activeBlocked.displayName,
      );
      if (!ok) {
        setError(
          'E-postanız henüz yöneticinin izin listesinde görünmüyor. Yöneticiden eklemesini isteyin veya davet kodu kullanın.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erişim kontrolü yapılamadı.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#0C0D10] text-zinc-100 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl border border-white/10 bg-[#14161B] overflow-hidden shadow-2xl">
        {/* Left brand showcase */}
        <div className="lg:col-span-6 p-8 sm:p-10 bg-[#111317] border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col justify-between gap-8">
          <div className="space-y-7">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/server_community_emblem_1796558130787.jpg"
                  alt="Kora amblemi"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-2xl object-cover border border-[#E8A33D]/35"
                />
                <div>
                  <h1 className="font-display text-xl font-bold tracking-tight text-white">Kora</h1>
                  <p className="text-xs text-zinc-400">Ses Odaları · Direkt Mesajlar · Medya Akışı</p>
                </div>
              </div>
              <PWAInstallButton />
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
                Ekipler ve topluluklar için özgün iletişim stüdyosu.
              </h2>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-md">
                Boyut sınırı olmadan dosya ve video paylaşın, canlı ses odalarında buluşun ve tüm
                medyayı tek akışta inceleyin.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-6 border-t border-white/10">
            <div className="flex items-start gap-3">
              <UploadCloud className="w-5 h-5 text-[#E8A33D] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">Sınırsız Dosya</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Parçalı akış ile her boyutta arşiv ve belge yükleyin.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Film className="w-5 h-5 text-[#E8A33D] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">Akıcı Medya</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Anında sarılabilen video oynatıcısı ve galeri görünümü.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#2EC486] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">Özel Davetli Erişim</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Yalnızca yöneticinin onayladığı arkadaşlar ve davet kodlu üyeler girebilir.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Users className="w-5 h-5 text-[#E8A33D] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-white">Ses ve Odalar</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Özel sunucular kurun, canlı ses odalarına katılın.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right auth form, verification screen, or invite-only gate */}
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center bg-[#17191F]">
          {activeBlocked ? (
            <div className="space-y-5" data-testid="invite-only-gate">
              <div className="w-12 h-12 rounded-2xl bg-[#E8A33D]/15 border border-[#E8A33D]/35 flex items-center justify-center">
                <Lock className="w-6 h-6 text-[#E8A33D]" />
              </div>

              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-white">
                  Özel Erişim Gerekli
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Bu Kora Sohbet alanı yalnızca yöneticinin onayladığı arkadaşlar için açıktır.{' '}
                  <span className="font-semibold text-white">{activeBlocked.email}</span> adresi şu
                  anda izin listesinde görünmüyor.
                </p>
              </div>

              <form onSubmit={handleRedeemInvite} className="space-y-3">
                <div>
                  <label
                    htmlFor="access-invite-code"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Özel Davet Kodunuz Varsa Girin
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="access-invite-code"
                      type="text"
                      value={inviteCodeInput}
                      onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                      placeholder="Örn: KORA-8X9M2P4Q"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#0C0D10] border border-white/10 text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                    />
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-60 text-sm font-semibold text-[#0C0D10] flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{loading ? 'Doğrulanıyor...' : 'Davet Kodunu Onayla ve Gir'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleRecheckAccess()}
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#20232B] hover:bg-[#292D37] disabled:opacity-55 border border-white/10 text-sm font-medium text-zinc-200 flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>İznimi Yeniden Kontrol Et</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth).catch(() => {});
                    setLocalBlockedAccess(null);
                    onAccessCleared?.();
                    setError(null);
                    setInfoNotice(null);
                  }}
                  disabled={loading}
                  className="w-full py-2 px-3 rounded-xl text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Farklı bir hesapla giriş yap</span>
                </button>
              </div>
            </div>
          ) : pendingVerification ? (
            <div className="space-y-5" data-testid="email-verification-pending">
              <div className="w-12 h-12 rounded-2xl bg-[#E8A33D]/15 border border-[#E8A33D]/35 flex items-center justify-center">
                <MailCheck className="w-6 h-6 text-[#E8A33D]" />
              </div>

              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-white">
                  E-postanızı Doğrulayın
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  <span className="font-semibold text-white">{pendingVerification.email}</span>{' '}
                  adresine doğrulama bağlantısı gönderildi. Gelen kutunuzu (ve gerekirse Spam
                  klasörünü) kontrol edip bağlantıya tıkladıktan sonra devam edin.
                </p>
              </div>

              {infoNotice && (
                <div className="px-3.5 py-2.5 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/30 text-xs text-emerald-200 flex items-start gap-2">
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

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCheckVerified}
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-60 text-sm font-semibold text-[#0C0D10] flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{loading ? 'Kontrol ediliyor...' : 'Doğruladım, Devam Et'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={loading || resendCooldown > 0}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#20232B] hover:bg-[#292D37] disabled:opacity-55 border border-white/10 text-sm font-medium text-zinc-200 flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>
                    {resendCooldown > 0
                      ? `Tekrar Gönder (${resendCooldown}s)`
                      : pendingVerification.initialEmailSent
                        ? 'Doğrulama E-postasını Tekrar Gönder'
                        : 'Doğrulama E-postası Gönder'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth).catch(() => {});
                    setPendingVerification(null);
                    setError(null);
                    setInfoNotice(null);
                  }}
                  disabled={loading}
                  className="w-full py-2 px-3 rounded-xl text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Farklı bir hesapla giriş yap</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 p-1 bg-[#0C0D10] rounded-xl border border-white/10 mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setShowConsoleHelp(false);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-[#E8A33D] text-[#0C0D10]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Hesap Oluştur
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setShowConsoleHelp(false);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-[#E8A33D] text-[#0C0D10]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Giriş Yap
                </button>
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  </div>
                )}

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Şifre
                  </label>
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

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-60 text-sm font-semibold text-[#0C0D10] flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>
                    {loading
                      ? 'İşleniyor...'
                      : mode === 'register'
                        ? 'Kayıt Ol ve Doğrulama Gönder'
                        : 'Giriş Yap'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="mt-5 pt-5 border-t border-white/10 space-y-2.5">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-white text-zinc-900 hover:bg-zinc-100 disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <MessageSquareText className="w-4 h-4 text-[#C67C18]" />
                  <span>Google ile Devam Et (Anında Doğrulama)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadExe}
                  disabled={downloadingExe}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#20232B] hover:bg-[#292D37] disabled:opacity-60 border border-white/10 text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4 text-[#E8A33D]" />
                  <span>
                    {downloadingExe
                      ? 'Kurulum Dosyası İndiriliyor...'
                      : 'Windows Kurulum Sihirbazı (.exe İndir · 244 KB)'}
                  </span>
                </button>

                {downloadExeError && (
                  <p role="alert" className="text-[11px] text-rose-300 text-center">
                    {downloadExeError}
                  </p>
                )}

                <p className="text-[11px] text-zinc-400 text-center">
                  Tüm mesajlar, sunucular ve profiller bulut üzerinde gerçek zamanlı olarak saklanır.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
