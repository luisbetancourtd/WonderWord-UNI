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
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fetchNeuralTtsAudio, speakWithBrowserTts } from '../../lib/tts';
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
      return { label: 'En révision', className: 'bg-bleuet-wash text-bleuet-ink border border-bleuet' };
    case 'learning':
      return { label: 'Apprentissage', className: 'bg-soleil-wash text-soleil-ink border border-soleil' };
    default:
      return { label: 'Nouvelle', className: 'bg-prune-wash text-prune border border-prune' };
  }
}

function renderHighlightedSentence(sentence: string, word: string, clozeMode: boolean): React.ReactNode {
  if (!sentence) return null;
  const cleanWord = word.trim();
  if (!cleanWord) return sentence;

  const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = sentence.split(regex);
  if (parts.length <= 1) return sentence;

  return parts.map((part, idx) => {
    if (part.toLowerCase() === cleanWord.toLowerCase()) {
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
          {part}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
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

  // Filtres de l'onglet Gestion du Paquet
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [langFilter, setLangFilter] = useState<string>('ALL');

  // Formulaire d'ajout manuel de carte
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newLang, setNewLang] = useState<'fr' | 'de' | 'en' | 'es' | 'ru'>('fr');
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
  const [sessionQueue, setSessionQueue] = useState<VocabularyCardItem[]>([]);
  const [sessionInitialTotal, setSessionInitialTotal] = useState(0);
  const [sessionActive, setSessionActive] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [clozeMode, setClozeMode] = useState(false);
  const [showRescueTranslation, setShowRescueTranslation] = useState(false);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [sessionStats, setSessionStats] = useState({
    reviewed: 0,
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
    newlyMastered: 0,
  });

  // Audio HD pour la phrase littéraire en session
  const [isSentenceAudioLoading, setIsSentenceAudioLoading] = useState(false);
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

  // Métriques FSRS globales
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
    return cards.filter((card) => {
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
        const hay = `${card.word} ${card.definition} ${card.translation} ${card.contextSentence || ''} ${card.grammatical}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cards, langFilter, statusFilter, searchQuery]);

  const currentSessionCard = sessionQueue.length > 0 ? sessionQueue[0] : null;

  const startSession = (mode: 'due' | 'ahead') => {
    stopAudio();
    const queue =
      mode === 'due'
        ? cards.filter((c) => c.isDue)
        : cards
            .filter((c) => c.status !== 'mastered')
            .sort((a, b) => new Date(a.nextReview).getTime() - new Date(b.nextReview).getTime());

    const finalQueue = queue.length > 0 ? queue : [...cards];
    if (finalQueue.length === 0) {
      showToast('Votre paquet est vide. Ajoutez d’abord des mots à réviser.');
      return;
    }

    setSessionQueue(finalQueue);
    setSessionInitialTotal(finalQueue.length);
    setSessionActive(true);
    setIsFlipped(false);
    setShowRescueTranslation(false);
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

  const startSingleCardReview = (card: VocabularyCardItem) => {
    stopAudio();
    const othersDue = cards.filter((c) => c.id !== card.id && c.isDue);
    const queue = [card, ...othersDue];
    setSessionQueue(queue);
    setSessionInitialTotal(queue.length);
    setSessionActive(true);
    setIsFlipped(false);
    setShowRescueTranslation(false);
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

  const speakWord = useCallback(
    (word: string, lang: string) => {
      stopAudio();
      speakWithBrowserTts(word, lang || 'fr', 0.92);
    },
    [stopAudio]
  );

  const speakSentenceHd = useCallback(
    async (sentence: string, lang: string) => {
      if (!sentence.trim() || isSentenceAudioLoading) return;
      stopAudio();
      setIsSentenceAudioLoading(true);
      try {
        const neural = await fetchNeuralTtsAudio({
          text: sentence,
          language: lang || 'fr',
          voiceName: 'Aoede',
          mode: 'reading',
        });
        if (neural) {
          const audio = new Audio(neural.audioUrl);
          sentenceAudioRef.current = audio;
          audio.play().catch(() => {});
          return;
        }
        speakWithBrowserTts(sentence, lang || 'fr', 0.95);
      } finally {
        setIsSentenceAudioLoading(false);
      }
    },
    [isSentenceAudioLoading, stopAudio]
  );

  const handleRateCard = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!currentSessionCard || submittingRating) return;
      stopAudio();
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
          // Si l'utilisateur clique "1 · À revoir", replacer la carte en fin de file pour la retravailler dans la même session
          if (rating === 1 && res?.card) {
            return [...rest, res.card];
          }
          return rest;
        });

        setIsFlipped(false);
        setShowRescueTranslation(false);

        if (res?.promotedToMastered) {
          showToast(
            `« ${currentSessionCard.word} » promue Maîtrisée ✓ (stabilité ${res.card.stability} j) !`
          );
        } else if (res?.intervalLabel) {
          showToast(`Prochaine révision pour « ${currentSessionCard.word} » : ${res.intervalLabel}`);
        }
      } catch (err) {
        console.error('Erreur soumission révision FSRS:', err);
        showToast('Impossible d’enregistrer la révision FSRS.');
      } finally {
        setSubmittingRating(false);
      }
    },
    [currentSessionCard, submittingRating, stopAudio, showToast]
  );

  // Raccourcis clavier pendant la session FSRS (Espace = retourner, 1-4 = noter, A = écouter)
  useEffect(() => {
    if (activeTab !== 'review' || !sessionActive || !currentSessionCard) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        speakWord(currentSessionCard.word, currentSessionCard.language);
      } else if (isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRateCard(Number(e.key) as 1 | 2 | 3 | 4);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, sessionActive, currentSessionCard, isFlipped, handleRateCard, speakWord]);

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
          setSessionQueue((prev) => prev.filter((c) => c.id !== card.id));
          setIsFlipped(false);
        }
        showToast(
          nextStatus === 'mastered'
            ? `« ${card.word} » marquée apprise : elle est masquée dans vos livres.`
            : `« ${card.word} » réactivée et remise en révision FSRS.`
        );
      }
    } catch (err) {
      console.error('Erreur mise à jour statut carte FSRS:', err);
      showToast('Erreur lors de la mise à jour du statut.');
    }
  };

  const handleResetCard = async (card: VocabularyCardItem) => {
    try {
      const res = await apiFetch<{ success: boolean; card: VocabularyCardItem }>(
        `/books/vocabulary/${card.id}/reset`,
        { method: 'POST' }
      );
      if (res?.card) {
        setCards((prev) => prev.map((c) => (c.id === card.id ? res.card : c)));
        showToast(`Planification FSRS réinitialisée pour « ${card.word} ».`);
      }
    } catch (err) {
      console.error('Erreur réinitialisation FSRS:', err);
      showToast('Impossible de réinitialiser cette carte.');
    }
  };

  const handleDeleteCard = async (card: VocabularyCardItem) => {
    try {
      await apiFetch(`/books/vocabulary/${card.id}`, { method: 'DELETE' });
      setCards((prev) => prev.filter((c) => c.id !== card.id));
      setSessionQueue((prev) => prev.filter((c) => c.id !== card.id));
      onStatsChange?.();
      showToast(`« ${card.word} » supprimé de votre paquet FSRS.`);
    } catch (err) {
      console.error('Erreur suppression carte FSRS:', err);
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
        onStatsChange?.();
        showToast(`« ${res.card.word} » (${res.card.ipa}) analysé et ajouté au paquet FSRS !`);
      }
    } catch (err) {
      console.error('Erreur ajout manuel carte FSRS:', err);
      showToast('Erreur lors de l’ajout du mot.');
    } finally {
      setAddingCard(false);
    }
  };

  const openEditCard = (card: VocabularyCardItem) => {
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
      console.error('Erreur édition carte FSRS:', err);
      showToast('Impossible de sauvegarder les modifications.');
    } finally {
      setSavingEdit(false);
    }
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
        bookTitle: 'Paquet FSRS',
      })
    );
    onNavigate('shadowing');
  };

  return (
    <div className="max-w-[1180px] mx-auto px-8 md:px-10 py-10 space-y-8 relative">
      {/* Notification Toast */}
      {toast && (
        <div className="fixed top-20 right-8 z-50 bg-rail text-rail-ink px-4 py-2.5 rounded-full shadow-lg border border-white/10 flex items-center gap-2 text-xs font-semibold animate-in fade-in">
          <Check size={14} className="text-soleil" />
          <span>{toast}</span>
        </div>
      )}

      {/* ======================================================================
          EN-TÊTE & COMMUTATEUR SESSION FSRS / GESTION DU PAQUET
         ====================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-rule">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-sauge" />
            <p className="text-[10px] uppercase tracking-[0.22em] font-bold text-sauge m-0">
              Algorithme FSRS-4.5 · Répétition Espacée en Contexte 1:1
            </p>
          </div>
          <h1 className="font-serif text-[36px] md:text-[40px] font-normal text-ink m-0 leading-tight">
            Vocabulaire &amp; FSRS de {user.displayName}
          </h1>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex items-center bg-black/[0.05] p-1 rounded-full border border-rule gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('review')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'review'
                  ? 'bg-paper text-prune shadow-md'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Brain size={14} />
              <span>Session FSRS ({metrics.dueCount})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setActiveTab('deck');
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'deck'
                  ? 'bg-paper text-prune shadow-md'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Layers size={14} />
              <span>Gestion du Paquet ({metrics.total})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('reader')}
            className="bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <BookOpen size={14} />
            <span>Atelier de Lecture</span>
          </button>
        </div>
      </div>

      {/* ======================================================================
          4 INDICATEURS FSRS-4.5 EN TEMPS RÉEL
         ====================================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-paper border border-rule rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span>À réviser aujourd’hui</span>
            <Clock size={14} className="text-terre" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-4xl text-ink tabular-nums leading-none">
              {metrics.dueCount}
            </span>
            <span className="text-xs text-ink-3">
              {metrics.dueCount === 1 ? 'carte due' : 'cartes dues'}
            </span>
          </div>
          <div className="text-[11px] text-ink-2">
            {metrics.learningCount} nouvelles/apprentissage · {metrics.reviewCount} révision
          </div>
        </div>

        <div className="bg-paper border border-rule rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span>Rétention Moyenne R(t)</span>
            <TrendingUp size={14} className="text-sauge" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-4xl text-sauge tabular-nums leading-none">
              {metrics.avgRetrievability > 0 ? `${metrics.avgRetrievability}%` : '—'}
            </span>
            <span className="text-xs text-ink-3">cible 90%</span>
          </div>
          <div className="text-[11px] text-ink-2">
            Courbe d’oubli FSRS-4.5 active
          </div>
        </div>

        <div className="bg-paper border border-rule rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span>Stabilité Moyenne S</span>
            <Sparkles size={14} className="text-prune" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-4xl text-prune tabular-nums leading-none">
              {metrics.avgStability > 0 ? `${String(metrics.avgStability).replace('.', ',')} j` : '—'}
            </span>
          </div>
          <div className="text-[11px] text-ink-2">
            Intervalle moyen avant 90% de rappel
          </div>
        </div>

        <div className="bg-paper border border-rule rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-extrabold text-ink-3">
            <span>Mots Maîtrisés</span>
            <Award size={14} className="text-soleil-ink" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-4xl text-ink tabular-nums leading-none">
              {metrics.masteredCount}
            </span>
            <span className="text-xs text-ink-3">
              / {metrics.total} ({metrics.masteryPercent}%)
            </span>
          </div>
          <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
            <div
              className="h-full bg-sauge rounded-full transition-all duration-300"
              style={{ width: `${Math.max(metrics.masteredCount > 0 ? 6 : 0, metrics.masteryPercent)}%` }}
            />
          </div>
        </div>
      </div>

      {/* ======================================================================
          CONTENU PRINCIPAL : CHARGEMENT OU ONGLETS
         ====================================================================== */}
      {loading ? (
        <div className="bg-paper border border-rule rounded-2xl p-16 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-prune border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-ink-2">Chargement de votre moteur FSRS-4.5…</p>
        </div>
      ) : activeTab === 'review' ? (
        /* ── ONGLET 1 : SESSION DE RÉVISION FSRS (FLASHCARDS 1:1) ── */
        <div className="space-y-6">
          {cards.length === 0 ? (
            <div className="bg-paper border border-rule rounded-[24px] p-12 text-center space-y-4 shadow-sm">
              <Brain size={40} className="text-sauge mx-auto" />
              <h2 className="font-serif text-2xl text-ink m-0">
                Votre paquet FSRS est encore vide
              </h2>
              <p className="text-xs text-ink-2 max-w-md mx-auto leading-relaxed">
                Capturez des mots depuis l’<strong>Atelier de Lecture</strong> en 1 clic, ou ajoutez
                un premier mot directement depuis l’onglet <strong>Gestion du Paquet</strong>.
              </p>
              <div className="flex items-center justify-center gap-3 flex-wrap pt-1">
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
                  className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  <span>Ajouter un mot manuellement</span>
                </button>
              </div>
            </div>
          ) : sessionActive && currentSessionCard ? (
            <div className="max-w-[820px] mx-auto space-y-5">
              {/* Barre de progression et contrôles de session */}
              <div className="bg-paper-warm border border-rule rounded-2xl px-5 py-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-ink">
                      File active : {sessionQueue.length}{' '}
                      {sessionQueue.length === 1 ? 'carte restante' : 'cartes restantes'}
                    </span>
                    <span className="text-[11px] text-ink-3 font-mono">
                      · {sessionStats.reviewed} révisée{sessionStats.reviewed > 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-ink-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={clozeMode}
                        onChange={(e) => setClozeMode(e.target.checked)}
                        className="accent-prune cursor-pointer"
                      />
                      <span>Mode Cloze (texte à trous)</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        setSessionActive(false);
                      }}
                      className="text-[11px] font-bold text-ink-3 hover:text-ink px-2.5 py-1 rounded-full border border-rule-soft cursor-pointer"
                    >
                      Terminer la session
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

              {/* CARTE FLASHCARD FSRS 1:1 */}
              <div className="bg-paper border border-rule rounded-[28px] p-8 md:p-11 shadow-xl space-y-6">
                {/* En-tête de la carte : Langue, statut et paramètres DSR */}
                <div className="flex items-center justify-between gap-3 flex-wrap pb-4 border-b border-rule-soft">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] uppercase tracking-wider font-extrabold text-sauge bg-sauge-wash px-2.5 py-0.5 rounded-full">
                      {currentSessionCard.language.toUpperCase()} · {currentSessionCard.grammatical}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        getStatusBadge(currentSessionCard.status).className
                      }`}
                    >
                      {getStatusBadge(currentSessionCard.status).label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 text-[11px] font-mono text-ink-3">
                    <span title="Stabilité mémoire FSRS (jours)">
                      S={currentSessionCard.stability > 0 ? `${currentSessionCard.stability}j` : '0'}
                    </span>
                    <span>·</span>
                    <span title="Difficulté intrinsèque FSRS (1 à 10)">
                      D={currentSessionCard.difficulty.toFixed(1)}
                    </span>
                    <span>·</span>
                    <span title="Rétention estimée aujourd'hui">
                      R={currentSessionCard.reps > 0 ? `${currentSessionCard.retrievability}%` : 'Nouveau'}
                    </span>
                  </div>
                </div>

                {/* ANVERS : MOT + CONTEXTE LITTÉRAIRE + AUDIO */}
                <div className="text-center space-y-5 py-2">
                  {clozeMode && !isFlipped && currentSessionCard.contextSentence ? (
                    <div className="space-y-2">
                      <p className="text-[10.5px] uppercase tracking-[0.18em] font-bold text-prune">
                        Retrouvez le terme masqué en contexte
                      </p>
                      <div className="font-ipa text-lg text-sauge font-bold">
                        Indice API : {currentSessionCard.ipa}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <h2 className="font-serif text-[42px] md:text-[48px] font-normal text-ink m-0 leading-tight">
                        {currentSessionCard.word}
                      </h2>
                      {isFlipped && (
                        <p className="font-ipa text-xl text-sauge font-bold m-0">
                          {currentSessionCard.ipa}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Boutons audio (Mot natif + Phrase HD Gemini) */}
                  <div className="flex items-center justify-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        speakWord(currentSessionCard.word, currentSessionCard.language)
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-soleil-wash hover:bg-soleil text-soleil-ink text-xs font-bold transition-colors cursor-pointer"
                      title="Écouter le mot (raccourci A)"
                    >
                      <Volume2 size={14} />
                      <span>Écouter le mot</span>
                    </button>

                    {currentSessionCard.contextSentence && (
                      <button
                        type="button"
                        disabled={isSentenceAudioLoading}
                        onClick={() =>
                          speakSentenceHd(
                            currentSessionCard.contextSentence || '',
                            currentSessionCard.language
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-sauge-wash hover:bg-sauge text-sauge hover:text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                        title="Écouter la phrase littéraire en voix neuronale HD Gemini"
                      >
                        {isSentenceAudioLoading ? (
                          <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <Headphones size={14} />
                        )}
                        <span>
                          {isSentenceAudioLoading ? 'Synthèse HD…' : 'Écouter la phrase HD'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Phrase littéraire 1:1 */}
                  {currentSessionCard.contextSentence && (
                    <blockquote className="max-w-2xl mx-auto text-left bg-paper-warm border-l-4 border-soleil rounded-r-2xl px-6 py-4 font-serif italic text-[18px] leading-[1.75] text-ink">
                      «{' '}
                      {renderHighlightedSentence(
                        currentSessionCard.contextSentence,
                        currentSessionCard.word,
                        clozeMode && !isFlipped
                      )}{' '}
                      »
                    </blockquote>
                  )}
                </div>

                {/* REVERS OU BOUTON RETOURNER */}
                {!isFlipped ? (
                  <div className="pt-4 border-t border-rule-soft flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsFlipped(true)}
                      className="w-full sm:w-auto min-w-[260px] bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-widest px-8 py-3.5 rounded-full shadow-md transition-all cursor-pointer"
                    >
                      Afficher la réponse
                    </button>
                    <span className="text-[11px] text-ink-3 inline-flex items-center gap-1.5">
                      <Keyboard size={12} />
                      <span>Raccourcis : Espace pour retourner · A pour écouter · 1–4 pour noter</span>
                    </span>
                  </div>
                ) : (
                  <div className="space-y-6 pt-5 border-t border-rule animate-in fade-in">
                    {/* Définition en immersion & Traduction de secours */}
                    <div className="bg-paper-warm rounded-2xl border border-rule-soft p-5 space-y-3">
                      <p className="text-[10px] uppercase tracking-wider font-extrabold text-sauge m-0">
                        Définition &amp; Sens en contexte
                      </p>
                      <p className="text-sm text-ink leading-relaxed m-0">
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
                                ? 'Masquer la traduction de secours'
                                : 'Afficher la traduction (secours)'}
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

                    {/* LES 4 BOUTONS AUTHENTIQUES FSRS-4.5 AVEC INTERVALLES CALCULÉS */}
                    <div className="space-y-2.5">
                      <p className="text-[10.5px] uppercase tracking-wider font-extrabold text-ink-3 text-center m-0">
                        Évaluez la qualité de votre rappel (planification FSRS-4.5)
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                        ).map((btn) => (
                          <button
                            key={btn.rating}
                            type="button"
                            disabled={submittingRating}
                            onClick={() => handleRateCard(btn.rating)}
                            className={`border rounded-2xl py-3 px-3 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer disabled:opacity-60 shadow-sm ${btn.classes}`}
                          >
                            <span className="text-[10px] font-mono opacity-75">[{btn.keyHint}]</span>
                            <span className="text-xs font-extrabold">{btn.title}</span>
                            <span className="text-[11px] font-semibold opacity-90">{btn.sub}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Actions secondaires en bas de carte */}
                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-rule-soft flex-wrap text-xs">
                      <div className="flex items-center gap-4 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setIsFlipped(false)}
                          className="inline-flex items-center gap-1 text-ink-3 hover:text-ink font-semibold cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Masquer la réponse</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleMastered(currentSessionCard)}
                          className="inline-flex items-center gap-1.5 font-bold text-sauge hover:underline cursor-pointer"
                        >
                          <Check size={13} />
                          <span>Marquer apprise</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => sendCardToShadowing(currentSessionCard)}
                        className="inline-flex items-center gap-1.5 font-bold text-prune hover:underline cursor-pointer"
                      >
                        <Mic size={13} />
                        <span>Pratiquer en Shadowing</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ÉCRAN DE BILAN DE SESSION OU FILE À JOUR */
            <div className="max-w-[760px] mx-auto bg-paper border border-rule rounded-[28px] p-10 md:p-12 text-center shadow-sm space-y-6">
              <div className="w-14 h-14 rounded-2xl bg-sauge-wash text-sauge flex items-center justify-center mx-auto">
                <CheckCircle2 size={30} />
              </div>

              <div className="space-y-2">
                <h2 className="font-serif text-3xl font-normal text-ink m-0">
                  {sessionStats.reviewed > 0
                    ? 'Session FSRS terminée avec succès !'
                    : metrics.dueCount > 0
                    ? `${metrics.dueCount} carte${metrics.dueCount > 1 ? 's' : ''} prête${
                        metrics.dueCount > 1 ? 's' : ''
                      } pour révision`
                    : 'Toutes vos révisions du jour sont à jour'}
                </h2>
                <p className="text-xs text-ink-2 max-w-lg mx-auto leading-relaxed">
                  {sessionStats.reviewed > 0
                    ? `Vous avez complété ${sessionStats.reviewed} rappel${
                        sessionStats.reviewed > 1 ? 's' : ''
                      } FSRS-4.5${
                        sessionStats.newlyMastered > 0
                          ? ` dont ${sessionStats.newlyMastered} mot${
                              sessionStats.newlyMastered > 1 ? 's' : ''
                            } promu${sessionStats.newlyMastered > 1 ? 's' : ''} Maîtrisé ✓.`
                          : '. Vos intervalles ont été recalculés selon votre courbe d’oubli.'
                      }`
                    : metrics.dueCount > 0
                    ? 'Lancez votre session de répétition espacée FSRS-4.5 pour consolider votre rétention à 90%.'
                    : 'Aucune carte n’arrive à échéance pour l’instant. Vous pouvez tout de même réviser en avance ou enrichir votre paquet dans l’Atelier.'}
                </p>
              </div>

              {sessionStats.reviewed > 0 && (
                <div className="grid grid-cols-4 gap-3 max-w-md mx-auto">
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

              <div className="flex items-center justify-center gap-3 flex-wrap pt-2">
                {metrics.dueCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => startSession('due')}
                    className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-7 py-3 rounded-full shadow inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Play size={14} />
                    <span>Lancer la session ({metrics.dueCount} dues)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startSession('ahead')}
                    className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-7 py-3 rounded-full shadow inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Play size={14} />
                    <span>Réviser en avance ({cards.length} cartes)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab('deck')}
                  className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-6 py-3 rounded-full cursor-pointer"
                >
                  Explorer tout le paquet
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ── ONGLET 2 : GESTION COMPLÈTE DU PAQUET (RECHERCHE, FILTRES, AJOUT, ÉDITION) ── */
        <div className="space-y-6">
          {/* Barre de recherche, filtres et bouton + Ajouter */}
          <div className="bg-paper-warm border border-rule rounded-2xl p-4 space-y-3">
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un mot, une définition, une traduction ou une citation…"
                  className="w-full bg-paper border border-rule rounded-full pl-10 pr-4 py-2 text-xs text-ink outline-none focus:border-sauge"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {availableLanguages.length > 1 && (
                  <select
                    value={langFilter}
                    onChange={(e) => setLangFilter(e.target.value)}
                    className="bg-paper border border-rule rounded-full px-3.5 py-2 text-xs font-bold text-ink outline-none cursor-pointer"
                    title="Filtrer par langue"
                  >
                    <option value="ALL">Toutes les langues</option>
                    {availableLanguages.map((l) => (
                      <option key={l} value={l}>
                        {l.toUpperCase()}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold px-4 py-2 rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  {showAddForm ? <X size={14} /> : <Plus size={14} />}
                  <span>{showAddForm ? 'Fermer' : 'Ajouter un mot'}</span>
                </button>
              </div>
            </div>

            {/* Filtres de statut FSRS */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `Toutes (${metrics.total})` },
                    { id: 'due', label: `À réviser (${metrics.dueCount})` },
                    { id: 'learning', label: `Apprentissage (${metrics.learningCount})` },
                    { id: 'review', label: `En révision (${metrics.reviewCount})` },
                    { id: 'mastered', label: `Maîtrisées (${metrics.masteredCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`text-[11px] font-bold px-3.5 py-1.5 rounded-full transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-sauge text-white'
                        : 'bg-paper border border-rule-soft text-ink-2 hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-ink-3 m-0">
                Les cartes « Maîtrisées » disparaissent automatiquement des surlignages de vos livres.
              </p>
            </div>
          </div>

          {/* Formulaire d'ajout manuel avec enrichissement linguistique automatique */}
          {showAddForm && (
            <form
              onSubmit={handleAddManualCard}
              className="bg-paper border border-sauge rounded-2xl p-6 shadow-md space-y-4 animate-in fade-in"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-serif text-xl text-ink m-0">
                    Ajouter une carte au paquet FSRS
                  </h3>
                  <p className="text-[11.5px] text-ink-3 m-0">
                    La transcription API, la catégorie grammaticale et la définition sont générées
                    automatiquement côté serveur.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] uppercase tracking-wider font-bold text-ink-3 mb-1">
                    Mot ou expression cible *
                  </label>
                  <input
                    type="text"
                    required
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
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
                  Phrase littéraire en contexte (optionnel)
                </label>
                <input
                  type="text"
                  value={newContext}
                  onChange={(e) => setNewContext(e.target.value)}
                  placeholder="Collez la phrase d’origine pour ancrer la mémorisation 1:1…"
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
                  className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-6 py-2 rounded-full shadow-sm disabled:opacity-60 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Sparkles size={13} />
                  <span>{addingCard ? 'Analyse & Ajout…' : 'Analyser & Ajouter'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Liste des cartes du paquet */}
          {filteredDeckCards.length === 0 ? (
            <div className="bg-paper border border-rule rounded-2xl p-12 text-center space-y-3">
              <h3 className="font-serif text-2xl text-ink m-0">
                {cards.length === 0
                  ? 'Votre paquet FSRS est vide pour le moment'
                  : 'Aucune carte ne correspond à ce filtre'}
              </h3>
              <p className="text-xs text-ink-2 max-w-md mx-auto">
                {cards.length === 0
                  ? 'Cliquez sur un mot dans l’Atelier de Lecture ou utilisez le bouton « Ajouter un mot » ci-dessus.'
                  : 'Modifiez votre recherche ou réinitialisez les filtres de statut et de langue.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredDeckCards.map((card) => {
                const isMastered = card.status === 'mastered';
                const badge = getStatusBadge(card.status);
                const isEditing = editingCardId === card.id;

                return (
                  <div
                    key={card.id}
                    className={`bg-paper border rounded-2xl p-6 shadow-sm flex flex-col justify-between gap-4 transition-all ${
                      isMastered ? 'border-sauge' : card.isDue ? 'border-terre' : 'border-rule'
                    }`}
                  >
                    {isEditing ? (
                      /* MODE ÉDITION EN LIGNE */
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] uppercase tracking-wider font-extrabold text-prune">
                            Modifier la carte FSRS
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingCardId(null)}
                            className="text-ink-3 hover:text-ink p-1 cursor-pointer"
                          >
                            <X size={15} />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={editDraft.word}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, word: e.target.value }))
                            }
                            placeholder="Mot"
                            className="bg-paper-warm border border-rule rounded-lg px-3 py-1.5 text-xs font-bold text-ink outline-none focus:border-prune"
                          />
                          <input
                            type="text"
                            value={editDraft.ipa}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, ipa: e.target.value }))
                            }
                            placeholder="/API/"
                            className="bg-paper-warm border border-rule rounded-lg px-3 py-1.5 text-xs font-ipa text-sauge outline-none focus:border-prune"
                          />
                        </div>
                        <input
                          type="text"
                          value={editDraft.grammatical}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, grammatical: e.target.value }))
                          }
                          placeholder="Catégorie grammaticale"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-1.5 text-xs text-ink outline-none focus:border-prune"
                        />
                        <textarea
                          rows={2}
                          value={editDraft.definition}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, definition: e.target.value }))
                          }
                          placeholder="Définition en immersion"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-1.5 text-xs text-ink outline-none focus:border-prune resize-y"
                        />
                        <input
                          type="text"
                          value={editDraft.translation}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, translation: e.target.value }))
                          }
                          placeholder="Traduction de secours"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-1.5 text-xs text-ink outline-none focus:border-prune"
                        />
                        <textarea
                          rows={2}
                          value={editDraft.contextSentence}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, contextSentence: e.target.value }))
                          }
                          placeholder="Phrase littéraire en contexte"
                          className="w-full bg-paper-warm border border-rule rounded-lg px-3 py-1.5 text-xs italic text-ink outline-none focus:border-prune resize-y"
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
                                {card.language.toUpperCase()} · {card.grammatical}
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
                                className="w-7 h-7 rounded-full bg-soleil-wash text-soleil-ink flex items-center justify-center hover:bg-soleil transition-colors cursor-pointer"
                                title="Écouter la prononciation"
                              >
                                <Volume2 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditCard(card)}
                                className="w-7 h-7 rounded-full bg-paper-warm text-ink-3 flex items-center justify-center hover:text-prune hover:bg-prune-wash transition-colors cursor-pointer"
                                title="Modifier la carte"
                              >
                                <Edit3 size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleResetCard(card)}
                                className="w-7 h-7 rounded-full bg-paper-warm text-ink-3 flex items-center justify-center hover:text-sauge hover:bg-sauge-wash transition-colors cursor-pointer"
                                title="Réinitialiser la planification FSRS"
                              >
                                <RotateCcw size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCard(card)}
                                className="w-7 h-7 rounded-full bg-paper-warm text-ink-3 flex items-center justify-center hover:text-terre hover:bg-terre-wash transition-colors cursor-pointer"
                                title="Supprimer du paquet"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-baseline gap-3 flex-wrap">
                            <h3 className="font-serif text-2xl text-ink m-0">{card.word}</h3>
                            <span className="font-ipa text-sauge font-bold text-base">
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
                                Secours : {card.translation}
                              </p>
                            )}

                          {card.contextSentence && (
                            <blockquote className="pl-3 border-l-2 border-soleil text-xs italic text-ink-2 m-0">
                              « {renderHighlightedSentence(card.contextSentence, card.word, false)} »
                            </blockquote>
                          )}

                          {/* Barre télémétrie FSRS-4.5 par carte */}
                          <div className="bg-paper-warm rounded-xl px-3.5 py-2.5 border border-rule-soft space-y-1.5">
                            <div className="flex items-center justify-between text-[10.5px] font-semibold gap-2 flex-wrap">
                              <span className={card.isDue ? 'text-terre-ink font-bold' : 'text-ink-2'}>
                                {formatNextReviewLabel(card)}
                              </span>
                              <span className="font-mono text-ink-3">
                                R={isMastered ? '99%' : card.reps > 0 ? `${card.retrievability}%` : 'Nouveau'} · S={card.stability}j · D={card.difficulty.toFixed(1)}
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
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-3 py-1 rounded-full bg-prune-wash text-prune border border-prune hover:bg-prune hover:text-white transition-colors cursor-pointer"
                              title="Réviser immédiatement cette carte en mode Flashcard FSRS"
                            >
                              <Play size={11} />
                              <span>Réviser</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleMastered(card)}
                              className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full transition-colors cursor-pointer ${
                                isMastered
                                  ? 'bg-sauge text-white hover:bg-sauge-2'
                                  : 'bg-sauge-wash text-sauge border border-sauge hover:bg-sauge hover:text-white'
                              }`}
                            >
                              <Check size={12} />
                              <span>
                                {isMastered ? 'Maîtrisée ✓' : 'Apprise ✓'}
                              </span>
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
