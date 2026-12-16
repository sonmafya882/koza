import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  Check,
  ExternalLink,
  Monitor,
  MonitorUp,
  Volume2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { Channel, StreamSource } from '../types/chat';
import { getStreamQualityConfig, type StreamQualityPreset } from '../utils/chatLogic';

function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isDisplayCapturePolicyDisallowed(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return policy.allowsFeature('display-capture') === false;
    }
  } catch {
    // Ignore feature policy check error
  }
  return false;
}

interface GoLiveModalProps {
  open: boolean;
  serverName: string;
  voiceChannels: Channel[];
  activeVoiceChannelId: string | null;
  activeVoiceChannelName?: string;
  error: string | null;
  onClearError: () => void;
  onClose: () => void;
  onStartBroadcast: (options: {
    channelId: string;
    source: StreamSource;
    quality: StreamQualityPreset;
    includeSystemAudio: boolean;
  }) => Promise<boolean>;
}

const QUALITY_OPTIONS: StreamQualityPreset[] = ['480p30', '720p30', '1080p60'];

export function GoLiveModal({
  open,
  serverName,
  voiceChannels,
  activeVoiceChannelId,
  activeVoiceChannelName,
  error,
  onClearError,
  onClose,
  onStartBroadcast,
}: GoLiveModalProps) {
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [source, setSource] = useState<StreamSource>('screen');
  const [quality, setQuality] = useState<StreamQualityPreset>('720p30');
  const [includeSystemAudio, setIncludeSystemAudio] = useState(true);
  const [starting, setStarting] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    onClearError();
    setStarting(false);
    setSelectedChannelId(activeVoiceChannelId || voiceChannels[0]?.id || '');
    setSource('screen');
    setQuality('720p30');
    setIncludeSystemAudio(true);
  }, [open, activeVoiceChannelId, voiceChannels, onClearError]);

  if (!open) return null;

  const inIframe = isRunningInIframe();
  const displayCaptureBlockedInFrame =
    source === 'screen' && inIframe && isDisplayCapturePolicyDisallowed();
  const currentPageHref = typeof window !== 'undefined' ? window.location.href : '#';

  const targetRoomName =
    activeVoiceChannelName ||
    voiceChannels.find((c) => c.id === selectedChannelId)?.name ||
    'Ses Odası';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (starting) return;
    setStarting(true);
    try {
      const ok = await onStartBroadcast({
        channelId: selectedChannelId,
        source,
        quality,
        includeSystemAudio,
      });
      if (ok) {
        onClose();
      }
    } finally {
      setStarting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ekran Paylaşımı"
      data-testid="go-live-modal"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-md max-h-[90vh] rounded-2xl bg-[#15171C] border border-white/10 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#101216] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/35 flex items-center justify-center shrink-0">
              <MonitorUp className="w-4 h-4 text-[#2EC486]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                Ekran Paylaşımı
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                {serverName} · #{targetRoomName} sesli odası
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Source Selector */}
          <div>
            <span className="block text-xs font-semibold text-zinc-300 mb-2">Ne Paylaşmak İstiyorsun?</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSource('screen');
                  onClearError();
                }}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  source === 'screen'
                    ? 'bg-[#1A2421] border-[#2EC486] text-white'
                    : 'bg-[#0E1014] border-white/[0.08] text-zinc-300 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="flex items-center gap-2 text-xs font-bold">
                    <Monitor className="w-4 h-4 text-[#2EC486]" />
                    <span>Ekran / Pencere</span>
                  </span>
                  {source === 'screen' && <Check className="w-3.5 h-3.5 text-[#2EC486]" />}
                </div>
                <p className="text-[11px] text-zinc-400">
                  Tam ekran, uygulama penceresi veya tarayıcı sekmesi paylaş.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSource('camera');
                  onClearError();
                }}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  source === 'camera'
                    ? 'bg-[#1D2029] border-[#E8A33D] text-white'
                    : 'bg-[#0E1014] border-white/[0.08] text-zinc-300 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="flex items-center gap-2 text-xs font-bold">
                    <Camera className="w-4 h-4 text-[#E8A33D]" />
                    <span>Kamera</span>
                  </span>
                  {source === 'camera' && <Check className="w-3.5 h-3.5 text-[#E8A33D]" />}
                </div>
                <p className="text-[11px] text-zinc-400">
                  Sesli odada kameranı açarak görüntülü konuş.
                </p>
              </button>
            </div>
          </div>

          {/* Quality Preset */}
          <div>
            <span className="block text-xs font-semibold text-zinc-300 mb-2">Görüntü Kalitesi</span>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {QUALITY_OPTIONS.map((preset) => {
                const cfg = getStreamQualityConfig(preset);
                const active = quality === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuality(preset)}
                    className={`py-2 px-2 sm:px-3 rounded-xl border text-xs font-semibold font-mono-nums transition-colors flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#E8A33D] text-[#0C0D10] border-[#E8A33D]'
                        : 'bg-[#0E1014] text-zinc-300 border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    <span>{cfg.height}p</span>
                    <span className="hidden sm:inline opacity-70" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[10px] sm:text-xs opacity-85">{cfg.frameRate} FPS</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* System Audio Toggle */}
          {source === 'screen' && (
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0E1014] border border-white/[0.08] cursor-pointer">
              <span className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <Volume2 className="w-4 h-4 text-[#2EC486]" />
                <span>Ekran / Sekme sesini de paylaş</span>
              </span>
              <input
                type="checkbox"
                checked={includeSystemAudio}
                onChange={(e) => setIncludeSystemAudio(e.target.checked)}
                className="w-4 h-4 accent-[#2EC486]"
              />
            </label>
          )}

          {displayCaptureBlockedInFrame && !error && (
            <div
              role="status"
              data-testid="go-live-policy-notice"
              className="px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 text-xs text-amber-100 space-y-2"
            >
              <p className="leading-relaxed">
                Önizleme penceresi (iframe) tarayıcıda ekran paylaşımını kısıtlayabilir. Ekran
                paylaşımı açılmazsa uygulamayı yeni sekmede açabilir veya Kamera ile devam
                edebilirsiniz.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={currentPageHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-white font-semibold transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Uygulamayı Yeni Sekmede Aç</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSource('camera');
                    onClearError();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8A33D]/20 hover:bg-[#E8A33D]/30 text-[#F4C476] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Kamera ile Devam Et</span>
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="go-live-error-alert"
              className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 space-y-2"
            >
              <p className="leading-relaxed">{error}</p>
              {(inIframe || source === 'screen') && (
                <div className="flex flex-wrap items-center gap-2">
                  {inIframe && (
                    <a
                      href={currentPageHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-white font-semibold transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Uygulamayı Yeni Sekmede Aç</span>
                    </a>
                  )}
                  {source === 'screen' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSource('camera');
                        onClearError();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8A33D]/20 hover:bg-[#E8A33D]/30 text-[#F4C476] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Kamera ile Devam Et</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-colors cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={starting || !selectedChannelId}
              className="px-5 py-2 rounded-xl bg-[#2EC486] hover:bg-[#38D493] disabled:opacity-50 text-xs font-bold text-[#07140E] flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              {source === 'camera' ? (
                <Camera className="w-3.5 h-3.5" />
              ) : (
                <MonitorUp className="w-3.5 h-3.5" />
              )}
              <span>
                {starting
                  ? 'Başlatılıyor...'
                  : source === 'camera'
                    ? 'Kamerayı Aç'
                    : 'Ekranı Paylaş'}
              </span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
