import type { UiThemeType, ReadingFilterType } from '../types';

export const VALID_UI_THEMES: readonly UiThemeType[] = ['editorial', 'kindle', 'rose'];
export const VALID_READING_FILTERS: readonly ReadingFilterType[] = ['day', 'sepia', 'night'];

export interface UiThemeMeta {
  id: UiThemeType;
  label: string;
  shortLabel: string;
  description: string;
  details: string;
  previewFont: string;
  previewRadius: string;
  previewBorder: string;
  previewShadow: string;
  swatches: {
    canvas: string;
    paper: string;
    rail: string;
    accent: string;
    ink: string;
  };
}

export interface ReadingFilterMeta {
  id: ReadingFilterType;
  label: string;
  shortLabel: string;
  description: string;
  swatches: {
    canvas: string;
    paper: string;
    rail: string;
    accent: string;
    ink: string;
  };
}

export const UI_THEME_OPTIONS: UiThemeMeta[] = [
  {
    id: 'editorial',
    label: 'Éditorial · WonderWord',
    shortLabel: 'Éditorial',
    description: 'Style littéraire par défaut : Libre Caslon Text, papier pressé et cinq pigments aquarelle.',
    details: 'Libre Caslon + Hanken · Aquarelle',
    previewFont: '"Libre Caslon Text", Georgia, serif',
    previewRadius: '12px',
    previewBorder: '1px solid rgba(36, 29, 36, 0.16)',
    previewShadow: 'none',
    swatches: {
      canvas: '#fdfaf3',
      paper: '#fffdf8',
      rail: '#282031',
      accent: '#53335a',
      ink: '#241d24',
    },
  },
  {
    id: 'kindle',
    label: 'Kindle · Liseuse',
    shortLabel: 'Kindle',
    description: 'Interface minimaliste e-ink : police livre Newsreader, coins nets 4–6 px, zéro ombre et sans halos.',
    details: 'Newsreader · Coins nets · Plat',
    previewFont: '"Newsreader", Georgia, serif',
    previewRadius: '4px',
    previewBorder: '1px solid #171918',
    previewShadow: 'none',
    swatches: {
      canvas: '#eceee9',
      paper: '#f6f7f4',
      rail: '#1c1f1d',
      accent: '#264d42',
      ink: '#171918',
    },
  },
  {
    id: 'rose',
    label: 'Rosée · Clarita',
    shortLabel: 'Rosée',
    description: 'Interface ronde et tactile : polices Fredoka & Nunito, bordures 2 px pastel et boutons en relief 3D.',
    details: 'Fredoka + Nunito · Relief 3D',
    previewFont: '"Fredoka", "Nunito", sans-serif',
    previewRadius: '16px',
    previewBorder: '2px solid #f2c6d7',
    previewShadow: '0 3px 0 rgba(217, 51, 106, 0.2)',
    swatches: {
      canvas: '#fff7fa',
      paper: '#ffffff',
      rail: '#4a1932',
      accent: '#d9336a',
      ink: '#3b2a33',
    },
  },
];

export const READING_FILTER_OPTIONS: ReadingFilterMeta[] = [
  {
    id: 'day',
    label: 'Jour (sans filtre)',
    shortLabel: 'Jour',
    description: 'Palette naturelle lumineuse du thème d’interface actif.',
    swatches: {
      canvas: '#fdfaf3',
      paper: '#fffdf8',
      rail: '#282031',
      accent: '#ffcd11',
      ink: '#241d24',
    },
  },
  {
    id: 'sepia',
    label: 'Sépia doux',
    shortLabel: 'Sépia',
    description: 'Teinte parchemin chaleureuse appliquée par-dessus le thème actif.',
    swatches: {
      canvas: '#f4ecdb',
      paper: '#fbf5e8',
      rail: '#272014',
      accent: '#eaa90d',
      ink: '#2a2211',
    },
  },
  {
    id: 'night',
    label: 'Mode Nuit',
    shortLabel: 'Nuit',
    description: 'Fond sombre reposant adapté au thème actif pour lire le soir.',
    swatches: {
      canvas: '#16141a',
      paper: '#1e1a26',
      rail: '#100e14',
      accent: '#7fd2c9',
      ink: '#f2ecf3',
    },
  },
];

export const FILTER_SWATCHES_BY_THEME: Record<
  UiThemeType,
  Record<ReadingFilterType, { canvas: string; paper: string; rail: string; accent: string }>
> = {
  editorial: {
    day: { canvas: '#fdfaf3', paper: '#fffdf8', rail: '#282031', accent: '#53335a' },
    sepia: { canvas: '#f4ecdb', paper: '#fbf5e8', rail: '#272014', accent: '#b25a2a' },
    night: { canvas: '#16141a', paper: '#1e1a26', rail: '#100e14', accent: '#7fd2c9' },
  },
  kindle: {
    day: { canvas: '#eceee9', paper: '#f6f7f4', rail: '#1c1f1d', accent: '#264d42' },
    sepia: { canvas: '#efe7d5', paper: '#f7f1e3', rail: '#231e17', accent: '#7a4527' },
    night: { canvas: '#131514', paper: '#1b1e1c', rail: '#0d0f0e', accent: '#8dbda9' },
  },
  rose: {
    day: { canvas: '#fff7fa', paper: '#ffffff', rail: '#4a1932', accent: '#f2477e' },
    sepia: { canvas: '#faf0e6', paper: '#fff8f0', rail: '#45232b', accent: '#be3b65' },
    night: { canvas: '#181016', paper: '#231720', rail: '#110a0f', accent: '#e65587' },
  },
};

export const PREF_KEYS = {
  legacyTheme: 'wonderword_theme',
  uiTheme: 'wonderword_ui_theme',
  readingFilter: 'wonderword_reading_filter',
  readerFontSize: 'wonderword_reader_fontsize',
  ttsVoice: 'wonderword_tts_voice',
  ttsRate: 'wonderword_tts_rate',
  showLiaisons: 'wonderword_show_liaisons',
  ipaThreshold: 'wonderword_ipa_threshold',
  fsrsCloze: 'wonderword_fsrs_cloze',
  fsrsAutoAudio: 'wonderword_fsrs_autoaudio',
} as const;

export const IPA_THRESHOLD_OPTIONS = [
  { value: 80 as const, label: 'Légères (mots rares)' },
  { value: 90 as const, label: 'Standard (recommandé)' },
  { value: 95 as const, label: 'Fréquentes' },
  { value: 98 as const, label: 'Maximales' },
  { value: 0 as const, label: 'Masquées' },
];

export type IpaThresholdValue = (typeof IPA_THRESHOLD_OPTIONS)[number]['value'];

export function getSavedUiTheme(): UiThemeType {
  try {
    const raw = localStorage.getItem(PREF_KEYS.uiTheme);
    if (raw && (VALID_UI_THEMES as readonly string[]).includes(raw)) {
      return raw as UiThemeType;
    }
    const legacy = localStorage.getItem(PREF_KEYS.legacyTheme);
    if (legacy === 'kindle' || legacy === 'rose') {
      return legacy;
    }
  } catch {
    // ignore storage errors
  }
  return 'editorial';
}

export function saveUiTheme(theme: UiThemeType): void {
  try {
    localStorage.setItem(PREF_KEYS.uiTheme, theme);
  } catch {
    // ignore
  }
}

export function getSavedReadingFilter(): ReadingFilterType {
  try {
    const raw = localStorage.getItem(PREF_KEYS.readingFilter);
    if (raw && (VALID_READING_FILTERS as readonly string[]).includes(raw)) {
      return raw as ReadingFilterType;
    }
    const legacy = localStorage.getItem(PREF_KEYS.legacyTheme);
    if (legacy === 'sepia') return 'sepia';
    if (legacy === 'noche') return 'night';
  } catch {
    // ignore storage errors
  }
  return 'day';
}

export function saveReadingFilter(filter: ReadingFilterType): void {
  try {
    localStorage.setItem(PREF_KEYS.readingFilter, filter);
  } catch {
    // ignore
  }
}

export function getSavedFontSize(): number {
  try {
    const raw = Number(localStorage.getItem(PREF_KEYS.readerFontSize));
    if (Number.isFinite(raw) && raw >= 16 && raw <= 26) return raw;
  } catch {
    // ignore
  }
  return 21.5;
}

export function saveFontSize(size: number): void {
  try {
    localStorage.setItem(PREF_KEYS.readerFontSize, String(Math.max(16, Math.min(26, size))));
  } catch {
    // ignore
  }
}

export function getSavedTtsVoice(fallback = 'Aoede'): string {
  try {
    const raw = localStorage.getItem(PREF_KEYS.ttsVoice);
    if (raw && ['Aoede', 'Kore', 'Charon', 'Puck', 'Leda', 'Orus'].includes(raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function saveTtsVoice(voice: string): void {
  try {
    localStorage.setItem(PREF_KEYS.ttsVoice, voice);
  } catch {
    // ignore
  }
}

export function getSavedTtsRate(): 0.8 | 1.0 | 1.2 {
  try {
    const raw = Number(localStorage.getItem(PREF_KEYS.ttsRate));
    if (raw === 0.8 || raw === 1.0 || raw === 1.2) return raw;
  } catch {
    // ignore
  }
  return 1.0;
}

export function saveTtsRate(rate: 0.8 | 1.0 | 1.2): void {
  try {
    localStorage.setItem(PREF_KEYS.ttsRate, String(rate));
  } catch {
    // ignore
  }
}

export function getSavedShowLiaisons(): boolean {
  try {
    const raw = localStorage.getItem(PREF_KEYS.showLiaisons);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch {
    // ignore
  }
  return true;
}

export function saveShowLiaisons(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_KEYS.showLiaisons, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export function getSavedIpaThreshold(): IpaThresholdValue {
  try {
    const raw = localStorage.getItem(PREF_KEYS.ipaThreshold);
    if (raw !== null) {
      const num = Number(raw);
      if (num === 80 || num === 90 || num === 95 || num === 98 || num === 0) {
        return num;
      }
    }
  } catch {
    // ignore
  }
  return 90;
}

export function saveIpaThreshold(value: IpaThresholdValue): void {
  try {
    localStorage.setItem(PREF_KEYS.ipaThreshold, String(value));
  } catch {
    // ignore
  }
}

export function getSavedFsrsCloze(): boolean {
  try {
    return localStorage.getItem(PREF_KEYS.fsrsCloze) === '1';
  } catch {
    return false;
  }
}

export function saveFsrsCloze(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_KEYS.fsrsCloze, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export function getSavedFsrsAutoAudio(): boolean {
  try {
    return localStorage.getItem(PREF_KEYS.fsrsAutoAudio) === '1';
  } catch {
    return false;
  }
}

export function saveFsrsAutoAudio(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_KEYS.fsrsAutoAudio, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}
