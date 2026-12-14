import React, { useEffect, useState } from 'react';
import {
  Check,
  User as UserIcon,
  Palette,
  BookOpen,
  Volume2,
  Brain,
  LogOut,
  Trash2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { UiThemeType, ReadingFilterType, User } from '../../types';
import { apiFetch } from '../../lib/api';
import { DEFAULT_GEMINI_VOICES } from '../../lib/tts';
import {
  UI_THEME_OPTIONS,
  READING_FILTER_OPTIONS,
  FILTER_SWATCHES_BY_THEME,
  IPA_THRESHOLD_OPTIONS,
  getSavedFontSize,
  saveFontSize,
  getSavedTtsVoice,
  saveTtsVoice,
  getSavedTtsRate,
  saveTtsRate,
  getSavedShowLiaisons,
  saveShowLiaisons,
  getSavedIpaThreshold,
  saveIpaThreshold,
  getSavedFsrsCloze,
  saveFsrsCloze,
  getSavedFsrsAutoAudio,
  saveFsrsAutoAudio,
  type IpaThresholdValue,
} from '../../lib/preferences';

const NATIVE_LANGS = ['fr', 'de', 'es', 'en'];
const TARGET_LANGS = ['fr', 'de'];
const safeNativeLang = (lang?: string | null) =>
  lang && NATIVE_LANGS.includes(lang) ? lang : 'fr';
const safeTargetLang = (lang?: string | null) =>
  lang && TARGET_LANGS.includes(lang) ? lang : 'de';

interface SettingsViewProps {
  user: User;
  uiTheme: UiThemeType;
  onUiThemeChange: (theme: UiThemeType) => void;
  readingFilter: ReadingFilterType;
  onReadingFilterChange: (filter: ReadingFilterType) => void;
  onUserUpdated: (user: User) => void;
  onResetProgress: () => Promise<void>;
  onLogout: () => void;
  booksCount: number;
  vocabCount: number;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  uiTheme,
  onUiThemeChange,
  readingFilter,
  onReadingFilterChange,
  onUserUpdated,
  onResetProgress,
  onLogout,
  booksCount,
  vocabCount,
}) => {
  // Bloc 1 : Identité & langues (PostgreSQL)
  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [nativeLang, setNativeLang] = useState(() => safeNativeLang(user.nativeLang));
  const [targetLang, setTargetLang] = useState(() => safeTargetLang(user.targetLang));
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Bloc 3 : Préférences locales (partagées entre Lecteur, Shadowing et Vocabulaire)
  const [fontSize, setFontSize] = useState<number>(() => getSavedFontSize());
  const [ttsVoice, setTtsVoice] = useState<string>(() => getSavedTtsVoice('Aoede'));
  const [ttsRate, setTtsRate] = useState<0.8 | 1.0 | 1.2>(() => getSavedTtsRate());
  const [showLiaisons, setShowLiaisons] = useState<boolean>(() => getSavedShowLiaisons());
  const [ipaThreshold, setIpaThreshold] = useState<IpaThresholdValue>(() => getSavedIpaThreshold());
  const [fsrsCloze, setFsrsCloze] = useState<boolean>(() => getSavedFsrsCloze());
  const [fsrsAutoAudio, setFsrsAutoAudio] = useState<boolean>(() => getSavedFsrsAutoAudio());
  const [prefToast, setPrefToast] = useState<string | null>(null);

  const [resetting, setResetting] = useState(false);

  const [resetErr, setResetErr] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user.displayName || '');
    setNativeLang(safeNativeLang(user.nativeLang));
    setTargetLang(safeTargetLang(user.targetLang));
  }, [user]);

  const isTempAccount = Boolean(user.email?.endsWith('@temp.wonderword.local'));
  const trimmedName = displayName.replace(/\s+/g, ' ').trim();
  const profileDirty =
    trimmedName !== (user.displayName || '') ||
    nativeLang !== safeNativeLang(user.nativeLang) ||
    targetLang !== safeTargetLang(user.targetLang);

  const flashPrefToast = (msg: string) => {
    setPrefToast(msg);
    window.setTimeout(() => {
      setPrefToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedName || !profileDirty) return;
    try {
      setSavingProfile(true);
      setProfileMsg(null);
      setProfileErr(null);
      const updated = await apiFetch<User>('/auth/me', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: trimmedName,
          nativeLang,
          targetLang,
        }),
      });
      onUserUpdated(updated);
      setProfileMsg('Profil enregistré.');
    } catch (err) {
      setProfileErr(
        err instanceof Error ? err.message : 'Impossible d’enregistrer les modifications.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleReset = async () => {
    if (
      !window.confirm(
        'Supprimer définitivement vos livres, annotations et cartes de vocabulaire ? Cette action est irréversible.'
      )
    ) {
      return;
    }
    try {
      setResetting(true);
      setResetErr(null);
      await onResetProgress();
      // Toast visible quel que soit le défilement (le message du profil est tout en haut).
      flashPrefToast('Livres, annotations et cartes FSRS remis à zéro');
    } catch (err) {
      setResetErr(
        err instanceof Error && err.message
          ? `Réinitialisation impossible : ${err.message}`
          : 'Réinitialisation impossible. Vérifiez votre connexion et réessayez.'
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="max-w-[860px] mx-auto px-4 sm:px-8 md:px-10 py-6 sm:py-10 space-y-6 sm:space-y-8">
      {/* En-tête */}
      <div className="pb-5 border-b border-rule flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] font-bold text-terre-ink mb-1.5 m-0">
            Compte &amp; Préférences
          </p>
          <h1 className="font-serif text-[28px] sm:text-[36px] font-normal text-ink m-0 break-words">
            Profil &amp; Paramètres
          </h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-paper border border-rule text-ink-2">
            {booksCount} {booksCount > 1 ? 'livres' : 'livre'}
          </span>
          <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-paper border border-rule text-ink-2">
            {vocabCount} {vocabCount > 1 ? 'cartes FSRS' : 'carte FSRS'}
          </span>
        </div>
      </div>

      {/* Toast discret de confirmation des préférences instantanées */}
      {prefToast && (
        <div role="status" aria-live="polite" className="fixed bottom-5 left-4 right-4 sm:left-auto sm:right-5 justify-center sm:justify-start z-50 bg-rail text-rail-ink border border-white/15 px-4 py-2.5 rounded-full shadow-lg text-xs font-semibold flex items-center gap-2 animate-in fade-in">
          <Check size={14} className="text-soleil" />
          <span>{prefToast}</span>
        </div>
      )}

      {/* =====================================================================
          BLOC 1 : IDENTITÉ & LANGUES (SYNCHRONISÉ EN BASE POSTGRESQL)
         ===================================================================== */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-paper border border-rule rounded-2xl p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-4 pb-5 border-b border-rule-soft">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-soleil flex-shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-sauge text-white font-serif text-2xl flex items-center justify-center flex-shrink-0">
              {user.displayName?.charAt(0).toUpperCase() || <UserIcon size={24} />}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="font-serif text-xl text-ink m-0 truncate">{user.displayName}</h2>
            <p className="text-xs text-ink-2 m-0 truncate">
              {isTempAccount ? 'Session évaluateur temporaire (purgée après 48 h)' : user.email}
            </p>
            <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] uppercase tracking-wider font-bold px-2.5 py-0.5 rounded-full bg-sauge-wash text-sauge">
              <ShieldCheck size={11} />
              {isTempAccount
                ? 'Accès évaluateur · 48 h'
                : user.isVerified
                  ? 'Compte vérifié'
                  : 'Session active'}
            </span>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="settings-display-name"
              className="block text-[11px] font-bold uppercase tracking-wider text-ink-2 mb-1.5"
            >
              Nom affiché
            </label>
            <input
              id="settings-display-name"
              type="text"
              required
              maxLength={60}
              autoComplete="nickname"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full bg-paper-warm border border-rule rounded-xl px-4 py-2.5 text-sm text-ink outline-none focus:border-prune"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-native-lang"
                className="block text-[11px] font-bold uppercase tracking-wider text-ink-2 mb-1.5"
              >
                Langue de référence
              </label>
              <select
                id="settings-native-lang"
                value={nativeLang}
                onChange={(e) => setNativeLang(e.target.value)}
                className="w-full bg-paper-warm border border-rule rounded-xl px-4 py-2.5 text-sm text-ink outline-none focus:border-prune cursor-pointer"
              >
                <option value="fr">Français</option>
                <option value="de">Deutsch (Allemand)</option>
                <option value="es">Español</option>
                <option value="en">English</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-target-lang"
                className="block text-[11px] font-bold uppercase tracking-wider text-ink-2 mb-1.5"
              >
                Langue cible principale
              </label>
              <select
                id="settings-target-lang"
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="w-full bg-paper-warm border border-rule rounded-xl px-4 py-2.5 text-sm text-ink outline-none focus:border-prune cursor-pointer"
              >
                <option value="fr">🇫🇷 Français</option>
                <option value="de">🇩🇪 Deutsch (Allemand)</option>
              </select>
            </div>
          </div>
        </div>

        {profileMsg && (
          <p className="text-xs font-bold text-sauge flex items-center gap-1.5 m-0">
            <Check size={14} />
            <span>{profileMsg}</span>
          </p>
        )}
        {profileErr && (
          <p role="alert" className="text-xs font-bold text-terre-ink m-0">
            {profileErr}
          </p>
        )}

        <div className="pt-2">
          <button
            type="submit"
            disabled={savingProfile || !profileDirty || !trimmedName}
            className="w-full sm:w-auto bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-6 py-3 sm:py-2.5 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {savingProfile ? 'Enregistrement…' : 'Enregistrer le profil'}
          </button>
        </div>
      </form>

      {/* =====================================================================
          BLOC 2 : APPARENCE — THÈME D'INTERFACE + FILTRE DE LECTURE SUPERPOSABLE
         ===================================================================== */}
      <section className="bg-paper border border-rule rounded-2xl p-5 sm:p-7 shadow-sm space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-prune-wash text-prune flex items-center justify-center flex-shrink-0">
              <Palette size={16} />
            </span>
            <div>
              <h2 className="font-serif text-xl font-normal text-ink m-0">
                Apparence : thème d’interface &amp; filtre de lecture
              </h2>
              <p className="text-xs text-ink-2 m-0">
                Choisissez le style visuel de l’application (polices, formes, bordures), puis
                superposez à tout moment le filtre Jour, Sépia doux ou Mode Nuit depuis la barre
                supérieure.
              </p>
            </div>
          </div>
        </div>

        {/* Groupe 1 : 3 thèmes complets d'interface */}
        <div className="space-y-2.5">
          <p className="text-[10px] uppercase tracking-[0.18em] font-extrabold text-prune m-0 flex items-center gap-1.5">
            <Sparkles size={12} />
            <span>Thème complet d’interface · Polices, formes &amp; relief</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {UI_THEME_OPTIONS.map((theme) => {
              const isActive = uiTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onUiThemeChange(theme.id);
                    flashPrefToast(`Thème « ${theme.label} » enregistré par défaut`);
                  }}
                  className={`text-left rounded-2xl p-3.5 border-2 transition-all cursor-pointer flex flex-col gap-3 ${
                    isActive
                      ? 'border-prune bg-prune-wash shadow-sm'
                      : 'border-rule bg-paper-warm hover:border-prune'
                  }`}
                >
                  <div
                    className="h-16 overflow-hidden flex"
                    style={{
                      backgroundColor: theme.swatches.canvas,
                      borderRadius: theme.previewRadius,
                      border: theme.previewBorder,
                      boxShadow: theme.previewShadow,
                    }}
                  >
                    <div className="w-7 h-full" style={{ backgroundColor: theme.swatches.rail }} />
                    <div className="flex-1 px-2.5 py-2 flex flex-col justify-between min-w-0">
                      <span
                        className="text-[13px] leading-tight truncate font-medium"
                        style={{ color: theme.swatches.ink, fontFamily: theme.previewFont }}
                      >
                        WonderWord · Aa
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-3.5 px-2 text-[9px] font-bold flex items-center text-white"
                          style={{
                            backgroundColor: theme.swatches.accent,
                            borderRadius: theme.id === 'kindle' ? '3px' : '999px',
                            boxShadow:
                              theme.id === 'rose' ? '0 2px 0 rgba(74, 25, 50, 0.3)' : 'none',
                          }}
                        >
                          Lire
                        </span>
                        <span
                          className="h-3 flex-1"
                          style={{
                            backgroundColor: theme.swatches.paper,
                            borderRadius: theme.id === 'kindle' ? '2px' : '999px',
                            border: theme.previewBorder,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-extrabold text-ink">{theme.label}</div>
                      <p className="text-[11px] text-ink-2 leading-snug m-0">{theme.description}</p>
                      <span className="inline-block text-[10px] font-bold text-prune bg-paper px-2 py-0.5 rounded-full border border-rule-soft">
                        {theme.details}
                      </span>
                    </div>
                    {isActive && (
                      <span className="w-5 h-5 rounded-full bg-prune text-white flex items-center justify-center flex-shrink-0">
                        <Check size={12} />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Groupe 2 : Filtre de lecture appliqué sur le thème actif */}
        <div className="space-y-2.5 pt-3 border-t border-rule-soft">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-[10px] uppercase tracking-[0.18em] font-extrabold text-ink-3 m-0">
              Filtre de lecture par défaut · Appliqué sur le thème actif
            </p>
            <span className="text-[10px] text-ink-3">
              Aussi accessible en un clic dans la barre supérieure
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            {READING_FILTER_OPTIONS.map((filter) => {
              const isActive = readingFilter === filter.id;
              const swatch = FILTER_SWATCHES_BY_THEME[uiTheme][filter.id];
              return (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onReadingFilterChange(filter.id);
                    flashPrefToast(`Filtre « ${filter.label} » enregistré par défaut`);
                  }}
                  className={`text-left rounded-2xl p-3.5 border-2 transition-all cursor-pointer flex flex-col gap-2.5 ${
                    isActive
                      ? 'border-prune bg-prune-wash shadow-sm'
                      : 'border-rule bg-paper-warm hover:border-prune'
                  }`}
                >
                  <div
                    className="h-10 rounded-xl overflow-hidden border border-black/10 flex"
                    style={{ backgroundColor: swatch.canvas }}
                  >
                    <div className="w-5 h-full" style={{ backgroundColor: swatch.rail }} />
                    <div className="flex-1 p-2 flex items-center gap-1.5">
                      <span
                        className="h-2 w-7 rounded-full"
                        style={{ backgroundColor: swatch.accent }}
                      />
                      <span
                        className="h-2 flex-1 rounded-full"
                        style={{
                          backgroundColor: swatch.paper,
                          border: '1px solid rgba(0,0,0,0.08)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-ink">{filter.label}</div>
                      <p className="hidden sm:block text-[11px] text-ink-2 leading-snug mt-0.5 m-0">
                        {filter.description}
                      </p>
                    </div>
                    {isActive && (
                      <span className="w-5 h-5 rounded-full bg-prune text-white flex items-center justify-center flex-shrink-0">
                        <Check size={12} />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOC 3 : LECTURE, VOIX HD & RÉVISIONS FSRS
         ===================================================================== */}
      <section className="bg-paper border border-rule rounded-2xl p-5 sm:p-7 shadow-sm space-y-6">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-sauge-wash text-sauge flex items-center justify-center flex-shrink-0">
            <BookOpen size={16} />
          </span>
          <div>
            <h2 className="font-serif text-xl font-normal text-ink m-0">
              Confort de lecture, voix HD &amp; révisions
            </h2>
            <p className="text-xs text-ink-2 m-0">
              Appliqués automatiquement dans l’Atelier de Lecture, le Studio de Shadowing et vos
              séances FSRS.
            </p>
          </div>
        </div>

        {/* 3.1 Typographie du lecteur */}
        <div className="bg-paper-warm border border-rule-soft rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <label
              htmlFor="settings-font-size"
              className="text-xs font-bold text-ink uppercase tracking-wider"
            >
              Taille du texte en lecture
            </label>
            <span className="text-xs font-mono font-bold text-sauge bg-sauge-wash px-2.5 py-0.5 rounded-full">
              {fontSize.toFixed(1).replace('.0', '')} px
            </span>
          </div>
          <input
            id="settings-font-size"
            type="range"
            min={16}
            max={25}
            step={0.5}
            value={fontSize}
            onChange={(e) => {
              const next = Number(e.target.value);
              setFontSize(next);
              saveFontSize(next);
            }}
            onMouseUp={() => flashPrefToast('Taille de lecture enregistrée')}
            onTouchEnd={() => flashPrefToast('Taille de lecture enregistrée')}
            className="w-full accent-prune cursor-pointer"
          />
          <p
            className="font-serif text-ink leading-relaxed m-0 pt-1 border-t border-rule-soft"
            style={{ fontSize: `${fontSize}px` }}
          >
            Souvent, pour s’amuser, les<span className="liaison-mark">‿</span>hommes d’équipage…
          </p>
        </div>

        {/* 3.2 Voix HD Gemini & vitesse par défaut */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-tts-voice"
              className="text-[11px] font-bold uppercase tracking-wider text-ink-2 flex items-center gap-1.5"
            >
              <Volume2 size={13} className="text-sauge" />
              Voix HD Gemini par défaut
            </label>
            <select
              id="settings-tts-voice"
              value={ttsVoice}
              onChange={(e) => {
                setTtsVoice(e.target.value);
                saveTtsVoice(e.target.value);
                flashPrefToast(`Voix « ${e.target.value} » choisie par défaut`);
              }}
              className="w-full bg-paper-warm border border-rule rounded-xl px-3.5 py-2.5 text-sm text-ink outline-none focus:border-prune cursor-pointer"
            >
              {DEFAULT_GEMINI_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} ({v.gender}) · {v.description}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <p id="settings-tts-rate" className="block text-[11px] font-bold uppercase tracking-wider text-ink-2 m-0">
              Vitesse de lecture audio
            </p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="settings-tts-rate">
              {([0.8, 1.0, 1.2] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={ttsRate === rate}
                  onClick={() => {
                    setTtsRate(rate);
                    saveTtsRate(rate);
                    flashPrefToast(`Vitesse audio : ${rate.toFixed(1)}x`);
                  }}
                  className={`py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    ttsRate === rate
                      ? 'bg-sauge text-white border-sauge shadow-sm'
                      : 'bg-paper-warm text-ink-2 border-rule hover:border-sauge'
                  }`}
                >
                  {rate === 0.8 ? '0.8x · Lent' : rate === 1.0 ? '1.0x · Normal' : '1.2x · Vif'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3.3 Aides phonétiques en lecture */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-rule-soft">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-ipa"
              className="block text-[11px] font-bold uppercase tracking-wider text-ink-2"
            >
              Aides de prononciation API (&lt;ruby&gt;)
            </label>
            <select
              id="settings-ipa"
              value={ipaThreshold}
              onChange={(e) => {
                const next = Number(e.target.value) as IpaThresholdValue;
                setIpaThreshold(next);
                saveIpaThreshold(next);
                flashPrefToast('Densité API enregistrée');
              }}
              className="w-full bg-paper-warm border border-rule rounded-xl px-3.5 py-2.5 text-sm text-ink outline-none focus:border-prune cursor-pointer"
            >
              {IPA_THRESHOLD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 bg-paper-warm border border-rule rounded-xl px-4 py-3 cursor-pointer self-end">
            <div>
              <span className="text-xs font-bold text-ink block">Liaisons françaises (‿)</span>
              <span className="text-[11px] text-ink-2">
                Afficher les arcs de liaison par défaut dans l’Atelier
              </span>
            </div>
            <input
              type="checkbox"
              checked={showLiaisons}
              onChange={(e) => {
                setShowLiaisons(e.target.checked);
                saveShowLiaisons(e.target.checked);
                flashPrefToast(
                  e.target.checked ? 'Liaisons activées par défaut' : 'Liaisons masquées par défaut'
                );
              }}
              className="w-4 h-4 accent-prune cursor-pointer flex-shrink-0"
            />
          </label>
        </div>

        {/* 3.4 Révisions FSRS-4.5 */}
        <div className="pt-3 border-t border-rule-soft space-y-3">
          <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-prune">
            <Brain size={14} />
            <span>Révisions espacées FSRS-4.5</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 bg-paper-warm border border-rule rounded-xl px-4 py-3 cursor-pointer">
              <div>
                <span className="text-xs font-bold text-ink block">Texte à trous par défaut</span>
                <span className="text-[11px] text-ink-2">
                  Masquer le mot ([…]) dans la phrase du livre au recto
                </span>
              </div>
              <input
                type="checkbox"
                checked={fsrsCloze}
                onChange={(e) => {
                  setFsrsCloze(e.target.checked);
                  saveFsrsCloze(e.target.checked);
                  flashPrefToast('Préférence Texte à trous enregistrée');
                }}
                className="w-4 h-4 accent-prune cursor-pointer flex-shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-paper-warm border border-rule rounded-xl px-4 py-3 cursor-pointer">
              <div>
                <span className="text-xs font-bold text-ink block">Audio auto au retournement</span>
                <span className="text-[11px] text-ink-2">
                  Prononcer automatiquement le mot quand la réponse s’affiche
                </span>
              </div>
              <input
                type="checkbox"
                checked={fsrsAutoAudio}
                onChange={(e) => {
                  setFsrsAutoAudio(e.target.checked);
                  saveFsrsAutoAudio(e.target.checked);
                  flashPrefToast('Préférence Audio auto enregistrée');
                }}
                className="w-4 h-4 accent-prune cursor-pointer flex-shrink-0"
              />
            </label>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOC 4 : GESTION DU COMPTE & ZONE SENSIBLE
         ===================================================================== */}
      <section className="bg-paper border border-rule rounded-2xl p-5 sm:p-7 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-serif text-lg font-normal text-ink m-0">Session &amp; données</h2>
          {resetErr && (
            <p role="alert" className="text-xs font-bold text-terre-ink m-0 pt-1">
              {resetErr}
            </p>
          )}
          <p className="text-xs text-ink-2 m-0">
            Réinitialiser votre progression efface uniquement vos livres, annotations et cartes FSRS
            (votre compte reste actif).
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap flex-shrink-0">
          <button
            type="button"
            disabled={resetting}
            onClick={handleReset}
            className="text-xs font-semibold text-terre-ink bg-terre-wash hover:bg-terre hover:text-white border border-terre px-4 py-2.5 rounded-full inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Trash2 size={14} />
            <span>{resetting ? 'Réinitialisation…' : 'Réinitialiser ma progression'}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-full inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut size={14} />
            <span>Se déconnecter</span>
          </button>
        </div>
      </section>
    </div>
  );
};
