import React, { useState, useEffect } from 'react';
import { Mail, Lock, User as UserIcon, MailCheck, KeySquare, GraduationCap, ArrowRight } from 'lucide-react';
import { BookOpenTextIcon } from '../common/BrandLogo';
import { apiFetch, ApiError } from '../../lib/api';
import type { User, AuthResponse } from '../../types';

interface AuthViewProps {
  onAuthSuccess: (token: string, user: User) => void;
}

export function AuthView({ onAuthSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [resetToken, setResetToken] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [evaluatorName, setEvaluatorName] = useState('');
  const [evaluatorLoading, setEvaluatorLoading] = useState(false);
  const [evaluatorError, setEvaluatorError] = useState<string | null>(null);
  const [pendingSession, setPendingSession] = useState<{ token: string; user: User } | null>(null);
  
  const [verificationNotice, setVerificationNotice] = useState<{ email: string; emailSent?: boolean; verifyUrl?: string } | null>(null);
  const [forgotNotice, setForgotNotice] = useState<{ email: string; emailSent?: boolean; resetUrl?: string } | null>(null);
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Détection d'un jeton de réinitialisation dans l'URL
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('reset_token');
    if (token) {
      setResetToken(token);
      setMode('reset');
      setPassword('');
      setConfirmPassword('');
    }
  }, []);

  // Gestion de la réponse Google OAuth
  const handleGoogleCredentialResponse = async (response: { credential: string }) => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await apiFetch<AuthResponse>('/auth/google', {
        method: 'POST',
        body: JSON.stringify({ credential: response.credential }),
      });
      if (res.token && res.user) {
        onAuthSuccess(res.token, res.user);
      }
    } catch (err: any) {
      console.error('Erreur Google OAuth:', err);
      setError(err.message || 'Échec de la connexion avec Google');
    } finally {
      setIsLoading(false);
    }
  };

  // Initialisation du bouton Google Identity Services
  useEffect(() => {
    if (mode !== 'login' && mode !== 'register') return;

    const initGoogle = () => {
      const google = (window as any).google;
      if (google?.accounts?.id) {
        google.accounts.id.initialize({
          client_id: '231091449511-64p32fnt4eao3gm9qjvq8c0fgpfhqpub.apps.googleusercontent.com',
          callback: handleGoogleCredentialResponse,
        });

        const btnContainer = document.getElementById('googleSignInBtn');
        if (btnContainer) {
          btnContainer.innerHTML = '';
          const availableWidth =
            btnContainer.parentElement?.clientWidth || Math.max(240, window.innerWidth - 88);
          const buttonWidth = Math.max(220, Math.min(320, Math.floor(availableWidth)));
          google.accounts.id.renderButton(btnContainer, {
            theme: 'outline',
            size: 'large',
            type: 'standard',
            shape: 'pill',
            text: 'continue_with',
            logo_alignment: 'left',
            width: buttonWidth,
            locale: 'fr',
          });
        }
      }
    };

    if ((window as any).google?.accounts?.id) {
      initGoogle();
    } else {
      const interval = setInterval(() => {
        if ((window as any).google?.accounts?.id) {
          clearInterval(interval);
          initGoogle();
        }
      }, 200);
      return () => clearInterval(interval);
    }
  }, [mode]);

  const validate = (): boolean => {
    const errors: Record<string, string> = {};

    if (mode === 'forgot') {
      if (!email.includes('@')) {
        errors.email = "L'adresse email est invalide.";
      }
      setFieldErrors(errors);
      return Object.keys(errors).length === 0;
    }

    if (mode === 'reset') {
      if (password.length < 8) {
        errors.password = 'Le mot de passe doit contenir au moins 8 caractères.';
      }
      if (password !== confirmPassword) {
        errors.confirmPassword = 'Les mots de passe ne correspondent pas.';
      }
      setFieldErrors(errors);
      return Object.keys(errors).length === 0;
    }

    if (!email.includes('@')) {
      errors.email = "L'adresse email est invalide.";
    }
    if (password.length < 8) {
      errors.password = 'Le mot de passe doit contenir au moins 8 caractères.';
    }
    if (mode === 'register') {
      if (!displayName.trim()) {
        errors.displayName = "Le nom d'utilisateur est requis.";
      }
      if (password !== confirmPassword) {
        errors.confirmPassword = 'Les mots de passe ne correspondent pas.';
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setFieldErrors({});

    if (!validate()) {
      return;
    }

    setIsLoading(true);
    try {
      if (mode === 'forgot') {
        const response = await apiFetch<{ success: boolean; emailSent?: boolean; resetUrl?: string; message: string }>(
          '/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        setForgotNotice({
          email,
          emailSent: response.emailSent,
          resetUrl: response.resetUrl,
        });
        return;
      }

      if (mode === 'reset') {
        if (!resetToken) {
          setError('Jeton de réinitialisation manquant.');
          return;
        }
        const response = await apiFetch<AuthResponse>('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword: password }),
        });
        window.history.replaceState({}, document.title, window.location.pathname);
        onAuthSuccess(response.token, response.user);
        return;
      }

      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const body = mode === 'login' 
        ? { email: email.trim().toLowerCase(), password }
        : { email: email.trim().toLowerCase(), password, displayName: displayName.trim(), nativeLang: 'fr', targetLang: 'de' };

      const response = await apiFetch<AuthResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      if (mode === 'register' && (response.emailSent || response.verifyUrl)) {
        setPendingSession({ token: response.token, user: response.user });
        setVerificationNotice({
          email: response.user.email,
          emailSent: response.emailSent,
          verifyUrl: response.verifyUrl,
        });
        return;
      }

      onAuthSuccess(response.token, response.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Une erreur inattendue s'est produite.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleEvaluatorAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setEvaluatorError(null);
    setError(null);

    const cleanName = evaluatorName.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) {
      setEvaluatorError('Indiquez votre prénom ou nom (au moins 2 caractères).');
      return;
    }

    setEvaluatorLoading(true);
    try {
      const response = await apiFetch<AuthResponse>('/auth/evaluator', {
        method: 'POST',
        body: JSON.stringify({ displayName: cleanName }),
      });
      onAuthSuccess(response.token, response.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setEvaluatorError(err.message);
      } else {
        setEvaluatorError("Impossible d'ouvrir la session évaluateur.");
      }
    } finally {
      setEvaluatorLoading(false);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] w-full overflow-x-clip flex items-center justify-center bg-[#FDFBF7] text-ink relative p-4 sm:p-6">
      {/* Halo aquarelle léger compatible iOS Safari (sans feTurbulence plein écran) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-60"
        style={{
          background:
            'radial-gradient(circle at 12% 14%, rgba(123, 155, 209, 0.16) 0%, transparent 45%), radial-gradient(circle at 88% 84%, rgba(255, 205, 17, 0.16) 0%, transparent 45%)',
        }}
      />

      <div className="w-full max-w-md bg-white/92 sm:backdrop-blur-sm rounded-2xl shadow-sm border border-rule p-5 sm:p-8 relative z-10">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-prune-wash border border-rule rounded-2xl flex items-center justify-center mb-4 text-prune shadow-sm">
            <BookOpenTextIcon size={32} strokeWidth={1.75} />
          </div>
          <h1 className="font-serif text-4xl text-ink mb-2">WonderWord</h1>
          <p className="text-ink-2/70 text-sm tracking-wide uppercase font-sans">
            Immersion Littéraire &amp; Phonétique Vivante
          </p>
        </div>

        {/* Notice après envoi d'email d'inscription */}
        {verificationNotice && (
          <div className="text-center space-y-4 py-2">
            <div className="w-16 h-16 bg-sauge/10 rounded-full flex items-center justify-center mx-auto text-sauge">
              <MailCheck size={32} />
            </div>
            <h2 className="font-serif text-2xl text-ink">Vérifiez votre boîte mail</h2>
            <p className="text-sm text-ink-2 leading-relaxed">
              Un e-mail de confirmation a été envoyé à{' '}
              <strong className="text-ink font-semibold">{verificationNotice.email}</strong>.
            </p>
            {verificationNotice.verifyUrl && (
              <div className="p-3.5 bg-[#f4ecdc] border border-rule rounded-xl space-y-2.5 text-left">
                <p className="text-xs text-terre-ink font-semibold">Lien direct d’activation :</p>
                <a
                  href={verificationNotice.verifyUrl}
                  className="block text-center text-xs bg-prune hover:bg-prune-2 text-white font-medium px-4 py-2.5 rounded-full transition-colors"
                >
                  Confirmer mon adresse e-mail et entrer
                </a>
                {pendingSession && (
                  <button
                    type="button"
                    onClick={() => onAuthSuccess(pendingSession.token, pendingSession.user)}
                    className="w-full text-center text-xs bg-sauge hover:bg-sauge-2 text-white font-medium px-4 py-2 rounded-full transition-colors cursor-pointer"
                  >
                    Entrer directement comme « {pendingSession.user.displayName} »
                  </button>
                )}
              </div>
            )}
            <div className="pt-4 border-t border-terre/10">
              <button
                type="button"
                onClick={() => {
                  setVerificationNotice(null);
                  setMode('login');
                }}
                className="text-xs text-ink-2 underline hover:text-ink font-medium"
              >
                Retour à la connexion
              </button>
            </div>
          </div>
        )}

        {/* Notice après demande de mot de passe oublié */}
        {forgotNotice && (
          <div className="text-center space-y-4 py-2">
            <div className="w-16 h-16 bg-terre/10 rounded-full flex items-center justify-center mx-auto text-terre">
              <KeySquare size={32} />
            </div>
            <h2 className="font-serif text-2xl text-ink">E-mail de récupération envoyé</h2>
            <p className="text-sm text-ink-2 leading-relaxed">
              Si un compte est associé à <strong className="text-ink font-semibold">{forgotNotice.email}</strong>, un lien sécurisé de réinitialisation vous a été envoyé.
            </p>
            {forgotNotice.resetUrl && (
              <div className="p-3 bg-[#f4ecdc] border border-rule rounded-xl space-y-2 text-left">
                <p className="text-xs text-terre-ink font-semibold">Lien direct de réinitialisation :</p>
                <a
                  href={forgotNotice.resetUrl}
                  className="block text-center text-xs bg-terre hover:bg-terre-ink text-white font-medium px-4 py-2.5 rounded-full transition-colors"
                >
                  Choisir un nouveau mot de passe maintenant
                </a>
              </div>
            )}
            <div className="pt-4 border-t border-terre/10">
              <button
                type="button"
                onClick={() => {
                  setForgotNotice(null);
                  setMode('login');
                }}
                className="text-xs text-ink-2 underline hover:text-ink font-medium"
              >
                Retour à la connexion
              </button>
            </div>
          </div>
        )}

        {/* Formulaire standard (Login, Register, Forgot, Reset) */}
        {!verificationNotice && !forgotNotice && (
          <>
            {/* Onglets (uniquement pour login et register) */}
            {(mode === 'login' || mode === 'register') && (
              <div className="flex border-b border-terre/20 mb-6">
                <button
                  type="button"
                  className={`flex-1 pb-3 text-sm font-medium transition-colors relative ${
                    mode === 'login' ? 'text-prune' : 'text-ink-2 hover:text-ink'
                  }`}
                  onClick={() => setMode('login')}
                >
                  Se connecter
                  {mode === 'login' && (
                    <span className="absolute bottom-0 left-0 w-full h-0.5 bg-prune rounded-t-full" />
                  )}
                </button>
                <button
                  type="button"
                  className={`flex-1 pb-3 text-sm font-medium transition-colors relative ${
                    mode === 'register' ? 'text-prune' : 'text-ink-2 hover:text-ink'
                  }`}
                  onClick={() => setMode('register')}
                >
                  S'inscrire
                  {mode === 'register' && (
                    <span className="absolute bottom-0 left-0 w-full h-0.5 bg-prune rounded-t-full" />
                  )}
                </button>
              </div>
            )}

            {/* En-tête pour le mode Mot de passe oublié */}
            {mode === 'forgot' && (
              <div className="text-center mb-6">
                <h2 className="font-serif text-2xl text-ink mb-1">Mot de passe oublié</h2>
                <p className="text-xs text-ink-2">
                  Recevez un lien sécurisé pour redéfinir votre mot de passe.
                </p>
              </div>
            )}

            {/* En-tête pour le mode Réinitialisation */}
            {mode === 'reset' && (
              <div className="text-center mb-6">
                <h2 className="font-serif text-2xl text-ink mb-1">Nouveau mot de passe</h2>
                <p className="text-xs text-ink-2">
                  Choisissez un nouveau mot de passe d'au moins 8 caractères.
                </p>
              </div>
            )}

            {error && (
              <div className="mb-6 p-3 bg-prune/5 border border-prune/20 rounded-lg text-prune text-sm space-y-2">
                <p>{error}</p>
                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('forgot');
                    }}
                    className="text-xs text-terre underline hover:text-prune font-semibold block"
                  >
                    Demander un nouveau lien de réinitialisation →
                  </button>
                )}
              </div>
            )}

            {successMessage && (
              <div className="mb-6 p-3 bg-sauge/10 border border-sauge/30 rounded-lg text-sauge text-sm">
                {successMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Nom d'utilisateur (Register) */}
              {mode === 'register' && (
                <div>
                  <div className="relative flex items-center">
                    <UserIcon className="absolute left-3 text-terre/50" size={18} />
                    <input
                      type="text"
                      placeholder="Nom d'utilisateur"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full bg-[#FDFBF7] border border-terre/20 rounded-xl py-3 pl-10 pr-4 text-ink focus:outline-none focus:border-prune/50 focus:ring-1 focus:ring-prune/50 transition-all placeholder:text-terre/40"
                    />
                  </div>
                  {fieldErrors.displayName && (
                    <p className="text-prune text-xs mt-1.5 ml-1">{fieldErrors.displayName}</p>
                  )}
                </div>
              )}

              {/* Email (Login, Register, Forgot) */}
              {mode !== 'reset' && (
                <div>
                  <div className="relative flex items-center">
                    <Mail className="absolute left-3 text-terre/50" size={18} />
                    <input
                      type="email"
                      placeholder="Adresse email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#FDFBF7] border border-terre/20 rounded-xl py-3 pl-10 pr-4 text-ink focus:outline-none focus:border-prune/50 focus:ring-1 focus:ring-prune/50 transition-all placeholder:text-terre/40"
                    />
                  </div>
                  {fieldErrors.email && (
                    <p className="text-prune text-xs mt-1.5 ml-1">{fieldErrors.email}</p>
                  )}
                </div>
              )}

              {/* Mot de passe (Login, Register, Reset) */}
              {mode !== 'forgot' && (
                <div>
                  <div className="relative flex items-center">
                    <Lock className="absolute left-3 text-terre/50" size={18} />
                    <input
                      type="password"
                      placeholder={mode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-[#FDFBF7] border border-terre/20 rounded-xl py-3 pl-10 pr-4 text-ink focus:outline-none focus:border-prune/50 focus:ring-1 focus:ring-prune/50 transition-all placeholder:text-terre/40"
                    />
                  </div>
                  {fieldErrors.password && (
                    <p className="text-prune text-xs mt-1.5 ml-1">{fieldErrors.password}</p>
                  )}

                  {/* Lien Mot de passe oublié */}
                  {mode === 'login' && (
                    <div className="flex justify-end pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setFieldErrors({});
                          setMode('forgot');
                        }}
                        className="text-xs text-terre hover:text-prune underline transition-colors"
                      >
                        Mot de passe oublié ?
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Confirmer le mot de passe (Register, Reset) */}
              {(mode === 'register' || mode === 'reset') && (
                <div>
                  <div className="relative flex items-center">
                    <Lock className="absolute left-3 text-terre/50" size={18} />
                    <input
                      type="password"
                      placeholder="Confirmer le mot de passe"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full bg-[#FDFBF7] border border-terre/20 rounded-xl py-3 pl-10 pr-4 text-ink focus:outline-none focus:border-prune/50 focus:ring-1 focus:ring-prune/50 transition-all placeholder:text-terre/40"
                    />
                  </div>
                  {fieldErrors.confirmPassword && (
                    <p className="text-prune text-xs mt-1.5 ml-1">{fieldErrors.confirmPassword}</p>
                  )}
                </div>
              )}

              {/* Bouton d'action */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-prune hover:bg-prune-2 text-white rounded-full py-3.5 mt-2 font-medium tracking-wide transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center"
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Chargement...
                  </span>
                ) : (
                  mode === 'login' ? 'Se connecter' :
                  mode === 'register' ? 'Créer mon compte' :
                  mode === 'forgot' ? 'Envoyer le lien de réinitialisation' :
                  'Enregistrer le nouveau mot de passe'
                )}
              </button>

              {/* Séparateur et Connexion Google (Login & Register) */}
              {(mode === 'login' || mode === 'register') && (
                <div className="pt-2 space-y-4">
                  <div className="relative my-3">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-terre/20" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-[#FAF7F2] px-3 text-ink-3 font-medium">ou</span>
                    </div>
                  </div>

                  <div className="flex justify-center w-full min-h-[44px]">
                    <div id="googleSignInBtn" className="flex justify-center w-full" />
                  </div>
                </div>
              )}

              {/* Bouton retour si mode forgot */}
              {mode === 'forgot' && (
                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setFieldErrors({});
                      setMode('login');
                    }}
                    className="text-xs text-ink-2 underline hover:text-ink font-medium"
                  >
                    Retour à la connexion
                  </button>
                </div>
              )}
            </form>

            {/* Accès évaluateur rapide : nom uniquement, sans mot de passe, session temporaire 48 h */}
            {mode === 'login' && (
              <form
                onSubmit={handleEvaluatorAccess}
                className="mt-6 pt-5 border-t border-rule space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sauge flex items-center gap-1.5">
                    <GraduationCap size={15} />
                    Accès évaluateur · Sans mot de passe
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sauge-wash text-sauge whitespace-nowrap flex-shrink-0">
                    Temporaire 48 h
                  </span>
                </div>
                <p className="text-[11.5px] text-ink-2 leading-snug m-0">
                  Indiquez simplement votre nom pour ouvrir un espace isolé (0 livre, 0 carte), sans
                  inscription ni mot de passe.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    placeholder="Votre nom (ex. Prof. Martin)"
                    value={evaluatorName}
                    onChange={(e) => {
                      setEvaluatorName(e.target.value);
                      if (evaluatorError) setEvaluatorError(null);
                    }}
                    className="flex-1 min-w-0 bg-paper-warm border border-rule rounded-xl px-3.5 py-2.5 text-sm text-ink outline-none focus:border-sauge transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={evaluatorLoading || isLoading}
                    className="bg-sauge hover:bg-sauge-2 text-white text-xs font-bold px-4 py-2.5 rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 flex-shrink-0"
                  >
                    <span>{evaluatorLoading ? 'Ouverture…' : 'Entrer'}</span>
                    {!evaluatorLoading && <ArrowRight size={14} />}
                  </button>
                </div>
                {evaluatorError && (
                  <p role="alert" className="text-xs font-semibold text-terre-ink m-0">
                    {evaluatorError}
                  </p>
                )}
              </form>
            )}
          </>
        )}

        <div className="mt-6 pt-3 border-t border-rule-soft flex items-center justify-center gap-3 text-[11px] text-ink-3">
          <a href="/privacy.html" className="hover:text-prune underline transition-colors">
            Confidentialité
          </a>
          <span aria-hidden="true">·</span>
          <a href="/terms.html" className="hover:text-prune underline transition-colors">
            Conditions d’utilisation
          </a>
        </div>
      </div>
    </div>
  );
}
