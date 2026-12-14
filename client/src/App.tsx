import { useState, useEffect, useCallback } from 'react';
import type { ViewType, ThemeType, User, AuthResponse, BookSummary } from './types';
import { apiFetch } from './lib/api';
import { PaperBackground } from './components/common/PaperBackground';
import { RailSidebar } from './components/layout/RailSidebar';
import { TopBar } from './components/layout/TopBar';
import { DashboardView } from './components/dashboard/DashboardView';
import { ReaderView } from './components/reader/ReaderView';
import { ShadowingView } from './components/shadowing/ShadowingView';
import { LibraryView } from './components/library/LibraryView';
import { VocabularyView } from './components/vocabulary/VocabularyView';
import { AuthView } from './components/auth/AuthView';
import { LogOut, Check, User as UserIcon, Trash2 } from 'lucide-react';
import { BookOpenTextIcon } from './components/common/BrandLogo';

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
  const [currentTheme, setCurrentTheme] = useState<ThemeType>('papel');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Livre et chapitre actuellement en lecture (vide par défaut pour un nouvel utilisateur)
  const [activeBookId, setActiveBookId] = useState<string>('');
  const [activeChapterNumber, setActiveChapterNumber] = useState<number>(1);
  const [readerInitialMode, setReaderInitialMode] = useState<'study' | 'book'>('study');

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

  // État pour l'édition du profil (Paramètres)
  const [profileName, setProfileName] = useState('');
  const [profileNativeLang, setProfileNativeLang] = useState('fr');
  const [profileTargetLang, setProfileTargetLang] = useState('de');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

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

  // Synchroniser les champs du formulaire Profil lorsque l'utilisateur change
  useEffect(() => {
    if (user) {
      setProfileName(user.displayName || '');
      setProfileNativeLang(user.nativeLang || 'fr');
      setProfileTargetLang(user.targetLang || 'de');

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

  // Appliquer l'attribut data-theme au document racine
  useEffect(() => {
    if (currentTheme === 'papel') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', currentTheme);
    }
  }, [currentTheme]);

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
    localStorage.setItem('wonderword_token', token);
    setUser(userData);
    setMobileMenuOpen(false);
    setCurrentView('dashboard');
  };

  const handleLogout = () => {
    localStorage.removeItem('wonderword_token');
    localStorage.removeItem('wonderword_shadowing_target');
    sessionStorage.removeItem('wonderword_studio_draft');
    setUser(null);
    setActiveBookId('');
    setActiveChapterNumber(1);
    setReaderInitialMode('study');
    setSidebarStats({ booksCount: 0, vocabCount: 0, activityPercent: 0 });
    setMobileMenuOpen(false);
    setCurrentView('dashboard');
  };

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

      if (nextBooks === 0) {
        setActiveBookId('');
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    try {
      setProfileSaving(true);
      setProfileSavedMsg(null);
      const updated = await apiFetch<User>('/auth/me', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: profileName.trim(),
          nativeLang: profileNativeLang,
          targetLang: profileTargetLang,
        }),
      });
      setUser(updated);
      setProfileSavedMsg('Profil mis à jour avec succès !');
    } catch (err) {
      console.error('Erreur mise à jour profil:', err);
    } finally {
      setProfileSaving(false);
    }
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
      <div className="min-h-screen flex items-center justify-center bg-canvas">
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
    return <AuthView onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="min-h-screen flex text-ink bg-canvas transition-colors duration-300 relative">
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
          currentTheme={currentTheme}
          onThemeChange={setCurrentTheme}
          breadcrumb={getBreadcrumb()}
          user={user}
          onLogout={handleLogout}
          onNavigate={handleNavigate}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
        />

        <main className="flex-1">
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
            <div className="max-w-[780px] mx-auto px-4 sm:px-8 md:px-10 py-6 sm:py-12 space-y-6 sm:space-y-8">
              <div className="pb-5 border-b border-rule">
                <p className="text-[10px] uppercase tracking-[0.22em] font-bold text-terre-ink mb-1.5">
                  Compte Universitaire &amp; Préférences
                </p>
                <h1 className="font-serif text-[28px] sm:text-[36px] font-normal text-ink m-0 break-words">
                  Profil de {user.displayName}
                </h1>
              </div>

              <form
                onSubmit={handleSaveProfile}
                className="bg-paper border border-rule rounded-2xl p-5 sm:p-8 shadow-sm space-y-6"
              >
                <div className="flex items-center gap-4 pb-5 border-b border-rule-soft">
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName}
                      className="w-16 h-16 rounded-full object-cover border-2 border-soleil"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-sauge text-white font-serif text-2xl flex items-center justify-center">
                      {user.displayName?.charAt(0).toUpperCase() || <UserIcon size={24} />}
                    </div>
                  )}
                  <div>
                    <h3 className="font-serif text-xl text-ink m-0">{user.displayName}</h3>
                    <p className="text-xs text-ink-2 m-0">{user.email}</p>
                    <span className="inline-block mt-1.5 text-[10px] uppercase tracking-wider font-bold px-2.5 py-0.5 rounded-full bg-sauge-wash text-sauge">
                      {user.isVerified ? 'Compte vérifié' : 'Session active'}
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-ink-2 mb-1.5">
                      Nom affiché dans l’application (Tableau de bord, TopBar, Barre latérale)
                    </label>
                    <input
                      type="text"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full bg-paper-warm border border-rule rounded-xl px-4 py-2.5 text-sm text-ink outline-none focus:border-prune"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-ink-2 mb-1.5">
                        Langue de référence
                      </label>
                      <select
                        value={profileNativeLang}
                        onChange={(e) => setProfileNativeLang(e.target.value)}
                        className="w-full bg-paper-warm border border-rule rounded-xl px-4 py-2.5 text-sm text-ink outline-none focus:border-prune"
                      >
                        <option value="fr">Français</option>
                        <option value="de">Deutsch (Allemand)</option>
                        <option value="es">Español</option>
                        <option value="en">English</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-ink-2 mb-1.5">
                        Langue cible principale
                      </label>
                      <select
                        value={profileTargetLang}
                        onChange={(e) => setProfileTargetLang(e.target.value)}
                        className="w-full bg-paper-warm border border-rule rounded-xl px-4 py-2.5 text-sm text-ink outline-none focus:border-prune"
                      >
                        <option value="fr">🇫🇷 Français</option>
                        <option value="de">🇩🇪 Deutsch (Allemand)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {profileSavedMsg && (
                  <p className="text-xs font-bold text-sauge flex items-center gap-1.5">
                    <Check size={14} />
                    <span>{profileSavedMsg}</span>
                  </p>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-rule-soft flex-wrap gap-3">
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-6 py-2.5 rounded-full transition-colors cursor-pointer"
                  >
                    {profileSaving ? 'Enregistrement…' : 'Enregistrer les modifications'}
                  </button>

                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      onClick={async () => {
                        if (
                          !window.confirm(
                            'Supprimer définitivement vos livres, annotations et cartes de vocabulaire ? Cette action est irréversible.'
                          )
                        ) {
                          return;
                        }
                        try {
                          await apiFetch('/auth/me/data', { method: 'DELETE' });
                          sessionStorage.removeItem('wonderword_studio_draft');
                          localStorage.removeItem('wonderword_shadowing_target');
                          setActiveBookId('');
                          setActiveChapterNumber(1);
                          setReaderInitialMode('study');
                          setSidebarStats({ booksCount: 0, vocabCount: 0 });
                          setProfileSavedMsg(
                            'Vos livres, annotations et cartes FSRS ont été remis à zéro.'
                          );
                        } catch {
                          // ignore
                        }
                      }}
                      className="text-xs font-semibold text-terre hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 size={14} />
                      <span>Réinitialiser ma progression</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleLogout}
                      className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <LogOut size={14} />
                      <span>Se déconnecter</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
