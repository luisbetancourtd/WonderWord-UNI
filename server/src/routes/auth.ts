import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/email.js';
import { config } from '../config.js';

export default async function authRoutes(server: FastifyInstance) {
  // Inscription avec génération de jeton de confirmation et envoi d'email
  server.post('/register', async (request, reply) => {
    const { email: rawEmail, password, displayName: rawDisplayName, nativeLang, targetLang } = request.body as any;

    const email = rawEmail ? String(rawEmail).trim().toLowerCase() : '';
    const displayName = rawDisplayName ? String(rawDisplayName).trim() : '';

    if (!email || !password || !displayName) {
      return reply.status(400).send({ message: 'Données manquantes' });
    }

    if (!/^\S+@\S+\.\S+$/.test(email) || email.endsWith('@temp.wonderword.local')) {
      return reply.status(400).send({ message: 'Format email invalide' });
    }

    if (typeof password !== 'string' || password.length < 8) {
      return reply.status(400).send({ message: 'Le mot de passe doit contenir au moins 8 caractères' });
    }

    const existingUser = await server.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return reply.status(409).send({ message: 'Cet email est déjà utilisé' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const isSpecialDemo = email === 'luis@paris8.fr';

    const user = await server.prisma.user.create({
      data: {
        email,
        passwordHash,
        displayName,
        nativeLang: nativeLang || 'fr',
        targetLang: targetLang || 'de',
        isVerified: isSpecialDemo, // Compte démo enseignant pré-validé
        verifyToken: isSpecialDemo ? null : verifyToken,
      },
    });

    // Toujours envoyer l'e-mail de notification d'inscription à l'adresse utilisée
    const emailResult = await sendVerificationEmail(
      email,
      displayName,
      isSpecialDemo ? null : verifyToken,
      'email'
    );
    const emailSent = emailResult.success;
    const verifyUrl = emailResult.verifyUrl;

    const token = server.jwt.sign({ id: user.id, email: user.email });

    return {
      token,
      emailSent,
      verifyUrl, // Fourni pour test direct / évaluation si besoin
      providerNote: emailResult.providerNote,
      message: emailSent
        ? `Compte créé ! Un e-mail de confirmation d'inscription a été envoyé à ${email}.`
        : 'Compte créé ! Veuillez valider votre compte via le lien direct.',
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        nativeLang: user.nativeLang,
        targetLang: user.targetLang,
        avatarUrl: user.avatarUrl,
        isVerified: user.isVerified,
      },
    };
  });

  // Validation d'adresse email via jeton
  server.get('/verify-email', async (request, reply) => {
    const { token } = request.query as { token?: string };

    if (!token) {
      return reply.status(400).send({ message: 'Jeton de validation manquant' });
    }

    const user = await server.prisma.user.findFirst({
      where: { verifyToken: token },
    });

    if (!user) {
      return reply.status(404).send({ message: 'Jeton invalide ou déjà utilisé' });
    }

    const updatedUser = await server.prisma.user.update({
      where: { id: user.id },
      data: {
        isVerified: true,
        verifyToken: null,
      },
    });

    const jwtToken = server.jwt.sign({ id: updatedUser.id, email: updatedUser.email });

    return {
      success: true,
      token: jwtToken,
      message: 'Votre adresse email a été confirmée avec succès !',
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        displayName: updatedUser.displayName,
        nativeLang: updatedUser.nativeLang,
        targetLang: updatedUser.targetLang,
        avatarUrl: updatedUser.avatarUrl,
        isVerified: true,
      },
    };
  });

  // Connexion standard
  server.post('/login', async (request, reply) => {
    const { email: rawEmail, password } = request.body as any;
    const email = rawEmail ? String(rawEmail).trim().toLowerCase() : '';

    if (!email || !password) {
      return reply.status(400).send({ message: 'Données manquantes' });
    }

    const user = await server.prisma.user.findUnique({ where: { email } });
    if (!user) {
      return reply.status(401).send({ message: 'Identifiants invalides' });
    }

    if (!user.passwordHash) {
      return reply.status(401).send({ message: 'Ce compte utilise la connexion Google. Veuillez vous connecter avec Google.' });
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      return reply.status(401).send({ message: 'Identifiants invalides' });
    }

    const token = server.jwt.sign({ id: user.id, email: user.email });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        nativeLang: user.nativeLang,
        targetLang: user.targetLang,
        avatarUrl: user.avatarUrl,
        isVerified: user.isVerified,
      },
    };
  });

  // Profil de l'utilisateur connecté
  server.get('/me', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string; email: string };
    const user = await server.prisma.user.findUnique({ where: { id: decoded.id } });

    if (!user) {
      return reply.status(401).send({ message: 'Utilisateur introuvable' });
    }

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      nativeLang: user.nativeLang,
      targetLang: user.targetLang,
      avatarUrl: user.avatarUrl,
      isVerified: user.isVerified,
    };
  });

  // Mise à jour du profil
  server.put('/me', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string; email: string };
    const { displayName, nativeLang, targetLang } = (request.body || {}) as Record<string, unknown>;

    // Valeurs contrôlées : un nom affiché vide, trop long ou une langue inconnue
    // casseraient l'affichage (TopBar, tableau de bord) et le choix des corpus.
    const NATIVE_LANGS = ['fr', 'de', 'es', 'en'];
    const TARGET_LANGS = ['fr', 'de'];
    const cleanName =
      typeof displayName === 'string' ? displayName.replace(/\s+/g, ' ').trim() : undefined;
    if (displayName !== undefined && (!cleanName || cleanName.length > 60)) {
      return reply
        .status(400)
        .send({ message: 'Le nom affiché doit contenir entre 1 et 60 caractères.' });
    }
    if (nativeLang !== undefined && !NATIVE_LANGS.includes(String(nativeLang))) {
      return reply.status(400).send({ message: 'Langue de référence non prise en charge.' });
    }
    if (targetLang !== undefined && !TARGET_LANGS.includes(String(targetLang))) {
      return reply.status(400).send({ message: 'Langue cible non prise en charge.' });
    }

    const user = await server.prisma.user.update({
      where: { id: decoded.id },
      data: {
        ...(cleanName && { displayName: cleanName }),
        ...(nativeLang !== undefined && { nativeLang: String(nativeLang) }),
        ...(targetLang !== undefined && { targetLang: String(targetLang) }),
      },
    });

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      nativeLang: user.nativeLang,
      targetLang: user.targetLang,
      avatarUrl: user.avatarUrl,
      isVerified: user.isVerified,
    };
  });

  // Demande de réinitialisation de mot de passe (Mot de passe oublié)
  server.post('/forgot-password', async (request, reply) => {
    const { email } = request.body as any;

    if (!email) {
      return reply.status(400).send({ message: 'Adresse email requise' });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const user = await server.prisma.user.findUnique({ where: { email: cleanEmail } });

    // Pour la sécurité, on retourne un succès même si l'email n'existe pas (ou s'il s'agit d'un compte temporaire)
    if (!user || user.email.endsWith('@temp.wonderword.local')) {
      return {
        success: true,
        message: 'Si cette adresse email est enregistrée, un lien de réinitialisation a été envoyé.',
      };
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetExpires = new Date(Date.now() + 3600000); // Valable 1 heure

    await server.prisma.user.update({
      where: { id: user.id },
      data: {
        resetToken,
        resetExpires,
      },
    });

    const emailResult = await sendPasswordResetEmail(user.email, user.displayName, resetToken);

    // Sécurité : le lien de réinitialisation n'est JAMAIS renvoyé au navigateur en production,
    // sinon n'importe qui connaissant l'e-mail d'un compte pourrait en prendre le contrôle.
    return {
      success: true,
      emailSent: emailResult.success,
      ...(config.exposeAuthLinks ? { resetUrl: emailResult.resetUrl } : {}),
      message: 'Si cette adresse email est enregistrée, un lien de réinitialisation a été envoyé.',
    };
  });

  // Application du nouveau mot de passe
  server.post('/reset-password', async (request, reply) => {
    const { token, newPassword } = request.body as any;

    if (!token || !newPassword) {
      return reply.status(400).send({ message: 'Jeton ou nouveau mot de passe manquant' });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return reply.status(400).send({ message: 'Le mot de passe doit contenir au moins 8 caractères' });
    }

    const cleanToken = token.toString().trim();
    const user = await server.prisma.user.findFirst({
      where: {
        resetToken: cleanToken,
        resetExpires: {
          gt: new Date(),
        },
      },
    });

    if (!user) {
      return reply.status(400).send({
        message: 'Ce lien de réinitialisation est invalide ou a déjà été utilisé. Veuillez faire une nouvelle demande.',
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    const updatedUser = await server.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetToken: null,
        resetExpires: null,
      },
    });

    const jwtToken = server.jwt.sign({ id: updatedUser.id, email: updatedUser.email });

    return {
      success: true,
      token: jwtToken,
      message: 'Votre mot de passe a été mis à jour avec succès !',
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        displayName: updatedUser.displayName,
        nativeLang: updatedUser.nativeLang,
        targetLang: updatedUser.targetLang,
        avatarUrl: updatedUser.avatarUrl,
        isVerified: updatedUser.isVerified,
      },
    };
  });

  // Authentification Google OAuth (Google Identity Services)
  server.post('/google', async (request, reply) => {
    const { credential } = request.body as { credential?: string };

    if (!credential) {
      return reply.status(400).send({ message: 'Jeton Google requis' });
    }

    try {
      // 1. Valider le jeton auprès de l'API officielle Google
      const googleRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );

      if (!googleRes.ok) {
        return reply.status(401).send({ message: 'Jeton Google invalide ou expiré' });
      }

      const payload = (await googleRes.json()) as {
        sub?: string;
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        picture?: string;
        aud?: string;
      };

      if (!payload.sub || !payload.email) {
        return reply.status(400).send({ message: 'Données de profil Google incomplètes' });
      }

      // Ne jamais rattacher un compte à une adresse que Google n'a pas vérifiée
      if (payload.email_verified !== true && payload.email_verified !== 'true') {
        return reply.status(401).send({ message: 'Adresse e-mail Google non vérifiée' });
      }

      // Vérifier que le jeton s'adresse bien à notre Client ID
      if (payload.aud !== config.googleClientId) {
        return reply.status(401).send({ message: 'Client ID Google non reconnu' });
      }

      // 2. Rechercher l'utilisateur par googleId ou par email
      let user = await server.prisma.user.findFirst({
        where: {
          OR: [
            { googleId: payload.sub },
            { email: payload.email.toLowerCase() },
          ],
        },
      });

      let isNewGoogleUser = false;
      if (user) {
        // Mettre à jour l'identifiant Google, le nom s'il était générique, l'avatar et le statut vérifié
        user = await server.prisma.user.update({
          where: { id: user.id },
          data: {
            googleId: user.googleId || payload.sub,
            displayName: payload.name || user.displayName,
            avatarUrl: payload.picture || user.avatarUrl || null,
            isVerified: true, // Garanti par Google
          },
        });
      } else {
        isNewGoogleUser = true;
        // Créer automatiquement le compte avec le profil vérifié
        user = await server.prisma.user.create({
          data: {
            email: payload.email.toLowerCase(),
            googleId: payload.sub,
            displayName: payload.name || payload.email.split('@')[0],
            avatarUrl: payload.picture || null,
            isVerified: true,
            nativeLang: 'fr',
            targetLang: 'de',
          },
        });
      }

      // Envoyer un e-mail de bienvenue / notification d'inscription lors de la création via Google
      let emailSent = false;
      if (isNewGoogleUser) {
        const emailRes = await sendVerificationEmail(
          user.email,
          user.displayName,
          null,
          'google'
        );
        emailSent = emailRes.success;
      }

      // 3. Générer le jeton JWT WonderWord de session
      const token = server.jwt.sign({ id: user.id, email: user.email });

      return {
        token,
        emailSent,
        message: isNewGoogleUser
          ? `Inscription réussie avec Google ! Un e-mail de bienvenue a été envoyé à ${user.email}.`
          : 'Connexion réussie avec votre compte Google !',
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          nativeLang: user.nativeLang,
          targetLang: user.targetLang,
          avatarUrl: user.avatarUrl,
          isVerified: user.isVerified,
        },
      };
    } catch (err) {
      server.log.error(err);
      return reply.status(500).send({ message: 'Erreur lors de la validation Google' });
    }
  });

  // Accès évaluateur : crée une session temporaire isolée (48 h) sans mot de passe ni e-mail.
  // Garde-fous : la route est publique, un script pourrait sinon créer des comptes sans fin.
  // Plafonds globaux (l'adresse IP n'est pas fiable derrière les deux proxys nginx) :
  // une classe entière peut entrer en même temps, une boucle automatique est arrêtée.
  const EVALUATOR_WINDOW_MS = 15 * 60 * 1000;
  const EVALUATOR_MAX_PER_WINDOW = 40;
  const EVALUATOR_MAX_ACTIVE = 300;
  let evaluatorCreations: number[] = [];

  server.post('/evaluator', async (request, reply) => {
    const now = Date.now();
    evaluatorCreations = evaluatorCreations.filter((t) => now - t < EVALUATOR_WINDOW_MS);
    if (evaluatorCreations.length >= EVALUATOR_MAX_PER_WINDOW) {
      const retryAfter = Math.ceil((EVALUATOR_WINDOW_MS - (now - evaluatorCreations[0])) / 1000);
      reply.header('Retry-After', String(retryAfter));
      return reply.status(429).send({
        message: `Trop d'ouvertures de sessions évaluateur en peu de temps. Réessayez dans ${Math.ceil(retryAfter / 60)} min.`,
      });
    }

    const { displayName: rawDisplayName } = (request.body as { displayName?: unknown }) || {};
    const displayName =
      typeof rawDisplayName === 'string'
        ? rawDisplayName.replace(/\s+/g, ' ').trim().slice(0, 60)
        : '';

    if (displayName.length < 2) {
      return reply.status(400).send({
        message: 'Veuillez indiquer votre prénom ou nom (au moins 2 caractères).',
      });
    }

    // Nettoyage opportuniste des sessions temporaires expirées (> 48 h)
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await server.prisma.user
      .deleteMany({
        where: {
          email: { endsWith: '@temp.wonderword.local' },
          createdAt: { lt: cutoff },
        },
      })
      .catch(() => {});
    // Textes personnels du Studio devenus orphelins (leur seul lecteur a été purgé)
    await server.prisma.book
      .deleteMany({
        where: {
          publisher: 'Atelier de Lecture & Studio Phonétique',
          createdAt: { lt: cutoff },
          userBooks: { none: {} },
        },
      })
      .catch(() => {});

    const activeTemp = await server.prisma.user.count({
      where: { email: { endsWith: '@temp.wonderword.local' } },
    });
    if (activeTemp >= EVALUATOR_MAX_ACTIVE) {
      return reply.status(503).send({
        message:
          "Le nombre maximal de sessions évaluateur est atteint. Réessayez plus tard ou créez un compte avec votre e-mail.",
      });
    }
    evaluatorCreations.push(now);

    const tempEmail = `eval-${crypto.randomBytes(6).toString('hex')}@temp.wonderword.local`;

    const user = await server.prisma.user.create({
      data: {
        email: tempEmail,
        passwordHash: null,
        displayName,
        nativeLang: 'fr',
        targetLang: 'de',
        isVerified: true,
      },
    });

    const token = server.jwt.sign(
      { id: user.id, email: user.email },
      { expiresIn: '48h' }
    );

    return {
      token,
      isTemporary: true,
      message: `Session évaluateur ouverte pour ${user.displayName} (valable 48 h).`,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        nativeLang: user.nativeLang,
        targetLang: user.targetLang,
        avatarUrl: user.avatarUrl,
        isVerified: user.isVerified,
      },
    };
  });

  // Réinitialiser uniquement les données d'apprentissage de l'utilisateur connecté (Mes Livres, annotations, cartes FSRS)
  server.delete('/me/data', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    await server.prisma.readerAnnotation.deleteMany({ where: { userId: decoded.id } });
    await server.prisma.vocabularyCard.deleteMany({ where: { userId: decoded.id } });
    await server.prisma.userBook.deleteMany({ where: { userId: decoded.id } });

    return {
      success: true,
      message: 'Vos données personnelles (livres, notes et cartes FSRS) ont été remises à zéro.',
    };
  });
}
