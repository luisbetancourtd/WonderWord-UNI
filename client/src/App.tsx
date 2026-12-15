import { useState, useEffect, useCallback, useRef } from 'react';
import type { ViewType, UiThemeType, ReadingFilterType, User, AuthResponse, BookSummary } from './types';
import { apiFetch, SESSION_EXPIRED_EVENT } from './lib/api';
import { PaperBackground } from './components/common/PaperBackground';
import { RailSidebar } from './components/layout/RailSidebar';
import { TopBar } from './components/layout/TopBar';
import { DashboardView } from './components/dashboard/DashboardView';
import { ReaderView } from './components/reader/ReaderView';
import { ShadowingView } from './components/shadowing/ShadowingView';
import { LibraryView } from './components/library/LibraryView';
import { VocabularyView } from './components/vocabulary/VocabularyView';
import { AuthView } from './components/auth/AuthView';
import { SettingsView } from './components/settings/SettingsView';
import { BookOpenTextIcon } from './components/common/BrandLogo';
import {
  getSavedUiTheme,
  saveUiTheme,
  getSavedReadingFilter,
  saveReadingFilter,
} from './lib/preferences';

interface VocabCardItem {
  id: string;
  word: string;
  ipa: string;
  translation: string;
  definition: string;
  grammatical: string;
  contextSentence?: string;
  language: string;
  status: string;
  createdAt: string;
}

export function App() {
  const [currentView, setCurrentView] = useState<ViewType>('dashboard');
  const [uiTheme, setUiTheme] = useState<UiThemeType>(() => getSavedUiTheme());
  const [readingFilter, setReadingFilter] = useState<ReadingFilterType>(() =>
    getSavedReadingFilter()
  );
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Livre et chapitre actuellement en lecture (vide par défaut pour un nouvel utilisateur)
  const [activeBookId, setActiveBookId] = useState<string>('');
  const [activeChapterNumber, setActiveChapterNumber] = useState<number>(1);
  const [readerInitialMode, setReaderInitialMode] = useState<'study' | 'book'>('study');
  const activeBookIdRef = useRef(activeBookId);
  activeBookIdRef.current = activeBookId;

  // Statistiques globales synchronisées pour la barre latérale
  const [sidebarStats, setSidebarStats] = useState<{
    booksCount: number;
    vocabCount: number;
    activityPercent?: number;
  }>({
    booksCount: 0,
    vocabCount: 0,
    activityPercent: 0,
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // Vérifier le token JWT ou le token de validation d'email dans l'URL
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const verifyToken = urlParams.get('verify_token');
    const resetToken = urlParams.get('reset_token');

    if (resetToken) {
      setAuthLoading(false);
      return;
    }

    if (verifyToken) {
      apiFetch<AuthResponse>(`/auth/verify-email?token=${verifyToken}`)
        .then((res) => {
          localStorage.setItem('wonderword_token', res.token);
          setUser(res.user);
          window.history.replaceState({}, document.title, window.location.pathname);
        })
        .catch((err) => {
          console.error('Erreur validation token email:', err);
        })
        .finally(() => {
          setAuthLoading(false);
        });
      return;
    }

    const token = localStorage.getItem('wonderword_token');
    if (!token) {
      setAuthLoading(false);
      return;
    }

    apiFetch<User>('/auth/me')
      .then((userData) => {
        setUser(userData);
      })
      .catch(() => {
        localStorage.removeItem('wonderword_token');
      })
      .finally(() => {
        setAuthLoading(false);
      });
  }, []);

  // Synchroniser les compteurs et le dernier livre lorsque l'utilisateur change
  useEffect(() => {
    if (user) {
      // Charger les compteurs initiaux et synchroniser le dernier livre lu / importé
      Promise.all([
        apiFetch<BookSummary[]>('/books/my-library').catch(() => [] as BookSummary[]),
        apiFetch<VocabCardItem[]>('/books/vocabulary').catch(() => [] as VocabCardItem[]),
      ]).then(([books, cards]) => {
        const safeBooks = books || [];
        const safeCards = cards || [];
        const avgBookProgress =
          safeBooks.length > 0
            ? Math.round(
                safeBooks.reduce((s, b) => s + (b.progressPercent || 0), 0) / safeBooks.length
              )
            : 0;
        const masteredPct =
          safeCards.length > 0
            ? Math.round(
                (safeCards.filter((c) => c.status === 'mastered').length / safeCards.length) * 100
              )
            : 0;
        const computedActivity =
          safeBooks.length > 0 && safeCards.length > 0
            ? Math.round((avgBookProgress + masteredPct) / 2)
            : Math.max(avgBookProgress, masteredPct);

        setSidebarStats({
          booksCount: safeBooks.length,
          vocabCount: safeCards.length,
          activityPercent: computedActivity,
        });
        if (safeBooks.length > 0) {
          const latest = safeBooks[0];
          setActiveBookId(latest.slug || latest.id);
          setActiveChapterNumber(latest.currentChapter || 1);
          setReaderInitialMode('book');
        } else {
          setActiveBookId('');
          setActiveChapterNumber(1);
          setReaderInitialMode('study');
        }
      });
    }
  }, [user]);

  // Appliquer et persister le thème d'interface au document racine
  useEffect(() => {
    saveUiTheme(uiTheme);
    if (uiTheme === 'editorial') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', uiTheme);
    }
  }, [uiTheme]);

  // Appliquer et persister le filtre de lecture (Jour / Sépia doux / Mode Nuit) par-dessus le thème
  useEffect(() => {
    saveReadingFilter(readingFilter);
    if (readingFilter === 'day') {
      document.documentElement.removeAttribute('data-filter');
    } else {
      document.documentElement.setAttribute('data-filter', readingFilter);
    }
  }, [readingFilter]);

  // Fermer le menu mobile avec la touche Échap
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleAuthSuccess = (token: string, userData: User) => {
    setSessionNotice(null);
    localStorage.setItem('wonderword_token', token);
    setUser(userData);
    setMobileMenuOpen(false);
    setCurrentView('dashboard');
  };

  const handleLogout = useCallback(() => {
    localStorage.removeItem('wonderword_token');
    localStorage.removeItem('wonderword_shadowing_target');
    localStorage.removeItem('wonderword_shadowing_history');
    sessionStorage.removeItem('wonderword_studio_draft');
    setUser(null);
    setActiveBookId('');
    setActiveChapterNumber(1);
    setReaderInitialMode('study');
    setSidebarStats({ booksCount: 0, vocabCount: 0, activityPercent: 0 });
    setMobileMenuOpen(false);
    setCurrentView('dashboard');
  }, []);

  // Jeton expiré ou révoqué pendant la session : sans cela, chaque module échouait
  // en silence (listes vides, boutons inertes) alors que l'interface restait affichée.
  useEffect(() => {
    const onExpired = () => {
      if (!localStorage.getItem('wonderword_token')) return;
      handleLogout();
      setSessionNotice('Votre session a expiré. Reconnectez-vous pour reprendre là où vous en étiez.');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [handleLogout]);

  const handleNavigate = (view: ViewType) => {
    setMobileMenuOpen(false);
    setCurrentView(view);
  };

  const handleSelectBook = (bookId: string, chapterNumber = 1) => {
    setMobileMenuOpen(false);
    setActiveBookId(bookId);
    setActiveChapterNumber(chapterNumber);
    setReaderInitialMode(bookId ? 'book' : 'study');
    setCurrentView('reader');
  };

  const refreshSidebarStats = useCallback(() => {
    Promise.all([
      apiFetch<BookSummary[]>('/books/my-library').catch(() => [] as BookSummary[]),
      apiFetch<VocabCardItem[]>('/books/vocabulary').catch(() => [] as VocabCardItem[]),
    ]).then(([books, cards]) => {
      const safeBooks = books || [];
      const safeCards = cards || [];
      const nextBooks = safeBooks.length;
      const nextVocab = safeCards.length;
      const avgBookProgress =
        safeBooks.length > 0
          ? Math.round(
              safeBooks.reduce((s, b) => s + (b.progressPercent || 0), 0) / safeBooks.length
            )
          : 0;
      const masteredPct =
        safeCards.length > 0
          ? Math.round(
              (safeCards.filter((c) => c.status === 'mastered').length / safeCards.length) * 100
            )
          : 0;
      const nextActivity =
        safeBooks.length > 0 && safeCards.length > 0
          ? Math.round((avgBookProgress + masteredPct) / 2)
          : Math.max(avgBookProgress, masteredPct);

      // Le livre actif a pu être retiré depuis la Bibliothèque : basculer sur le
      // dernier livre restant plutôt que de rouvrir un ouvrage absent de « Mes livres ».
      const current = activeBookIdRef.current;
      if (nextBooks === 0) {
        setActiveBookId('');
        setActiveChapterNumber(1);
        setReaderInitialMode('study');
      } else if (current && !safeBooks.some((b) => b.id === current || b.slug === current)) {
        const latest = safeBooks[0];
        setActiveBookId(latest.slug || latest.id);
        setActiveChapterNumber(latest.currentChapter || 1);
      }
      setSidebarStats((prev) =>
        prev.booksCount === nextBooks &&
        prev.vocabCount === nextVocab &&
        prev.activityPercent === nextActivity
          ? prev
          : { booksCount: nextBooks, vocabCount: nextVocab, activityPercent: nextActivity }
      );
    });
  }, []);

  const handleBookImported = (bookId: string, totalMyBooks?: number) => {
    setActiveBookId(bookId);
    setActiveChapterNumber(1);
    setReaderInitialMode('book');
    if (typeof totalMyBooks === 'number') {
      setSidebarStats((prev) => ({ ...prev, booksCount: totalMyBooks }));
    }
  };

  const handleResetProgress = async () => {
    await apiFetch('/auth/me/data', { method: 'DELETE' });
    sessionStorage.removeItem('wonderword_studio_draft');
    localStorage.removeItem('wonderword_shadowing_target');
    localStorage.removeItem('wonderword_shadowing_history');
    setActiveBookId('');
    setActiveChapterNumber(1);
    setReaderInitialMode('study');
    setSidebarStats({ booksCount: 0, vocabCount: 0, activityPercent: 0 });
  };

  const getBreadcrumb = () => {
    const uName = user?.displayName?.trim() || user?.email?.split('@')[0] || 'Session';
    switch (currentView) {
      case 'dashboard':
        return `Tableau de bord / ${uName}`;
      case 'reader':
        return activeBookId
          ? `Atelier de Lecture / Chapitre ${activeChapterNumber}`
          : 'Atelier de Lecture / Studio Critique';
      case 'shadowing':
        return 'Laboratoire Phonétique / Studio de Shadowing & Formants';
      case 'library':
        return 'Bibliothèque Littéraire / Catalogue Critique Paris 8';
      case 'vocabulary':
        return `Vocabulaire & Mémorisation FSRS / ${sidebarStats.vocabCount} cartes`;
      case 'settings':
        return `Profil & Paramètres / ${uName}`;
      default:
        return 'WonderWord-UNI';
    }
  };

  // Écran de chargement initial
  if (authLoading) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center bg-canvas">
        <div className="text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-prune-wash border border-rule text-prune flex items-center justify-center mx-auto shadow-sm">
            <BookOpenTextIcon size={28} strokeWidth={1.8} />
          </div>
          <h1 className="font-serif text-3xl text-ink m-0">WonderWord</h1>
          <p className="text-xs text-ink-2 animate-pulse m-0">Chargement…</p>
        </div>
      </div>
    );
  }

  // Écran d'authentification
  if (!user) {
    return (
      <>
        {sessionNotice && (
          <div
            role="alert"
            className="fixed top-3 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-50 bg-rail text-rail-ink text-xs font-semibold px-4 py-3 rounded-2xl shadow-lg border border-white/10 text-center"
          >
            {sessionNotice}
          </div>
        )}
        <AuthView onAuthSuccess={handleAuthSuccess} />
      </>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] w-full max-w-[100vw] overflow-x-clip flex text-ink bg-canvas transition-colors duration-300 relative">
      {/* Texture de papier pressé et cadre d'aquarelle */}
      <PaperBackground />

      {/* Barre latérale permanente sur desktop, tiroir coulissant sur mobile/tablette */}
      <RailSidebar
        currentView={currentView}
        onNavigate={handleNavigate}
        user={user}
        vocabCount={sidebarStats.vocabCount}
        booksCount={sidebarStats.booksCount}
        activityPercent={sidebarStats.activityPercent}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {/* Contenu principal */}
      <div className="flex-1 flex flex-col ml-0 lg:ml-[252px] w-full min-w-0 relative z-10">
        <TopBar
          uiTheme={uiTheme}
          readingFilter={readingFilter}
          onReadingFilterChange={setReadingFilter}
          breadcrumb={getBreadcrumb()}
          user={user}
          onLogout={handleLogout}
          onNavigate={handleNavigate}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
        />

        <main className="flex-1 min-w-0 max-w-full overflow-x-clip">
          {currentView === 'dashboard' && (
            <DashboardView
              user={user}
              onNavigate={handleNavigate}
              onSelectBook={handleSelectBook}
              onStatsLoaded={setSidebarStats}
            />
          )}
          {currentView === 'library' && (
            <LibraryView
              onNavigate={handleNavigate}
              onSelectBook={handleSelectBook}
              onBookImported={handleBookImported}
              onStatsChange={refreshSidebarStats}
            />
          )}
          {currentView === 'reader' && (
            <ReaderView
              bookId={activeBookId}
              chapterNumber={activeChapterNumber}
              initialMode={readerInitialMode}
              onNavigate={handleNavigate}
              onSelectBook={handleSelectBook}
              onPracticeShadowing={() => setCurrentView('shadowing')}
              onStatsChange={refreshSidebarStats}
            />
          )}
          {currentView === 'shadowing' && <ShadowingView />}

          {/* VUE VOCABULAIRE & FSRS-4.5 COMPLÈTE */}
          {currentView === 'vocabulary' && (
            <VocabularyView
              user={user}
              onNavigate={handleNavigate}
              onStatsChange={refreshSidebarStats}
            />
          )}

          {/* VUE PROFIL & PARAMÈTRES UTILISATEUR */}
          {currentView === 'settings' && (
            <SettingsView
              user={user}
              uiTheme={uiTheme}
              onUiThemeChange={setUiTheme}
              readingFilter={readingFilter}
              onReadingFilterChange={setReadingFilter}
              onUserUpdated={setUser}
              onResetProgress={handleResetProgress}
              onLogout={handleLogout}
              booksCount={sidebarStats.booksCount}
              vocabCount={sidebarStats.vocabCount}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
