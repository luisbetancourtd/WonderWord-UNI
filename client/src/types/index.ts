export type ViewType = 'dashboard' | 'library' | 'reader' | 'shadowing' | 'vocabulary' | 'settings';

export type UiThemeType = 'editorial' | 'kindle' | 'rose';
export type ReadingFilterType = 'day' | 'sepia' | 'night';

export interface User {
  id: string;
  email: string;
  displayName: string;
  nativeLang: string;
  targetLang: string;
  avatarUrl?: string | null;
  isVerified?: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
  emailSent?: boolean;
  verifyUrl?: string;
  message?: string;
}

export interface ChapterSummary {
  id: string;
  number: number;
  title: string;
  wordCount: number;
}

export interface BookSummary {
  id: string;
  slug: string;
  title: string;
  author: string;
  description?: string;
  excerpt?: string;
  coverColor: string;
  coverImage?: string;
  coverUrl?: string;
  publisher: string;
  language: string;
  cefrLevel: string;
  year: number;
  genre: string;
  totalChapters: number;
  totalWords: number;
  chapters?: ChapterSummary[];
  isAdded?: boolean;
  currentChapter?: number;
  currentChapterTitle?: string;
  progressPercent?: number;
  status?: string;
  lastReadAt?: string;
}

export interface ChapterDetail {
  id: string;
  number: number;
  title: string;
  contentHtml: string;
  wordCount: number;
  audioUrl?: string;
}

export interface CatalogBookItem {
  id: string;
  slug?: string;
  source: 'Gutenberg' | 'DraCor' | 'Patrimoine';
  title: string;
  author: string;
  language: 'fr' | 'de';
  cefrLevel: 'B1' | 'B2' | 'C1';
  year?: number;
  coverUrl?: string;
  coverColor: string;
  description: string;
  excerpt?: string;
  genre?: string;
  downloadUrl?: string;
  downloads?: number;
  isImported?: boolean;
  currentChapter?: number;
  totalChapters?: number;
  totalWords?: number;
  chapters?: ChapterSummary[];
}

export interface DiscoverCatalogResponse {
  items: CatalogBookItem[];
  page: number;
  hasMore: boolean;
  totalAvailable: number;
}
