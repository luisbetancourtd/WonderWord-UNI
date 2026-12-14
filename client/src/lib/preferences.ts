import type { ThemeType } from '../types';

export const VALID_THEMES: readonly ThemeType[] = ['papel', 'sepia', 'kindle', 'rose', 'noche'];

export interface ThemeMeta {
  id: ThemeType;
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

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: 'papel',
    label: 'Papier clair',
    shortLabel: 'Papier',
    description: 'Papier ivoire lumineux et cinq pigments aquarelle.',
    swatches: {
      canvas: '#fdfaf3',
      paper: '#fffdf8',
      rail: '#282031',
      accent: '#53335a',
      ink: '#241d24',
    },
  },
  {
    id: 'sepia',
    label: 'Sépia doux',
    shortLabel: 'Sépia',
    description: 'Teinte parchemin chaleureuse pour les lectures longues.',
    swatches: {
      canvas: '#f4ecdb',
      paper: '#fbf5e8',
      rail: '#272014',
      accent: '#b25a2a',
      ink: '#2a2211',
    },
  },
  {
    id: 'kindle',
    label: 'Kindle · Liseuse',
    shortLabel: 'Kindle',
    description: 'Encre électronique mate à fort contraste, sans fioritures.',
    swatches: {
      canvas: '#eceee9',
      paper: '#f6f7f4',
      rail: '#1f2220',
      accent: '#2f5d50',
      ink: '#171918',
    },
  },
  {
    id: 'rose',
    label: 'Rosée',
    shortLabel: 'Rosée',
    description: 'Palette frambuesa, menthe fraîche et bordeaux lumineux.',
    swatches: {
      canvas: '#fff8fa',
      paper: '#ffffff',
      rail: '#4a1932',
      accent: '#c92e62',
      ink: '#3b2a33',
    },
  },
  {
    id: 'noche',
    label: 'Mode Nuit',
    shortLabel: 'Nuit',
    description: 'Fond sombre reposant pour lire le soir sans éblouissement.',
    swatches: {
      canvas: '#16141a',
      paper: '#1e1a26',
      rail: '#100e14',
      accent: '#7fd2c9',
      ink: '#f2ecf3',
    },
  },
];

export const PREF_KEYS = {
  theme: 'wonderword_theme',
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

export function getSavedTheme(): ThemeType {
  try {
    const raw = localStorage.getItem(PREF_KEYS.theme);
    if (raw && (VALID_THEMES as readonly string[]).includes(raw)) {
      return raw as ThemeType;
    }
  } catch {
    // ignore storage errors
  }
  return 'papel';
}

export function saveTheme(theme: ThemeType): void {
  try {
    localStorage.setItem(PREF_KEYS.theme, theme);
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
