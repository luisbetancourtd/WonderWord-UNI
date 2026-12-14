import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  BookOpen,
  Check,
  Filter,
  BookMarked,
  Globe,
  Sparkles,
  Download,
  Eye,
  Trash2,
  X,
  ChevronDown,
  Plus,
  ArrowUpDown,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type {
  BookSummary,
  CatalogBookItem,
  DiscoverCatalogResponse,
  ViewType,
} from '../../types';
import { BookBackCoverModal } from './BookBackCoverModal';

interface LibraryViewProps {
  onNavigate: (view: ViewType) => void;
  onSelectBook?: (bookId: string, chapterNumber?: number) => void;
  onBookImported?: (bookId: string, totalMyBooks?: number) => void;
  onStatsChange?: () => void;
}

type LevelFilter = 'ALL' | 'B1' | 'B2' | 'C1';
type SortMyBooks = 'recent' | 'progress' | 'title';

const QUICK_AUTHOR_SUGGESTIONS: { label: string; query: string; lang: 'fr' | 'de' }[] = [
  { label: '🇫🇷 Saint-Exupéry', query: 'Saint-Exupéry', lang: 'fr' },
  { label: '🇫🇷 Baudelaire', query: 'Baudelaire', lang: 'fr' },
  { label: '🇫🇷 Voltaire', query: 'Voltaire', lang: 'fr' },
  { label: '🇫🇷 Verne', query: 'Jules Verne', lang: 'fr' },
  { label: '🇩🇪 Kafka', query: 'Kafka', lang: 'de' },
  { label: '🇩🇪 Goethe', query: 'Goethe', lang: 'de' },
  { label: '🇩🇪 Schiller', query: 'Schiller', lang: 'de' },
  { label: '🇩🇪 Grimm', query: 'Grimm', lang: 'de' },
];

const BookCoverMini: React.FC<{
  title: string;
  author: string;
  coverUrl?: string;
  sizeClass?: string;
}> = ({ title, author, coverUrl, sizeClass = 'w-[76px] h-[114px] sm:w-[86px] sm:h-[128px]' }) => {
  const [failed, setFailed] = useState(false);

  if (coverUrl && !failed) {
    return (
      <div
        className={`${sizeClass} flex-shrink-0 rounded-r-lg rounded-l-sm shadow-md overflow-hidden bg-black/10 border border-white/25 self-center transition-transform duration-200 group-hover:scale-105 relative`}
      >
        <img
          src={coverUrl}
          alt={title}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
        <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-r from-black/35 to-transparent pointer-events-none" />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} flex-shrink-0 rounded-r-lg rounded-l-sm shadow-md overflow-hidden bg-[#fbf7ee] border border-black/15 self-center transition-transform duration-200 group-hover:scale-105 p-2 flex flex-col justify-between text-[#241d24] relative`}
    >
      <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-r from-black/20 to-transparent pointer-events-none" />
      <span className="text-[6.5px] uppercase tracking-[0.16em] text-[#9c4a1e] font-bold truncate pl-1">
        WonderWord
      </span>
      <div className="border-t border-b border-black/15 py-1.5 pl-1">
        <p className="font-serif text-[10px] leading-tight text-[#241d24] line-clamp-3 m-0 font-normal">
          {title}
        </p>
      </div>
      <p className="text-[7.5px] text-[#756a77] italic truncate pl-1 m-0">{author}</p>
    </div>
  );
};

export const LibraryView: React.FC<LibraryViewProps> = ({
  onNavigate,
  onSelectBook,
  onBookImported,
  onStatsChange,
}) => {
  const [activeTab, setActiveTab] = useState<'my_books' | 'discover'>('my_books');

  // État de la bibliothèque personnelle ("Mes Livres")
  const [books, setBooks] = useState<BookSummary[]>([]);
  // Nombre total réel de livres (indépendant des filtres de recherche / langue / niveau)
  const [myBooksTotal, setMyBooksTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [sortBy, setSortBy] = useState<SortMyBooks>('recent');
  const [toast, setToast] = useState<string | null>(null);

  // Modale Fiche de l'ouvrage
  const [selectedBackCoverBook, setSelectedBackCoverBook] = useState<
    (BookSummary | CatalogBookItem) | null
  >(null);

  // État du catalogue public découvert (avec pagination)
  const [discoverBooks, setDiscoverBooks] = useState<CatalogBookItem[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverLoadingMore, setDiscoverLoadingMore] = useState(false);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [discoverHasMore, setDiscoverHasMore] = useState(false);
  const [discoverTotalAvailable, setDiscoverTotalAvailable] = useState(0);
  const [importingId, setImportingId] = useState<string | null>(null);

  // Filtres interactifs (Recherche en direct, Langue FR/DE, Niveau B1–C1)
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState<'ALL' | 'fr' | 'de'>('ALL');
  const [selectedLevel, setSelectedLevel] = useState<LevelFilter>('ALL');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Debounce automatique sur la barre de recherche (320 ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // 1. Charger les livres personnels ("Mes Livres")
  const fetchMyBooks = async (customQuery?: string) => {
    try {
      setLoading(true);
      const q = customQuery !== undefined ? customQuery : debouncedQuery;
      const params = new URLSearchParams();
      if (q) params.append('search', q);
      if (selectedLevel !== 'ALL') params.append('level', selectedLevel);
      if (selectedLanguage !== 'ALL') params.append('lang', selectedLanguage);

      const data = await apiFetch<BookSummary[]>(`/books/my-library?${params.toString()}`);
      const safe = Array.isArray(data) ? data : [];
      setBooks(safe);
      if (!q && selectedLevel === 'ALL' && selectedLanguage === 'ALL') {
        setMyBooksTotal(safe.length);
      } else {
        apiFetch<BookSummary[]>('/books/my-library')
          .then((all) => setMyBooksTotal(Array.isArray(all) ? all.length : null))
          .catch(() => {});
      }
      return safe;
    } catch (err) {
      console.error('Erreur chargement bibliothèque personnelle:', err);
      setBooks([]);
      return [] as BookSummary[];
    } finally {
      setLoading(false);
    }
  };

  // 2. Charger ou paginer le catalogue public (Patrimoine + Gutendex & DraCor)
  const fetchDiscoverCatalog = async (customQuery?: string, targetPage = 1, append = false) => {
    try {
      if (append) {
        setDiscoverLoadingMore(true);
      } else {
        setDiscoverLoading(true);
      }
      const q = customQuery !== undefined ? customQuery : debouncedQuery;
      const params = new URLSearchParams();
      params.append('paginated', '1');
      params.append('page', String(targetPage));
      if (q) params.append('query', q);
      if (selectedLanguage !== 'ALL') params.append('lang', selectedLanguage);
      if (selectedLevel !== 'ALL') params.append('level', selectedLevel);

      const data = await apiFetch<DiscoverCatalogResponse>(`/books/discover?${params.toString()}`);
      setDiscoverPage(data.page || targetPage);
      setDiscoverHasMore(Boolean(data.hasMore));
      if (typeof data.totalAvailable === 'number' && data.totalAvailable >= 0) {
        setDiscoverTotalAvailable(data.totalAvailable);
      }

      if (append) {
        setDiscoverBooks((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const item of data.items || []) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
      } else {
        setDiscoverBooks(data.items || []);
      }
    } catch (err) {
      console.error('Erreur découverte catalogue externe:', err);
    } finally {
      setDiscoverLoading(false);
      setDiscoverLoadingMore(false);
    }
  };

  useEffect(() => {
    setConfirmClearAll(false);
    if (activeTab === 'my_books') {
      fetchMyBooks();
    } else {
      fetchDiscoverCatalog(undefined, 1, false);
    }
  }, [activeTab, selectedLevel, selectedLanguage, debouncedQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDebouncedQuery(searchQuery.trim());
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setDebouncedQuery('');
  };

  const sortedMyBooks = useMemo(() => {
    const copy = [...books];
    if (sortBy === 'title') {
      copy.sort((a, b) => a.title.localeCompare(b.title, 'fr'));
    } else if (sortBy === 'progress') {
      copy.sort((a, b) => (b.progressPercent || 0) - (a.progressPercent || 0));
    }
    // 'recent' garde l'ordre lastReadAt DESC renvoyé par le serveur
    return copy;
  }, [books, sortBy]);

  // Retirer un livre de "Mes Livres"
  const handleRemoveBook = async (bookId: string) => {
    const targetBook =
      books.find((b) => b.id === bookId || b.slug === bookId) ||
      (selectedBackCoverBook &&
      (selectedBackCoverBook.id === bookId || selectedBackCoverBook.slug === bookId)
        ? selectedBackCoverBook
        : null);
    const progress =
      targetBook && 'progressPercent' in targetBook ? targetBook.progressPercent || 0 : 0;
    if (
      progress > 0 &&
      !window.confirm(
        `Retirer « ${targetBook?.title} » de Mes Livres ? Votre progression (${Math.round(progress)} %) sera perdue.`
      )
    ) {
      return;
    }
    try {
      setActionLoading(bookId);

      const query = targetBook?.title ? `?title=${encodeURIComponent(targetBook.title)}` : '';
      await apiFetch(`/books/${encodeURIComponent(bookId)}/remove-from-library${query}`, {
        method: 'DELETE',
      });

      setBooks((prev) =>
        prev.filter(
          (b) =>
            b.id !== bookId &&
            b.slug !== bookId &&
            (!targetBook?.title ||
              b.title.toLowerCase().trim() !== targetBook.title.toLowerCase().trim())
        )
      );

      if (targetBook) {
        setDiscoverBooks((prev) =>
          prev.map((item) =>
            item.id === bookId ||
            item.slug === bookId ||
            item.title.toLowerCase().trim() === targetBook.title.toLowerCase().trim()
              ? { ...item, isImported: false }
              : item
          )
        );
      }

      setMyBooksTotal((n) => (n === null ? n : Math.max(0, n - 1)));
      onStatsChange?.();
      showToast(
        targetBook?.title
          ? `« ${targetBook.title} » retiré de Mes Livres.`
          : 'Livre retiré de Mes Livres.'
      );
    } catch (err) {
      console.error('Erreur suppression livre:', err);
      showToast('Impossible de retirer ce livre pour le moment.');
    } finally {
      setActionLoading(null);
    }
  };

  // Vider entièrement "Mes Livres" (après confirmation explicite)
  const handleClearMyLibrary = async () => {
    try {
      setLoading(true);
      setConfirmClearAll(false);
      await apiFetch('/books/my-library/clear', { method: 'DELETE' });
      setBooks([]);
      setMyBooksTotal(0);
      setDiscoverBooks((prev) => prev.map((item) => ({ ...item, isImported: false })));
      onStatsChange?.();
      showToast('Votre bibliothèque personnelle a été vidée.');
    } catch (err) {
      console.error('Erreur vidage bibliothèque:', err);
    } finally {
      setLoading(false);
    }
  };

  // Importer un nouveau livre depuis "Découvrir" dans "Mes Livres"
  const handleImportBook = async (
    item: CatalogBookItem,
    openReader = false,
    targetChapter = 1
  ) => {
    try {
      setImportingId(item.id);
      const response = await apiFetch<{ success: boolean; message: string; book: BookSummary }>(
        '/books/import',
        {
          method: 'POST',
          body: JSON.stringify({
            id: item.id,
            title: item.title,
            author: item.author,
            language: item.language,
            source: item.source,
            genre: item.genre,
            year: item.year,
            downloadUrl: item.downloadUrl,
            coverUrl: item.coverUrl,
          }),
        }
      );

      const importedSlug = response.book?.slug || item.slug || item.id;

      setDiscoverBooks((prev) =>
        prev.map((b) =>
          b.id === item.id || b.title.toLowerCase().trim() === item.title.toLowerCase().trim()
            ? {
                ...b,
                isImported: true,
                slug: importedSlug,
                totalChapters: response.book?.totalChapters || b.totalChapters,
                totalWords: response.book?.totalWords || b.totalWords,
                chapters: response.book?.chapters || b.chapters,
              }
            : b
        )
      );

      const updatedMyBooks = await fetchMyBooks();
      if (onBookImported) {
        onBookImported(importedSlug, updatedMyBooks.length);
      }
      onStatsChange?.();

      if (openReader && response.book && onSelectBook) {
        onSelectBook(importedSlug, targetChapter);
        onNavigate('reader');
      } else {
        showToast(`« ${item.title} » ajouté à Mes Livres !`);
      }
    } catch (err) {
      console.error("Erreur lors de l'importation de l'ouvrage:", err);
      showToast('Impossible de télécharger cet ouvrage pour le moment.');
    } finally {
      setImportingId(null);
    }
  };

  const handleStartReading = (book: BookSummary, chapterNumber = 1) => {
    if (onSelectBook) {
      onSelectBook(book.slug || book.id, chapterNumber);
    } else {
      onNavigate('reader');
    }
  };

  const getColorClasses = (color: string) => {
    switch (color) {
      // Encre foncée fixe sur les couvertures claires : lisible dans les 3 thèmes (Papier, Sépia, Nuit)
      case 'soleil':
        return { bg: 'bg-soleil', ink: 'text-[#3a2c03]', badgeBg: 'bg-black/10 text-[#3a2c03]' };
      case 'prune':
        return { bg: 'bg-prune', ink: 'text-white', badgeBg: 'bg-black/25 text-white' };
      case 'sauge':
        return { bg: 'bg-sauge', ink: 'text-white', badgeBg: 'bg-black/25 text-white' };
      case 'terre':
        return { bg: 'bg-terre', ink: 'text-white', badgeBg: 'bg-black/25 text-white' };
      case 'bleuet':
        return { bg: 'bg-bleuet', ink: 'text-[#14223f]', badgeBg: 'bg-white/40 text-[#14223f]' };
      default:
        return { bg: 'bg-paper-2', ink: 'text-ink', badgeBg: 'bg-black/10 text-ink' };
    }
  };

  const compactDiscoverCount =
    discoverTotalAvailable >= 1000
      ? `${Math.floor(discoverTotalAvailable / 1000)}k+`
      : discoverTotalAvailable > 0
      ? String(discoverTotalAvailable)
      : '';

  return (
    <div className="max-w-[1240px] mx-auto w-full px-4 sm:px-8 md:px-12 py-6 sm:py-10 md:py-12 space-y-6 sm:space-y-9 relative">
      {/* Notification Toast */}
      {toast && (
        <div className="fixed top-16 sm:top-20 right-4 sm:right-8 left-4 sm:left-auto z-50 bg-rail text-rail-ink px-4 py-2.5 rounded-full shadow-lg border border-white/10 flex items-center justify-center sm:justify-start gap-2 text-xs font-semibold animate-in fade-in">
          <Check size={14} className="text-soleil flex-shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}

      {/* ======================================================================
          1. EN-TÊTE & RECHERCHE EN DIRECT (RESPONSIVE IPHONE SE -> DESKTOP)
         ====================================================================== */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 pb-5 sm:pb-6 border-b border-rule">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-sauge bg-sauge-wash px-3 py-1 rounded-full">
              Français &amp; Deutsch · Domaine Public
            </span>
          </div>
          <h1 className="font-serif text-[30px] sm:text-[42px] md:text-[48px] font-normal leading-[1.08] text-ink m-0">
            Bibliothèque Littéraire
          </h1>
          <p className="text-xs sm:text-sm text-ink-2 mt-2 max-w-xl m-0">
            Explorez des classiques en français et en allemand prêts à lire, écouter et annoter à
            votre rythme.
          </p>
        </div>

        {/* Barre de recherche avec filtrage instantané */}
        <form onSubmit={handleSearchSubmit} className="relative w-full md:w-80 flex-shrink-0">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none"
          />
          <input
            type="text"
            placeholder={
              activeTab === 'my_books'
                ? 'Filtrer mes livres…'
                : 'Auteur ou titre (ex. Zola, Kafka)…'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-paper border border-rule rounded-full py-2.5 pl-10 pr-9 text-xs text-ink outline-none focus:border-prune shadow-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink transition-colors cursor-pointer"
              title="Effacer la recherche"
            >
              <X size={14} />
            </button>
          )}
        </form>
      </div>

      {/* ======================================================================
          2. ONGLETS (SANS DÉBORDEMENT SUR IPHONE SE) & FILTRES LANGUE / NIVEAU
         ====================================================================== */}
      <div className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Commutateur Mes Livres / Découvrir : grille 2 colonnes sur mobile, pilule auto dès sm */}
          <div className="grid grid-cols-2 sm:inline-flex p-1 bg-paper border border-rule rounded-full shadow-sm w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('my_books')}
              className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-6 py-2.5 sm:py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'my_books'
                  ? 'bg-prune text-white shadow-sm'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <BookMarked size={14} className="flex-shrink-0" />
              <span className="truncate">Mes Livres ({myBooksTotal ?? books.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('discover')}
              className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-6 py-2.5 sm:py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'discover'
                  ? 'bg-sauge text-white shadow-sm'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Globe size={14} className="flex-shrink-0" />
              <span className="sm:hidden truncate">
                Découvrir{compactDiscoverCount ? ` (${compactDiscoverCount})` : ''}
              </span>
              <span className="hidden sm:inline">
                {discoverTotalAvailable > 0
                  ? `Découvrir (${discoverTotalAvailable.toLocaleString('fr-FR')} livres)`
                  : 'Découvrir (Catalogue gratuit)'}
              </span>
            </button>
          </div>

          {/* Filtres par langue */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap sm:flex-wrap overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none]">
            <span className="text-[11px] text-ink-3 font-bold mr-0.5 flex-shrink-0">Langue :</span>
            {(
              [
                { label: 'Toutes', value: 'ALL' },
                { label: '🇫🇷 Français', value: 'fr' },
                { label: '🇩🇪 Deutsch', value: 'de' },
              ] as const
            ).map((langItem) => (
              <button
                key={langItem.value}
                type="button"
                onClick={() => setSelectedLanguage(langItem.value)}
                aria-pressed={selectedLanguage === langItem.value}
                className={`px-3.5 py-2 sm:px-3 sm:py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex-shrink-0 ${
                  selectedLanguage === langItem.value
                    ? 'bg-ink text-paper shadow-sm'
                    : 'bg-paper border border-rule hover:bg-paper-warm text-ink-2'
                }`}
              >
                {langItem.label}
              </button>
            ))}
          </div>
        </div>

        {/* Barre secondaire : Filtres de niveau actifs (B1, B2, C1) + Tri / Actions */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 flex-nowrap sm:flex-wrap overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 w-[calc(100%+2rem)] sm:w-auto [scrollbar-width:none]">
            <span className="text-[11px] text-ink-3 font-bold mr-0.5 inline-flex items-center gap-1 flex-shrink-0">
              <Filter size={12} />
              <span>Niveau :</span>
            </span>
            {(
              [
                { id: 'ALL', label: 'Tous' },
                { id: 'B1', label: 'B1 · Abordable' },
                { id: 'B2', label: 'B2 · Avancé' },
                { id: 'C1', label: 'C1 · Littéraire' },
              ] as const
            ).map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setSelectedLevel(lvl.id)}
                aria-pressed={selectedLevel === lvl.id}
                className={`px-3.5 py-2 sm:px-3 sm:py-1 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap flex-shrink-0 ${
                  selectedLevel === lvl.id
                    ? 'bg-prune text-white shadow-sm'
                    : 'bg-paper border border-rule text-ink-2 hover:bg-paper-warm hover:text-ink'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          {/* Contrôles contextuels à droite (Tri & Vidage sécurisé dans Mes Livres, ou Import fichier) */}
          <div className="flex items-center gap-2 flex-wrap">
            {activeTab === 'my_books' && books.length > 1 && (
              <div className="inline-flex items-center gap-1.5 bg-paper border border-rule rounded-full px-3 py-2 sm:py-1 text-[11.5px]">
                <ArrowUpDown size={12} className="text-ink-3" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortMyBooks)}
                  aria-label="Trier mes livres"
                  className="bg-transparent font-semibold text-ink outline-none cursor-pointer"
                >
                  <option value="recent">Récents</option>
                  <option value="progress">Progression</option>
                  <option value="title">Titre (A–Z)</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('reader')}
              className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-full bg-paper-warm hover:bg-paper-2 border border-rule text-[11.5px] font-semibold text-ink-2 hover:text-ink transition-colors cursor-pointer"
              title="Coller un texte ou importer un fichier EPUB / TXT dans le Studio"
            >
              <Plus size={13} className="text-sauge" />
              <span className="sm:hidden">Mon texte</span>
              <span className="hidden sm:inline">Mon propre texte / EPUB</span>
            </button>

            {activeTab === 'my_books' && books.length > 0 && (
              <>
                {confirmClearAll ? (
                  <div className="inline-flex items-center gap-1.5 bg-terre-wash border border-terre rounded-full px-2.5 py-1">
                    <span className="text-[11px] font-bold text-terre-ink pl-1">
                      Tout retirer ?
                    </span>
                    <button
                      type="button"
                      onClick={handleClearMyLibrary}
                      className="px-2.5 py-0.5 rounded-full bg-terre text-white text-[11px] font-bold cursor-pointer"
                    >
                      Oui
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-ink-2 hover:text-ink cursor-pointer"
                    >
                      Non
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="px-3 py-2 sm:py-1.5 rounded-full border border-terre bg-terre-wash hover:bg-terre text-terre-ink hover:text-white text-[11.5px] font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    title="Retirer tous les livres de Mes Livres"
                  >
                    <Trash2 size={12} />
                    <span>Vider</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ======================================================================
          3. CONTENU ONGLET 1 : MES LIVRES
         ====================================================================== */}
      {activeTab === 'my_books' && (
        <div>
          {loading ? (
            <div className="py-20 text-center space-y-3">
              <div className="w-9 h-9 border-2 border-prune border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-ink-2 font-medium">Chargement de vos livres…</p>
            </div>
          ) : sortedMyBooks.length === 0 ? (
            <div className="py-14 sm:py-20 text-center space-y-4 bg-paper border border-rule rounded-2xl p-6 sm:p-8">
              <BookOpen size={36} className="text-sauge mx-auto" />
              {searchQuery || selectedLanguage !== 'ALL' || selectedLevel !== 'ALL' ? (
                <>
                  <h3 className="font-serif text-xl text-ink m-0">
                    Aucun livre de votre bibliothèque ne correspond à ces filtres
                  </h3>
                  <p className="text-xs text-ink-2 max-w-md mx-auto">
                    Réinitialisez la recherche ou les filtres de langue et de niveau, ou cherchez
                    dans le catalogue gratuit « Découvrir ».
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setDebouncedQuery('');
                        setSelectedLanguage('ALL');
                        setSelectedLevel('ALL');
                      }}
                      className="bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full cursor-pointer"
                    >
                      Réinitialiser les filtres
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('discover')}
                      className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full cursor-pointer"
                    >
                      Chercher dans Découvrir
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h3 className="font-serif text-xl sm:text-2xl text-ink m-0">
                    Votre bibliothèque personnelle est encore vide
                  </h3>
                  <p className="text-xs text-ink-2 max-w-md mx-auto leading-relaxed">
                    Vous n’avez pas encore ajouté de livre. Ouvrez l’onglet{' '}
                    <strong>Découvrir</strong> pour importer gratuitement vos premiers classiques en
                    français ou en allemand, ou importez votre propre document dans l’Atelier.
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('discover')}
                      className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-6 py-2.5 rounded-full shadow-sm cursor-pointer"
                    >
                      Découvrir des livres gratuits
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('reader')}
                      className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-6 py-2.5 rounded-full cursor-pointer"
                    >
                      Ouvrir le Studio &amp; Atelier
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7">
              {sortedMyBooks.map((book) => {
                const colors = getColorClasses(book.coverColor);
                const pct = Math.max(0, Math.min(100, Math.round(book.progressPercent || 0)));
                const curChap = book.currentChapter || 1;
                const totChap = Math.max(1, book.totalChapters || 1);

                const statusLabel =
                  pct >= 100
                    ? `Terminé ✓ (${totChap} chap.)`
                    : pct > 0
                    ? `En lecture · Chap. ${curChap}/${totChap}`
                    : `À commencer · ${totChap} chap.`;

                const ctaLabel =
                  pct >= 100
                    ? 'Relire'
                    : pct > 0
                    ? `Continuer (Chap. ${curChap})`
                    : 'Commencer';

                return (
                  <div
                    key={book.id}
                    onClick={() => setSelectedBackCoverBook(book)}
                    className="bg-paper border border-rule hover:border-prune rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col group cursor-pointer"
                  >
                    {/* Haut de la carte : Couverture */}
                    <div
                      className={`p-4 sm:p-5 ${colors.bg} relative flex gap-3.5 sm:gap-4 min-h-[155px] sm:min-h-[172px] border-b border-black/10`}
                    >
                      <BookCoverMini
                        title={book.title}
                        author={book.author}
                        coverUrl={book.coverImage || book.coverUrl}
                      />

                      <div className="flex-1 flex flex-col justify-between min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${colors.badgeBg} truncate`}
                          >
                            {book.language === 'de' ? '🇩🇪 DE' : '🇫🇷 FR'} ·{' '}
                            {book.cefrLevel}
                          </span>
                          {book.year ? (
                            <span
                              className={`text-[10.5px] font-mono opacity-80 ${colors.ink} flex-shrink-0`}
                            >
                              {book.year}
                            </span>
                          ) : null}
                        </div>

                        <div className="my-auto py-1">
                          <h2
                            className={`font-serif text-lg sm:text-xl font-normal leading-tight ${colors.ink} line-clamp-2 group-hover:underline m-0`}
                          >
                            {book.title}
                          </h2>
                          <p
                            className={`text-xs font-sans ${colors.ink} opacity-90 font-medium truncate mt-1 m-0`}
                          >
                            {book.author}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Corps de la carte */}
                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                      <p className="hidden sm:line-clamp-3 text-xs text-ink-2 leading-relaxed m-0">
                        {book.description || 'Ouvrage classique annoté pour la lecture immersive.'}
                      </p>

                      <div className="space-y-3 sm:pt-2 sm:border-t border-rule-soft">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
                          <span className="truncate">{book.genre}</span>
                          <span className="text-prune font-semibold flex items-center gap-1 group-hover:underline flex-shrink-0">
                            <Eye size={12} /> Fiche
                          </span>
                        </div>

                        {/* Barre de progression réelle */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold text-sauge">
                            <span className="flex items-center gap-1 truncate">
                              <BookMarked size={12} className="flex-shrink-0" />
                              <span className="truncate">{statusLabel}</span>
                            </span>
                            <span className="tabular-nums flex-shrink-0">{pct}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-sauge rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {/* Boutons d'action */}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartReading(book, curChap);
                            }}
                            className="flex-1 bg-prune hover:bg-prune-2 text-white text-[11.5px] font-bold uppercase tracking-wider py-3 sm:py-2.5 px-3 rounded-full shadow-sm transition-colors text-center flex items-center justify-center gap-1.5 cursor-pointer min-w-0"
                          >
                            <BookOpen size={13} className="flex-shrink-0" />
                            <span className="truncate">{ctaLabel}</span>
                          </button>

                          <button
                            type="button"
                            disabled={actionLoading === book.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveBook(book.id);
                            }}
                            className="w-11 h-11 sm:w-9 sm:h-9 rounded-full border border-terre bg-terre-wash text-terre-ink hover:bg-terre hover:text-white transition-colors flex items-center justify-center flex-shrink-0 cursor-pointer disabled:opacity-50"
                            title="Retirer de Mes Livres"
                          >
                            {actionLoading === book.id ? (
                              <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <Trash2 size={14} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================================================================
          4. CONTENU ONGLET 2 : DÉCOUVRIR (GUTENBERG & DRACOR)
         ====================================================================== */}
      {activeTab === 'discover' && (
        <div className="space-y-5 sm:space-y-6">
          {/* Suggestions rapides d'auteurs classiques FR / DE en 1 clic */}
          <div className="bg-paper-warm border border-rule rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-sauge">
                <Sparkles size={14} className="flex-shrink-0" />
                <span>Catalogue gratuit en français &amp; en allemand (Gutenberg &amp; DraCor)</span>
              </div>
              {discoverTotalAvailable > 0 && (
                <span className="text-[11px] font-mono text-ink-3">
                  {discoverBooks.length} affichés sur{' '}
                  {discoverTotalAvailable.toLocaleString('fr-FR')}
                </span>
              )}
            </div>

            {/* Pastilles de recherche rapide par grand auteur */}
            <div className="flex items-center gap-1.5 flex-nowrap sm:flex-wrap overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none]">
              <span className="text-[10.5px] font-bold text-ink-3 mr-1 flex-shrink-0">Accès rapide :</span>
              {QUICK_AUTHOR_SUGGESTIONS.filter(
                (s) => selectedLanguage === 'ALL' || s.lang === selectedLanguage
              ).map((sug) => {
                const isActive = searchQuery.toLowerCase() === sug.query.toLowerCase();
                return (
                  <button
                    key={sug.query}
                    type="button"
                    onClick={() => {
                      if (isActive) {
                        handleClearSearch();
                      } else {
                        setSearchQuery(sug.query);
                        setDebouncedQuery(sug.query);
                      }
                    }}
                    className={`text-[11px] font-semibold px-3 py-2 sm:px-2.5 sm:py-1 rounded-full border transition-colors cursor-pointer whitespace-nowrap flex-shrink-0 ${
                      isActive
                        ? 'bg-sauge text-white border-sauge'
                        : 'bg-paper text-ink-2 border-rule hover:border-sauge hover:text-sauge'
                    }`}
                  >
                    {sug.label}
                  </button>
                );
              })}
            </div>
          </div>

          {discoverLoading ? (
            <div className="py-20 text-center space-y-3">
              <div className="w-9 h-9 border-2 border-sauge border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-ink-2 font-medium">
                Recherche dans Project Gutenberg et DraCor…
              </p>
            </div>
          ) : discoverBooks.length === 0 ? (
            <div className="py-16 text-center space-y-3 bg-paper border border-rule rounded-2xl p-6 sm:p-8">
              <Globe size={36} className="text-sauge mx-auto" />
              <h3 className="font-serif text-lg sm:text-xl text-ink m-0">
                Aucun livre trouvé pour cette recherche
              </h3>
              <p className="text-xs text-ink-2 max-w-md mx-auto">
                Essayez un autre auteur ou titre (ex. « Molière », « Voltaire », « Kafka »,
                « Goethe ») ou réinitialisez les filtres.
              </p>
              <button
                type="button"
                onClick={() => {
                  handleClearSearch();
                  setSelectedLanguage('ALL');
                  setSelectedLevel('ALL');
                }}
                className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full cursor-pointer"
              >
                Afficher tout le catalogue
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7">
              {discoverBooks.map((item) => {
                const colors = getColorClasses(item.coverColor || 'soleil');
                const isImporting = importingId === item.id;

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedBackCoverBook(item)}
                    className="bg-paper border border-rule hover:border-sauge rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col justify-between group cursor-pointer"
                  >
                    <div>
                      {/* En-tête de carte */}
                      <div
                        className={`p-4 sm:p-5 ${colors.bg} relative flex gap-3.5 sm:gap-4 min-h-[152px] sm:min-h-[166px] border-b border-black/10`}
                      >
                        <BookCoverMini
                          title={item.title}
                          author={item.author}
                          coverUrl={item.coverUrl}
                        />

                        <div className="flex-1 flex flex-col justify-between min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${colors.badgeBg} truncate`}
                            >
                              {item.language === 'de' ? '🇩🇪 DE' : '🇫🇷 FR'} ·{' '}
                              {item.cefrLevel}
                            </span>
                            <span
                              className={`text-[9.5px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${colors.badgeBg} flex-shrink-0`}
                            >
                              {item.source}
                            </span>
                          </div>

                          <div className="my-auto py-1">
                            <h3
                              className={`font-serif text-lg font-normal leading-tight ${colors.ink} line-clamp-2 group-hover:underline m-0`}
                            >
                              {item.title}
                            </h3>
                            <p
                              className={`text-xs font-sans ${colors.ink} opacity-90 truncate mt-1 m-0`}
                            >
                              {item.author}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Description */}
                      <div className="p-4 sm:p-5 flex flex-col gap-3">
                        <p className="hidden sm:line-clamp-3 text-xs text-ink-2 leading-relaxed m-0">
                          {item.description}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3 sm:pt-2 sm:border-t border-rule-soft">
                          <span className="truncate">
                            {item.totalChapters && item.totalChapters > 0
                              ? `${item.totalChapters} chapitres`
                              : item.genre || 'Classique'}
                          </span>
                          <span className="text-sauge font-semibold flex items-center gap-1 group-hover:underline flex-shrink-0">
                            <Eye size={12} /> Extrait &amp; Fiche
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions d'importation / lecture en 1 clic */}
                    <div className="p-4 sm:p-5 pt-0">
                      {item.isImported ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onSelectBook) {
                                onSelectBook(item.slug || item.id, item.currentChapter || 1);
                              } else {
                                onNavigate('reader');
                              }
                            }}
                            className="flex-1 py-3 sm:py-2.5 px-3 rounded-full bg-sauge-wash border border-sauge text-sauge hover:bg-sauge hover:text-white text-[11.5px] font-bold text-center flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-w-0"
                          >
                            <Check size={14} className="flex-shrink-0" />
                            <span className="truncate">Dans Mes Livres · Lire</span>
                          </button>

                          <button
                            type="button"
                            disabled={actionLoading === (item.slug || item.id)}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveBook(item.slug || item.id);
                            }}
                            className="w-11 h-11 sm:w-9 sm:h-9 rounded-full border border-terre bg-terre-wash text-terre-ink hover:bg-terre hover:text-white transition-colors flex items-center justify-center flex-shrink-0 cursor-pointer disabled:opacity-50"
                            title="Retirer de Mes Livres"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={Boolean(importingId)}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleImportBook(item, true, 1);
                            }}
                            className="flex-1 bg-sauge hover:bg-sauge-2 text-white text-[11.5px] font-bold uppercase tracking-wider py-3 sm:py-2.5 px-3.5 rounded-full shadow-sm transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer min-w-0"
                          >
                            {isImporting ? (
                              <>
                                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin flex-shrink-0" />
                                <span className="truncate">Téléchargement…</span>
                              </>
                            ) : (
                              <>
                                <BookOpen size={13} className="flex-shrink-0" />
                                <span className="truncate">Importer &amp; Lire</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(importingId)}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleImportBook(item, false, 1);
                            }}
                            title="Ajouter à Mes Livres pour plus tard"
                            className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-paper-warm hover:bg-sauge-wash border border-rule hover:border-sauge text-ink-2 hover:text-sauge flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Download size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bouton Charger plus (100 % lisible et adapté mobile) */}
          {!discoverLoading && discoverHasMore && (
            <div className="pt-3 flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={discoverLoadingMore}
                onClick={() => fetchDiscoverCatalog(undefined, discoverPage + 1, true)}
                className="w-full sm:w-auto justify-center inline-flex items-center gap-2 px-6 sm:px-7 py-3 rounded-full bg-paper border border-rule hover:border-sauge hover:bg-sauge hover:text-white text-xs font-bold uppercase tracking-wider text-ink shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {discoverLoadingMore ? (
                  <>
                    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    <span>Chargement de la page {discoverPage + 1}…</span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={16} />
                    <span>Afficher plus de livres (Page {discoverPage + 1})</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* 5. MODALE FICHE OUVRAGE RESPONSIVE */}
      <BookBackCoverModal
        book={selectedBackCoverBook}
        isOpen={Boolean(selectedBackCoverBook)}
        onClose={() => setSelectedBackCoverBook(null)}
        onStartReading={(bookId, ch) => {
          if (onSelectBook) {
            onSelectBook(bookId, ch);
          } else {
            onNavigate('reader');
          }
        }}
        onImportBook={handleImportBook}
        onRemoveBook={handleRemoveBook}
        isImporting={Boolean(importingId)}
      />
    </div>
  );
};
