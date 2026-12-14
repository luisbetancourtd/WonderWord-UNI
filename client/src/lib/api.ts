const API_BASE = '/api';

/** Événement émis quand le serveur refuse le jeton (expiré ou révoqué) : App déconnecte proprement. */
export const SESSION_EXPIRED_EVENT = 'wonderword:session-expired';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Routes où un 401 signifie « identifiants refusés », pas « session expirée ».
const AUTH_ENTRY_ROUTES = ['/auth/login', '/auth/register', '/auth/google', '/auth/forgot-password', '/auth/reset-password', '/auth/verify-email'];

export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('wonderword_token');
  // Never set Content-Type for FormData: the browser must add the multipart
  // boundary itself, otherwise Fastify cannot parse the upload.
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    // « Failed to fetch » (anglais, opaque) remplacé par un message utile à l'apprenant.
    throw new ApiError(0, 'Connexion au serveur impossible. Vérifiez votre réseau puis réessayez.');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail =
      typeof body?.detail === 'string'
        ? body.detail
        : Array.isArray(body?.detail)
          ? body.detail.map((item: { msg?: string }) => item?.msg).filter(Boolean).join(', ')
          : undefined;

    if (
      response.status === 401 &&
      token &&
      !AUTH_ENTRY_ROUTES.some((route) => path.startsWith(route))
    ) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }

    const fallback =
      response.status === 502 || response.status === 503 || response.status === 504
        ? 'Le serveur redémarre ou est momentanément indisponible. Réessayez dans quelques secondes.'
        : 'Erreur inconnue';
    throw new ApiError(response.status, body?.message || body?.error || detail || fallback);
  }

  // Certaines réponses peuvent être vides (204) : ne pas faire échouer l'appelant.
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}
