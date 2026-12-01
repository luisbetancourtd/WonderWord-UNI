/**
 * Implémentation authentique de l'algorithme FSRS-4.5 (Free Spaced Repetition Scheduler)
 * Référence scientifique : Jarrett Ye (2024), modèle DSR (Difficulty, Stability, Retrievability)
 * avec courbe d'oubli en loi de puissance : R(t, S) = (1 + (19/81) * (t / S))^(-0.5)
 */

export type FsrsRating = 1 | 2 | 3 | 4; // 1 = À revoir (Again), 2 = Difficile (Hard), 3 = Bien (Good), 4 = Facile (Easy)
export type CardStatus = 'new' | 'learning' | 'review' | 'mastered';

export interface FsrsCardState {
  status: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastReview: Date | null;
  nextReview: Date;
}

export interface FsrsReviewOutcome {
  status: CardStatus;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastReview: Date;
  nextReview: Date;
  intervalLabel: string;
  promotedToMastered: boolean;
}

export interface FsrsSchedulePreview {
  1: { label: string; nextReview: string; scheduledDays: number };
  2: { label: string; nextReview: string; scheduledDays: number };
  3: { label: string; nextReview: string; scheduledDays: number };
  4: { label: string; nextReview: string; scheduledDays: number };
}

// 17 paramètres canoniques FSRS-4.5 entraînés sur des millions de révisions
const W = [
  0.4872, // w0: S0(Again)
  1.4003, // w1: S0(Hard)
  3.7145, // w2: S0(Good)
  13.8206, // w3: S0(Easy)
  5.1618, // w4: D0 base
  1.2298, // w5: D0 rating slope
  0.8975, // w6: D update factor
  0.031, // w7: D mean reversion weight
  1.6474, // w8: S recall factor
  0.1367, // w9: S decay exponent
  1.0461, // w10: R bonus exponent
  2.1072, // w11: S forget factor
  0.0793, // w12: D forget exponent
  0.3246, // w13: S forget exponent
  1.587, // w14: R forget exponent
  0.2272, // w15: Hard penalty
  2.8755, // w16: Easy bonus
] as const;

const DECAY = -0.5;
const FACTOR = 19 / 81; // Garantit exactement R(S, S) = 0.90
const REQUEST_RETENTION = 0.9;
const MAX_INTERVAL_DAYS = 365;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Probabilité de rappel R(t, S) en pourcentage [0..100]
 */
export function computeRetrievability(
  card: Pick<FsrsCardState, 'status' | 'stability' | 'lastReview'>,
  now: Date = new Date()
): number {
  if (card.status === 'mastered' && card.stability <= 0) return 99;
  if (!card.lastReview || card.stability <= 0) return 0;

  const elapsedDays = Math.max(0, (now.getTime() - card.lastReview.getTime()) / MS_PER_DAY);
  const r = Math.pow(1 + FACTOR * (elapsedDays / Math.max(0.01, card.stability)), DECAY);
  return Math.round(clamp(r, 0, 1) * 100);
}

/**
 * Intervalle optimal en jours pour atteindre la rétention cible REQUEST_RETENTION (90%)
 */
function nextIntervalDays(stability: number, retention = REQUEST_RETENTION): number {
  const raw = (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  return clamp(Math.round(raw), 1, MAX_INTERVAL_DAYS);
}

function initStability(rating: FsrsRating): number {
  return Math.max(0.1, W[rating - 1]);
}

function initDifficulty(rating: FsrsRating): number {
  return clamp(W[4] - (rating - 3) * W[5], 1, 10);
}

function nextDifficulty(d: number, rating: FsrsRating): number {
  const d0Easy = initDifficulty(3);
  const nextD = d - W[6] * (rating - 3);
  // Retour à la moyenne (mean reversion) pour éviter la dérive infinie
  return clamp(W[7] * d0Easy + (1 - W[7]) * nextD, 1, 10);
}

function nextRecallStability(d: number, s: number, r: number, rating: FsrsRating): number {
  const hardPenalty = rating === 2 ? W[15] : 1;
  const easyBonus = rating === 4 ? W[16] : 1;
  const growth =
    Math.exp(W[8]) *
    (11 - d) *
    Math.pow(s, -W[9]) *
    (Math.exp((1 - r) * W[10]) - 1) *
    hardPenalty *
    easyBonus;
  return Math.max(0.1, s * (1 + growth));
}

function nextForgetStability(d: number, s: number, r: number): number {
  return Math.max(
    0.1,
    W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14])
  );
}

/**
 * Formate un intervalle de révision en français naturel (ex. "10 min", "12 h", "4 j", "1,5 mois")
 */
export function formatIntervalFr(days: number): string {
  if (days <= 0) return 'Maintenant';
  const minutes = Math.round(days * 24 * 60);
  if (minutes < 60) {
    return `${Math.max(1, minutes)} min`;
  }
  const hours = Math.round(days * 24);
  if (hours < 24) {
    return `${hours} h`;
  }
  const roundedDays = Math.round(days);
  if (roundedDays < 30) {
    return `${roundedDays} j`;
  }
  if (roundedDays < 365) {
    const months = Math.round((roundedDays / 30) * 10) / 10;
    return `${String(months).replace('.', ',')} mois`;
  }
  const years = Math.round((roundedDays / 365) * 10) / 10;
  return `${String(years).replace('.', ',')} an${years >= 2 ? 's' : ''}`;
}

/**
 * Calcule le nouvel état FSRS après une révision (rating 1..4)
 */
export function applyFsrsReview(
  card: FsrsCardState,
  rating: FsrsRating,
  now: Date = new Date()
): FsrsReviewOutcome {
  const isFirstReview = card.reps === 0 || card.status === 'new' || card.stability <= 0;
  const elapsedDays = card.lastReview
    ? Math.max(0, (now.getTime() - card.lastReview.getTime()) / MS_PER_DAY)
    : 0;

  let stability: number;
  let difficulty: number;
  let scheduledDays: number;
  let nextReview: Date;
  let reps = card.reps;
  let lapses = card.lapses;
  let status: CardStatus;

  if (isFirstReview) {
    stability = initStability(rating);
    difficulty = initDifficulty(rating);
    reps = rating === 1 ? 0 : 1;
    lapses = rating === 1 ? card.lapses + 1 : card.lapses;

    if (rating === 1) {
      // À revoir : réapparaît dans 10 minutes dans la session
      scheduledDays = 10 / (24 * 60);
      nextReview = new Date(now.getTime() + 10 * MS_PER_MINUTE);
      status = 'learning';
    } else if (rating === 2) {
      // Difficile : réapparaît dans 12 heures
      scheduledDays = 0.5;
      nextReview = new Date(now.getTime() + 12 * 60 * MS_PER_MINUTE);
      status = 'learning';
    } else if (rating === 3) {
      // Bien : intervalle initial FSRS (~1 à 4 jours)
      scheduledDays = Math.max(1, nextIntervalDays(stability));
      nextReview = new Date(now.getTime() + scheduledDays * MS_PER_DAY);
      status = 'review';
    } else {
      // Facile : intervalle initial étendu
      scheduledDays = Math.max(4, nextIntervalDays(stability));
      nextReview = new Date(now.getTime() + scheduledDays * MS_PER_DAY);
      status = 'review';
    }
  } else {
    const prevS = Math.max(0.1, card.stability);
    const prevD = clamp(card.difficulty || 5.0, 1, 10);
    const r = Math.pow(1 + FACTOR * (elapsedDays / prevS), DECAY);
    difficulty = nextDifficulty(prevD, rating);

    if (rating === 1) {
      // Oubli (Lapse) : recalcul de stabilité post-oubli et réapprentissage rapide (10 min)
      stability = nextForgetStability(difficulty, prevS, r);
      lapses = card.lapses + 1;
      scheduledDays = 10 / (24 * 60);
      nextReview = new Date(now.getTime() + 10 * MS_PER_MINUTE);
      status = 'learning';
    } else {
      // Rappel réussi (Difficile / Bien / Facile)
      stability = nextRecallStability(difficulty, prevS, r, rating);
      reps = card.reps + 1;

      const baseInterval = nextIntervalDays(stability);
      if (rating === 2) {
        scheduledDays = Math.max(1, Math.min(baseInterval, Math.max(1, Math.round(prevS * 1.2))));
      } else if (rating === 3) {
        scheduledDays = Math.max(1, baseInterval);
      } else {
        scheduledDays = Math.max(baseInterval + 1, Math.round(baseInterval * 1.25));
      }

      nextReview = new Date(now.getTime() + scheduledDays * MS_PER_DAY);
      // Promotion automatique au statut "mastered" si la stabilité dépasse 21 jours et >= 4 rappels réussis
      status = stability >= 21 && reps >= 4 ? 'mastered' : 'review';
    }
  }

  const promotedToMastered = status === 'mastered' && card.status !== 'mastered';

  return {
    status,
    stability: round2(stability),
    difficulty: round2(difficulty),
    elapsedDays: round2(elapsedDays),
    scheduledDays: round2(scheduledDays),
    reps,
    lapses,
    lastReview: now,
    nextReview,
    intervalLabel: formatIntervalFr(scheduledDays),
    promotedToMastered,
  };
}

/**
 * Calcule l'aperçu des 4 boutons FSRS avant que l'utilisateur ne réponde
 */
export function previewFsrsSchedule(
  card: FsrsCardState,
  now: Date = new Date()
): FsrsSchedulePreview {
  const r1 = applyFsrsReview(card, 1, now);
  const r2 = applyFsrsReview(card, 2, now);
  const r3 = applyFsrsReview(card, 3, now);
  const r4 = applyFsrsReview(card, 4, now);

  return {
    1: {
      label: r1.intervalLabel,
      nextReview: r1.nextReview.toISOString(),
      scheduledDays: r1.scheduledDays,
    },
    2: {
      label: r2.intervalLabel,
      nextReview: r2.nextReview.toISOString(),
      scheduledDays: r2.scheduledDays,
    },
    3: {
      label: r3.intervalLabel,
      nextReview: r3.nextReview.toISOString(),
      scheduledDays: r3.scheduledDays,
    },
    4: {
      label: r4.intervalLabel,
      nextReview: r4.nextReview.toISOString(),
      scheduledDays: r4.scheduledDays,
    },
  };
}

/**
 * Enrichit une carte Prisma avec ses métriques FSRS temps réel pour le frontend
 */
export function enrichVocabularyCard<T extends FsrsCardState>(
  card: T,
  now: Date = new Date()
) {
  const retrievability = computeRetrievability(card, now);
  const isDue =
    card.status !== 'mastered' &&
    (!card.nextReview || new Date(card.nextReview).getTime() <= now.getTime());
  const schedulePreview = previewFsrsSchedule(card, now);

  return {
    ...card,
    retrievability,
    isDue,
    schedulePreview,
  };
}
