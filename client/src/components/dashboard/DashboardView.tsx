import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { ViewType, User, BookSummary } from '../../types';
import { apiFetch } from '../../lib/api';
import {
  normalizeVocabularyLemma,
  type CorpusEntryItem,
  type CorpusCefrLevel,
} from '../../lib/corpusMatch';
import {
  BookOpen,
  ArrowRight,
  Volume2,
  Sparkles,
  Check,
  Mic,
  BookOpenCheck,
  Brain,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { quickClientIpa, type SupportedLang } from '../reader/ReaderView';

interface VocabularyCardSummary {
  id: string;
  word: string;
  ipa: string;
  translation: string;
  definition?: string;
  grammatical?: string;
  contextSentence?: string | null;
  language: string;
  status: string;
  isDue?: boolean;
  retrievability?: number;
  lastReview?: string | null;
  nextReview?: string | null;
  createdAt: string;
}

const MAX_CAROUSEL_BOOKS = 6;

// Temps relatif en français réel (« il y a 2 jours », « dans 3 heures »)
function formatRelativeFr(dateInput?: string | null, now: number = Date.now()): string {
  if (!dateInput) return '';
  const t = new Date(dateInput).getTime();
  if (Number.isNaN(t)) return '';
  const diffMin = Math.round((t - now) / 60000);
  const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
  const abs = Math.abs(diffMin);
  if (abs < 1) return 'à l’instant';
  if (abs < 60) return rtf.format(diffMin, 'minute');
  const diffH = Math.round(diffMin / 60);
  if (Math.abs(diffH) < 24) return rtf.format(diffH, 'hour');
  const diffD = Math.round(diffH / 24);
  if (Math.abs(diffD) < 30) return rtf.format(diffD, 'day');
  return rtf.format(Math.round(diffD / 30), 'month');
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

interface WordAnalysisResponse {
  word: string;
  lemma: string;
  ipa: string;
  synonyms: string[];
  translation: string;
  definition: string;
  grammatical: string;
  language: string;
}

type CorpusLevelGroup = 'ALL' | 'A1_A2' | 'B1_B2' | 'C1_C2';

interface DashboardViewProps {
  user?: User | null;
  onNavigate: (view: ViewType) => void;
  onSelectBook?: (bookId: string, chapterNumber?: number) => void;
  onStatsLoaded?: (stats: {
    booksCount: number;
    vocabCount: number;
    activityPercent?: number;
  }) => void;
}

function toLocalIsoDate(dateInput?: string | Date | null): string | null {
  if (!dateInput) return null;
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function formatCorpusDisplayWord(item: CorpusEntryItem, lang: 'fr' | 'de'): string {
  const raw = item.lemma.trim();
  if (!raw) return raw;
  if (lang === 'de' && item.partOfSpeech?.toLowerCase().includes('substantiv')) {
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  return raw;
}

function matchesLevelGroup(level: CorpusCefrLevel, group: CorpusLevelGroup): boolean {
  if (group === 'ALL') return true;
  if (group === 'A1_A2') return level === 'A1' || level === 'A2';
  if (group === 'B1_B2') return level === 'B1' || level === 'B2';
  return level === 'C1' || level === 'C2';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  onNavigate,
  onSelectBook,
  onStatsLoaded,
}) => {
  const [myLibrary, setMyLibrary] = useState<BookSummary[]>([]);
  const [vocabCards, setVocabCards] = useState<VocabularyCardSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // ── ÉTATS DU CARROUSEL « LECTURE EN COURS » ──
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isCarouselPaused, setIsCarouselPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  // ── ÉTATS DU « MOT DU JOUR » CONNECTÉ AU CORPUS NON APPRIS ──
  const [motLang, setMotLang] = useState<'fr' | 'de'>(() => {
    const saved = localStorage.getItem('wonderword_mot_lang');
    if (saved === 'fr' || saved === 'de') return saved;
    return user?.targetLang === 'de' ? 'de' : 'fr';
  });
  const [motLevelGroup, setMotLevelGroup] = useState<CorpusLevelGroup>(() => {
    const saved = localStorage.getItem('wonderword_mot_level');
    if (saved === 'ALL' || saved === 'A1_A2' || saved === 'B1_B2' || saved === 'C1_C2') {
      return saved;
    }
    return 'ALL';
  });
  const [motOffset, setMotOffset] = useState(0);
  const [corpusItems, setCorpusItems] = useState<CorpusEntryItem[]>([]);
  const [corpusLoading, setCorpusLoading] = useState(false);
  const [corpusError, setCorpusError] = useState(false);
  const [corpusReloadKey, setCorpusReloadKey] = useState(0);
  const [motAnalysis, setMotAnalysis] = useState<WordAnalysisResponse | null>(null);
  const [motAnalysisLoading, setMotAnalysisLoading] = useState(false);
  const [motActionBusy, setMotActionBusy] = useState(false);
  const [showMotTranslation, setShowMotTranslation] = useState(false);

  const onStatsLoadedRef = useRef(onStatsLoaded);
  onStatsLoadedRef.current = onStatsLoaded;

  const displayUserName =
    user?.displayName?.trim() || user?.email?.split('@')[0] || 'Cher lecteur';

  // Date réelle formatée en français
  const formattedToday = useMemo(() => {
    try {
      const str = new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date());
      return str.charAt(0).toUpperCase() + str.slice(1);
    } catch {
      return 'Tableau de bord · WonderWord';
    }
  }, []);

  const syncSidebarStats = useCallback(
    (books: BookSummary[], cards: VocabularyCardSummary[]) => {
      if (!onStatsLoadedRef.current) return;
      const avgBookProgress =
        books.length > 0
          ? Math.round(books.reduce((s, b) => s + (b.progressPercent || 0), 0) / books.length)
          : 0;
      const masteredPct =
        cards.length > 0
          ? Math.round(
              (cards.filter((c) => c.status === 'mastered').length / cards.length) * 100
            )
          : 0;
      const activityPercent =
        books.length > 0 && cards.length > 0
          ? Math.round((avgBookProgress + masteredPct) / 2)
          : Math.max(avgBookProgress, masteredPct);

      onStatsLoadedRef.current({
        booksCount: books.length,
        vocabCount: cards.length,
        activityPercent,
      });
    },
    []
  );

  // Charger les livres personnels et les cartes de vocabulaire de l'utilisateur
  useEffect(() => {
    let mounted = true;
    const fetchDashboardData = async () => {
      try {
        setLoading(true);
        const [booksRes, vocabRes] = await Promise.all([
          apiFetch<BookSummary[]>('/books/my-library').catch(() => [] as BookSummary[]),
          apiFetch<VocabularyCardSummary[]>('/books/vocabulary').catch(
            () => [] as VocabularyCardSummary[]
          ),
        ]);
        if (!mounted) return;
        const safeBooks = Array.isArray(booksRes) ? booksRes : [];
        const safeVocab = Array.isArray(vocabRes) ? vocabRes : [];
        setMyLibrary(safeBooks);
        setVocabCards(safeVocab);

        // Si aucune préférence manuelle de langue du Mot du jour n'a été enregistrée, s'aligner sur la langue
        // du livre réellement en cours de lecture (et non du dernier livre simplement ajouté)
        if (!localStorage.getItem('wonderword_mot_lang') && safeBooks.length > 0) {
          const reading = safeBooks
            .filter((b) => (b.progressPercent || 0) > 0)
            .sort(
              (a, b) =>
                new Date(b.lastReadAt || 0).getTime() - new Date(a.lastReadAt || 0).getTime()
            )[0];
          const refBook = reading || safeBooks[0];
          setMotLang(refBook.language === 'de' ? 'de' : 'fr');
        }

        syncSidebarStats(safeBooks, safeVocab);
      } catch (err) {
        console.error('Erreur chargement Tableau de bord:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchDashboardData();
    return () => {
      mounted = false;
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [syncSidebarStats]);

  // Charger le corpus fréquentiel A1–C2 pour la langue sélectionnée du Mot du jour
  useEffect(() => {
    let active = true;
    setCorpusLoading(true);
    setCorpusError(false);
    apiFetch<{ items?: CorpusEntryItem[] }>(`/books/corpus?language=${motLang}`)
      .then((res) => {
        if (!active) return;
        setCorpusItems(Array.isArray(res?.items) ? res.items : []);
      })
      .catch(() => {
        if (!active) return;
        setCorpusItems([]);
        setCorpusError(true);
      })
      .finally(() => {
        if (active) setCorpusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [motLang, corpusReloadKey]);

  // Livres du carrousel : d'abord les lectures réellement entamées (les plus récentes),
  // puis les livres jamais ouverts, enfin les livres terminés — limités pour rester lisibles sur mobile.
  const carouselBooks = useMemo(() => {
    const rank = (b: BookSummary) => {
      const pct = b.progressPercent || 0;
      if (pct > 0 && pct < 100) return 0;
      if (pct <= 0) return 1;
      return 2;
    };
    const lastRead = (b: BookSummary) => (b.lastReadAt ? new Date(b.lastReadAt).getTime() : 0);
    return [...myLibrary]
      .sort((a, b) => rank(a) - rank(b) || lastRead(b) - lastRead(a))
      .slice(0, MAX_CAROUSEL_BOOKS);
  }, [myLibrary]);

  // Maintenir l'index du carrousel dans les bornes
  const safeSlideIndex =
    carouselBooks.length > 0 ? Math.min(activeSlideIndex, carouselBooks.length - 1) : 0;

  useEffect(() => {
    if (activeSlideIndex !== safeSlideIndex) {
      setActiveSlideIndex(safeSlideIndex);
    }
  }, [activeSlideIndex, safeSlideIndex]);

  // Défilement automatique fluide toutes les 6,5 s lorsqu'il y a plusieurs livres en cours
  // (désactivé si l'utilisateur a demandé à réduire les animations)
  useEffect(() => {
    if (carouselBooks.length <= 1 || isCarouselPaused || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % carouselBooks.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [carouselBooks.length, isCarouselPaused]);

  const handlePrevSlide = () => {
    if (carouselBooks.length <= 1) return;
    setActiveSlideIndex((prev) => (prev - 1 + carouselBooks.length) % carouselBooks.length);
  };

  const handleNextSlide = () => {
    if (carouselBooks.length <= 1) return;
    setActiveSlideIndex((prev) => (prev + 1) % carouselBooks.length);
  };

  const handleSlideTouchStart = (e: React.TouchEvent) => {
    setIsCarouselPaused(true);
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleSlideTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const startY = touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    setTimeout(() => setIsCarouselPaused(false), 1200);

    if (startX === null || startY === null || carouselBooks.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const endY = e.changedTouches[0]?.clientY ?? startY;
    const dx = endX - startX;
    const dy = endY - startY;

    // Glissement horizontal franc (> 40 px et plus horizontal que vertical)
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) handleNextSlide();
      else handlePrevSlide();
    }
  };

  const totalBooks = myLibrary.length;

  // ── 1. MOTS LUS RÉELS (0 tant qu'aucune lecture n'a réellement avancé) ──
  const totalWordsRead = useMemo(() => {
    return myLibrary.reduce((acc, b) => {
      const pct = Math.max(0, Math.min(100, b.progressPercent || 0));
      if (pct <= 0) return acc;
      const bookWords = b.totalWords || 0;
      return acc + Math.round((bookWords * pct) / 100);
    }, 0);
  }, [myLibrary]);

  // ── 2. SÉRIE DE JOURS CONSÉCUTIFS RÉELLE (basée sur les vraies dates de lecture et de révision) ──
  const streakDays = useMemo(() => {
    const activeDates = new Set<string>();

    for (const b of myLibrary) {
      if ((b.progressPercent || 0) > 0 || b.lastReadAt) {
        const d = toLocalIsoDate(b.lastReadAt);
        if (d) activeDates.add(d);
      }
    }
    for (const c of vocabCards) {
      const dCreated = toLocalIsoDate(c.createdAt);
      const dReviewed = toLocalIsoDate(c.lastReview);
      if (dCreated) activeDates.add(dCreated);
      if (dReviewed) activeDates.add(dReviewed);
    }

    if (activeDates.size === 0) return 0;

    const cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
    const todayIso = toLocalIsoDate(cursor)!;

    if (!activeDates.has(todayIso)) {
      cursor.setDate(cursor.getDate() - 1);
      const yesterdayIso = toLocalIsoDate(cursor)!;
      if (!activeDates.has(yesterdayIso)) {
        return 0;
      }
    }

    let streak = 0;
    while (true) {
      const iso = toLocalIsoDate(cursor);
      if (!iso || !activeDates.has(iso)) break;
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }, [myLibrary, vocabCards]);

  // ── 3. RÉPARTITION EXACTE DES CARTES DE VOCABULAIRE ──
  const fsrsStats = useMemo(() => {
    const total = vocabCards.length;
    const due = vocabCards.filter((c) =>
      typeof c.isDue === 'boolean' ? c.isDue : c.status !== 'mastered'
    ).length;
    const learning = vocabCards.filter((c) => c.status === 'new' || c.status === 'learning').length;
    const review = vocabCards.filter((c) => c.status === 'review').length;
    const mastered = vocabCards.filter((c) => c.status === 'mastered').length;
    const masteredPct = total > 0 ? Math.round((mastered / total) * 100) : 0;

    // Prochaine échéance réelle parmi les cartes non maîtrisées et pas encore dues
    let nextReviewAt: string | null = null;
    for (const c of vocabCards) {
      if (c.status === 'mastered' || c.isDue || !c.nextReview) continue;
      if (!nextReviewAt || new Date(c.nextReview) < new Date(nextReviewAt)) {
        nextReviewAt = c.nextReview;
      }
    }
    return { total, due, learning, review, mastered, masteredPct, nextReviewAt };
  }, [vocabCards]);

  // Mots déjà maîtrisés (toutes langues) : on n'affiche plus leur prononciation dans les extraits
  const masteredWordSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of vocabCards) {
      if (c.status === 'mastered') set.add(c.word.toLowerCase().trim());
    }
    return set;
  }, [vocabCards]);

  // ── 4. PARCOURS LINGUISTIQUE RÉEL (FRANÇAIS, ALLEMAND & VOCABULAIRE MAÎTRISÉ) ──
  const langProgress = useMemo(() => {
    const computeForBooks = (books: BookSummary[]) => {
      if (books.length === 0) {
        return { completedChapters: 0, totalChapters: 0, pct: 0 };
      }
      const totalChapters = books.reduce((s, b) => s + Math.max(1, b.totalChapters || 1), 0);
      const completedChapters = books.reduce((s, b) => {
        const total = Math.max(1, b.totalChapters || 1);
        const pct = Math.max(0, Math.min(100, b.progressPercent || 0));
        if (pct >= 100) return s + total;
        if (pct <= 0) return s;
        return s + Math.max(0, (b.currentChapter || 1) - 1);
      }, 0);
      const weightedProgressSum = books.reduce((s, b) => {
        const total = Math.max(1, b.totalChapters || 1);
        const pct = Math.max(0, Math.min(100, b.progressPercent || 0));
        return s + total * pct;
      }, 0);
      const pct =
        totalChapters > 0 ? Math.min(100, Math.round(weightedProgressSum / totalChapters)) : 0;

      return { completedChapters, totalChapters, pct };
    };

    const fr = computeForBooks(myLibrary.filter((b) => (b.language || 'fr') === 'fr'));
    const de = computeForBooks(myLibrary.filter((b) => b.language === 'de'));
    return { fr, de };
  }, [myLibrary]);

  // ── 5. SÉLECTION DU « MOT DU JOUR » PARMI LES MOTS NON APPRIS DU CORPUS CHOISI ──
  const { masteredInMotLang, savedInMotLang } = useMemo(() => {
    const mastered = new Set<string>();
    const saved = new Set<string>();
    for (const c of vocabCards) {
      if ((c.language || 'fr').toLowerCase() !== motLang) continue;
      const raw = c.word.toLowerCase().trim();
      const norm = normalizeVocabularyLemma(c.word);
      if (c.status === 'mastered') {
        if (raw) mastered.add(raw);
        if (norm) mastered.add(norm);
      } else {
        if (raw) saved.add(raw);
        if (norm) saved.add(norm);
      }
    }
    return { masteredInMotLang: mastered, savedInMotLang: saved };
  }, [vocabCards, motLang]);

  const unlearnedCorpusCandidates = useMemo(() => {
    const matchingLevel = corpusItems.filter((item) => {
      const low = item.lemma.toLowerCase().trim();
      const norm = normalizeVocabularyLemma(item.lemma);
      if (low.length < 4) return false;
      if (masteredInMotLang.has(low) || (norm && masteredInMotLang.has(norm))) {
        return false;
      }
      return matchesLevelGroup(item.cefrLevel, motLevelGroup);
    });

    // Prioriser les mots pas encore ajoutés dans les cartes pour faire découvrir du vocabulaire neuf
    const freshOnly = matchingLevel.filter((item) => {
      const low = item.lemma.toLowerCase().trim();
      const norm = normalizeVocabularyLemma(item.lemma);
      return !savedInMotLang.has(low) && (!norm || !savedInMotLang.has(norm));
    });

    return freshOnly.length > 0 ? freshOnly : matchingLevel;
  }, [corpusItems, masteredInMotLang, savedInMotLang, motLevelGroup]);

  const currentMotCandidate = useMemo<CorpusEntryItem | null>(() => {
    if (unlearnedCorpusCandidates.length === 0) return null;
    const todayIso = toLocalIsoDate(new Date()) || '2026-01-01';
    const baseHash = hashSeed(`${todayIso}:${user?.id || 'reader'}:${motLang}:${motLevelGroup}`);
    const idx = (baseHash + motOffset) % unlearnedCorpusCandidates.length;
    return unlearnedCorpusCandidates[idx];
  }, [unlearnedCorpusCandidates, user?.id, motLang, motLevelGroup, motOffset]);

  const currentMotDisplayWord = useMemo(() => {
    if (!currentMotCandidate) return '';
    return formatCorpusDisplayWord(currentMotCandidate, motLang);
  }, [currentMotCandidate, motLang]);

  // Chercher si une phrase d'un des livres actifs de l'utilisateur contient ce mot, sinon construire un contexte naturel
  const currentMotContextSentence = useMemo(() => {
    if (!currentMotCandidate) return '';
    const lemmaLow = currentMotCandidate.lemma.toLowerCase().trim();
    const booksInLang = myLibrary.filter((b) => (b.language || 'fr') === motLang);
    for (const b of booksInLang) {
      const raw = b.excerpt || b.description || '';
      const sentences = raw.split(/(?<=[.!?…])\s+/);
      const found = sentences.find((s) => s.toLowerCase().includes(lemmaLow));
      if (found && found.trim().length >= 15) {
        return found.trim();
      }
    }
    return '';
  }, [currentMotCandidate, myLibrary, motLang]);

  // Analyser automatiquement le Mot du jour sélectionné via l'API linguistique
  useEffect(() => {
    if (!currentMotCandidate || !currentMotDisplayWord) {
      setMotAnalysis(null);
      return;
    }
    let active = true;
    setMotAnalysisLoading(true);
    setShowMotTranslation(false);

    apiFetch<WordAnalysisResponse>('/books/analyze-word', {
      method: 'POST',
      body: JSON.stringify({
        word: currentMotDisplayWord,
        language: motLang,
        sentence: currentMotContextSentence || undefined,
      }),
    })
      .then((res) => {
        if (active) setMotAnalysis(res);
      })
      .catch(() => {
        if (active) setMotAnalysis(null);
      })
      .finally(() => {
        if (active) setMotAnalysisLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentMotCandidate, currentMotDisplayWord, motLang, currentMotContextSentence]);

  const isCurrentMotSavedInCards = useMemo(() => {
    if (!currentMotCandidate) return false;
    const low = currentMotCandidate.lemma.toLowerCase().trim();
    const norm = normalizeVocabularyLemma(currentMotCandidate.lemma);
    return savedInMotLang.has(low) || Boolean(norm && savedInMotLang.has(norm));
  }, [currentMotCandidate, savedInMotLang]);

  const handleChangeMotLang = (nextLang: 'fr' | 'de') => {
    setMotLang(nextLang);
    setMotOffset(0);
    localStorage.setItem('wonderword_mot_lang', nextLang);
  };

  const handleChangeMotLevelGroup = (nextGroup: CorpusLevelGroup) => {
    setMotLevelGroup(nextGroup);
    setMotOffset(0);
    localStorage.setItem('wonderword_mot_level', nextGroup);
  };

  const handleSaveMotDuJourToCards = async () => {
    if (!currentMotCandidate || !currentMotDisplayWord || isCurrentMotSavedInCards || motActionBusy) {
      return;
    }
    try {
      setMotActionBusy(true);
      const resolvedIpa =
        motAnalysis?.ipa || quickClientIpa(currentMotDisplayWord, motLang) || '//';
      const res = await apiFetch<{ success: boolean; card: VocabularyCardSummary }>(
        '/books/vocabulary',
        {
          method: 'POST',
          body: JSON.stringify({
            word: currentMotDisplayWord,
            ipa: resolvedIpa,
            translation: motAnalysis?.translation || currentMotDisplayWord,
            definition:
              motAnalysis?.definition ||
              `Mot du corpus ${currentMotCandidate.cefrLevel} (${currentMotCandidate.partOfSpeech || motLang.toUpperCase()}).`,
            grammatical:
              motAnalysis?.grammatical ||
              `${currentMotCandidate.partOfSpeech || 'Lexique'} · ${currentMotCandidate.cefrLevel}`,
            contextSentence: currentMotContextSentence || undefined,
            language: motLang,
          }),
        }
      );
      if (res?.card) {
        setVocabCards((prev) => {
          const exists = prev.some((c) => c.id === res.card.id);
          const next = exists
            ? prev.map((c) => (c.id === res.card.id ? res.card : c))
            : [res.card, ...prev];
          syncSidebarStats(myLibrary, next);
          return next;
        });
      }
    } catch (err) {
      console.error('Erreur ajout Mot du jour:', err);
    } finally {
      setMotActionBusy(false);
    }
  };

  const handleMarkMotDuJourMastered = async () => {
    if (!currentMotCandidate || !currentMotDisplayWord || motActionBusy) return;
    try {
      setMotActionBusy(true);
      const resolvedIpa =
        motAnalysis?.ipa || quickClientIpa(currentMotDisplayWord, motLang) || '//';
      const res = await apiFetch<{ success: boolean; card: VocabularyCardSummary }>(
        '/books/vocabulary',
        {
          method: 'POST',
          body: JSON.stringify({
            word: currentMotDisplayWord,
            ipa: resolvedIpa,
            translation: motAnalysis?.translation || currentMotDisplayWord,
            definition: motAnalysis?.definition || '',
            grammatical:
              motAnalysis?.grammatical ||
              `${currentMotCandidate.partOfSpeech || 'Lexique'} · ${currentMotCandidate.cefrLevel}`,
            language: motLang,
            status: 'mastered',
          }),
        }
      );
      if (res?.card) {
        setVocabCards((prev) => {
          const exists = prev.some((c) => c.id === res.card.id);
          const next = exists
            ? prev.map((c) => (c.id === res.card.id ? res.card : c))
            : [res.card, ...prev];
          syncSidebarStats(myLibrary, next);
          return next;
        });
      }
    } catch (err) {
      console.error('Erreur marquage maîtrisé Mot du jour:', err);
    } finally {
      setMotActionBusy(false);
    }
  };

  const handlePracticeMotDuJourInShadowing = () => {
    if (!currentMotDisplayWord) return;
    const resolvedIpa =
      motAnalysis?.ipa || quickClientIpa(currentMotDisplayWord, motLang) || '';
    const payload = {
      word: currentMotDisplayWord,
      ipa: resolvedIpa,
      sentence: currentMotContextSentence || currentMotDisplayWord,
      translation: motAnalysis?.translation,
      language: motLang,
      bookTitle: `Mot du jour · Niveau ${currentMotCandidate?.cefrLevel || 'B1'}`,
    };
    localStorage.setItem('wonderword_shadowing_target', JSON.stringify(payload));
    onNavigate('shadowing');
  };

  const handleResumeBook = (book: BookSummary) => {
    if (onSelectBook) {
      onSelectBook(book.slug || book.id, book.currentChapter || 1);
    } else {
      onNavigate('reader');
    }
  };

  const handlePracticeBookInShadowing = (book: BookSummary, excerptText: string) => {
    const lang = book.language === 'de' ? 'de' : 'fr';
    const payload = {
      sentence: excerptText || book.title,
      language: lang,
      bookTitle: `${book.title} · Chapitre ${book.currentChapter || 1}`,
    };
    localStorage.setItem('wonderword_shadowing_target', JSON.stringify(payload));
    onNavigate('shadowing');
  };

  const speakExcerpt = (text: string, lang = 'fr') => {
    if (!('speechSynthesis' in window) || !text.trim()) return;
    setIsCarouselPaused(true);
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'de' ? 'de-DE' : 'fr-FR';
    u.rate = 0.92;
    u.onend = () => setIsCarouselPaused(false);
    u.onerror = () => setIsCarouselPaused(false);
    window.speechSynthesis.speak(u);
  };

  const getColorClasses = (color?: string) => {
    switch (color) {
      case 'soleil':
        return { bg: 'bg-soleil', text: 'text-soleil-ink', stroke: 'var(--sauge)' };
      case 'prune':
        return { bg: 'bg-prune', text: 'text-white', stroke: 'var(--prune)' };
      case 'sauge':
        return { bg: 'bg-sauge', text: 'text-white', stroke: 'var(--sauge)' };
      case 'terre':
        return { bg: 'bg-terre', text: 'text-white', stroke: 'var(--terre)' };
      case 'bleuet':
        return { bg: 'bg-bleuet', text: 'text-bleuet-ink', stroke: 'var(--bleuet)' };
      default:
        return { bg: 'bg-soleil', text: 'text-soleil-ink', stroke: 'var(--sauge)' };
    }
  };

  const extractBookExcerptTokens = (book: BookSummary) => {
    const raw = book.excerpt || book.description || '';
    const firstSentence = (raw.split(/(?<=[.!?…])\s+/)[0] || raw).trim();
    const words = firstSentence.slice(0, 120).split(/\s+/).filter(Boolean);
    const lang: SupportedLang = book.language === 'de' ? 'de' : 'fr';
    const truncated = firstSentence.length > 120 || !/[.!?…»"]$/.test(firstSentence);
    return { words, lang, text: firstSentence.slice(0, 150), truncated };
  };

  const displayedMotIpa =
    motAnalysis?.ipa ||
    (currentMotDisplayWord ? quickClientIpa(currentMotDisplayWord, motLang) : '');

  return (
    <div className="max-w-[1240px] mx-auto w-full px-4 sm:px-8 md:px-12 py-6 sm:py-10 md:py-12 space-y-8 sm:space-y-11">
      {/* ======================================================================
          1. EN-TÊTE D'ACCUEIL & MÉTRIQUES RÉELLES (RESPONSIVE IPHONE SE -> DESKTOP)
         ====================================================================== */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 sm:gap-8 pb-5 sm:pb-6 border-b border-rule">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.22em] font-semibold text-terre-ink mb-2 sm:mb-3">
            {formattedToday}
          </p>
          <h1 className="font-serif text-[30px] sm:text-[44px] md:text-[56px] font-normal leading-[1.08] tracking-tight text-ink m-0 break-words">
            Bienvenue, {displayUserName}.
          </h1>
        </div>

        {/* Compteurs réels : grille 3 colonnes sur petit mobile (iPhone SE), ligne éditoriale dès sm */}
        <div className="grid grid-cols-3 gap-2 w-full sm:w-auto sm:flex sm:items-end sm:gap-0 bg-paper sm:bg-transparent border border-rule sm:border-0 rounded-2xl p-3.5 sm:p-0 shadow-sm sm:shadow-none">
          <div className="text-center sm:text-right sm:px-6">
            <p className="font-serif text-[22px] sm:text-[28px] font-normal text-ink m-0 tabular-nums leading-tight">
              {totalWordsRead.toLocaleString('fr-FR')}
            </p>
            <p className="text-[10px] sm:text-[9px] uppercase tracking-wider sm:tracking-widest text-ink-3 font-semibold mt-1">
              Mots lus
            </p>
          </div>
          <span className="hidden sm:block w-px h-10 bg-rule" />
          <div className="text-center sm:text-right sm:px-6 border-x border-rule-soft sm:border-0">
            <p className="font-serif text-[22px] sm:text-[28px] font-normal text-ink m-0 tabular-nums leading-tight">
              {totalBooks}
            </p>
            <p className="text-[10px] sm:text-[9px] uppercase tracking-wider sm:tracking-widest text-ink-3 font-semibold mt-1">
              Livres
            </p>
          </div>
          <span className="hidden sm:block w-px h-10 bg-rule" />
          <div className="text-center sm:text-right sm:pl-6">
            <p className="font-serif text-[22px] sm:text-[28px] font-normal text-terre-ink m-0 tabular-nums leading-tight">
              {streakDays}
            </p>
            <p className="text-[10px] sm:text-[9px] uppercase tracking-wider sm:tracking-widest text-ink-3 font-semibold mt-1">
              Série (jours)
            </p>
          </div>
        </div>
      </div>

      {/* Mobile/tablette : l'action prioritaire (révisions dues) remonte en tête au lieu d'être en bas de page */}
      {!loading && fsrsStats.due > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('vocabulary')}
          className="lg:hidden w-full flex items-center justify-between gap-3 bg-sauge hover:bg-sauge-2 text-white rounded-2xl px-4 py-3.5 shadow-sm transition-colors cursor-pointer -mt-3 sm:-mt-5"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="font-serif text-[26px] leading-none tabular-nums">{fsrsStats.due}</span>
            <span className="text-left text-[13px] font-semibold leading-snug">
              {fsrsStats.due === 1 ? 'carte à réviser' : 'cartes à réviser'}
              <span className="block text-[11px] font-normal opacity-85">
                Environ {Math.max(1, Math.round(fsrsStats.due * 0.25))} min · révision espacée
              </span>
            </span>
          </span>
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider flex-shrink-0">
            Réviser <ArrowRight size={15} />
          </span>
        </button>
      )}

      {/* ======================================================================
          2. CONTENU PRINCIPAL (2 COLONNES SUR DESKTOP, EMPILÉ SUR MOBILE/TABLETTE)
         ====================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.64fr_1fr] gap-8 sm:gap-11 items-start">
        {/* COLONNE GAUCHE : CARROUSEL LECTURE EN COURS & MOT DU JOUR */}
        <div className="space-y-8 sm:space-y-11 min-w-0">
          {/* SECTION : LECTURE EN COURS (CARROUSEL AUTO / MANUEL) */}
          <section>
            <div className="flex items-center justify-between gap-3 mb-4 sm:mb-6">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <span className="text-[10px] uppercase tracking-[0.22em] font-bold text-sauge relative whitespace-nowrap">
                  Lecture en cours
                  <span className="absolute -bottom-1 left-0 right-0 h-0.5 bg-sauge-wash" />
                </span>
                <span className="flex-1 h-px bg-rule" />
              </div>

              {/* Contrôles du carrousel visibles dès qu'il y a au moins 2 livres actifs */}
              {carouselBooks.length > 1 && (
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className="text-[11px] font-mono font-semibold text-ink-3 mr-1 tabular-nums">
                    {safeSlideIndex + 1} / {carouselBooks.length}
                  </span>
                  <button
                    type="button"
                    onClick={handlePrevSlide}
                    aria-label="Livre précédent"
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-paper hover:bg-paper-warm border border-rule flex items-center justify-center text-ink-2 hover:text-ink transition-colors shadow-sm cursor-pointer"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextSlide}
                    aria-label="Livre suivant"
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-paper hover:bg-paper-warm border border-rule flex items-center justify-center text-ink-2 hover:text-ink transition-colors shadow-sm cursor-pointer"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <div className="p-8 sm:p-10 text-center bg-paper border border-rule rounded-2xl">
                <p className="text-xs text-ink-2">Chargement de vos lectures en cours…</p>
              </div>
            ) : myLibrary.length > 0 ? (
              <div
                onMouseEnter={() => setIsCarouselPaused(true)}
                onMouseLeave={() => setIsCarouselPaused(false)}
                onTouchStart={handleSlideTouchStart}
                onTouchEnd={handleSlideTouchEnd}
                className="space-y-4"
              >
                {/* Piste coulissante horizontale : affiche un seul livre à la fois */}
                <div className="overflow-hidden rounded-2xl">
                  <div
                    className="flex transition-transform duration-500 ease-out will-change-transform"
                    style={{ transform: `translateX(-${safeSlideIndex * 100}%)` }}
                  >
                    {carouselBooks.map((book) => {
                      const colorStyles = getColorClasses(book.coverColor);
                      const excerptTokens = extractBookExcerptTokens(book);
                      const pct = Math.max(0, Math.min(100, Math.round(book.progressPercent || 0)));
                      const lastReadLabel =
                        pct > 0 && book.lastReadAt ? formatRelativeFr(book.lastReadAt) : '';

                      return (
                        <div
                          key={book.id}
                          className="w-full flex-shrink-0 bg-paper sm:bg-transparent border border-rule sm:border-0 rounded-2xl p-4 sm:p-0 shadow-sm sm:shadow-none"
                        >
                          <div className="flex flex-col sm:flex-row gap-5 sm:gap-8 items-start">
                            {/* Couverture + Progression : côte à côte sur mobile (iPhone SE), colonne dédiée dès sm */}
                            <div className="flex sm:block items-center gap-4 w-full sm:w-36 flex-shrink-0">
                              <div className="w-24 sm:w-36 flex-shrink-0">
                                {book.coverImage ? (
                                  <div className="aspect-[2/3] rounded-r-xl rounded-l-sm overflow-hidden shadow-md border border-rule relative bg-paper-warm">
                                    <img
                                      src={book.coverImage}
                                      alt={book.title}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                ) : (
                                  <div
                                    className={`aspect-[2/3] ${colorStyles.bg} rounded-r-xl rounded-l-sm p-3 sm:p-4 flex flex-col justify-between shadow-md border-l-2 border-black/10`}
                                  >
                                    <p
                                      className={`text-[7.5px] sm:text-[8px] uppercase tracking-widest font-semibold ${colorStyles.text} opacity-75 truncate`}
                                    >
                                      {book.publisher || 'Édition Libre'}
                                    </p>
                                    <div>
                                      <span className="block w-full h-px bg-black/20 mb-1.5 sm:mb-2" />
                                      <p
                                        className={`font-serif text-[14px] sm:text-[17px] leading-tight ${colorStyles.text} font-normal line-clamp-2`}
                                      >
                                        {book.title}
                                      </p>
                                      <p
                                        className={`text-[8.5px] sm:text-[9px] ${colorStyles.text} opacity-80 mt-1 line-clamp-1`}
                                      >
                                        {book.author}
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Badges & Progression circulaire */}
                              <div className="flex-1 sm:flex-none min-w-0">
                                <div className="flex items-center gap-2 flex-wrap sm:mt-3">
                                  <span className="text-[9.5px] uppercase tracking-wider font-bold text-sauge border border-sauge rounded-full px-2.5 py-0.5">
                                    {book.language === 'de' ? 'Deutsch' : 'Français'}{' '}
                                    {book.cefrLevel}
                                  </span>
                                  {book.year ? (
                                    <span className="text-[10px] text-ink-3">{book.year}</span>
                                  ) : null}
                                </div>

                                {/* Titre visible à côté de la couverture sur très petit écran */}
                                <div className="sm:hidden mt-2">
                                  <h2 className="font-serif text-[21px] font-normal leading-snug text-ink m-0 line-clamp-2">
                                    {book.title}
                                  </h2>
                                  <p className="text-[12px] text-ink-2 mt-0.5 truncate">
                                    {book.author}
                                  </p>
                                </div>

                                <div className="flex items-center gap-3 mt-3 sm:mt-4">
                                  <div className="relative w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center flex-shrink-0">
                                    <svg
                                      viewBox="0 0 52 52"
                                      className="w-12 h-12 sm:w-14 sm:h-14 -rotate-90"
                                    >
                                      <circle
                                        cx="26"
                                        cy="26"
                                        r="22"
                                        fill="none"
                                        stroke="var(--rule-soft)"
                                        strokeWidth="5"
                                      />
                                      <circle
                                        cx="26"
                                        cy="26"
                                        r="22"
                                        fill="none"
                                        stroke="var(--sauge)"
                                        strokeWidth="5"
                                        strokeLinecap="round"
                                        strokeDasharray="138.2"
                                        strokeDashoffset={138.2 - (138.2 * pct) / 100}
                                      />
                                    </svg>
                                    <span className="absolute inset-0 flex items-center justify-center font-serif text-[12px] sm:text-[13px] text-ink tabular-nums">
                                      {pct}%
                                    </span>
                                  </div>
                                  <span className="text-[11px] leading-tight text-ink-2">
                                    Chapitre {book.currentChapter || 1}
                                    <br />
                                    sur {book.totalChapters || 1}
                                    {lastReadLabel && (
                                      <span className="block text-ink-3 mt-0.5">
                                        Lu {lastReadLabel}
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Détails, Extrait du chapitre actif et Actions */}
                            <div className="flex-1 min-w-0 w-full">
                              <div className="hidden sm:block">
                                <h2 className="font-serif text-[28px] md:text-[34px] font-normal leading-tight text-ink m-0 mb-1">
                                  {book.title}
                                </h2>
                                <p className="text-[13px] text-ink-2 mb-5 truncate">
                                  {book.author} · Chapitre {book.currentChapter || 1}
                                  {book.currentChapterTitle &&
                                  !/^chapitre\s+\d+$/i.test(book.currentChapterTitle.trim())
                                    ? ` (${book.currentChapterTitle})`
                                    : ''}
                                </p>
                              </div>

                              {/* Extrait avec prononciation <ruby> du chapitre en cours */}
                              <div className="bg-paper-warm sm:bg-paper p-4 sm:p-5 rounded-2xl border border-rule shadow-sm">
                                <p className="text-[9px] uppercase tracking-widest font-bold text-ink-3 mb-2">
                                  {pct > 0
                                    ? `Reprendre au chapitre ${book.currentChapter || 1} (avec prononciation)`
                                    : 'Aperçu du premier chapitre (avec prononciation)'}
                                </p>
                                <p className="font-serif text-[16.5px] sm:text-[18.5px] leading-[2.15] text-ink m-0 break-words">
                                  {excerptTokens.words.map((w, idx) => {
                                    const clean = w.replace(/[.,;:!?«»"()—–’']/g, '');
                                    // Prononciation affichée sur les mots longs pas encore maîtrisés par l'utilisateur
                                    const showRuby =
                                      clean.length >= 5 && !masteredWordSet.has(clean.toLowerCase());
                                    const ipa = showRuby
                                      ? quickClientIpa(clean, excerptTokens.lang)
                                      : '';
                                    return (
                                      <React.Fragment key={idx}>
                                        {showRuby && ipa ? (
                                          <ruby className="px-0.5 whitespace-nowrap">
                                            {w}
                                            <rt className="font-ipa text-sauge text-[10px] sm:text-[10.5px] font-bold">
                                              {ipa}
                                            </rt>
                                          </ruby>
                                        ) : (
                                          <span>{w}</span>
                                        )}{' '}
                                      </React.Fragment>
                                    );
                                  })}
                                  {excerptTokens.truncated ? '…' : ''}
                                </p>
                              </div>

                              {/* Boutons d'action adaptés mobile & desktop */}
                              <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 mt-4 sm:mt-6 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => handleResumeBook(book)}
                                  className="w-full sm:w-auto justify-center bg-prune hover:bg-prune-2 text-white text-[11px] font-bold uppercase tracking-widest px-6 sm:px-7 py-3 rounded-full shadow transition-all flex items-center gap-2 cursor-pointer"
                                >
                                  <span>
                                    {pct > 0 ? 'Continuer la lecture' : 'Commencer la lecture'}
                                  </span>
                                  <ArrowRight size={14} />
                                </button>

                                <div className="flex items-center justify-center sm:justify-start gap-5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      speakExcerpt(excerptTokens.text, excerptTokens.lang)
                                    }
                                    className="text-[11px] font-bold uppercase tracking-widest text-sauge hover:text-sauge-2 border-b border-sauge pb-0.5 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Volume2 size={14} />
                                    <span>Écouter l’extrait</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handlePracticeBookInShadowing(book, excerptTokens.text)
                                    }
                                    className="text-[11px] font-bold uppercase tracking-widest text-ink-2 border-b border-rule hover:border-ink pb-0.5 transition-colors cursor-pointer"
                                  >
                                    Pratiquer à l’oral
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Indicateurs de pagination cliquables du carrousel */}
                {carouselBooks.length > 1 && (
                  <div className="flex items-center justify-center sm:justify-start gap-0.5">
                    {carouselBooks.map((b, idx) => {
                      const isActive = idx === safeSlideIndex;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setActiveSlideIndex(idx)}
                          aria-label={`Afficher ${b.title}`}
                          aria-current={isActive}
                          title={b.title}
                          className="h-8 px-1.5 flex items-center cursor-pointer group"
                        >
                          <span
                            className={`block h-2 rounded-full transition-all duration-300 ${
                              isActive ? 'w-7 bg-sauge' : 'w-2 bg-ink-3 opacity-40 group-hover:opacity-80'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
                {myLibrary.length > carouselBooks.length && (
                  <button
                    type="button"
                    onClick={() => onNavigate('library')}
                    className="block mx-auto sm:mx-0 text-[11px] font-bold uppercase tracking-wider text-ink-3 hover:text-prune cursor-pointer py-2"
                  >
                    Voir mes {myLibrary.length} livres →
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-paper border border-rule rounded-2xl p-6 sm:p-8 text-center space-y-4">
                <BookOpen size={36} className="text-sauge mx-auto" />
                <h3 className="font-serif text-xl sm:text-2xl text-ink">
                  Votre bibliothèque personnelle est prête, {displayUserName}
                </h3>
                <p className="text-xs text-ink-2 max-w-md mx-auto leading-relaxed">
                  Choisissez un premier livre en français ou en allemand dans le catalogue gratuit,
                  ou ouvrez l’Atelier pour coller vos propres textes et fichiers{' '}
                  <code>.EPUB</code> / <code>.PDF</code>.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('library')}
                    className="bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-6 py-2.5 rounded-full shadow transition-all cursor-pointer"
                  >
                    Découvrir des livres
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('reader')}
                    className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-6 py-2.5 rounded-full transition-all cursor-pointer"
                  >
                    Ouvrir le Studio &amp; Atelier
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* SECTION : MOT DU JOUR (ISSU DU CORPUS SÉLECTIONNÉ · MOTS NON APPRIS UNIQUEMENT) */}
          <section className="bg-paper p-5 sm:p-6 rounded-2xl border border-rule shadow-sm relative overflow-hidden space-y-4">
            {/* Barre supérieure : Sélecteur de langue, niveau du corpus & bouton Autre mot */}
            <div className="flex items-center justify-between gap-2.5 flex-wrap pb-3 border-b border-rule-soft">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[9.5px] uppercase tracking-widest font-bold text-bleuet-ink bg-soleil-wash px-2.5 py-0.5 rounded">
                  Mot du jour
                </span>
                {currentMotCandidate && (
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-prune-wash text-prune">
                    Niveau {currentMotCandidate.cefrLevel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Sélecteur FR / DE */}
                <div className="inline-flex bg-paper-warm border border-rule rounded-full p-0.5 text-[10.5px] font-bold">
                  <button
                    type="button"
                    onClick={() => handleChangeMotLang('fr')}
                    className={`px-3.5 py-2 sm:px-2.5 sm:py-0.5 rounded-full transition-colors cursor-pointer ${
                      motLang === 'fr' ? 'bg-sauge text-white' : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    🇫🇷 FR
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeMotLang('de')}
                    className={`px-3.5 py-2 sm:px-2.5 sm:py-0.5 rounded-full transition-colors cursor-pointer ${
                      motLang === 'de' ? 'bg-sauge text-white' : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    🇩🇪 DE
                  </button>
                </div>

                {/* Filtre de palier du corpus */}
                <select
                  value={motLevelGroup}
                  onChange={(e) => handleChangeMotLevelGroup(e.target.value as CorpusLevelGroup)}
                  aria-label="Niveau du corpus pour le mot du jour"
                  className="bg-paper-warm border border-rule rounded-full px-3 py-2 sm:px-2.5 sm:py-1 text-[11px] sm:text-[10.5px] font-bold text-ink outline-none cursor-pointer"
                >
                  <option value="ALL">Corpus A1–C2</option>
                  <option value="A1_A2">Base A1–A2</option>
                  <option value="B1_B2">Interm. B1–B2</option>
                  <option value="C1_C2">Avancé C1–C2</option>
                </select>

                {/* Tirer un autre mot non appris */}
                <button
                  type="button"
                  onClick={() => setMotOffset((n) => n + 1)}
                  title="Proposer un autre mot non appris de ce corpus"
                  aria-label="Autre mot"
                  className="inline-flex items-center gap-1 px-3 py-2 sm:px-2.5 sm:py-1 rounded-full bg-paper-warm hover:bg-paper-2 border border-rule text-[11px] sm:text-[10.5px] font-bold text-ink-2 hover:text-ink transition-colors cursor-pointer"
                >
                  <RefreshCw size={13} className="sm:w-[11px] sm:h-[11px]" />
                  <span className="hidden sm:inline">Autre mot</span>
                </button>
              </div>
            </div>

            {corpusLoading ? (
              <p className="text-xs text-ink-3 py-4">Sélection d’un mot à découvrir…</p>
            ) : corpusError || corpusItems.length === 0 ? (
              <div className="py-4 text-xs text-ink-2 space-y-2">
                <p className="m-0">Le corpus de mots n’a pas pu être chargé.</p>
                <button
                  type="button"
                  onClick={() => setCorpusReloadKey((k) => k + 1)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-prune underline cursor-pointer py-2"
                >
                  <RefreshCw size={12} /> Réessayer
                </button>
              </div>
            ) : !currentMotCandidate ? (
              <div className="py-4 text-xs text-ink-2 space-y-2">
                <p className="m-0 font-semibold text-sauge">
                  Félicitations ! Vous avez déjà marqué tous les mots de ce palier comme connus.
                </p>
                {motLevelGroup !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => handleChangeMotLevelGroup('ALL')}
                    className="text-xs font-bold text-prune underline cursor-pointer"
                  >
                    Afficher tous les niveaux (A1–C2)
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-baseline gap-3 flex-wrap">
                    <h3 className="font-serif text-[28px] sm:text-[34px] font-normal text-ink leading-tight m-0 break-words">
                      {currentMotDisplayWord}
                    </h3>
                    {displayedMotIpa && (
                      <span className="font-ipa text-sauge text-[15px] font-bold">
                        {displayedMotIpa}
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-3 m-0">
                    {motAnalysis?.grammatical ||
                      `${currentMotCandidate.partOfSpeech || 'Mot clé'} · ${
                        motLang === 'de' ? 'Deutsch' : 'Français'
                      }`}
                  </p>

                  {motAnalysisLoading ? (
                    <p className="text-xs text-ink-3 italic m-0 animate-pulse">
                      Chargement de l’explication…
                    </p>
                  ) : (
                    <>
                      {motAnalysis?.synonyms && motAnalysis.synonyms.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {motAnalysis.synonyms.slice(0, 3).map((syn) => (
                            <span
                              key={syn}
                              className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sauge-wash text-sauge"
                            >
                              ≈ {syn}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-[13px] text-ink-2 leading-relaxed m-0 max-w-xl">
                        {motAnalysis?.definition ||
                          `Terme fréquent de niveau ${currentMotCandidate.cefrLevel} sélectionné parmi les mots qu’il vous reste à découvrir.`}
                      </p>

                      {currentMotContextSentence && (
                        <blockquote className="pl-3 border-l-2 border-soleil text-xs italic text-ink-2 m-0">
                          « {currentMotContextSentence} »
                        </blockquote>
                      )}

                      {motAnalysis?.translation &&
                        motAnalysis.translation.toLowerCase().trim() !==
                          currentMotDisplayWord.toLowerCase().trim() && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setShowMotTranslation((p) => !p)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3 hover:text-prune cursor-pointer"
                            >
                              <Eye size={12} />
                              <span>
                                {showMotTranslation
                                  ? 'Masquer la traduction'
                                  : 'Voir la traduction'}
                              </span>
                            </button>
                            {showMotTranslation && (
                              <p className="text-xs font-semibold text-prune mt-1 mb-0 bg-prune-wash px-2.5 py-1 rounded-lg inline-block ml-2">
                                {motAnalysis.translation}
                              </p>
                            )}
                          </div>
                        )}
                    </>
                  )}
                </div>

                {/* Actions du Mot du jour : grille 2x2 sur mobile, colonne à droite dès sm */}
                <div className="grid grid-cols-2 sm:flex sm:flex-col gap-2 w-full sm:w-auto sm:min-w-[178px] flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => speakExcerpt(currentMotDisplayWord, motLang)}
                    className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-[11px] font-semibold px-3.5 py-3 sm:py-2 rounded-full transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Volume2 size={13} className="text-sauge flex-shrink-0" />
                    <span>Écouter</span>
                  </button>

                  <button
                    type="button"
                    disabled={isCurrentMotSavedInCards || motActionBusy}
                    onClick={handleSaveMotDuJourToCards}
                    className={`text-[11px] font-semibold px-3.5 py-3 sm:py-2 rounded-full transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-75 ${
                      isCurrentMotSavedInCards
                        ? 'bg-sauge-wash text-sauge border border-sauge'
                        : 'bg-sauge hover:bg-sauge-2 text-white shadow-sm'
                    }`}
                  >
                    {isCurrentMotSavedInCards ? (
                      <Check size={13} className="flex-shrink-0" />
                    ) : (
                      <Sparkles size={13} className="flex-shrink-0" />
                    )}
                    <span className="truncate">
                      {isCurrentMotSavedInCards ? 'Dans mes cartes' : 'Ajouter aux cartes'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={motActionBusy}
                    onClick={handleMarkMotDuJourMastered}
                    title="Marquer ce mot comme déjà connu et passer au mot suivant"
                    className="bg-paper hover:bg-sauge-wash border border-rule hover:border-sauge text-ink-2 hover:text-sauge text-[11px] font-semibold px-3.5 py-3 sm:py-2 rounded-full transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Check size={13} className="flex-shrink-0" />
                    <span>Déjà connu</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePracticeMotDuJourInShadowing}
                    className="bg-paper hover:bg-paper-warm border border-rule text-ink-2 hover:text-ink text-[11px] font-semibold px-3.5 py-3 sm:py-2 rounded-full transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mic size={12} className="text-terre flex-shrink-0" />
                    <span>Répéter à l’oral</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* COLONNE DROITE : RÉVISIONS DU JOUR, PARCOURS RÉEL & ACCÈS RAPIDE */}
        <div className="space-y-6 sm:space-y-8 min-w-0">
          {/* Carte des révisions du jour */}
          <div className="bg-paper p-5 sm:p-7 rounded-2xl border border-rule shadow-sm">
            <span className="inline-block bg-soleil text-soleil-ink text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full mb-3 sm:mb-4">
              Révisions du jour
            </span>

            <div className="flex items-baseline gap-2 mb-2 flex-wrap">
              <span className="font-serif text-[44px] sm:text-[56px] font-normal text-ink leading-none tabular-nums">
                {fsrsStats.due}
              </span>
              <span className="text-[13px] text-ink-3">
                {fsrsStats.due === 1
                  ? 'carte à réviser aujourd’hui'
                  : 'cartes à réviser aujourd’hui'}
              </span>
            </div>

            <p className="text-[13px] text-ink-2 mb-5 sm:mb-6">
              {fsrsStats.due > 0
                ? `Lancez votre révision du jour (${fsrsStats.total} cartes enregistrées) pour ancrer vos mots durablement.`
                : fsrsStats.total > 0
                ? `Toutes vos révisions du jour sont terminées (${fsrsStats.total} cartes enregistrées).${
                    fsrsStats.nextReviewAt
                      ? ` Prochaine révision ${formatRelativeFr(fsrsStats.nextReviewAt)}.`
                      : ''
                  }`
                : 'Cliquez sur n’importe quel mot pendant votre lecture (ou dans le Mot du jour) pour l’enregistrer en un clic.'}
            </p>

            <div className="space-y-2.5 text-[12.5px] border-t border-rule-soft pt-4 mb-5 sm:mb-6">
              <div className="flex justify-between text-ink-2">
                <span>Nouvelles &amp; en cours</span>
                <span className="font-bold text-ink tabular-nums">{fsrsStats.learning}</span>
              </div>
              <div className="flex justify-between text-ink-2">
                <span>En révision régulière</span>
                <span className="font-bold text-ink tabular-nums">{fsrsStats.review}</span>
              </div>
              <div className="flex justify-between text-ink-2">
                <span>Maîtrisées</span>
                <span className="font-bold text-sauge tabular-nums">{fsrsStats.mastered}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('vocabulary')}
              className="w-full bg-sauge hover:bg-sauge-2 text-white font-bold text-[12px] uppercase tracking-wider py-3 rounded-full transition-all shadow cursor-pointer"
            >
              {fsrsStats.due > 0
                ? `Lancer la révision (${fsrsStats.due} à voir)`
                : fsrsStats.total > 0
                ? 'Ouvrir mes cartes'
                : 'Voir mes cartes de vocabulaire'}
            </button>
          </div>

          {/* Parcours Linguistique 100 % Dynamique */}
          <div className="bg-paper p-5 sm:p-6 rounded-2xl border border-rule shadow-sm space-y-4">
            <h3 className="text-[11px] uppercase tracking-widest font-bold text-ink-3 m-0">
              Parcours Linguistique Actif
            </h3>

            <div className="space-y-3.5">
              <div>
                <div className="flex justify-between gap-2 text-[12.5px] font-semibold text-ink mb-1">
                  <span>🇫🇷 Français</span>
                  <span className="text-sauge tabular-nums text-right">
                    {langProgress.fr.totalChapters > 0
                      ? `${langProgress.fr.completedChapters} / ${langProgress.fr.totalChapters} chap. (${langProgress.fr.pct}%)`
                      : '0 livre'}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sauge rounded-full transition-all duration-300"
                    style={{ width: `${langProgress.fr.pct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between gap-2 text-[12.5px] font-semibold text-ink mb-1">
                  <span>🇩🇪 Deutsch (Allemand)</span>
                  <span className="text-bleuet-ink tabular-nums text-right">
                    {langProgress.de.totalChapters > 0
                      ? `${langProgress.de.completedChapters} / ${langProgress.de.totalChapters} chap. (${langProgress.de.pct}%)`
                      : '0 livre'}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-bleuet-ink rounded-full transition-all duration-300"
                    style={{ width: `${langProgress.de.pct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between gap-2 text-[12.5px] font-semibold text-ink mb-1">
                  <span>Vocabulaire maîtrisé</span>
                  <span className="text-terre-ink tabular-nums text-right">
                    {fsrsStats.total > 0
                      ? `${fsrsStats.mastered} / ${fsrsStats.total} (${fsrsStats.masteredPct}%)`
                      : '0 carte'}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-terre rounded-full transition-all duration-300"
                    style={{ width: `${fsrsStats.masteredPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Rapide */}
          <div className="space-y-3">
            <h3 className="text-[10px] uppercase tracking-widest font-bold text-ink-3 m-0">
              Navigation Rapide
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="bg-paper hover:bg-paper-warm border border-rule rounded-2xl p-3.5 sm:p-4 text-left transition-all shadow-sm flex flex-col justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <BookOpen size={17} className="text-terre-ink" />
                  <span className="font-serif text-sm text-ink-2 tabular-nums">{totalBooks}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-ink truncate">Bibliothèque</span>
                  <ArrowUpRight size={13} className="text-ink-3 flex-shrink-0" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('reader')}
                className="bg-paper hover:bg-paper-warm border border-rule rounded-2xl p-3.5 sm:p-4 text-left transition-all shadow-sm flex flex-col justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <BookOpenCheck size={17} className="text-prune" />
                  <span className="font-serif text-xs text-ink-2">Studio</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-ink truncate">Atelier Lecture</span>
                  <ArrowUpRight size={13} className="text-ink-3 flex-shrink-0" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('shadowing')}
                className="bg-paper hover:bg-paper-warm border border-rule rounded-2xl p-3.5 sm:p-4 text-left transition-all shadow-sm flex flex-col justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <Mic size={17} className="text-bleuet-ink" />
                  <span className="font-serif text-xs text-ink-2">Prononciation</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-ink truncate">Shadowing</span>
                  <ArrowUpRight size={13} className="text-ink-3 flex-shrink-0" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('vocabulary')}
                className="bg-paper hover:bg-paper-warm border border-rule rounded-2xl p-3.5 sm:p-4 text-left transition-all shadow-sm flex flex-col justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <Brain size={17} className="text-sauge" />
                  <span className="font-serif text-sm text-ink-2 tabular-nums">
                    {vocabCards.length}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-ink truncate">Vocabulaire</span>
                  <ArrowUpRight size={13} className="text-ink-3 flex-shrink-0" />
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
