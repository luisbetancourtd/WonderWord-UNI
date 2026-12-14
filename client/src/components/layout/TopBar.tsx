import React from 'react';
import { Sun, Book, Tablet, Flower2, Moon, LogOut, User as UserIcon, Menu } from 'lucide-react';
import type { ThemeType, User, ViewType } from '../../types';
import { BookOpenTextIcon } from '../common/BrandLogo';

interface TopBarProps {
  currentTheme: ThemeType;
  onThemeChange: (theme: ThemeType) => void;
  breadcrumb?: string;
  user?: User | null;
  onLogout?: () => void;
  onNavigate?: (view: ViewType) => void;
  onToggleMobileMenu?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentTheme,
  onThemeChange,
  breadcrumb = 'Tableau de bord',
  user,
  onLogout,
  onNavigate,
  onToggleMobileMenu,
}) => {
  const displayUserName =
    user?.displayName?.trim() || user?.email?.split('@')[0] || 'Lecteur';
  const userInitial = displayUserName.charAt(0).toUpperCase();
  const shortBreadcrumb = breadcrumb.split('/')[0]?.trim() || breadcrumb;

  return (
    <header className="sticky top-0 z-30 bg-rail h-[52px] sm:h-14 px-3 sm:px-6 md:px-10 flex items-center justify-between gap-2 select-none border-b border-white/5">
      {/* Halo discret */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-40"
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
        {/* Sélecteur de Thème Ergonomique (5 ambiances persistées) */}
        <div
          className="flex items-center gap-0.5 p-1 bg-black/30 rounded-full border border-white/5"
          role="group"
          aria-label="Choisir l'ambiance visuelle"
        >
          <button
            type="button"
            onClick={() => onThemeChange('papel')}
            title="Papier clair"
            aria-label="Thème Papier clair"
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              currentTheme === 'papel'
                ? 'bg-soleil text-[#463605] shadow'
                : 'text-rail-ink-3 hover:text-white'
            }`}
          >
            <Sun size={13} />
          </button>
          <button
            type="button"
            onClick={() => onThemeChange('sepia')}
            title="Sépia doux"
            aria-label="Thème Sépia doux"
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              currentTheme === 'sepia'
                ? 'bg-[#eaa90d] text-[#463605] shadow'
                : 'text-rail-ink-3 hover:text-white'
            }`}
          >
            <Book size={13} />
          </button>
          <button
            type="button"
            onClick={() => onThemeChange('kindle')}
            title="Kindle · Liseuse"
            aria-label="Thème Kindle Liseuse"
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              currentTheme === 'kindle'
                ? 'bg-[#eceee9] text-[#171918] shadow'
                : 'text-rail-ink-3 hover:text-white'
            }`}
          >
            <Tablet size={13} />
          </button>
          <button
            type="button"
            onClick={() => onThemeChange('rose')}
            title="Rosée"
            aria-label="Thème Rosée"
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              currentTheme === 'rose'
                ? 'bg-[#f2477e] text-white shadow'
                : 'text-rail-ink-3 hover:text-white'
            }`}
          >
            <Flower2 size={13} />
          </button>
          <button
            type="button"
            onClick={() => onThemeChange('noche')}
            title="Mode Nuit"
            aria-label="Thème Mode Nuit"
            className={`w-6 h-6 sm:w-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              currentTheme === 'noche'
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
          title={`Profil de ${displayUserName} (${user?.email || ''}) — Cliquer pour modifier`}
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
