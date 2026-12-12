import { useMemo, useState } from 'react';
import { ArrowLeft, Flame, Link2, Search, Star, Upload, X } from 'lucide-react';
import {
  filterGifCatalog,
  GIF_CATALOG,
  GIF_CATEGORIES,
  isValidGifUrl,
  type GifCategoryId,
} from '../utils/chatLogic';

interface GifPickerProps {
  onSelectGif: (gifUrl: string) => void;
  onUploadGifClick: () => void;
  onClose: () => void;
}

const FAVORITE_GIFS_KEY = 'kora_favorite_gifs';

function loadFavoriteGifIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_GIFS_KEY);
    if (!raw) return ['alkis', 'gg'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return ['alkis', 'gg'];
  }
}

export function GifPicker({ onSelectGif, onUploadGifClick, onClose }: GifPickerProps) {
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'categories' | 'trending' | 'favorites' | GifCategoryId>('categories');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(loadFavoriteGifIds);
  const [customUrl, setCustomUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const toggleFavorite = (gifId: string) => {
    setFavoriteIds((prev) => {
      const exists = prev.includes(gifId);
      const next = exists ? prev.filter((id) => id !== gifId) : [gifId, ...prev];
      try {
        localStorage.setItem(FAVORITE_GIFS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  const trimmedQuery = query.trim();
  const showCategoryCards = viewMode === 'categories' && !trimmedQuery;

  const items = useMemo(() => {
    if (showCategoryCards) return [];
    if (viewMode === 'favorites') {
      return filterGifCatalog(GIF_CATALOG, trimmedQuery, 'all', favoriteSet, true);
    }
    if (viewMode === 'trending') {
      return filterGifCatalog(GIF_CATALOG, trimmedQuery, 'trending');
    }
    if (viewMode === 'categories') {
      return filterGifCatalog(GIF_CATALOG, trimmedQuery, 'all');
    }
    return filterGifCatalog(GIF_CATALOG, trimmedQuery, viewMode);
  }, [showCategoryCards, viewMode, trimmedQuery, favoriteSet]);

  const activeCategoryLabel = useMemo(() => {
    if (viewMode === 'trending') return 'Popüler GIFler';
    if (viewMode === 'favorites') return 'Favori GIFlerim';
    return GIF_CATEGORIES.find((c) => c.id === viewMode)?.label ?? 'Kategoriler';
  }, [viewMode]);

  const handleSendUrl = () => {
    const trimmed = customUrl.trim();
    if (!isValidGifUrl(trimmed)) {
      setUrlError('Geçerli bir https:// GIF adresi girin.');
      return;
    }
    setUrlError(null);
    onSelectGif(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-label="GIF Kütüphanesi"
      className="absolute right-4 sm:right-6 bottom-20 z-30 w-[392px] max-w-[calc(100vw-24px)] rounded-2xl bg-[#181A20] border border-white/12 shadow-2xl overflow-hidden"
    >
      {/* Top Studio Header + Search */}
      <div className="p-3 border-b border-white/[0.08] bg-[#13151A] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {viewMode !== 'categories' && !trimmedQuery ? (
              <button
                type="button"
                onClick={() => setViewMode('categories')}
                className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#E8A33D]" />
                <span>{activeCategoryLabel}</span>
              </button>
            ) : (
              <span className="font-display text-xs font-bold text-white tracking-wide whitespace-nowrap">
                GIF Kütüphanesi
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onUploadGifClick}
              className="px-2.5 py-1 rounded-lg bg-[#232630] hover:bg-[#2E3240] text-[11px] font-medium text-zinc-200 flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3 h-3 text-[#E8A33D]" />
              <span>Cihazdan Yükle</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="GIF kütüphanesini kapat"
              className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="GIF ara"
            placeholder="GIF ara... (gg, parti, alkış, kahve)"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#0C0D10] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
          />
        </div>

        {/* Quick Mode Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setViewMode('categories')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'categories'
                ? 'bg-[#E8A33D] text-[#0C0D10]'
                : 'bg-[#101216] text-zinc-400 hover:text-white'
            }`}
          >
            Kategoriler
          </button>
          <button
            type="button"
            onClick={() => setViewMode('trending')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'trending'
                ? 'bg-[#E8A33D] text-[#0C0D10]'
                : 'bg-[#101216] text-zinc-400 hover:text-white'
            }`}
          >
            <Flame className="w-3 h-3" />
            <span>Popüler</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('favorites')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'favorites'
                ? 'bg-[#E8A33D] text-[#0C0D10]'
                : 'bg-[#101216] text-zinc-400 hover:text-white'
            }`}
          >
            <Star className="w-3 h-3" />
            <span>Favoriler ({favoriteIds.length})</span>
          </button>
        </div>
      </div>

      {/* Category Tiles Grid OR GIF Results Grid */}
      <div className="p-2.5 h-72 overflow-y-auto bg-[#14161B]">
        {showCategoryCards ? (
          <div className="grid grid-cols-2 gap-2">
            {GIF_CATEGORIES.map((cat) => {
              const count = GIF_CATALOG.filter((g) => g.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setViewMode(cat.id)}
                  className="group relative rounded-xl overflow-hidden border border-white/10 hover:border-[#E8A33D] bg-[#0C0D10] aspect-[16/10] text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                >
                  <img
                    src={cat.previewUrl}
                    alt={cat.label}
                    className="w-full h-full object-cover opacity-75 group-hover:scale-105 group-hover:opacity-95 transition-all duration-200"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                  <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-1">
                    <span className="font-display text-xs font-bold text-white leading-tight truncate">
                      {cat.label}
                    </span>
                    <span className="text-[10px] font-medium text-zinc-300 tabular-nums shrink-0">
                      {count}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : items.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-xs font-medium text-zinc-300">
              {viewMode === 'favorites'
                ? 'Henüz favori GIF eklemediniz.'
                : 'Aramanızla eşleşen GIF bulunamadı.'}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              {viewMode === 'favorites'
                ? 'GIF kartlarındaki yıldız simgesine basarak favorilerinize ekleyin.'
                : 'Farklı bir anahtar kelime deneyin veya kendi GIF bağlantınızı yapıştırın.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {items.map((item) => {
              const isFav = favoriteSet.has(item.id);
              return (
                <div
                  key={item.id}
                  className="group relative rounded-xl overflow-hidden border border-white/10 hover:border-[#E8A33D] bg-[#0C0D10] aspect-[5/3] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectGif(item.url)}
                    aria-label={`GIF gönder: ${item.title}`}
                    className="w-full h-full block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
                  >
                    <img
                      src={item.url}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-150"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(item.id);
                    }}
                    aria-label={isFav ? `${item.title} favorilerden çıkar` : `${item.title} favorilere ekle`}
                    title={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                    className={`absolute top-1.5 right-1.5 p-1 rounded-md bg-black/70 transition-opacity ${
                      isFav
                        ? 'opacity-100 text-[#E8A33D]'
                        : 'opacity-0 group-hover:opacity-100 text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${isFav ? 'fill-[#E8A33D]' : ''}`} />
                  </button>
                  <span className="pointer-events-none absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-medium text-white">
                    {item.title}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom HTTPS GIF URL input */}
      <div className="p-2.5 border-t border-white/[0.08] bg-[#13151A] space-y-1.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={customUrl}
              onChange={(e) => {
                setCustomUrl(e.target.value);
                setUrlError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSendUrl();
                }
              }}
              aria-label="GIF URL adresi"
              placeholder="https://... GIF bağlantısı yapıştır"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-[#0C0D10] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A33D]"
            />
          </div>
          <button
            type="button"
            onClick={handleSendUrl}
            disabled={!customUrl.trim()}
            className="px-2.5 py-1.5 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] disabled:opacity-40 text-[#0C0D10] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Gönder
          </button>
        </div>
        {urlError && <p className="text-[11px] text-rose-400">{urlError}</p>}
      </div>
    </div>
  );
}
