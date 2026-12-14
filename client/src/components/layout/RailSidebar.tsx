import React from 'react';
import {
  LayoutDashboard,
  BookOpen,
  BookOpenCheck,
  Brain,
  Mic,
  Settings,
  ExternalLink,
  X,
} from 'lucide-react';
import type { ViewType, User } from '../../types';
import { BookOpenTextIcon } from '../common/BrandLogo';

interface RailSidebarProps {
  currentView: ViewType;
  onNavigate: (view: ViewType) => void;
  user?: User | null;
  vocabCount?: number;
  booksCount?: number;
  activityPercent?: number;
  isOpen?: boolean;
  onClose?: () => void;
}

export const RailSidebar: React.FC<RailSidebarProps> = ({
  currentView,
  onNavigate,
  user,
  vocabCount = 0,
  booksCount = 0,
  activityPercent = 0,
  isOpen = false,
  onClose,
}) => {
  const displayUserName =
    user?.displayName?.trim() || user?.email?.split('@')[0] || 'Lecteur';

  const clampedPercent = Math.max(0, Math.min(100, activityPercent));
  const ringOffset = 138.2 - (138.2 * clampedPercent) / 100;

  const handleSelectNav = (view: ViewType) => {
    onNavigate(view);
    onClose?.();
  };

  return (
    <>
      {/* Voile sombre sur mobile/tablette lorsque le menu est ouvert */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 bg-black/55 backdrop-blur-[1px] z-40 lg:hidden transition-opacity"
        />
      )}

      <aside
        className={`fixed left-0 top-0 h-full w-[264px] max-w-[82vw] lg:w-[252px] bg-rail flex flex-col z-50 lg:z-40 box-border overflow-hidden select-none transition-transform duration-300 ease-out ${
          isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Halo d'aquarelle arrière */}
        <div
          aria-hidden="true"
          className="rail-watercolor-halo absolute inset-0 pointer-events-none opacity-80"
          style={{
            background:
              'radial-gradient(120% 55% at 12% 0%, rgba(196,99,47,.20), transparent 62%), radial-gradient(100% 48% at 92% 42%, rgba(0,106,100,.20), transparent 66%), radial-gradient(120% 46% at 0% 100%, rgba(123,155,209,.16), transparent 60%)',
          }}
        />

        {/* Titre Logo + Bouton fermer mobile */}
        <div className="relative px-5 pt-5 pb-4 sm:pt-6 sm:pb-5 border-b border-[rgba(255,255,255,0.11)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="flex items-center gap-3 text-left cursor-pointer group min-w-0"
          >
            <span className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-soleil flex-shrink-0 group-hover:bg-white/15 transition-colors shadow-sm">
              <BookOpenTextIcon size={20} strokeWidth={1.9} />
            </span>
            <span className="min-w-0">
              <span className="font-serif text-[20px] text-rail-ink leading-none block mb-1 font-normal tracking-tight">
                WonderWord
              </span>
              <span className="text-[8.5px] uppercase tracking-[0.2em] font-semibold text-rail-ink-3 block truncate">
                Immersion Littéraire
              </span>
            </span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le menu"
              className="lg:hidden -mr-1.5 p-1.5 rounded-full text-rail-ink-2 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav className="relative flex-1 overflow-y-auto py-4 sm:py-5 space-y-1">
          <p className="text-[9px] uppercase tracking-[0.2em] font-semibold text-rail-ink-3 mb-2 px-6">
            Lecture &amp; Corpus
          </p>

          {/* Dashboard */}
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className={`w-full relative flex items-center gap-3 px-6 py-2.5 text-[13.5px] transition-colors text-left cursor-pointer ${
              currentView === 'dashboard'
                ? 'font-semibold text-rail-ink bg-[rgba(255,255,255,0.10)] rounded-r-full'
                : 'font-medium text-rail-ink-2 hover:text-rail-ink'
            }`}
          >
            {currentView === 'dashboard' && (
              <span className="absolute left-0 top-1 bottom-1 w-[3px] bg-soleil rounded-r" />
            )}
            <LayoutDashboard
              size={16}
              className={currentView === 'dashboard' ? 'text-soleil' : ''}
            />
            <span className="flex-1">Tableau de bord</span>
          </button>

          {/* Bibliothèque */}
          <button
            type="button"
            onClick={() => handleSelectNav('library')}
            className={`w-full relative flex items-center gap-3 px-6 py-2.5 text-[13.5px] transition-colors text-left cursor-pointer ${
              currentView === 'library'
                ? 'font-semibold text-rail-ink bg-[rgba(255,255,255,0.10)] rounded-r-full'
                : 'font-medium text-rail-ink-2 hover:text-rail-ink'
            }`}
          >
            {currentView === 'library' && (
              <span className="absolute left-0 top-1 bottom-1 w-[3px] bg-soleil rounded-r" />
            )}
            <BookOpen
              size={16}
              className={currentView === 'library' ? 'text-soleil' : ''}
            />
            <span className="flex-1">Bibliothèque</span>
            {booksCount > 0 && (
              <span className="font-serif text-[12px] text-rail-ink-2">{booksCount}</span>
            )}
          </button>

          {/* Atelier de Lecture */}
          <button
            type="button"
            onClick={() => handleSelectNav('reader')}
            className={`w-full relative flex items-center gap-3 px-6 py-2.5 text-[13.5px] transition-colors text-left cursor-pointer ${
              currentView === 'reader'
                ? 'font-semibold text-rail-ink bg-[rgba(255,255,255,0.10)] rounded-r-full'
                : 'font-medium text-rail-ink-2 hover:text-rail-ink'
            }`}
          >
            {currentView === 'reader' && (
              <span className="absolute left-0 top-1 bottom-1 w-[3px] bg-soleil rounded-r" />
            )}
            <BookOpenCheck
              size={16}
              className={currentView === 'reader' ? 'text-soleil' : ''}
            />
            <span className="flex-1">Atelier de Lecture</span>
          </button>

          <p className="text-[9px] uppercase tracking-[0.2em] font-semibold text-rail-ink-3 pt-5 sm:pt-6 mb-2 px-6">
            Pratique &amp; Phonétique
          </p>

          {/* Vocabulaire */}
          <button
            type="button"
            onClick={() => handleSelectNav('vocabulary')}
            className={`w-full relative flex items-center gap-3 px-6 py-2.5 text-[13.5px] transition-colors text-left cursor-pointer ${
              currentView === 'vocabulary'
                ? 'font-semibold text-rail-ink bg-[rgba(255,255,255,0.10)] rounded-r-full'
                : 'font-medium text-rail-ink-2 hover:text-rail-ink'
            }`}
          >
            {currentView === 'vocabulary' && (
              <span className="absolute left-0 top-1 bottom-1 w-[3px] bg-soleil rounded-r" />
            )}
            <Brain
              size={16}
              className={currentView === 'vocabulary' ? 'text-soleil' : ''}
            />
            <span className="flex-1">Vocabulaire</span>
            <span className="font-serif text-[13px] text-soleil">{vocabCount}</span>
          </button>

          {/* Studio de Shadowing */}
          <button
            type="button"
            onClick={() => handleSelectNav('shadowing')}
            className={`w-full relative flex items-center gap-3 px-6 py-2.5 text-[13.5px] transition-colors text-left cursor-pointer ${
              currentView === 'shadowing'
                ? 'font-semibold text-rail-ink bg-[rgba(255,255,255,0.10)] rounded-r-full'
                : 'font-medium text-rail-ink-2 hover:text-rail-ink'
            }`}
          >
            {currentView === 'shadowing' && (
              <span className="absolute left-0 top-1 bottom-1 w-[3px] bg-soleil rounded-r" />
            )}
            <Mic
              size={16}
              className={currentView === 'shadowing' ? 'text-soleil' : ''}
            />
            <span className="flex-1">Studio de Shadowing</span>
          </button>

          <p className="text-[9px] uppercase tracking-[0.2em] font-semibold text-rail-ink-3 pt-5 sm:pt-6 mb-2 px-6">
            Système &amp; Profil
          </p>

          {/* Paramètres / Profil */}
          <button
            type="button"
            onClick={() => handleSelectNav('settings')}
            className={`w-full relative flex items-center gap-3 px-6 py-2.5 text-[13.5px] transition-colors text-left cursor-pointer ${
              currentView === 'settings'
                ? 'font-semibold text-rail-ink bg-[rgba(255,255,255,0.10)] rounded-r-full'
                : 'font-medium text-rail-ink-2 hover:text-rail-ink'
            }`}
          >
            {currentView === 'settings' && (
              <span className="absolute left-0 top-1 bottom-1 w-[3px] bg-soleil rounded-r" />
            )}
            <Settings
              size={16}
              className={currentView === 'settings' ? 'text-soleil' : ''}
            />
            <span className="flex-1">Profil &amp; Paramètres</span>
          </button>

          {/* Lien vers le Carnet de Bord Académique */}
          <a
            href="https://luisbetancourtd.github.io/WonderWord-UNI/index3.html"
            target="_blank"
            rel="noreferrer"
            className="w-full relative flex items-center gap-3 px-6 py-2.5 text-[12.5px] font-medium text-rail-ink-3 hover:text-soleil transition-colors"
          >
            <ExternalLink size={15} />
            <span className="flex-1">Carnet de Bord (Paris 8)</span>
          </a>
        </nav>

        {/* Widget Utilisateur & Progression réelle du bas */}
        <div className="relative px-6 py-4 border-t border-[rgba(255,255,255,0.11)] flex items-center gap-3.5 bg-black/10">
          <div className="relative w-[44px] h-[44px] flex-shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 52 52" className="w-11 h-11 -rotate-90">
              <circle
                cx="26"
                cy="26"
                r="22"
                fill="none"
                stroke="rgba(255,255,255,.13)"
                strokeWidth="4.5"
              />
              <circle
                cx="26"
                cy="26"
                r="22"
                fill="none"
                stroke="var(--sauge-2)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray="138.2"
                strokeDashoffset={ringOffset}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center font-serif text-[12px] text-rail-ink font-bold">
              {displayUserName.charAt(0).toUpperCase()}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-rail-ink font-semibold truncate m-0">
              {displayUserName}
            </p>
            <p className="text-[10.5px] text-soleil font-medium mt-0.5 leading-tight truncate">
              {booksCount} {booksCount === 1 ? 'livre' : 'livres'} · {vocabCount}{' '}
              {vocabCount === 1 ? 'carte' : 'cartes'}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
};
