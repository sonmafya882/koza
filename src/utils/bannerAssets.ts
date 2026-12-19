import bannerObsidianWaves from '../assets/images/banner_obsidian_waves_1796738717587.jpg';
import bannerCosmicSlate from '../assets/images/banner_cosmic_slate_1796738718401.jpg';
import bannerEmeraldCanopy from '../assets/images/banner_emerald_canopy_1796738718512.jpg';
import bannerAmberHorizon from '../assets/images/banner_amber_horizon_1796738718659.jpg';

export interface ServerBannerPreset {
  id: string;
  label: string;
  url: string;
  accentColor: string;
}

export const SERVER_BANNER_PRESETS: ServerBannerPreset[] = [
  {
    id: 'obsidian_waves',
    label: 'Obsidyen Dalga',
    url: bannerObsidianWaves,
    accentColor: '#1E2538',
  },
  {
    id: 'cosmic_slate',
    label: 'Kozmik Arduvaz',
    url: bannerCosmicSlate,
    accentColor: '#1B2840',
  },
  {
    id: 'emerald_canopy',
    label: 'Zümrüt Orman',
    url: bannerEmeraldCanopy,
    accentColor: '#152B27',
  },
  {
    id: 'amber_horizon',
    label: 'Kehribar Ufuk',
    url: bannerAmberHorizon,
    accentColor: '#2B2018',
  },
];

export function pickDefaultBannerForServer(serverIdOrName: string): ServerBannerPreset {
  const input = String(serverIdOrName || 'kora');
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return SERVER_BANNER_PRESETS[hash % SERVER_BANNER_PRESETS.length];
}
