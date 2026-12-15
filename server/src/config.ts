export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  host: '0.0.0.0',
  appUrl: process.env.APP_URL || 'https://wonderword.luisbetancourt.fr',
  jwtSecret: process.env.JWT_SECRET || 'wonderword-dev-secret-change-in-production',
  // Renvoyer le lien de réinitialisation dans la réponse HTTP (uniquement en développement local)
  exposeAuthLinks:
    process.env.EXPOSE_AUTH_LINKS === 'true' ||
    (process.env.EXPOSE_AUTH_LINKS !== 'false' && process.env.NODE_ENV !== 'production'),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '231091449511-64p32fnt4eao3gm9qjvq8c0fgpfhqpub.apps.googleusercontent.com',
  resendApiKey: process.env.RESEND_API_KEY || '',
  fromEmail: process.env.RESEND_FROM_EMAIL || 'WonderWord <onboarding@resend.dev>',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  // gemini-2.5-flash-preview-tts takes ~40 s per sentence (beyond the 28 s
  // timeout) and 2.x models are closed to new keys: an old value left in a
  // server .env is replaced by the current fast TTS model.
  geminiTtsModel: (() => {
    const configured = (process.env.GEMINI_TTS_MODEL || '').trim();
    return configured && !/^gemini-2\./.test(configured) ? configured : 'gemini-3.8-flash-tts';
  })(),
  ttsCacheDir: process.env.TTS_CACHE_DIR || '/app/tts-cache',
  phoneticsServiceUrl: process.env.PHONETICS_SERVICE_URL || 'http://localhost:8001',
  database: {
    url: process.env.DATABASE_URL || 'postgresql://wonderword:wonderword@postgres:5432/wonderword',
  },
} as const;
