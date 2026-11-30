import React, { useState, useEffect } from 'react';
import { BookOpen, Mail, Lock, User as UserIcon, KeyRound, MailCheck, KeySquare } from 'lucide-react';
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
  const [pendingSession, setPendingSession] = useState<{ token: string; user: User } | null>(null);
  const [resetDbMessage, setResetDbMessage] = useState<string | null>(null);
  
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
          google.accounts.id.renderButton(btnContainer, {
            theme: 'outline',
            size: 'large',
            type: 'standard',
            shape: 'pill',
            text: 'continue_with',
            logo_alignment: 'left',
            width: 320,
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

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#FDFBF7] text-ink relative p-6">
      {/* Texture de papier en fond */}
      <div 
        className="absolute inset-0 opacity-40 pointer-events-none mix-blend-multiply"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`
        }}
      />
      
      <div className="w-full max-w-md bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-terre/10 p-8 relative z-10">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-prune/5 rounded-full flex items-center justify-center mb-4 text-prune">
            <BookOpen size={32} strokeWidth={1.5} />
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
              <div className="p-3.5 bg-[#f4ecdc]/70 border border-terre/20 rounded-xl space-y-2.5 text-left">
                <p className="text-xs text-terre font-semibold">Accès Direct Évaluateur / Test Immédiat :</p>
                <a
                  href={verificationNotice.verifyUrl}
                  className="block text-center text-xs bg-prune hover:bg-prune-2 text-white font-medium px-4 py-2.5 rounded-full transition-colors"
                >
                  Valider l'email et entrer dans l'application
                </a>
                {pendingSession && (
                  <button
                    type="button"
                    onClick={() => onAuthSuccess(pendingSession.token, pendingSession.user)}
                    className="w-full text-center text-xs bg-sauge hover:bg-sauge-2 text-white font-medium px-4 py-2 rounded-full transition-colors cursor-pointer"
                  >
                    Entrer immédiatement en tant que « {pendingSession.user.displayName} »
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
              <div className="p-3 bg-[#f4ecdc]/70 border border-terre/20 rounded-xl space-y-2 text-left">
                <p className="text-xs text-terre font-semibold">Accès Direct Évaluateur / Simulation :</p>
                <a
                  href={forgotNotice.resetUrl}
                  className="block text-center text-xs bg-terre hover:bg-terre-ink text-white font-medium px-4 py-2.5 rounded-full transition-colors"
                >
                  Réinitialiser le mot de passe immédiatement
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

            {/* Accès démo évaluateur sur le login */}
            {mode === 'login' && (
              <div className="mb-5 p-3.5 bg-[#f4ecdc]/70 border border-terre/20 rounded-xl text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-prune flex items-center gap-1.5">
                    <KeyRound size={14} className="text-terre" /> Accès Démo Évaluateur (Paris 8)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('luis@paris8.fr');
                      setPassword('WonderWord2026!');
                    }}
                    className="text-[11px] font-semibold underline text-terre hover:text-prune transition-colors"
                  >
                    Remplir
                  </button>
                </div>
                <p className="text-ink-2 font-mono text-[11px] leading-relaxed">
                  <span className="text-ink/60">Email :</span> luis@paris8.fr<br />
                  <span className="text-ink/60">Mot de passe :</span> WonderWord2026!
                </p>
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

                  {/* Outil de test : Vider les comptes utilisateurs pour tester Register / Login / Google depuis zéro */}
                  <div className="pt-4 mt-2 border-t border-terre/15 text-center space-y-1.5">
                    {resetDbMessage && (
                      <p className="text-[11.5px] font-semibold text-sauge">{resetDbMessage}</p>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          setResetDbMessage(null);
                          const res = await apiFetch<{ message: string; deletedUsers: number }>(
                            '/auth/reset-users',
                            { method: 'POST' }
                          );
                          localStorage.removeItem('wonderword_token');
                          setResetDbMessage(
                            `Base vidée (${res.deletedUsers} compte(s) supprimé(s)). Prêt pour vos tests !`
                          );
                        } catch {
                          setResetDbMessage('Erreur lors de la réinitialisation.');
                        }
                      }}
                      className="text-[11px] text-ink-3 hover:text-terre underline transition-colors cursor-pointer"
                    >
                      Vider les comptes utilisateurs (Reset DB pour tester Register / Google)
                    </button>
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
          </>
        )}
      </div>
    </div>
  );
}
