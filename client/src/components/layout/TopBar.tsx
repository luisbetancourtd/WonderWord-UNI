import React from 'react';
import { Sun, Book, Moon, LogOut, User as UserIcon, Menu } from 'lucide-react';
import type { UiThemeType, ReadingFilterType, User, ViewType } from '../../types';
import { BookOpenTextIcon } from '../common/BrandLogo';

interface TopBarProps {
  uiTheme: UiThemeType;
  readingFilter: ReadingFilterType;
  onReadingFilterChange: (filter: ReadingFilterType) => void;
  breadcrumb?: string;
  user?: User | null;
  onLogout?: () => void;
  onNavigate?: (view: ViewType) => void;
  onToggleMobileMenu?: () => void;
}

const UI_THEME_LABELS: Record<UiThemeType, string> = {
  editorial: 'Éditorial',
  kindle: 'Kindle',
  rose: 'Rosée',
};

export const TopBar: React.FC<TopBarProps> = ({
  uiTheme,
  readingFilter,
  onReadingFilterChange,
  breadcrumb = 'Tableau de bord',
  user,
  onLogout,
  onNavigate,
  onToggleMobileMenu,
}) => {
  const displayUserName =
    user?.displayName?.trim() || user?.email?.split('@')[0] || 'Lecteur';
  const isTempAccount = Boolean(user?.email?.endsWith('@temp.wonderword.local'));
  const userInitial = displayUserName.charAt(0).toUpperCase();
  const shortBreadcrumb = breadcrumb.split('/')[0]?.trim() || breadcrumb;
  const activeThemeLabel = UI_THEME_LABELS[uiTheme];

  return (
    <header className="sticky top-0 z-30 bg-rail h-[52px] sm:h-14 px-3 sm:px-6 md:px-10 flex items-center justify-between gap-2 select-none border-b border-white/5">
      {/* Halo discret */}
      <div
        aria-hidden="true"
        className="rail-watercolor-halo absolute inset-0 pointer-events-none opacity-40"
        style={{
          background:
            'radial-gradient(90% 200% at 6% 50%, rgba(196,99,47,.2), transparent 58%), radial-gradient(70% 180% at 74% 50%, rgba(0,106,100,.2), transparent 62%)',
        }}
      />

      {/* Bouton Menu Mobile + Fil d'Ariane */}
      <div className="relative flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Ouvrir le menu de navigation"
            className="lg:hidden w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-rail-ink hover:bg-white/10 transition-colors cursor-pointer flex-shrink-0"
          >
            <Menu size={19} />
          </button>
        )}
        <span className="lg:hidden text-soleil flex-shrink-0">
          <BookOpenTextIcon size={17} strokeWidth={2} />
        </span>
        <span className="sm:hidden text-[12px] text-rail-ink font-semibold truncate">
          {shortBreadcrumb}
        </span>
        <span className="hidden sm:inline text-[11.5px] text-rail-ink-2 tracking-wide font-medium truncate">
          {breadcrumb}
        </span>
      </div>

      {/* Contrôles de Droite */}
      <div className="relative flex items-center gap-1.5 sm:gap-3.5 flex-shrink-0">
        {/* Sélecteur rapide : 3 filtres de lecture appliqués sur le thème actif */}
        <div
          className="flex items-center gap-1 p-1 bg-black/30 rounded-full border border-white/5"
          role="group"
          aria-label={`Filtres de lecture sur le thème ${activeThemeLabel}`}
        >
          <button
            type="button"
            aria-pressed={readingFilter === 'day'}
            onClick={() => onReadingFilterChange('day')}
            title={`Mode jour · Sans filtre (thème ${activeThemeLabel})`}
            aria-label={`Mode jour sans filtre (thème ${activeThemeLabel})`}
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              readingFilter === 'day'
                ? 'bg-soleil text-[#463605] shadow'
                : 'text-rail-ink-3 hover:text-white'
            }`}
          >
            <Sun size={13} />
          </button>
          <button
            type="button"
            aria-pressed={readingFilter === 'sepia'}
            onClick={() => onReadingFilterChange('sepia')}
            title={`Filtre Sépia doux (sur thème ${activeThemeLabel})`}
            aria-label={`Filtre Sépia doux (sur thème ${activeThemeLabel})`}
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              readingFilter === 'sepia'
                ? 'bg-[#eaa90d] text-[#463605] shadow'
                : 'text-rail-ink-3 hover:text-white'
            }`}
          >
            <Book size={13} />
          </button>
          <button
            type="button"
            aria-pressed={readingFilter === 'night'}
            onClick={() => onReadingFilterChange('night')}
            title={`Filtre Mode Nuit (sur thème ${activeThemeLabel})`}
            aria-label={`Filtre Mode Nuit (sur thème ${activeThemeLabel})`}
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              readingFilter === 'night'
                ? 'bg-soleil text-[#16141a] shadow'
                : 'text-rail-ink-3 hover:text-white'
            }`}
          >
            <Moon size={13} />
          </button>
        </div>

        <span className="hidden sm:inline-block w-px h-4 bg-white/10" />

        {/* Profil Utilisateur Dynamique */}
        <button
          type="button"
          onClick={() => onNavigate && onNavigate('settings')}
          title={`Profil de ${displayUserName} (${isTempAccount ? 'session évaluateur temporaire 48 h' : user?.email || ''}) — Cliquer pour modifier`}
          className="flex items-center gap-2 px-1.5 sm:px-2.5 py-1 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
        >
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={displayUserName}
              className="w-6 h-6 rounded-full object-cover border border-soleil"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="w-6 h-6 rounded-full bg-sauge text-white text-[11px] font-bold flex items-center justify-center border border-white/20">
              {userInitial || <UserIcon size={12} />}
            </span>
          )}
          <span className="hidden md:inline text-[11.5px] tracking-wider uppercase text-rail-ink font-semibold max-w-[140px] truncate">
            {displayUserName}
          </span>
        </button>

        {/* Bouton Déconnexion */}
        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            title="Se déconnecter"
            className="text-rail-ink-2 hover:text-soleil p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogOut size={15} />
          </button>
        )}
      </div>
    </header>
  );
};
