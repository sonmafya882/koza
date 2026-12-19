import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  ArrowRight,
  MessageCircle,
  MessageSquarePlus,
  Search,
  Settings,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { DmThread } from '../types/chat';
import type { SettingsTabId } from './SettingsModal';

interface QuickSwitcherItem {
  id: string;
  kind: 'friends' | 'create-group' | 'settings' | 'dm' | 'group';
  title: string;
  subtitle: string;
  keywords: string;
  dmThreadId?: string;
  settingsTab?: SettingsTabId;
}

interface QuickSwitcherModalProps {
  open: boolean;
  dmThreads: DmThread[];
  onClose: () => void;
  onSelectFriends: () => void;
  onOpenCreateGroup: () => void;
  onSelectDmThread: (dmThreadId: string) => void;
  onOpenSettings: (tab?: SettingsTabId) => void;
}

function renderItemIcon(item: QuickSwitcherItem) {
  if (item.kind === 'friends') return <UserPlus className="w-4 h-4 text-[var(--kora-secondary)]" />;
  if (item.kind === 'create-group') return <MessageSquarePlus className="w-4 h-4 text-[var(--kora-accent)]" />;
  if (item.kind === 'settings') return <Settings className="w-4 h-4 text-[var(--kora-accent)]" />;
  if (item.kind === 'group') return <Users className="w-4 h-4 text-[var(--kora-secondary)]" />;
  return <MessageCircle className="w-4 h-4 text-[var(--kora-accent)]" />;
}

export function QuickSwitcherModal({
  open,
  dmThreads,
  onClose,
  onSelectFriends,
  onOpenCreateGroup,
  onSelectDmThread,
  onOpenSettings,
}: QuickSwitcherModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const allItems = useMemo<QuickSwitcherItem[]>(() => {
    const items: QuickSwitcherItem[] = [
      {
        id: 'nav_friends',
        kind: 'friends',
        title: 'Arkadaşlar ve İstekler',
        subtitle: 'Arkadaş ekle, çevrimiçi kişileri gör',
        keywords: 'arkadaslar friends ekle istek dm',
      },
      {
        id: 'nav_create_group',
        kind: 'create-group',
        title: 'Yeni Grup Kur',
        subtitle: 'Birden fazla arkadaşınla grup sohbeti başlat',
        keywords: 'grup kur olustur create group',
      },
      {
        id: 'nav_settings_voice',
        kind: 'settings',
        title: 'Ses Ayarları & Sesimi Duy',
        subtitle: 'Stüdyo ses tonları ve gürültü filtresi',
        keywords: 'ses mikrofon sesimi duy ton radyo kristal derin ayarlar',
        settingsTab: 'voice',
      },
      {
        id: 'nav_settings_profile',
        kind: 'settings',
        title: 'Profil ve Ayarlarım',
        subtitle: 'Görünüm, Dil ve Gizlilik',
        keywords: 'ayarlarim profil tema dil settings',
        settingsTab: 'profile',
      },
    ];

    for (const dm of dmThreads) {
      if (dm.isGroup) {
        const gName = dm.groupName || 'Grup Sohbeti';
        items.push({
          id: `grp_${dm.id}`,
          kind: 'group',
          title: gName,
          subtitle: `Grup · ${dm.participantIds?.length ?? 2} üye`,
          keywords: `${gName} grup sohbet`,
          dmThreadId: dm.id,
        });
      } else {
        items.push({
          id: `dm_${dm.id}`,
          kind: 'dm',
          title: dm.peer.displayName,
          subtitle: `DM · @${dm.peer.username}`,
          keywords: `${dm.peer.displayName} ${dm.peer.username} dm sohbet`,
          dmThreadId: dm.id,
        });
      }
    }

    return items;
  }, [dmThreads]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q),
      )
      .slice(0, 16);
  }, [allItems, query]);

  useEffect(() => {
    if (selectedIndex >= filtered.length) {
      setSelectedIndex(Math.max(0, filtered.length - 1));
    }
  }, [filtered.length, selectedIndex]);

  if (!open) return null;

  const activateItem = (item: QuickSwitcherItem) => {
    onClose();
    if (item.kind === 'friends') {
      onSelectFriends();
      return;
    }
    if (item.kind === 'create-group') {
      onOpenCreateGroup();
      return;
    }
    if (item.kind === 'settings') {
      onOpenSettings(item.settingsTab || 'profile');
      return;
    }
    if ((item.kind === 'dm' || item.kind === 'group') && item.dmThreadId) {
      onSelectDmThread(item.dmThreadId);
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      activateItem(filtered[selectedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hızlı Geçiş"
      data-testid="quick-switcher-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-16 sm:pt-24 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[var(--kora-surface)] border border-[var(--kora-hairline)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--kora-hairline)] bg-[var(--kora-header)] flex items-center gap-3">
          <Search className="w-4 h-4 text-[var(--kora-accent)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Arkadaş, grup, sohbet veya ses ayarı ara..."
            aria-label="Hızlı geçiş araması"
            className="flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              Eşleşen sohbet veya grup bulunamadı.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => activateItem(item)}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--kora-accent-soft)] border border-[var(--kora-accent-ring)] text-white'
                      : 'border border-transparent text-zinc-200 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] flex items-center justify-center shrink-0">
                      {renderItemIcon(item)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate">{item.subtitle}</div>
                    </div>
                  </div>
                  <ArrowRight
                    className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                      selected ? 'text-[var(--kora-accent)] opacity-100' : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--kora-hairline)] bg-[var(--kora-header)] flex items-center justify-between text-[10px] text-zinc-500">
          <span>↑↓ Gezin · Enter Geçiş Yap · Esc Kapat</span>
          <span className="font-mono-nums">Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
