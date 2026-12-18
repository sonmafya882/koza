import { useState } from 'react';
import { Download, ExternalLink, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Kora uygulamasını cihaza kur"
        className="px-3 py-1.5 rounded-xl bg-[#F0AA43] hover:bg-[#F5BA5D] text-xs font-semibold text-[#090B10] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Uygulamayı Kur</span>
      </button>
    );
  }

  if (isIOS || isAndroid) {
    const inIframe = (() => {
      try {
        return typeof window !== 'undefined' && window.self !== window.top;
      } catch {
        return true;
      }
    })();

    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          aria-label="Mobil uygulama kurulum talimatlarını göster"
          className="px-2.5 py-1.5 rounded-xl bg-[#161B26] hover:bg-[#1E2433] border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#F0AA43]" />
          <span className="hidden sm:inline">Telefona Kur</span>
        </button>

        {showGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mobil Kurulum Rehberi"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-sm rounded-2xl kora-surface-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-white">
                  {isIOS ? 'iPhone / iPad Kurulumu' : 'Android Uygulama Kurulumu'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Kapat"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="text-sm text-zinc-300 space-y-2 list-decimal list-inside leading-relaxed">
                  <li>Safari alt çubuğundaki Paylaş simgesine dokunun.</li>
                  <li>Aşağı kaydırıp Ana Ekrana Ekle seçeneğine dokunun.</li>
                </ol>
              ) : (
                <div className="space-y-3 text-sm text-zinc-300 leading-relaxed">
                  <p className="text-xs text-zinc-400">
                    Kora Sohbet doğrudan APK dosyası yerine Android Chrome üzerinden tam ekran
                    uygulama (PWA) olarak kurulur; oturumunuz açık kalır.
                  </p>
                  <ol className="space-y-2 list-decimal list-inside">
                    {inIframe && <li>Önce aşağıdaki bağlantı ile uygulamayı Chrome’da yeni sekmede açın.</li>}
                    <li>Sağ üstteki tarayıcı menüsüne (⋮) dokunun.</li>
                    <li>
                      <strong className="text-white">Uygulamayı yükle</strong> veya{' '}
                      <strong className="text-white">Ana ekrana ekle</strong> seçeneğini onaylayın.
                    </li>
                  </ol>
                  {inIframe && typeof window !== 'undefined' && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#F0AA43]" />
                      <span>Yeni Sekmede Aç</span>
                    </a>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 rounded-xl bg-[#F0AA43] hover:bg-[#F5BA5D] text-sm font-semibold text-[#090B10] cursor-pointer"
              >
                Tamam
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600/95 border border-amber-400/40 px-3 py-1.5 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Çevrimdışı — Bağlantı bekleniyor</span>
    </div>
  );
}
