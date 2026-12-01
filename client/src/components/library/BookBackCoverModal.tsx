import React, { useEffect, useState } from 'react';
import {
  X,
  BookOpen,
  Download,
  Quote,
  Globe,
  Calendar,
  Layers,
  Bookmark,
  Trash2,
  Volume2,
  Square,
} from 'lucide-react';
import type { BookSummary, CatalogBookItem } from '../../types';

interface BookBackCoverModalProps {
  book: (BookSummary | CatalogBookItem) | null;
  isOpen: boolean;
  onClose: () => void;
  onStartReading?: (bookId: string, chapterNumber?: number) => void;
  onImportBook?: (
    item: CatalogBookItem,
    openReader?: boolean,
    targetChapter?: number
  ) => Promise<void>;
  onRemoveBook?: (bookId: string) => Promise<void>;
  isImporting?: boolean;
}

function decodeModalText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, '’')
    .replace(/&quot;|&#0*34;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .trim();
}

export const BookBackCoverModal: React.FC<BookBackCoverModalProps> = ({
  book,
  isOpen,
  onClose,
  onStartReading,
  onImportBook,
  onRemoveBook,
  isImporting = false,
}) => {
  const [imgError, setImgError] = useState(false);
  const [isSpeakingExcerpt, setIsSpeakingExcerpt] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setImgError(false);
    setConfirmRemove(false);
    setIsSpeakingExcerpt(false);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [book?.id, isOpen]);

  // Fermer la modale avec la touche Échap & bloquer le scroll arrière-plan
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen || !book) return null;

  const isImported = Boolean(
    ('isAdded' in book && book.isAdded) || ('isImported' in book && book.isImported)
  );
  const totalWords =
    'totalWords' in book && typeof book.totalWords === 'number' ? book.totalWords : 0;
  const totalChapters =
    'totalChapters' in book && typeof book.totalChapters === 'number' ? book.totalChapters : 0;
  const chapters = 'chapters' in book && Array.isArray(book.chapters) ? book.chapters : [];
  const coverUrl = ('coverImage' in book ? book.coverImage : null) || book.coverUrl;
  const language = book.language === 'de' ? 'de' : 'fr';
  const cefrLevel = book.cefrLevel || 'B1';
  const genre = 'genre' in book && book.genre ? book.genre : 'Classique littéraire';
  const source = 'source' in book ? book.source : 'Patrimoine';
  const description = decodeModalText(book.description);
  const excerpt = decodeModalText(book.excerpt || book.description);
  const year = book.year || 1900;
  const publisher =
    'publisher' in book && book.publisher
      ? book.publisher
      : `${source} (Édition Numérique Libre)`;
  const progressPct =
    'progressPercent' in book && typeof book.progressPercent === 'number'
      ? Math.max(0, Math.min(100, Math.round(book.progressPercent)))
      : 0;

  const getCefrBadgeClasses = (lvl: string) => {
    switch (lvl) {
      case 'B1':
        return 'bg-bleuet-wash text-bleuet-ink border-bleuet';
      case 'B2':
        return 'bg-soleil-wash text-soleil-ink border-soleil';
      case 'C1':
      case 'C2':
        return 'bg-prune-wash text-prune border-prune';
      default:
        return 'bg-sauge-wash text-sauge border-sauge';
    }
  };

  const getCefrLabel = (lvl: string) => {
    switch (lvl) {
      case 'B1':
        return 'B1 · Intermédiaire';
      case 'B2':
        return 'B2 · Avancé';
      case 'C1':
        return 'C1 · Littéraire';
      default:
        return lvl;
    }
  };

  const getColorTheme = (color: string) => {
    switch (color) {
      case 'prune':
        return { bg: 'bg-prune', text: 'text-white' };
      case 'sauge':
        return { bg: 'bg-sauge', text: 'text-white' };
      case 'terre':
        return { bg: 'bg-terre', text: 'text-white' };
      case 'bleuet':
        return { bg: 'bg-bleuet', text: 'text-bleuet-ink' };
      default:
        return { bg: 'bg-soleil', text: 'text-soleil-ink' };
    }
  };

  const themeColors = getColorTheme(book.coverColor || 'soleil');

  const handleToggleSpeakExcerpt = () => {
    if (!('speechSynthesis' in window) || !excerpt) return;
    if (isSpeakingExcerpt) {
      window.speechSynthesis.cancel();
      setIsSpeakingExcerpt(false);
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(excerpt.slice(0, 260));
    u.lang = language === 'de' ? 'de-DE' : 'fr-FR';
    u.rate = 0.92;
    u.onend = () => setIsSpeakingExcerpt(false);
    u.onerror = () => setIsSpeakingExcerpt(false);
    setIsSpeakingExcerpt(true);
    window.speechSynthesis.speak(u);
  };

  const renderCoverBox = (sizeClasses: string) => (
    <div
      className={`relative ${sizeClasses} aspect-[2/3] rounded-r-xl rounded-l-sm overflow-hidden shadow-xl border border-rule bg-paper-warm flex-shrink-0`}
    >
      {coverUrl && !imgError ? (
        <img
          src={coverUrl}
          alt={book.title}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div
          className={`w-full h-full ${themeColors.bg} ${themeColors.text} p-3 sm:p-5 flex flex-col justify-between`}
        >
          <div className="text-[8px] sm:text-[10px] uppercase tracking-widest opacity-80 truncate">
            {source}
          </div>
          <div className="space-y-1 my-auto border-y border-black/15 py-2 sm:py-3">
            <h4 className="font-serif text-xs sm:text-lg font-normal leading-tight line-clamp-3 m-0">
              {book.title}
            </h4>
            <p className="text-[10px] sm:text-xs opacity-90 italic line-clamp-1 m-0">
              {book.author}
            </p>
          </div>
          <div className="text-[8.5px] sm:text-[10px] uppercase tracking-wider font-bold opacity-80">
            {year}
          </div>
        </div>
      )}
      <div className="absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/35 to-transparent pointer-events-none" />
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={book.title}
        className="bg-paper border-t sm:border border-rule shadow-2xl rounded-t-3xl sm:rounded-3xl max-w-4xl w-full max-h-[92dvh] sm:max-h-[88dvh] flex flex-col overflow-hidden relative animate-in fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Bandeau supérieur fixe */}
        <div className="bg-paper-warm border-b border-rule px-4 sm:px-6 py-3 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-sauge flex-shrink-0" />
            <span className="text-[10.5px] sm:text-[11px] uppercase tracking-[0.18em] font-bold text-ink-3 truncate">
              Fiche de l’ouvrage
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche"
            className="w-8 h-8 rounded-full border border-rule hover:bg-paper text-ink-3 hover:text-ink flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Corps défilant */}
        <div className="p-4 sm:p-6 md:p-8 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8">
            {/* EN-TÊTE COMPACT SUR MOBILE (< md) : Couverture + Titre côte à côte */}
            <div className="flex md:hidden items-start gap-4 pb-4 border-b border-rule">
              {renderCoverBox('w-[88px]')}
              <div className="min-w-0 flex-1 space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider font-bold text-sauge block truncate">
                  {genre}
                </span>
                <h2 className="font-serif text-xl font-normal text-ink leading-snug m-0 line-clamp-3">
                  {book.title}
                </h2>
                <p className="font-serif text-sm text-prune italic m-0 truncate">{book.author}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getCefrBadgeClasses(
                      cefrLevel
                    )}`}
                  >
                    {cefrLevel}
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-paper-warm border border-rule text-ink-2">
                    {language === 'de' ? '🇩🇪 Deutsch' : '🇫🇷 Français'}
                  </span>
                  <span className="text-[10px] text-ink-3">{year}</span>
                </div>
                {(totalWords > 0 || totalChapters > 0) && (
                  <p className="text-[11px] text-ink-3 m-0 pt-0.5">
                    {totalChapters > 0 ? `${totalChapters} chap.` : ''}
                    {totalChapters > 0 && totalWords > 0 ? ' · ' : ''}
                    {totalWords > 0 ? `~${totalWords.toLocaleString('fr-FR')} mots` : ''}
                  </p>
                )}
              </div>
            </div>

            {/* VOLET GAUCHE SUR TABLETTE/DESKTOP (md:col-span-4) */}
            <div className="hidden md:flex md:col-span-4 flex-col items-center text-center space-y-4">
              {renderCoverBox('w-full max-w-[196px]')}

              <div className="w-full space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getCefrBadgeClasses(
                      cefrLevel
                    )}`}
                  >
                    {getCefrLabel(cefrLevel)}
                  </span>
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-paper-warm border border-rule text-ink-2">
                    {language === 'de' ? '🇩🇪 Deutsch' : '🇫🇷 Français'}
                  </span>
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-paper-warm border border-rule text-ink-2 flex items-center gap-1">
                    <Globe size={11} className="text-sauge" />
                    {source}
                  </span>
                </div>

                <div className="text-[11px] text-ink-3 flex items-center justify-center gap-3 flex-wrap pt-1">
                  <span className="flex items-center gap-1">
                    <Calendar size={12} /> {year}
                  </span>
                  {totalWords > 0 && (
                    <span className="flex items-center gap-1">
                      <Layers size={12} /> ~{totalWords.toLocaleString('fr-FR')} mots
                    </span>
                  )}
                  {totalChapters > 0 && <span>· {totalChapters} chap.</span>}
                </div>

                {isImported && progressPct > 0 && (
                  <div className="pt-2 space-y-1 max-w-[200px] mx-auto">
                    <div className="flex justify-between text-[10.5px] font-bold text-sauge">
                      <span>Progression</span>
                      <span>{progressPct}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sauge rounded-full"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* VOLET DROIT : SYNOPSIS, EXTRAIT AUDIO & SOMMAIRE */}
            <div className="md:col-span-8 flex flex-col justify-between space-y-5 min-w-0">
              {/* Titre et Auteur sur md+ */}
              <div className="hidden md:block border-b border-rule pb-4">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-sauge block mb-1">
                  {genre}
                </span>
                <h2 className="font-serif text-2xl lg:text-3xl font-normal text-ink leading-snug m-0">
                  {book.title}
                </h2>
                <p className="font-serif text-base text-prune italic mt-1 mb-0">{book.author}</p>
                <p className="text-xs text-ink-3 mt-1 mb-0">Édition : {publisher}</p>
              </div>

              {/* Présentation */}
              <div className="space-y-1.5">
                <h3 className="text-[11px] uppercase tracking-widest font-bold text-ink-3 flex items-center gap-1.5 m-0">
                  <BookOpen size={13} className="text-prune" />
                  <span>Présentation</span>
                </h3>
                <p className="text-xs sm:text-sm text-ink leading-relaxed m-0">
                  {description || 'Ouvrage classique libre de droits prêt pour la lecture annotée.'}
                </p>
              </div>

              {/* Extrait / Incipit avec écoute vocale */}
              {excerpt && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-[11px] uppercase tracking-widest font-bold text-ink-3 flex items-center gap-1.5 m-0">
                      <Quote size={13} className="text-sauge" />
                      <span>Premières lignes</span>
                    </h3>
                    <button
                      type="button"
                      onClick={handleToggleSpeakExcerpt}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full bg-sauge-wash text-sauge hover:bg-sauge hover:text-white transition-colors cursor-pointer"
                    >
                      {isSpeakingExcerpt ? <Square size={11} /> : <Volume2 size={12} />}
                      <span>{isSpeakingExcerpt ? 'Arrêter' : 'Écouter un extrait'}</span>
                    </button>
                  </div>
                  <div className="bg-paper-warm border-l-4 border-prune p-3.5 sm:p-4 rounded-r-2xl shadow-sm">
                    <p className="font-serif italic text-xs sm:text-sm text-ink leading-relaxed m-0 line-clamp-5">
                      « {excerpt} »
                    </p>
                  </div>
                </div>
              )}

              {/* Sommaire des chapitres */}
              <div className="space-y-2">
                <h3 className="text-[11px] uppercase tracking-widest font-bold text-ink-3 flex items-center gap-1.5 m-0">
                  <Bookmark size={13} className="text-sauge" />
                  <span>
                    {chapters.length > 0
                      ? `Chapitres (${chapters.length})`
                      : 'Découpage en chapitres'}
                  </span>
                </h3>
                {chapters.length > 0 ? (
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {chapters.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={async () => {
                          if (!isImported && onImportBook) {
                            await onImportBook(book as CatalogBookItem, true, ch.number);
                            onClose();
                          } else if (onStartReading) {
                            onStartReading(book.slug || book.id, ch.number);
                            onClose();
                          }
                        }}
                        className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border border-rule-soft hover:border-prune bg-paper-warm hover:bg-paper cursor-pointer transition-colors text-xs text-left"
                      >
                        <span className="font-medium text-ink truncate">
                          {ch.title}
                          {ch.wordCount > 0 ? (
                            <span className="text-[10.5px] text-ink-3 ml-1.5 font-mono">
                              ({ch.wordCount} mots)
                            </span>
                          ) : null}
                        </span>
                        <span className="text-[11px] text-prune font-bold flex-shrink-0">
                          {isImported ? 'Lire →' : 'Importer →'}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-paper-warm border border-rule-soft text-xs text-ink-2">
                    Cliquez sur <strong>« Importer &amp; Lire »</strong> ci-dessous pour télécharger
                    le texte complet depuis {source} et générer automatiquement ses chapitres.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Pied d'actions fixe en bas de modale (toujours visible même sur iPhone SE) */}
        <div className="bg-paper-warm border-t border-rule px-4 sm:px-6 py-3.5 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 flex-shrink-0">
          <div className="flex items-center gap-2">
            {isImported && onRemoveBook && (
              <>
                {confirmRemove ? (
                  <div className="flex items-center gap-1.5 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={async () => {
                        await onRemoveBook(book.slug || book.id);
                        onClose();
                      }}
                      className="flex-1 sm:flex-none px-3.5 py-2 rounded-full bg-terre text-white text-xs font-bold cursor-pointer"
                    >
                      Confirmer le retrait
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(false)}
                      className="px-3 py-2 rounded-full border border-rule text-xs font-semibold text-ink-2 cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(true)}
                    className="w-full sm:w-auto px-4 py-2 rounded-full border border-terre bg-terre-wash hover:bg-terre text-terre-ink hover:text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Retirer de Mes Livres</span>
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 sm:px-5 py-2.5 rounded-full border border-rule bg-paper text-xs font-semibold text-ink-2 hover:text-ink transition-colors cursor-pointer"
            >
              Fermer
            </button>

            {isImported ? (
              <button
                type="button"
                onClick={() => {
                  if (onStartReading) {
                    const bookIdentifier = 'slug' in book && book.slug ? book.slug : book.id;
                    const chapterNum =
                      'currentChapter' in book && book.currentChapter ? book.currentChapter : 1;
                    onStartReading(bookIdentifier, chapterNum);
                    onClose();
                  }
                }}
                className="flex-1 sm:flex-none bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-5 sm:px-7 py-2.5 rounded-full shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <BookOpen size={14} />
                <span>
                  {'currentChapter' in book && (book.currentChapter || 1) > 1
                    ? `Continuer (Chap. ${book.currentChapter})`
                    : 'Lire le livre'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isImporting}
                onClick={async () => {
                  if (onImportBook) {
                    await onImportBook(book as CatalogBookItem, true, 1);
                    onClose();
                  }
                }}
                className="flex-1 sm:flex-none bg-sauge hover:bg-sauge-2 text-white text-xs font-bold uppercase tracking-wider px-5 sm:px-7 py-2.5 rounded-full shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isImporting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Importation…</span>
                  </>
                ) : (
                  <>
                    <Download size={14} />
                    <span>Importer &amp; Lire</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
