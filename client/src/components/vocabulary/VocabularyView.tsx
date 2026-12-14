import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Brain,
  BookOpen,
  Volume2,
  Mic,
  Trash2,
  Check,
  RotateCcw,
  Plus,
  Search,
  Sparkles,
  Eye,
  Edit3,
  X,
  Play,
  Headphones,
  Clock,
  TrendingUp,
  Layers,
  Award,
  CheckCircle2,
  Keyboard,
  Undo2,
  Download,
  ArrowUpDown,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fetchNeuralTtsAudio, speakWithBrowserTts } from '../../lib/tts';
import { normalizeVocabularyLemma } from '../../lib/corpusMatch';
import {
  getSavedFsrsAutoAudio,
  getSavedFsrsCloze,
  getSavedTtsRate,
  getSavedTtsVoice,
  saveFsrsAutoAudio,
  saveFsrsCloze,
} from '../../lib/preferences';
import type { ViewType, User } from '../../types';

export interface FsrsSchedulePreviewItem {
  label: string;
  nextReview: string;
  scheduledDays: number;
}

export interface VocabularyCardItem {
  id: string;
  word: string;
  ipa: string;
  translation: string;
  definition: string;
  grammatical: string;
  contextSentence?: string | null;
  language: string;
  status: 'new' | 'learning' | 'review' | 'mastered' | string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastReview?: string | null;
  nextReview: string;
  retrievability: number;
  isDue: boolean;
  schedulePreview?: {
    1: FsrsSchedulePreviewItem;
    2: FsrsSchedulePreviewItem;
    3: FsrsSchedulePreviewItem;
    4: FsrsSchedulePreviewItem;
  };
  createdAt: string;
}

interface VocabularyViewProps {
  user: User;
  onNavigate: (view: ViewType) => void;
  onStatsChange?: () => void;
}

type ActiveTab = 'review' | 'deck';
type StatusFilter = 'all' | 'due' | 'learning' | 'review' | 'mastered';
type DeckSort = 'due_soon' | 'weak_memory' | 'recent' | 'alpha';

interface UndoSnapshot {
  previousCard: VocabularyCardItem;
  rating: 1 | 2 | 3 | 4;
  wasPromotedToMastered: boolean;
}

function formatNextReviewLabel(card: VocabularyCardItem): string {
  if (card.status === 'mastered') return 'Maîtrisée (hors échéance)';
  if (card.isDue || !card.nextReview) return 'À réviser maintenant';

  const diffMs = new Date(card.nextReview).getTime() - Date.now();
  if (diffMs <= 0) return 'À réviser maintenant';

  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `Dans ${Math.max(1, mins)} min`;
  const hours = Math.round(diffMs / 3600000);
  if (hours < 24) return `Dans ${hours} h`;
  const days = Math.round(diffMs / 86400000);
  if (days < 30) return `Dans ${days} j`;
  const months = Math.round((days / 30) * 10) / 10;
  return `Dans ${String(months).replace('.', ',')} mois`;
}

function getStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'mastered':
      return { label: 'Maîtrisée ✓', className: 'bg-sauge text-white' };
    case 'review':
      return {
        label: 'En révision',
        className: 'bg-bleuet-wash text-bleuet-ink border border-bleuet',
      };
    case 'learning':
      return {
        label: 'Apprentissage',
        className: 'bg-soleil-wash text-soleil-ink border border-soleil',
      };
    default:
      return {
        label: 'Nouvelle',
        className: 'bg-prune-wash text-prune border border-prune',
      };
  }
}

/** « Nom · FR » → « Nom » : la langue est déjà affichée juste avant dans le badge. */
function grammarLabel(grammatical: string, language: string): string {
  const lang = (language || '').toUpperCase();
  return (grammatical || '').replace(new RegExp(`\\s*·\\s*${lang}\\b`, 'i'), '').trim() || 'Terme';
}

function stripDiacritics(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function renderHighlightedSentence(
  sentence: string,
  word: string,
  clozeMode: boolean
): React.ReactNode {
  if (!sentence) return null;
  const cleanWord = word.trim();
  if (!cleanWord) return sentence;

  const bareLemma = normalizeVocabularyLemma(cleanWord);
  const candidates = Array.from(new Set([cleanWord, bareLemma].filter((s) => s.length >= 2)));

  // Découper en jetons mots / séparateurs Unicode pour ne jamais tronquer l'intérieur d'un autre mot
  // (ex. ne pas masquer « mer » à l'intérieur de « remercie »).
  const tokens = sentence.split(/([\p{L}\p{M}’'-]+)/u);
  const lowerCandidates = candidates.map((c) => c.toLowerCase());
  const bareCandidates = candidates.map((c) => stripDiacritics(c));

  const isTokenMatch = (token: string): boolean => {
    if (!/[\p{L}]/u.test(token)) return false;
    const low = token.toLowerCase();
    const norm = normalizeVocabularyLemma(low);
    if (lowerCandidates.includes(low) || lowerCandidates.includes(norm)) return true;

    const bareTok = stripDiacritics(low);
    if (bareCandidates.includes(bareTok)) return true;

    // Formes fléchies / conjuguées (ex. « fleurs » pour « fleur », « allumaient » pour « allumer »)
    for (const cand of bareCandidates) {
      const stem = cand.length >= 6 ? cand.slice(0, cand.length - 2) : cand;
      if (stem.length >= 4 && bareTok.startsWith(stem) && bareTok.length <= cand.length + 5) {
        return true;
      }
    }
    return false;
  };

  let matchedAny = false;
  const rendered = tokens.map((tok, idx) => {
    if (isTokenMatch(tok)) {
      matchedAny = true;
      if (clozeMode) {
        return (
          <span
            key={idx}
            className="inline-block px-2.5 py-0.5 mx-0.5 rounded-md bg-prune-wash text-prune font-sans font-extrabold text-sm tracking-widest border border-prune align-baseline"
          >
            […]
          </span>
        );
      }
      return (
        <mark
          key={idx}
          className="bg-soleil-wash text-ink font-semibold px-1 rounded border-b-2 border-soleil"
        >
          {tok}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });

  return matchedAny ? rendered : sentence;
}

export const VocabularyView: React.FC<VocabularyViewProps> = ({
  user,
  onNavigate,
  onStatsChange,
}) => {
  const [cards, setCards] = useState<VocabularyCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('review');
  const [toast, setToast] = useState<string | null>(null);

  // Filtres & tri de l'onglet Toutes mes cartes
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [langFilter, setLangFilter] = useState<string>('ALL');
  const [deckSort, setDeckSort] = useState<DeckSort>('due_soon');
  const [confirmAction, setConfirmAction] = useState<{
    cardId: string;
    type: 'delete' | 'reset';
  } | null>(null);

  // Formulaire d'ajout manuel de carte (aligné par défaut sur la langue cible du profil)
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newLang, setNewLang] = useState<'fr' | 'de' | 'en' | 'es' | 'ru'>(() =>
    user.targetLang === 'de' ? 'de' : 'fr'
  );
  const [newContext, setNewContext] = useState('');
  const [addingCard, setAddingCard] = useState(false);

  // Édition en ligne d'une carte
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    word: string;
    ipa: string;
    grammatical: string;
    definition: string;
    translation: string;
    contextSentence: string;
  }>({
    word: '',
    ipa: '',
    grammatical: '',
    definition: '',
    translation: '',
    contextSentence: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // États de la Session de Révision FSRS
  const [sessionLangFilter, setSessionLangFilter] = useState<string>('ALL');
  const [sessionQueue, setSessionQueue] = useState<VocabularyCardItem[]>([]);
  const [sessionInitialTotal, setSessionInitialTotal] = useState(0);
  const [sessionActive, setSessionActive] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [clozeMode, setClozeMode] = useState<boolean>(() => getSavedFsrsCloze());
  const [clozeGuess, setClozeGuess] = useState('');
  const [clozeResult, setClozeResult] = useState<'exact' | 'accent' | 'wrong' | null>(null);
  const [autoAudio, setAutoAudio] = useState<boolean>(() => getSavedFsrsAutoAudio());
  const [showRescueTranslation, setShowRescueTranslation] = useState(false);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [sessionStats, setSessionStats] = useState({
    reviewed: 0,
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
    newlyMastered: 0,
  });

  // Audio HD pour les phrases littéraires
  const [loadingSentenceCardId, setLoadingSentenceCardId] = useState<string | null>(null);
  const sentenceAudioRef = useRef<HTMLAudioElement | null>(null);
  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const stopAudio = useCallback(() => {
    if (sentenceAudioRef.current) {
      sentenceAudioRef.current.pause();
      sentenceAudioRef.current.currentTime = 0;
      sentenceAudioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const speakWord = useCallback(
    (word: string, lang: string) => {
      stopAudio();
      speakWithBrowserTts(word, lang || 'fr', 0.92);
    },
    [stopAudio]
  );

  const speakSentenceHd = useCallback(
    async (sentence: string, lang: string, cardId = 'session') => {
      if (!sentence.trim() || loadingSentenceCardId) return;
      stopAudio();
      setLoadingSentenceCardId(cardId);
      try {
        const neural = await fetchNeuralTtsAudio({
          text: sentence,
          language: lang || 'fr',
          voiceName: getSavedTtsVoice('Aoede'),
          mode: 'reading',
        });
        if (neural) {
          const audio = new Audio(neural.audioUrl);
          audio.playbackRate = getSavedTtsRate();
          sentenceAudioRef.current = audio;
          audio.play().catch(() => {});
          return;
        }
        speakWithBrowserTts(sentence, lang || 'fr', 0.95);
      } finally {
        setLoadingSentenceCardId(null);
      }
    },
    [loadingSentenceCardId, stopAudio]
  );

  const fetchCards = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiFetch<VocabularyCardItem[]>('/books/vocabulary');
      const list = Array.isArray(data) ? data : [];
      setCards(list);
      onStatsChangeRef.current?.();
      return list;
    } catch (err) {
      console.error('Erreur chargement cartes FSRS:', err);
      return [] as VocabularyCardItem[];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchCards().then((list) => {
      if (!active) return;
      const due = list.filter((c) => c.isDue);
      if (due.length > 0) {
        setSessionQueue(due);
        setSessionInitialTotal(due.length);
        setSessionActive(true);
        setActiveTab('review');
      } else if (list.length === 0) {
        setActiveTab('deck');
      }
    });
    return () => {
      active = false;
    };
  }, [fetchCards]);

  // Métriques globales en temps réel
  const metrics = useMemo(() => {
    const total = cards.length;
    const dueCards = cards.filter((c) => c.isDue);
    const learningCards = cards.filter((c) => c.status === 'new' || c.status === 'learning');
    const reviewCards = cards.filter((c) => c.status === 'review');
    const masteredCards = cards.filter((c) => c.status === 'mastered');

    const reviewedCards = cards.filter((c) => c.reps > 0 || c.status === 'mastered');
    const avgRetrievability =
      reviewedCards.length > 0
        ? Math.round(
            reviewedCards.reduce((sum, c) => sum + (c.retrievability || 0), 0) /
              reviewedCards.length
          )
        : 0;
    const avgStability =
      reviewedCards.length > 0
        ? Math.round(
            (reviewedCards.reduce((sum, c) => sum + (c.stability || 0), 0) /
              reviewedCards.length) *
              10
          ) / 10
        : 0;

    const masteryPercent = total > 0 ? Math.round((masteredCards.length / total) * 100) : 0;

    return {
      total,
      dueCount: dueCards.length,
      dueCards,
      learningCount: learningCards.length,
      reviewCount: reviewCards.length,
      masteredCount: masteredCards.length,
      avgRetrievability,
      avgStability,
      masteryPercent,
    };
  }, [cards]);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    cards.forEach((c) => set.add((c.language || 'fr').toLowerCase()));
    return Array.from(set).sort();
  }, [cards]);

  const filteredDeckCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = cards.filter((card) => {
      if (langFilter !== 'ALL' && (card.language || 'fr').toLowerCase() !== langFilter) {
        return false;
      }
      if (statusFilter === 'due' && !card.isDue) return false;
      if (statusFilter === 'learning' && card.status !== 'new' && card.status !== 'learning') {
        return false;
      }
      if (statusFilter === 'review' && card.status !== 'review') return false;
      if (statusFilter === 'mastered' && card.status !== 'mastered') return false;

      if (q) {
        const hay = `${card.word} ${card.definition} ${card.translation} ${
          card.contextSentence || ''
        } ${card.grammatical}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matched];
    if (deckSort === 'alpha') {
      sorted.sort((a, b) => a.word.localeCompare(b.word, 'fr'));
    } else if (deckSort === 'recent') {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (deckSort === 'weak_memory') {
      sorted.sort((a, b) => {
        if (a.status === 'mastered' && b.status !== 'mastered') return 1;
        if (b.status === 'mastered' && a.status !== 'mastered') return -1;
        return (a.retrievability || 0) - (b.retrievability || 0);
      });
    } else {
      // 'due_soon' : cartes dues d'abord, puis date d'échéance croissante
      sorted.sort((a, b) => {
        if (a.status === 'mastered' && b.status !== 'mastered') return 1;
        if (b.status === 'mastered' && a.status !== 'mastered') return -1;
        return new Date(a.nextReview).getTime() - new Date(b.nextReview).getTime();
      });
    }
    return sorted;
  }, [cards, langFilter, statusFilter, searchQuery, deckSort]);

  const currentSessionCard = sessionQueue.length > 0 ? sessionQueue[0] : null;

  // Prononciation automatique optionnelle au retournement de la carte
  useEffect(() => {
    if (isFlipped && autoAudio && currentSessionCard) {
      speakWord(currentSessionCard.word, currentSessionCard.language);
    }
  }, [isFlipped, autoAudio, currentSessionCard, speakWord]);

  const startSession = (mode: 'due' | 'ahead', customLang = sessionLangFilter) => {
    stopAudio();
    const langScoped =
      customLang === 'ALL'
        ? cards
        : cards.filter((c) => (c.language || 'fr').toLowerCase() === customLang);

    const queue =
      mode === 'due'
        ? langScoped.filter((c) => c.isDue)
        : langScoped
            .filter((c) => c.status !== 'mastered')
            .sort((a, b) => new Date(a.nextReview).getTime() - new Date(b.nextReview).getTime());

    const finalQueue = queue.length > 0 ? queue : [...langScoped];
    if (finalQueue.length === 0) {
      showToast('Aucune carte disponible pour cette langue.');
      return;
    }

    setSessionQueue(finalQueue);
    setSessionInitialTotal(finalQueue.length);
    setSessionActive(true);
    setIsFlipped(false);
    setClozeGuess('');
    setClozeResult(null);
    setShowRescueTranslation(false);
    setUndoSnapshot(null);
    setSessionStats({
      reviewed: 0,
      again: 0,
      hard: 0,
      good: 0,
      easy: 0,
      newlyMastered: 0,
    });
    setActiveTab('review');
  };

  const startFilteredDeckSession = (selection: VocabularyCardItem[]) => {
    if (selection.length === 0) return;
    stopAudio();
    setSessionQueue(selection);
    setSessionInitialTotal(selection.length);
    setSessionActive(true);
    setIsFlipped(false);
    setClozeGuess('');
    setClozeResult(null);
    setShowRescueTranslation(false);
    setUndoSnapshot(null);
    setSessionStats({
      reviewed: 0,
      again: 0,
      hard: 0,
      good: 0,
      easy: 0,
      newlyMastered: 0,
    });
    setActiveTab('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangeSessionLang = (nextLang: string) => {
    setSessionLangFilter(nextLang);
    const langScoped =
      nextLang === 'ALL'
        ? cards
        : cards.filter((c) => (c.language || 'fr').toLowerCase() === nextLang);
    const due = langScoped.filter((c) => c.isDue);
    const fallback = langScoped.filter((c) => c.status !== 'mastered');
    const nextQueue = due.length > 0 ? due : fallback;
    setSessionQueue(nextQueue);
    setSessionInitialTotal(nextQueue.length);
    setSessionActive(nextQueue.length > 0);
    setIsFlipped(false);
    setClozeGuess('');
    setClozeResult(null);
    setShowRescueTranslation(false);
    setUndoSnapshot(null);
  };

  const startSingleCardReview = (card: VocabularyCardItem) => {
    stopAudio();
    const othersDue = cards.filter((c) => c.id !== card.id && c.isDue);
    const queue = [card, ...othersDue];
    setSessionQueue(queue);
    setSessionInitialTotal(queue.length);
    setSessionActive(true);
    setIsFlipped(false);
    setClozeGuess('');
    setClozeResult(null);
    setShowRescueTranslation(false);
    setUndoSnapshot(null);
    setSessionStats({
      reviewed: 0,
      again: 0,
      hard: 0,
      good: 0,
      easy: 0,
      newlyMastered: 0,
    });
    setActiveTab('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRateCard = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!currentSessionCard || submittingRating) return;
      stopAudio();
      const snapshotCard = { ...currentSessionCard };
      try {
        setSubmittingRating(true);
        const res = await apiFetch<{
          success: boolean;
          card: VocabularyCardItem;
          intervalLabel: string;
          promotedToMastered: boolean;
        }>(`/books/vocabulary/${currentSessionCard.id}/review`, {
          method: 'POST',
          body: JSON.stringify({ rating }),
        });

        if (res?.card) {
          setCards((prev) => prev.map((c) => (c.id === res.card.id ? res.card : c)));
        }

        setUndoSnapshot({
          previousCard: snapshotCard,
          rating,
          wasPromotedToMastered: Boolean(res?.promotedToMastered),
        });

        setSessionStats((prev) => ({
          reviewed: prev.reviewed + 1,
          again: prev.again + (rating === 1 ? 1 : 0),
          hard: prev.hard + (rating === 2 ? 1 : 0),
          good: prev.good + (rating === 3 ? 1 : 0),
          easy: prev.easy + (rating === 4 ? 1 : 0),
          newlyMastered: prev.newlyMastered + (res?.promotedToMastered ? 1 : 0),
        }));

        setSessionQueue((prev) => {
          const [, ...rest] = prev;
          if (rating === 1 && res?.card) {
            return [...rest, res.card];
          }
          return rest;
        });

        setIsFlipped(false);
        setClozeGuess('');
        setClozeResult(null);
        setShowRescueTranslation(false);
        onStatsChangeRef.current?.();

        if (res?.promotedToMastered) {
          showToast(
            `« ${currentSessionCard.word} » maîtrisée ✓ (ancrage ${res.card.stability} j) !`
          );
        } else if (res?.intervalLabel) {
          showToast(
            `Prochaine révision pour « ${currentSessionCard.word} » : ${res.intervalLabel}`
          );
        }
      } catch (err) {
        console.error('Erreur soumission révision FSRS:', err);
        showToast('Impossible d’enregistrer cette réponse.');
      } finally {
        setSubmittingRating(false);
      }
    },
    [currentSessionCard, submittingRating, stopAudio, showToast]
  );

  const handleUndoLastReview = useCallback(async () => {
    if (!undoSnapshot || submittingRating) return;
    stopAudio();
    const { previousCard, rating, wasPromotedToMastered } = undoSnapshot;
    try {
      setSubmittingRating(true);
      const res = await apiFetch<{ success: boolean; card: VocabularyCardItem }>(
        `/books/vocabulary/${previousCard.id}/restore`,
        {
          method: 'POST',
          body: JSON.stringify({
            status: previousCard.status,
            stability: previousCard.stability,
            difficulty: previousCard.difficulty,
            elapsedDays: previousCard.elapsedDays,
            scheduledDays: previousCard.scheduledDays,
            reps: previousCard.reps,
            lapses: previousCard.lapses,
            lastReview: previousCard.lastReview || null,
            nextReview: previousCard.nextReview,
          }),
        }
      );

      const restored = res?.card || previousCard;
      setCards((prev) => prev.map((c) => (c.id === restored.id ? restored : c)));
      setSessionQueue((prev) => {
        const withoutCard = prev.filter((c) => c.id !== restored.id);
        return [restored, ...withoutCard];
      });
      setSessionStats((prev) => ({
        reviewed: Math.max(0, prev.reviewed - 1),
        again: Math.max(0, prev.again - (rating === 1 ? 1 : 0)),
        hard: Math.max(0, prev.hard - (rating === 2 ? 1 : 0)),
        good: Math.max(0, prev.good - (rating === 3 ? 1 : 0)),
        easy: Math.max(0, prev.easy - (rating === 4 ? 1 : 0)),
        newlyMastered: Math.max(0, prev.newlyMastered - (wasPromotedToMastered ? 1 : 0)),
      }));
      setSessionActive(true);
      setIsFlipped(true);
      setClozeGuess('');
      setClozeResult(null);
      setUndoSnapshot(null);
      onStatsChangeRef.current?.();
      showToast(`Réponse annulée pour « ${restored.word} ».`);
    } catch (err) {
      console.error('Erreur annulation révision:', err);
      showToast('Impossible d’annuler la dernière réponse.');
    } finally {
      setSubmittingRating(false);
    }
  }, [undoSnapshot, submittingRating, stopAudio, showToast]);

  // Raccourcis clavier pendant la session (Espace = retourner, 1-4 = noter, A = écouter, Ctrl+Z = annuler)
  useEffect(() => {
    if (activeTab !== 'review') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoSnapshot) {
        e.preventDefault();
        handleUndoLastReview();
        return;
      }

      if (!sessionActive || !currentSessionCard) return;
      // Ctrl+A, Cmd+S… restent aux raccourcis du navigateur.
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        speakWord(currentSessionCard.word, currentSessionCard.language);
      } else if (e.key.toLowerCase() === 's' && currentSessionCard.contextSentence) {
        e.preventDefault();
        void speakSentenceHd(
          currentSessionCard.contextSentence,
          currentSessionCard.language,
          'session'
        );
      } else if (isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRateCard(Number(e.key) as 1 | 2 | 3 | 4);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    sessionActive,
    currentSessionCard,
    isFlipped,
    undoSnapshot,
    handleRateCard,
    handleUndoLastReview,
    speakWord,
    speakSentenceHd,
  ]);

  const handleToggleMastered = async (card: VocabularyCardItem) => {
    const nextStatus = card.status === 'mastered' ? 'learning' : 'mastered';
    try {
      const res = await apiFetch<{ success: boolean; card: VocabularyCardItem }>(
        `/books/vocabulary/${card.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      if (res?.card) {
        setCards((prev) => prev.map((c) => (c.id === card.id ? res.card : c)));
        if (nextStatus === 'mastered') {
          const wasInSession = sessionQueue.some((c) => c.id === card.id);
          setSessionQueue((prev) => prev.filter((c) => c.id !== card.id));
          if (wasInSession) {
            setSessionStats((prev) => ({
              ...prev,
              reviewed: prev.reviewed + 1,
              newlyMastered: prev.newlyMastered + 1,
            }));
          }
          setIsFlipped(false);
          setClozeGuess('');
          setClozeResult(null);
        }
        onStatsChangeRef.current?.();
        showToast(
          nextStatus === 'mastered'
            ? `« ${card.word} » marquée maîtrisée : elle ne sera plus soulignée dans vos livres.`
            : `« ${card.word} » remise dans vos révisions.`
        );
      }
    } catch (err) {
      console.error('Erreur mise à jour statut carte:', err);
      showToast('Erreur lors de la mise à jour du statut.');
    }
  };

  const handleResetCard = async (card: VocabularyCardItem) => {
    try {
      setConfirmAction(null);
      const res = await apiFetch<{ success: boolean; card: VocabularyCardItem }>(
        `/books/vocabulary/${card.id}/reset`,
        { method: 'POST' }
      );
      if (res?.card) {
        setCards((prev) => prev.map((c) => (c.id === card.id ? res.card : c)));
        onStatsChangeRef.current?.();
        showToast(`Compteurs remis à zéro pour « ${card.word} ».`);
      }
    } catch (err) {
      console.error('Erreur réinitialisation:', err);
      showToast('Impossible de réinitialiser cette carte.');
    }
  };

  const handleDeleteCard = async (card: VocabularyCardItem) => {
    try {
      setConfirmAction(null);
      await apiFetch(`/books/vocabulary/${card.id}`, { method: 'DELETE' });
      setCards((prev) => prev.filter((c) => c.id !== card.id));
      setSessionQueue((prev) => prev.filter((c) => c.id !== card.id));
      onStatsChangeRef.current?.();
      showToast(`« ${card.word} » supprimé de vos cartes.`);
    } catch (err) {
      console.error('Erreur suppression carte:', err);
      showToast('Impossible de supprimer cette carte.');
    }
  };

  const handleAddManualCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWord.trim() || addingCard) return;
    try {
      setAddingCard(true);
      const res = await apiFetch<{ success: boolean; card: VocabularyCardItem }>(
        '/books/vocabulary',
        {
          method: 'POST',
          body: JSON.stringify({
            word: newWord.trim(),
            language: newLang,
            contextSentence: newContext.trim() || undefined,
          }),
        }
      );
      if (res?.card) {
        setCards((prev) => {
          const exists = prev.some((c) => c.id === res.card.id);
          return exists
            ? prev.map((c) => (c.id === res.card.id ? res.card : c))
            : [res.card, ...prev];
        });
        setNewWord('');
        setNewContext('');
        setShowAddForm(false);
        onStatsChangeRef.current?.();
        showToast(`« ${res.card.word} » (${res.card.ipa}) ajouté à vos cartes !`);
      }
    } catch (err) {
      console.error('Erreur ajout manuel carte:', err);
      showToast(err instanceof Error && err.message ? err.message : 'Erreur lors de l’ajout du mot.');
    } finally {
      setAddingCard(false);
    }
  };

  const openEditCard = (card: VocabularyCardItem) => {
    setConfirmAction(null);
    setEditingCardId(card.id);
    setEditDraft({
      word: card.word,
      ipa: card.ipa || '',
      grammatical: card.grammatical || '',
      definition: card.definition || '',
      translation: card.translation || '',
      contextSentence: card.contextSentence || '',
    });
  };

  const handleSaveEdit = async (cardId: string) => {
    if (!editDraft.word.trim() || savingEdit) return;
    try {
      setSavingEdit(true);
      const res = await apiFetch<{ success: boolean; card: VocabularyCardItem }>(
        `/books/vocabulary/${cardId}`,
        {
          method: 'PUT',
          body: JSON.stringify(editDraft),
        }
      );
      if (res?.card) {
        setCards((prev) => prev.map((c) => (c.id === cardId ? res.card : c)));
        setSessionQueue((prev) => prev.map((c) => (c.id === cardId ? res.card : c)));
        setEditingCardId(null);
        showToast(`Carte « ${res.card.word} » mise à jour.`);
      }
    } catch (err) {
      console.error('Erreur édition carte:', err);
      showToast(
        err instanceof Error && err.message ? err.message : 'Impossible de sauvegarder les modifications.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportCsv = () => {
    if (cards.length === 0) return;
    const escapeCsv = (val?: string | number | null) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'Mot',
      'API',
      'Langue',
      'Grammaire',
      'Definition',
      'Traduction',
      'Phrase_contexte',
      'Statut',
      'Ancrage_jours',
    ].join(';');

    const rows = cards.map((c) =>
      [
        escapeCsv(c.word),
        escapeCsv(c.ipa),
        escapeCsv(c.language),
        escapeCsv(c.grammatical),
        escapeCsv(c.definition),
        escapeCsv(c.translation),
        escapeCsv(c.contextSentence || ''),
        escapeCsv(c.status),
        escapeCsv(c.stability),
      ].join(';')
    );

    const csvContent = '\uFEFF' + [header, ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wonderword-vocabulaire-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${cards.length} cartes exportées en .CSV !`);
  };

  const sendCardToShadowing = (card: VocabularyCardItem) => {
    stopAudio();
    localStorage.setItem(
      'wonderword_shadowing_target',
      JSON.stringify({
        word: card.word,
        ipa: card.ipa,
        sentence: card.contextSentence || card.word,
        translation: card.translation,
        language: card.language,
        bookTitle: 'Mes cartes de vocabulaire',
      })
    );
    onNavigate('shadowing');
  };

  return (
    <div className="max-w-[1180px] mx-auto w-full px-3.5 sm:px-8 md:px-10 py-5 sm:py-9 md:py-10 space-y-5 sm:space-y-8 relative">
      {/* Notification Toast (centrée sur petit écran, à droite sur desktop) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 sm:top-20 right-3 sm:right-8 left-3 sm:left-auto sm:max-w-md z-50 bg-rail text-rail-ink px-4 py-2.5 rounded-2xl shadow-lg border border-white/10 flex items-start gap-2 text-xs font-semibold leading-snug animate-in fade-in"
        >
          <Check size={14} className="text-soleil flex-shrink-0 mt-px" />
          <span>{toast}</span>
        </div>
      )}

      {/* ======================================================================
          EN-TÊTE & COMMUTATEUR SESSION / TOUTES LES CARTES (100% RESPONSIVE)
         ====================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-5 pb-4 sm:pb-5 border-b border-rule">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-sauge flex-shrink-0" />
            <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-sauge m-0 truncate">
              Révision espacée intelligente · Français &amp; Allemand
            </p>
          </div>
          <h1 className="font-serif text-[28px] sm:text-[36px] md:text-[40px] font-normal text-ink m-0 leading-tight break-words">
            Vocabulaire de {user.displayName}
          </h1>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
          <div className="grid grid-cols-2 sm:inline-flex items-center bg-paper-2 p-1 rounded-full border border-rule gap-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('review')}
              className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'review'
                  ? 'bg-paper text-prune shadow-md'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Brain size={14} className="flex-shrink-0" />
              <span className="truncate">Réviser ({metrics.dueCount})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setActiveTab('deck');
              }}
              className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'deck'
                  ? 'bg-paper text-prune shadow-md'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Layers size={14} className="flex-shrink-0" />
              <span className="sm:hidden truncate">Cartes ({metrics.total})</span>
              <span className="hidden sm:inline">Toutes mes cartes ({metrics.total})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('reader')}
            className="w-full sm:w-auto justify-center bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <BookOpen size={14} />
            <span>Atelier de Lecture</span>
          </button>
        </div>
      </div>

      {/* ======================================================================
          4 INDICATEURS DE MÉMORISATION EN TEMPS RÉEL (GRILLE COMPACTE IPHONE SE)
         ====================================================================== */}
      <div
        className={`${
          activeTab === 'review' && sessionActive && currentSessionCard ? 'hidden sm:grid' : 'grid'
        } grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4`}
      >
        <div className="bg-paper border border-rule rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span className="truncate">À réviser</span>
            <Clock size={14} className="text-terre flex-shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="font-serif text-[28px] sm:text-4xl text-ink tabular-nums leading-none">
              {metrics.dueCount}
            </span>
            <span className="text-[11px] sm:text-xs text-ink-3">aujourd’hui</span>
          </div>
          <div className="text-[10.5px] sm:text-[11px] text-ink-2 truncate">
            {metrics.learningCount} nouv. · {metrics.reviewCount} suivies
          </div>
        </div>

        <div className="bg-paper border border-rule rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span className="truncate">Mémorisation</span>
            <TrendingUp size={14} className="text-sauge flex-shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="font-serif text-[28px] sm:text-4xl text-sauge tabular-nums leading-none">
              {metrics.avgRetrievability > 0 ? `${metrics.avgRetrievability}%` : '—'}
            </span>
            <span className="text-[11px] sm:text-xs text-ink-3">cible 90%</span>
          </div>
          <div className="text-[10.5px] sm:text-[11px] text-ink-2 truncate">
            Estimée sur vos cartes
          </div>
        </div>

        <div className="bg-paper border border-rule rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span className="truncate">Ancrage moyen</span>
            <Sparkles size={14} className="text-prune flex-shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-serif text-[28px] sm:text-4xl text-prune tabular-nums leading-none">
              {metrics.avgStability > 0 ? `${String(metrics.avgStability).replace('.', ',')} j` : '—'}
            </span>
          </div>
          <div className="text-[10.5px] sm:text-[11px] text-ink-2 truncate">
            Intervalle moyen actuel
          </div>
        </div>

        <div className="bg-paper border border-rule rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span className="truncate">Mots maîtrisés</span>
            <Award size={14} className="text-soleil-ink flex-shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="font-serif text-[28px] sm:text-4xl text-ink tabular-nums leading-none">
              {metrics.masteredCount}
            </span>
            <span className="text-[11px] sm:text-xs text-ink-3">
              / {metrics.total} ({metrics.masteryPercent}%)
            </span>
          </div>
          <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
            <div
              className="h-full bg-sauge rounded-full transition-all duration-300"
              style={{
                width: `${Math.max(metrics.masteredCount > 0 ? 6 : 0, metrics.masteryPercent)}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* ======================================================================
          CONTENU PRINCIPAL : CHARGEMENT OU ONGLETS
         ====================================================================== */}
      {loading ? (
        <div className="bg-paper border border-rule rounded-2xl p-12 sm:p-16 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-prune border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-ink-2">Chargement de vos cartes de vocabulaire…</p>
        </div>
      ) : activeTab === 'review' ? (
        /* ── ONGLET 1 : SESSION DE RÉVISION ── */
        <div className="space-y-5 sm:space-y-6">
          {cards.length === 0 ? (
            <div className="bg-paper border border-rule rounded-[22px] sm:rounded-[24px] p-6 sm:p-12 text-center space-y-4 shadow-sm">
              <Brain size={40} className="text-sauge mx-auto" />
              <h2 className="font-serif text-xl sm:text-2xl text-ink m-0">
                Votre liste de vocabulaire est encore vide
              </h2>
              <p className="text-xs text-ink-2 max-w-md mx-auto leading-relaxed">
                Cliquez sur un mot pendant votre lecture pour l’enregistrer en un clic, ou ajoutez
                un mot directement depuis l’onglet <strong>Toutes mes cartes</strong>.
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('reader')}
                  className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-6 py-2.5 rounded-full cursor-pointer"
                >
                  Ouvrir l’Atelier de Lecture
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('deck');
                    setShowAddForm(true);
                  }}
                  className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Plus size={14} />
                  <span>Ajouter un mot manuellement</span>
                </button>
              </div>
            </div>
          ) : sessionActive && currentSessionCard ? (
            <div className="max-w-[820px] mx-auto space-y-4 sm:space-y-5">
              {/* Barre de progression et options rapides de session */}
              <div className="bg-paper-warm border border-rule rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2.5 flex-wrap">
                  <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                    <span className="text-xs font-bold text-ink">
                      {sessionQueue.length}{' '}
                      {sessionQueue.length === 1 ? 'carte restante' : 'cartes restantes'}
                    </span>
                    <span className="text-[11px] text-ink-3 font-mono">
                      · {sessionStats.reviewed} vue{sessionStats.reviewed > 1 ? 's' : ''}
                    </span>

                    {/* Filtre de langue en direct pendant la session si bilingue */}
                    {availableLanguages.length > 1 && (
                      <div className="inline-flex bg-paper border border-rule rounded-full p-0.5 text-[10px] font-bold">
                        {(['ALL', ...availableLanguages] as string[]).map((l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => handleChangeSessionLang(l)}
                            aria-pressed={sessionLangFilter === l}
                            className={`px-3 py-1.5 sm:px-2 sm:py-0.5 rounded-full transition-colors cursor-pointer ${
                              sessionLangFilter === l
                                ? 'bg-sauge text-white'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {l === 'ALL' ? 'Toutes' : l.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                    {undoSnapshot && (
                      <button
                        type="button"
                        disabled={submittingRating}
                        onClick={handleUndoLastReview}
                        title="Annuler la dernière note (Ctrl+Z)"
                        className="inline-flex items-center gap-1 text-[11px] font-bold px-3 py-2 sm:px-2.5 sm:py-1 rounded-full bg-prune-wash text-prune border border-prune hover:bg-prune hover:text-white transition-colors cursor-pointer"
                      >
                        <Undo2 size={12} />
                        <span>Annuler</span>
                      </button>
                    )}

                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={clozeMode}
                        onChange={(e) => {
                          setClozeMode(e.target.checked);
                          saveFsrsCloze(e.target.checked);
                        }}
                        className="accent-prune cursor-pointer"
                      />
                      <span>Texte à trous</span>
                    </label>

                    <label
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink-2 cursor-pointer select-none"
                      title="Prononcer automatiquement le mot en retournant la carte"
                    >
                      <input
                        type="checkbox"
                        checked={autoAudio}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setAutoAudio(next);
                          saveFsrsAutoAudio(next);
                        }}
                        className="accent-sauge cursor-pointer"
                      />
                      <span>Audio auto</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        setSessionActive(false);
                      }}
                      className="text-[11px] font-bold text-ink-3 hover:text-ink px-3 py-2 sm:px-2.5 sm:py-1 rounded-full border border-rule-soft cursor-pointer"
                    >
                      Pause
                    </button>
                  </div>
                </div>

                <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sauge rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        sessionInitialTotal > 0
                          ? Math.min(
                              100,
                              Math.round(
                                ((sessionInitialTotal - sessionQueue.length) /
                                  sessionInitialTotal) *
                                  100
                              )
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* CARTE FLASHCARD CONTEXTUELLE */}
              <div className="bg-paper border border-rule rounded-[22px] sm:rounded-[28px] p-5 sm:p-8 md:p-11 shadow-xl space-y-5 sm:space-y-6">
                {/* En-tête de la carte */}
                <div className="flex items-center justify-between gap-2.5 flex-wrap pb-3.5 sm:pb-4 border-b border-rule-soft">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className="text-[10px] uppercase tracking-wider font-extrabold text-sauge bg-sauge-wash px-2.5 py-0.5 rounded-full">
                      {currentSessionCard.language.toUpperCase()} ·{' '}
                      {grammarLabel(currentSessionCard.grammatical, currentSessionCard.language)}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        getStatusBadge(currentSessionCard.status).className
                      }`}
                    >
                      {getStatusBadge(currentSessionCard.status).label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-ink-3">
                    <span title="Durée estimée d'ancrage en mémoire">
                      Ancrage :{' '}
                      {currentSessionCard.stability > 0
                        ? `${currentSessionCard.stability} j`
                        : 'Nouveau'}
                    </span>
                    {currentSessionCard.reps > 0 && (
                      <>
                        <span>·</span>
                        <span title="Probabilité estimée de vous en souvenir aujourd'hui">
                          Mémoire : {currentSessionCard.retrievability}%
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* ANVERS : MOT + CONTEXTE LITTÉRAIRE + AUDIO (cliquable pour retourner sur mobile) */}
                <div
                  onClick={() => {
                    if (!isFlipped) setIsFlipped(true);
                  }}
                  className={`text-center space-y-4 sm:space-y-5 py-1 sm:py-2 ${
                    !isFlipped ? 'cursor-pointer' : ''
                  }`}
                >
                  {clozeMode && !isFlipped && currentSessionCard.contextSentence ? (
                    <div className="space-y-2">
                      <p className="text-[10.5px] uppercase tracking-[0.16em] font-bold text-prune m-0">
                        Devinez le mot manquant dans la phrase
                      </p>
                      <div className="font-ipa text-base sm:text-lg text-sauge font-bold">
                        Indice API : {currentSessionCard.ipa}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 sm:space-y-2">
                      <h2
                        lang={currentSessionCard.language}
                        className="font-serif text-[28px] sm:text-[42px] md:text-[48px] font-normal text-ink m-0 leading-tight break-words hyphens-auto"
                      >
                        {currentSessionCard.word}
                      </h2>
                      {isFlipped && (
                        <p className="font-ipa text-lg sm:text-xl text-sauge font-bold m-0">
                          {currentSessionCard.ipa}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Boutons audio */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center justify-center gap-2 flex-wrap"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        speakWord(currentSessionCard.word, currentSessionCard.language)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full bg-soleil-wash hover:bg-soleil text-soleil-ink text-xs font-bold transition-colors cursor-pointer"
                      title="Écouter le mot (raccourci A)"
                    >
                      <Volume2 size={14} />
                      <span>
                        {clozeMode && !isFlipped && currentSessionCard.contextSentence
                          ? 'Indice audio'
                          : 'Écouter le mot'}
                      </span>
                    </button>

                    {currentSessionCard.contextSentence && (
                      <button
                        type="button"
                        disabled={loadingSentenceCardId === 'session'}
                        onClick={() =>
                          speakSentenceHd(
                            currentSessionCard.contextSentence || '',
                            currentSessionCard.language,
                            'session'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full bg-sauge-wash hover:bg-sauge text-sauge hover:text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                        title="Écouter la phrase en voix HD"
                      >
                        {loadingSentenceCardId === 'session' ? (
                          <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <Headphones size={14} />
                        )}
                        <span>
                          {loadingSentenceCardId === 'session'
                            ? 'Voix HD…'
                            : 'Écouter la phrase HD'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Phrase littéraire du livre */}
                  {currentSessionCard.contextSentence && (
                    <blockquote
                      lang={currentSessionCard.language}
                      className="max-w-2xl mx-auto text-left bg-paper-warm border-l-4 border-soleil rounded-r-2xl px-4 sm:px-6 py-3.5 sm:py-4 font-serif italic text-[15.5px] sm:text-[18px] leading-[1.7] text-ink break-words hyphens-auto m-0"
                    >
                      «{' '}
                      {renderHighlightedSentence(
                        currentSessionCard.contextSentence,
                        currentSessionCard.word,
                        clozeMode && !isFlipped
                      )}{' '}
                      »
                    </blockquote>
                  )}

                  {/* Saisie active optionnelle en mode Texte à trous */}
                  {clozeMode && !isFlipped && currentSessionCard.contextSentence && (
                    <form
                      onClick={(e) => e.stopPropagation()}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const typed = clozeGuess.trim();
                        if (!typed) {
                          setIsFlipped(true);
                          return;
                        }
                        const expected = currentSessionCard.word.trim().toLowerCase();
                        const expectedLemma = normalizeVocabularyLemma(expected);
                        const typedLow = typed.toLowerCase();
                        const typedLemma = normalizeVocabularyLemma(typedLow);
                        if (typedLow === expected || typedLemma === expectedLemma) {
                          setClozeResult('exact');
                        } else if (
                          stripDiacritics(typedLow) === stripDiacritics(expected) ||
                          stripDiacritics(typedLemma) === stripDiacritics(expectedLemma)
                        ) {
                          setClozeResult('accent');
                        } else {
                          setClozeResult('wrong');
                        }
                        setIsFlipped(true);
                      }}
                      className="max-w-md mx-auto flex items-center gap-2 pt-1"
                    >
                      <input
                        type="text"
                        value={clozeGuess}
                        onChange={(e) => setClozeGuess(e.target.value)}
                        placeholder="Tapez le mot manquant (optionnel)…"
                        className="flex-1 bg-paper-warm border border-rule rounded-full px-4 py-2 text-xs sm:text-sm text-ink outline-none focus:border-prune"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-full bg-sauge hover:bg-sauge-2 text-white text-xs font-bold transition-colors cursor-pointer flex-shrink-0"
                      >
                        Vérifier
                      </button>
                    </form>
                  )}

                  {/* Retour immédiat après vérification de saisie en mode Texte à trous */}
                  {isFlipped && clozeResult && clozeGuess.trim() && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`max-w-md mx-auto rounded-xl px-4 py-2 text-xs font-bold border ${
                        clozeResult === 'exact'
                          ? 'bg-sauge-wash text-sauge border-sauge'
                          : clozeResult === 'accent'
                          ? 'bg-soleil-wash text-soleil-ink border-soleil'
                          : 'bg-terre-wash text-terre-ink border-terre'
                      }`}
                    >
                      {clozeResult === 'exact'
                        ? `Exact ! Vous avez écrit « ${clozeGuess.trim()} ».`
                        : clozeResult === 'accent'
                        ? `Presque ! Attention aux accents : « ${currentSessionCard.word} » (saisi : « ${clozeGuess.trim()} »).`
                        : `Votre saisie : « ${clozeGuess.trim()} » · Attendu : « ${currentSessionCard.word} ».`}
                    </div>
                  )}
                </div>

                {/* REVERS OU BOUTON RETOURNER */}
                {!isFlipped ? (
                  <div className="pt-4 border-t border-rule-soft flex flex-col items-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setIsFlipped(true)}
                      className="w-full sm:w-auto sm:min-w-[260px] bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-widest px-7 py-3.5 rounded-full shadow-md transition-all cursor-pointer"
                    >
                      Afficher la réponse
                    </button>
                    <span className="sm:hidden text-[11px] text-ink-3">
                      Astuce : vous pouvez aussi toucher la carte pour la retourner
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-ink-3">
                      <Keyboard size={12} />
                      <span>
                        Raccourcis : Espace/Entrée retourner · A mot · S phrase HD · 1–4 noter · Ctrl+Z annuler
                      </span>
                    </span>
                  </div>
                ) : (
                  <div className="space-y-5 sm:space-y-6 pt-4 sm:pt-5 border-t border-rule animate-in fade-in">
                    {/* Définition & Traduction */}
                    <div className="bg-paper-warm rounded-2xl border border-rule-soft p-4 sm:p-5 space-y-3">
                      <p className="text-[10px] uppercase tracking-wider font-extrabold text-sauge m-0">
                        Définition &amp; Sens en contexte
                      </p>
                      <p className="text-xs sm:text-sm text-ink leading-relaxed m-0">
                        {currentSessionCard.definition || 'Terme issu de votre lecture littéraire.'}
                      </p>

                      {currentSessionCard.translation && (
                        <div className="pt-2 border-t border-rule-soft">
                          <button
                            type="button"
                            onClick={() => setShowRescueTranslation((p) => !p)}
                            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink-3 hover:text-prune cursor-pointer"
                          >
                            <Eye size={13} />
                            <span>
                              {showRescueTranslation
                                ? 'Masquer la traduction'
                                : 'Voir la traduction'}
                            </span>
                          </button>
                          {showRescueTranslation && (
                            <p className="mt-2 mb-0 text-xs font-semibold text-prune bg-prune-wash px-3 py-2 rounded-xl">
                              {currentSessionCard.translation}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* LES 4 BOUTONS DE RÉVISION */}
                    <div className="space-y-2.5">
                      <p className="text-[10.5px] uppercase tracking-wider font-extrabold text-ink-3 text-center m-0">
                        Comment vous souvenez-vous de ce mot ?
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                        {(
                          [
                            {
                              rating: 1 as const,
                              keyHint: '1',
                              title: 'À revoir',
                              sub: currentSessionCard.schedulePreview?.[1]?.label || '10 min',
                              classes:
                                'bg-terre-wash hover:bg-terre text-terre-ink hover:text-white border-terre',
                            },
                            {
                              rating: 2 as const,
                              keyHint: '2',
                              title: 'Difficile',
                              sub: currentSessionCard.schedulePreview?.[2]?.label || '12 h',
                              classes:
                                'bg-soleil-wash hover:bg-soleil text-soleil-ink border-soleil',
                            },
                            {
                              rating: 3 as const,
                              keyHint: '3',
                              title: 'Bien',
                              sub: currentSessionCard.schedulePreview?.[3]?.label || '3 j',
                              classes:
                                'bg-sauge-wash hover:bg-sauge text-sauge hover:text-white border-sauge',
                            },
                            {
                              rating: 4 as const,
                              keyHint: '4',
                              title: 'Facile',
                              sub: currentSessionCard.schedulePreview?.[4]?.label || '7 j',
                              classes:
                                'bg-prune-wash hover:bg-prune text-prune hover:text-white border-prune',
                            },
                          ]
                        ).map((btn) => {
                          // Après une saisie en texte à trous, on suggère la note honnête
                          // (sans l'imposer) : faux → À revoir, accents → Difficile, exact → Bien.
                          const suggested =
                            clozeGuess.trim() && clozeResult
                              ? ({ wrong: 1, accent: 2, exact: 3 } as const)[clozeResult]
                              : null;
                          const isSuggested = suggested === btn.rating;
                          return (
                            <button
                              key={btn.rating}
                              type="button"
                              disabled={submittingRating}
                              onClick={() => handleRateCard(btn.rating)}
                              aria-label={`${btn.title}, prochaine révision ${btn.sub}${
                                isSuggested ? ' (suggéré)' : ''
                              }`}
                              className={`relative border rounded-2xl py-3 px-2.5 sm:px-3 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer disabled:opacity-60 shadow-sm ${btn.classes} ${
                                isSuggested ? 'ring-2 ring-offset-2 ring-ink ring-offset-paper' : ''
                              }`}
                            >
                              {isSuggested && (
                                <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-ink text-paper text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full whitespace-nowrap">
                                  Suggéré
                                </span>
                              )}
                              <span className="hidden sm:inline text-[10px] font-mono opacity-75">
                                [{btn.keyHint}]
                              </span>
                              <span className="text-xs font-extrabold">{btn.title}</span>
                              <span className="text-[11px] font-semibold opacity-90">{btn.sub}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Actions secondaires en bas de carte */}
                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-rule-soft flex-wrap text-xs">
                      <div className="flex items-center gap-4 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setIsFlipped(false)}
                          className="inline-flex items-center gap-1 py-2 text-ink-3 hover:text-ink font-semibold cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Masquer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleMastered(currentSessionCard)}
                          className="inline-flex items-center gap-1.5 py-2 font-bold text-sauge hover:underline cursor-pointer"
                        >
                          <Check size={13} />
                          <span>Déjà connu</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => sendCardToShadowing(currentSessionCard)}
                        className="inline-flex items-center gap-1.5 py-2 font-bold text-prune hover:underline cursor-pointer"
                      >
                        <Mic size={13} />
                        <span>Répéter à l’oral</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ÉCRAN DE BILAN DE SESSION OU FILE À JOUR */
            <div className="max-w-[760px] mx-auto bg-paper border border-rule rounded-[22px] sm:rounded-[28px] p-6 sm:p-10 md:p-12 text-center shadow-sm space-y-5 sm:space-y-6">
              <div className="w-14 h-14 rounded-2xl bg-sauge-wash text-sauge flex items-center justify-center mx-auto">
                <CheckCircle2 size={30} />
              </div>

              <div className="space-y-2">
                <h2 className="font-serif text-2xl sm:text-3xl font-normal text-ink m-0">
                  {sessionStats.reviewed > 0
                    ? 'Révision du jour terminée !'
                    : metrics.dueCount > 0
                    ? `${metrics.dueCount} carte${metrics.dueCount > 1 ? 's' : ''} prête${
                        metrics.dueCount > 1 ? 's' : ''
                      } à réviser`
                    : 'Toutes vos révisions du jour sont terminées'}
                </h2>
                <p className="text-xs text-ink-2 max-w-lg mx-auto leading-relaxed">
                  {sessionStats.reviewed > 0
                    ? `Vous avez révisé ${sessionStats.reviewed} carte${
                        sessionStats.reviewed > 1 ? 's' : ''
                      }${
                        sessionStats.newlyMastered > 0
                          ? `, dont ${sessionStats.newlyMastered} mot${
                              sessionStats.newlyMastered > 1 ? 's' : ''
                            } désormais maîtrisé${sessionStats.newlyMastered > 1 ? 's' : ''} ✓.`
                          : '. Vos prochaines dates de révision ont été ajustées automatiquement.'
                      }`
                    : metrics.dueCount > 0
                    ? 'Lancez votre session pour réviser vos mots au meilleur moment.'
                    : 'Aucune carte n’est à revoir pour l’instant. Vous pouvez réviser en avance ou ajouter de nouveaux mots pendant votre lecture.'}
                </p>
              </div>

              {sessionStats.reviewed > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 max-w-md mx-auto">
                  <div className="bg-terre-wash rounded-xl p-3">
                    <div className="font-serif text-2xl text-terre-ink">{sessionStats.again}</div>
                    <div className="text-[10px] font-bold text-terre-ink">À revoir</div>
                  </div>
                  <div className="bg-soleil-wash rounded-xl p-3">
                    <div className="font-serif text-2xl text-soleil-ink">{sessionStats.hard}</div>
                    <div className="text-[10px] font-bold text-soleil-ink">Difficile</div>
                  </div>
                  <div className="bg-sauge-wash rounded-xl p-3">
                    <div className="font-serif text-2xl text-sauge">{sessionStats.good}</div>
                    <div className="text-[10px] font-bold text-sauge">Bien</div>
                  </div>
                  <div className="bg-prune-wash rounded-xl p-3">
                    <div className="font-serif text-2xl text-prune">{sessionStats.easy}</div>
                    <div className="text-[10px] font-bold text-prune">Facile</div>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-1">
                {undoSnapshot && (
                  <button
                    type="button"
                    disabled={submittingRating}
                    onClick={handleUndoLastReview}
                    className="bg-prune-wash hover:bg-prune text-prune hover:text-white border border-prune text-xs font-bold uppercase tracking-wider px-5 py-3 rounded-full inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Undo2 size={14} />
                    <span>Annuler la dernière réponse</span>
                  </button>
                )}

                {metrics.dueCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => startSession('due')}
                    className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-7 py-3 rounded-full shadow inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play size={14} />
                    <span>Lancer la révision ({metrics.dueCount})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startSession('ahead')}
                    className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-7 py-3 rounded-full shadow inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play size={14} />
                    <span>Réviser en avance ({metrics.total - metrics.masteredCount || metrics.total})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab('deck')}
                  className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-6 py-3 rounded-full cursor-pointer"
                >
                  Voir toutes mes cartes
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ── ONGLET 2 : TOUTES MES CARTES (RECHERCHE, FILTRES, TRI, EXPORT CSV, ÉDITION) ── */
        <div className="space-y-5 sm:space-y-6">
          <div className="bg-paper-warm border border-rule rounded-2xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 sm:gap-3">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un mot, une explication ou une phrase…"
                  className="w-full bg-paper border border-rule rounded-full pl-10 pr-8 py-2 text-xs text-ink outline-none focus:border-sauge"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink cursor-pointer"
                    aria-label="Effacer la recherche"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {availableLanguages.length > 1 && (
                  <select
                    value={langFilter}
                    onChange={(e) => setLangFilter(e.target.value)}
                    className="bg-paper border border-rule rounded-full px-3 py-2 text-xs font-bold text-ink outline-none cursor-pointer"
                    title="Filtrer par langue"
                  >
                    <option value="ALL">Toutes langues</option>
                    {availableLanguages.map((l) => (
                      <option key={l} value={l}>
                        {l.toUpperCase()}
                      </option>
                    ))}
                  </select>
                )}

                {cards.length > 1 && (
                  <div className="inline-flex items-center gap-1.5 bg-paper border border-rule rounded-full px-3 py-1.5 text-xs">
                    <ArrowUpDown size={12} className="text-ink-3" />
                    <select
                      value={deckSort}
                      onChange={(e) => setDeckSort(e.target.value as DeckSort)}
                      aria-label="Trier mes cartes"
                      className="bg-transparent font-bold text-ink outline-none cursor-pointer"
                    >
                      <option value="due_soon">Échéance proche</option>
                      <option value="weak_memory">Mémoire faible</option>
                      <option value="recent">Ajout récent</option>
                      <option value="alpha">Ordre A–Z</option>
                    </select>
                  </div>
                )}

                {cards.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    title="Télécharger mes cartes au format .CSV (compatible Excel / Anki)"
                    className="bg-paper hover:bg-paper-2 border border-rule text-ink-2 hover:text-ink text-xs font-bold px-3.5 py-2 rounded-full inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download size={13} />
                    <span>CSV</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="flex-1 sm:flex-none justify-center bg-sauge hover:bg-sauge-2 text-white text-xs font-bold px-4 py-2 rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  {showAddForm ? <X size={14} /> : <Plus size={14} />}
                  <span>{showAddForm ? 'Fermer' : 'Ajouter un mot'}</span>
                </button>
              </div>
            </div>

            {/* Ruban de filtres de statut (défilement horizontal fluide sur mobile, multi-lignes dès sm) */}
            <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
              <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap no-scrollbar w-full sm:w-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: `Toutes (${metrics.total})` },
                    { id: 'due', label: `À réviser (${metrics.dueCount})` },
                    { id: 'learning', label: `Découverte (${metrics.learningCount})` },
                    { id: 'review', label: `En révision (${metrics.reviewCount})` },
                    { id: 'mastered', label: `Maîtrisées (${metrics.masteredCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    aria-pressed={statusFilter === tab.id}
                    className={`text-[11px] font-bold px-3.5 py-2 sm:py-1.5 rounded-full transition-colors cursor-pointer flex-shrink-0 whitespace-nowrap ${
                      statusFilter === tab.id
                        ? 'bg-sauge text-white'
                        : 'bg-paper border border-rule-soft text-ink-2 hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                {filteredDeckCards.length > 0 &&
                  (statusFilter !== 'all' || langFilter !== 'ALL' || searchQuery.trim() !== '') && (
                    <button
                      type="button"
                      onClick={() => startFilteredDeckSession(filteredDeckCards)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3.5 py-1.5 rounded-full bg-prune-wash text-prune border border-prune hover:bg-prune hover:text-white transition-colors cursor-pointer"
                    >
                      <Play size={11} />
                      <span>Réviser cette sélection ({filteredDeckCards.length})</span>
                    </button>
                  )}
                <p className="hidden md:block text-[11px] text-ink-3 m-0">
                  Les mots « Maîtrisés » ne sont plus soulignés dans vos livres.
                </p>
              </div>
            </div>
          </div>

          {/* Formulaire d'ajout manuel */}
          {showAddForm && (
            <form
              onSubmit={handleAddManualCard}
              className="bg-paper border border-sauge rounded-2xl p-4 sm:p-6 shadow-md space-y-4 animate-in fade-in"
            >
              <div>
                <h3 className="font-serif text-lg sm:text-xl text-ink m-0">
                  Ajouter un nouveau mot
                </h3>
                <p className="text-[11.5px] text-ink-3 m-0 mt-0.5">
                  La prononciation (API), la nature grammaticale et l’explication sont générées
                  automatiquement.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] uppercase tracking-wider font-bold text-ink-3 mb-1">
                    Mot ou expression *
                  </label>
                  <input
                    type="text"
                    required
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
                    maxLength={120}
                    placeholder="Ex. éphémère, Sehnsucht, albatros…"
                    className="w-full bg-paper-warm border border-rule rounded-xl px-3.5 py-2 text-sm text-ink outline-none focus:border-sauge"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-wider font-bold text-ink-3 mb-1">
                    Langue
                  </label>
                  <select
                    value={newLang}
                    onChange={(e) => setNewLang(e.target.value as any)}
                    className="w-full bg-paper-warm border border-rule rounded-xl px-3.5 py-2 text-sm font-semibold text-ink outline-none cursor-pointer"
                  >
                    <optgroup label="Langues principales">
                      <option value="fr">🇫🇷 Français</option>
                      <option value="de">🇩🇪 Deutsch</option>
                    </optgroup>
                    <optgroup label="Autres langues">
                      <option value="en">English</option>
                      <option value="es">Español</option>
                      <option value="ru">Русский</option>
                    </optgroup>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider font-bold text-ink-3 mb-1">
                  Phrase en contexte (optionnel)
                </label>
                <input
                  type="text"
                  value={newContext}
                  onChange={(e) => setNewContext(e.target.value)}
                  placeholder="Collez la phrase d’origine pour réviser le mot en contexte…"
                  className="w-full bg-paper-warm border border-rule rounded-xl px-3.5 py-2 text-xs text-ink outline-none focus:border-sauge"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2 rounded-full border border-rule text-xs font-semibold text-ink-2 hover:text-ink cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={addingCard}
                  className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-5 sm:px-6 py-2 rounded-full shadow-sm disabled:opacity-60 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Sparkles size={13} />
                  <span>{addingCard ? 'Analyse…' : 'Analyser & Ajouter'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Liste des cartes */}
          {filteredDeckCards.length === 0 ? (
            <div className="bg-paper border border-rule rounded-2xl p-8 sm:p-12 text-center space-y-3">
              <h3 className="font-serif text-xl sm:text-2xl text-ink m-0">
                {cards.length === 0
                  ? 'Vous n’avez pas encore de cartes enregistrées'
                  : 'Aucune carte ne correspond à ce filtre'}
              </h3>
              <p className="text-xs text-ink-2 max-w-md mx-auto">
                {cards.length === 0
                  ? 'Cliquez sur un mot dans l’Atelier de Lecture ou utilisez le bouton « Ajouter un mot » ci-dessus.'
                  : 'Modifiez votre recherche ou réinitialisez les filtres.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              {filteredDeckCards.map((card) => {
                const isMastered = card.status === 'mastered';
                const badge = getStatusBadge(card.status);
                const isEditing = editingCardId === card.id;
                const pendingConfirm =
                  confirmAction && confirmAction.cardId === card.id ? confirmAction.type : null;

                return (
                  <div
                    key={card.id}
                    className={`bg-paper border rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col justify-between gap-4 transition-all ${
                      isMastered ? 'border-sauge' : card.isDue ? 'border-terre' : 'border-rule'
                    }`}
                  >
                    {isEditing ? (
                      /* MODE ÉDITION EN LIGNE (Échap = annuler, Ctrl+Entrée = enregistrer) */
                      <div
                        className="space-y-3"
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setEditingCardId(null);
                          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void handleSaveEdit(card.id);
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] uppercase tracking-wider font-extrabold text-prune">
                            Modifier la carte
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingCardId(null)}
                            aria-label="Fermer sans enregistrer"
                            className="text-ink-3 hover:text-ink p-2 -m-1 cursor-pointer"
                          >
                            <X size={15} />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={editDraft.word}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, word: e.target.value }))
                            }
                            placeholder="Mot"
                          aria-label="Mot"
                            className="bg-paper-warm border border-rule rounded-lg px-3 py-2 text-xs font-bold text-ink outline-none focus:border-prune"
                          />
                          <input
                            type="text"
                            value={editDraft.ipa}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, ipa: e.target.value }))
                            }
                            placeholder="/API/"
                          aria-label="Prononciation API"
                            className="bg-paper-warm border border-rule rounded-lg px-3 py-2 text-xs font-ipa text-sauge outline-none focus:border-prune"
                          />
                        </div>
                        <input
                          type="text"
                          value={editDraft.grammatical}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, grammatical: e.target.value }))
                          }
                          placeholder="Nature grammaticale"
                          aria-label="Nature grammaticale"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-2 text-xs text-ink outline-none focus:border-prune"
                        />
                        <textarea
                          rows={2}
                          value={editDraft.definition}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, definition: e.target.value }))
                          }
                          placeholder="Explication"
                          aria-label="Explication"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-2 text-xs text-ink outline-none focus:border-prune resize-y"
                        />
                        <input
                          type="text"
                          value={editDraft.translation}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, translation: e.target.value }))
                          }
                          placeholder="Traduction"
                          aria-label="Traduction"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-2 text-xs text-ink outline-none focus:border-prune"
                        />
                        <textarea
                          rows={2}
                          value={editDraft.contextSentence}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, contextSentence: e.target.value }))
                          }
                          placeholder="Phrase en contexte"
                          aria-label="Phrase en contexte"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-2 text-xs italic text-ink outline-none focus:border-prune resize-y"
                        />
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingCardId(null)}
                            className="px-3.5 py-1.5 rounded-full border border-rule text-[11px] font-semibold text-ink-2 cursor-pointer"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(card.id)}
                            className="px-4 py-1.5 rounded-full bg-prune hover:bg-prune-2 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                          >
                            {savingEdit ? 'Enregistrement…' : 'Enregistrer'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* AFFICHAGE DE LA CARTE */
                      <>
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-sauge bg-sauge-wash px-2.5 py-0.5 rounded-full">
                                {card.language.toUpperCase()} · {grammarLabel(card.grammatical, card.language)}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => speakWord(card.word, card.language)}
                                className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-soleil-wash text-soleil-ink flex items-center justify-center hover:bg-soleil transition-colors cursor-pointer"
                                title="Écouter le mot"
                                aria-label={`Écouter « ${card.word} »`}
                              >
                                <Volume2 size={13} />
                              </button>
                              {card.contextSentence && (
                                <button
                                  type="button"
                                  disabled={loadingSentenceCardId === card.id}
                                  onClick={() =>
                                    speakSentenceHd(
                                      card.contextSentence || '',
                                      card.language,
                                      card.id
                                    )
                                  }
                                  className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-sauge-wash text-sauge flex items-center justify-center hover:bg-sauge hover:text-white transition-colors cursor-pointer disabled:opacity-60"
                                  title="Écouter la phrase entière en voix HD"
                                  aria-label="Écouter la phrase en voix HD"
                                >
                                  {loadingSentenceCardId === card.id ? (
                                    <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                  ) : (
                                    <Headphones size={12} />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditCard(card)}
                                className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-paper-warm text-ink-3 flex items-center justify-center hover:text-prune hover:bg-prune-wash transition-colors cursor-pointer"
                                title="Modifier la carte"
                                aria-label={`Modifier « ${card.word} »`}
                              >
                                <Edit3 size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({ cardId: card.id, type: 'reset' })
                                }
                                className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-paper-warm text-ink-3 flex items-center justify-center hover:text-sauge hover:bg-sauge-wash transition-colors cursor-pointer"
                                title="Remettre les compteurs à zéro"
                                aria-label={`Remettre « ${card.word} » à zéro`}
                              >
                                <RotateCcw size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({ cardId: card.id, type: 'delete' })
                                }
                                className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-paper-warm text-ink-3 flex items-center justify-center hover:text-terre hover:bg-terre-wash transition-colors cursor-pointer"
                                title="Supprimer la carte"
                                aria-label={`Supprimer « ${card.word} »`}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          {/* Bandeau de confirmation en ligne contre les clics accidentels sur mobile */}
                          {pendingConfirm && (
                            <div className="bg-terre-wash border border-terre rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs animate-in fade-in">
                              <span className="font-semibold text-terre-ink">
                                {pendingConfirm === 'delete'
                                  ? `Supprimer « ${card.word} » ?`
                                  : `Remettre « ${card.word} » à zéro ?`}
                              </span>
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    pendingConfirm === 'delete'
                                      ? handleDeleteCard(card)
                                      : handleResetCard(card)
                                  }
                                  className="px-3 py-2 sm:px-2.5 sm:py-1 rounded-full bg-terre text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Confirmer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction(null)}
                                  className="px-3 py-2 sm:px-2.5 sm:py-1 rounded-full bg-paper border border-rule text-[11px] font-semibold text-ink-2 cursor-pointer"
                                >
                                  Annuler
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex items-baseline gap-2.5 flex-wrap">
                            <h3 className="font-serif text-xl sm:text-2xl text-ink m-0 break-words">
                              {card.word}
                            </h3>
                            <span className="font-ipa text-sauge font-bold text-sm sm:text-base">
                              {card.ipa}
                            </span>
                          </div>

                          <p className="text-xs text-ink-2 leading-relaxed m-0">
                            {card.definition}
                          </p>
                          {card.translation &&
                            card.translation.trim().toLowerCase() !==
                              card.word.trim().toLowerCase() && (
                              <p className="text-[11px] font-semibold text-prune m-0">
                                Traduction : {card.translation}
                              </p>
                            )}

                          {card.contextSentence && (
                            <blockquote className="pl-3 border-l-2 border-soleil text-xs italic text-ink-2 m-0 break-words">
                              « {renderHighlightedSentence(card.contextSentence, card.word, false)} »
                            </blockquote>
                          )}

                          {/* Barre d'état de mémorisation par carte */}
                          <div className="bg-paper-warm rounded-xl px-3.5 py-2.5 border border-rule-soft space-y-1.5">
                            <div className="flex items-center justify-between text-[10.5px] font-semibold gap-2 flex-wrap">
                              <span
                                className={card.isDue ? 'text-terre-ink font-bold' : 'text-ink-2'}
                              >
                                {formatNextReviewLabel(card)}
                              </span>
                              <span className="text-ink-3">
                                Mémoire :{' '}
                                {isMastered
                                  ? '99%'
                                  : card.reps > 0
                                  ? `${card.retrievability}%`
                                  : 'Nouveau'}{' '}
                                · Ancrage : {card.stability} j
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  card.retrievability >= 80 || isMastered
                                    ? 'bg-sauge'
                                    : card.retrievability >= 50
                                    ? 'bg-soleil'
                                    : 'bg-terre'
                                }`}
                                style={{
                                  width: `${
                                    isMastered
                                      ? 100
                                      : Math.max(card.reps > 0 ? 10 : 4, card.retrievability)
                                  }%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-rule-soft flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => startSingleCardReview(card)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-3.5 py-2 sm:px-3 sm:py-1.5 rounded-full bg-prune-wash text-prune border border-prune hover:bg-prune hover:text-white transition-colors cursor-pointer"
                              title="Réviser immédiatement cette carte"
                            >
                              <Play size={11} />
                              <span>Réviser</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleMastered(card)}
                              className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3.5 py-2 sm:px-3 sm:py-1.5 rounded-full transition-colors cursor-pointer ${
                                isMastered
                                  ? 'bg-sauge text-white hover:bg-sauge-2'
                                  : 'bg-sauge-wash text-sauge border border-sauge hover:bg-sauge hover:text-white'
                              }`}
                            >
                              <Check size={12} />
                              <span>{isMastered ? 'Maîtrisée ✓' : 'Déjà connu'}</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => sendCardToShadowing(card)}
                            className="text-[11px] font-bold text-prune hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Mic size={12} />
                            <span>Shadowing</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
