/**
 * Moteur phonologique de détection des liaisons françaises (Obligatoires & Standard littéraires)
 * Respecte :
 *  - Voyelles & h muet (ex: les‿hommes, un‿hiver, mon‿honneur)
 *  - Exclusion stricte du h aspiré (ex: les héros, un hasard, en haut, des huées)
 *  - Exclusion des mots à initiale consonantique élidée (l'océan, d'équipage, s'arrêter, qu'un)
 *  - Exclusion des liaisons interdites (après « et », devant « et »/« ou », « onze », « huit », « oui »,
 *    inversions sujet-verbe « avez-vous eu », adjectifs non suivis d'un nom, « cent un », ponctuation)
 */

export interface FrenchLiaisonResult {
  hasLiaison: boolean;
  phoneme?: '/z/' | '/n/' | '/t/' | '/v/' | '/ʁ/';
  ruleLabel?: string;
}

// ── 1. Dictionnaire complet des mots français à « h aspiré » (liaison INTERDITE) ──
const FRENCH_H_ASPIRE_ROOTS = new Set([
  'hache', 'hacher', 'hachette', 'hachis', 'hachoir', 'hachure',
  'hagard', 'hagarde', 'hagards', 'hagardes',
  'haie', 'haies', 'haillon', 'haillons',
  'haine', 'haines', 'haineux', 'haineuse', 'haineuses', 'haïr', 'hais', 'hait', 'haïssait', 'haïssent', 'haïssable',
  'hâle', 'hâlé', 'hâlée', 'haler', 'haletant', 'haletante', 'haleter', 'halète',
  'hall', 'halls', 'halle', 'halles', 'hallebarde', 'hallier', 'halliers',
  'halo', 'halos', 'halte', 'haltes',
  'hamac', 'hamacs', 'hamburger', 'hameau', 'hameaux', 'hampe', 'hamster',
  'hanche', 'hanches', 'handball', 'handicap', 'handicapé', 'handicapée', 'handicaper', 'handicaps',
  'hangar', 'hangars', 'hanneton', 'hanter', 'hante', 'hantent', 'hantait', 'hanté', 'hantée', 'hantise',
  'happer', 'happe', 'happé', 'haquenée', 'haquet',
  'harangue', 'harangues', 'haranguer', 'haras', 'harasser', 'harassé', 'harassée',
  'harceler', 'harcèle', 'harcelé', 'harcèlement',
  'harde', 'hardes', 'hardi', 'hardie', 'hardis', 'hardies', 'hardiesse', 'hardiment',
  'harem', 'harems', 'hareng', 'harengs', 'hargne', 'hargneux', 'hargneuse',
  'haricot', 'haricots', 'haridelle', 'harnais', 'harnacher', 'harpe', 'harpes', 'harpie', 'harpiste', 'harpon', 'harpons', 'harponner',
  'hasard', 'hasards', 'hasarder', 'hasardeux', 'hasardeuse', 'haschisch', 'hase',
  'hâte', 'hâter', 'hâtez', 'hâtait', 'hâté', 'hâtif', 'hâtive', 'hâtivement',
  'hauban', 'haubans', 'haubert',
  'hausse', 'hausses', 'hausser', 'haussements', 'haussement', 'haussait', 'haussé',
  'haut', 'haute', 'hauts', 'hautes', 'hautain', 'hautaine', 'hautains', 'hautaines', 'hautbois',
  'hautement', 'hauteur', 'hauteurs', 'hauturier', 'havane', 'hâve', 'hâves', 'havre', 'havres', 'havresac', 'hayon',
  'heaume', 'héler', 'hèle', 'hélé', 'hennir', 'hennit', 'hennissement', 'henri',
  'héraut', 'hérauts', 'hérisser', 'hérisse', 'hérissé', 'hérissée', 'hérisson', 'hérissons',
  'hernie', 'hernies', 'héron', 'hérons',
  'héros', // Attention : « héros » = h aspiré, mais « héroïne / héroïque / héroïsme » = h muet !
  'herse', 'herses', 'hêtre', 'hêtres',
  'heurt', 'heurts', 'heurter', 'heurte', 'heurtait', 'heurté', 'heurtée', 'heurtoir',
  'hibou', 'hiboux', 'hic', 'hideux', 'hideuse', 'hideuses', 'hideusement', 'hiérarchie', 'hiérarchique',
  'hippie', 'hippies', 'hisser', 'hisse', 'hissait', 'hissé', 'hissée', 'hit',
  'hocher', 'hoche', 'hochait', 'hoché', 'hochement', 'hochet', 'hockey',
  'holà', 'holding', 'hollande', 'hollandais', 'hollandaise', 'homard', 'homards',
  'hongre', 'hongrie', 'hongrois', 'hongroise', 'honnir', 'honni',
  'honte', 'hontes', 'honteux', 'honteuse', 'honteuses', 'honteusement',
  'hoquet', 'hoquets', 'hoqueter', 'horde', 'hordes', 'horion', 'hors',
  'hotte', 'hottes', 'hottée', 'houblon', 'houe', 'houille', 'houiller', 'houillère', 'houillères',
  'houka', 'houkas',
  'houle', 'houles', 'houleux', 'houleuse', 'houlette', 'houppe', 'houppette', 'hourra', 'hourras',
  'houspiller', 'housse', 'housses', 'houx', 'hoyau',
  'hublot', 'hublots', 'huche', 'huer', 'hue', 'hué', 'huée', 'huées',
  'huguenot', 'huguenote', 'huguenots',
  'huit', 'huitaine', 'huitième', 'huitièmes', 'huitièmement',
  'hulotte', 'hululer', 'humer', 'hume', 'humait', 'humé', 'hune', 'hunier', 'huppe', 'huppé',
  'hure', 'hurler', 'hurle', 'hurlait', 'hurlaient', 'hurlé', 'hurlement', 'hurlements',
  'hussard', 'hussards', 'hutte', 'huttes', 'hyène', 'hyènes',
]);

// Mots commençant par une voyelle/semi-voyelle graphique qui BLOQUENT la liaison
const FRENCH_NON_LIAISON_VOWEL_WORDS = new Set([
  'onze',
  'onzième',
  'onzièmes',
  'oui',
  'ouais',
  'ouïr',
  'ouïe',
  'ouate', // souvent sans liaison dans l'usage moderne
  'uhlan',
  'uhlans',
  'yacht',
  'yachts',
  'yack',
  'yacks',
  'yak',
  'yaks',
  'yaourt',
  'yaourts',
  'yen',
  'yens',
  'yoga',
  'yogi',
  'yole',
  'yoles',
  'youyou',
  'yucca',
  'yuccas',
]);

// Mots grammaticaux après lesquels un adjectif / pronom / déterminant ne fait PAS de liaison
const BLOCKING_NEXT_CONJUNCTIONS = new Set(['et', 'ou']);

const NON_NOUN_FOLLOWERS = new Set([
  'et', 'ou', 'à', 'au', 'aux', 'en', 'avec', 'après', 'avant', 'ainsi', 'aussi', 'alors', 'encore',
  'est', 'était', 'étaient', 'a', 'as', 'ai', 'avons', 'avez', 'ont', 'avait', 'avaient', 'aura', 'aurait',
  'eut', 'eurent', 'eu', 'été', 'être', 'avoir', 'aller', 'allait', 'alla', 'arrive', 'arrivait',
  'il', 'elle', 'ils', 'elles', 'on', 'un', 'une', 'ici', 'où', 'y',
]);

// Verbes / clitiques pouvant suivre un pronom sujet (nous, vous, ils, elles, on)
const SUBJECT_PRONOUN_NON_VERB_BLOCKERS = new Set([
  'et', 'ou', 'aussi', 'encore', 'ensemble', 'autres', 'ici', 'ailleurs', 'alors', 'ainsi',
  'à', 'au', 'aux', 'avec', 'avant', 'après', 'entre', 'un', 'une', 'homme', 'hommes', 'enfant', 'enfants',
]);

// ── 2. Listes de déclencheurs par catégorie syntaxique ──

// Déterminants / quantifieurs obligatoires (/z/)
const DET_Z = new Set([
  'les', 'des', 'aux', 'ces', 'mes', 'tes', 'ses', 'nos', 'vos', 'leurs',
  'quelques', 'plusieurs', 'certains', 'certaines', 'divers', 'diverses', 'différents', 'différentes',
  'quels', 'quelles', 'maints', 'maintes', 'deux', 'trois', 'six', 'dix',
]);

// Déterminants obligatoires (/n/)
const DET_N = new Set(['un', 'mon', 'ton', 'son', 'aucun']);

// Pronoms sujets / objets préverbaux (/z/)
const PRON_Z = new Set(['nous', 'vous', 'ils', 'elles']);

// Prépositions & adverbes monosyllabiques à liaison obligatoire (/z/)
const PREP_ADV_Z = new Set(['dans', 'sans', 'sous', 'chez', 'très', 'dès', 'plus', 'moins']);

// Adjectifs antéposés pluriels ou en -s/-x (/z/) devant nom
const ADJ_Z = new Set([
  'petits', 'grands', 'gros', 'mauvais', 'vieux', 'beaux', 'nouveaux', 'faux', 'hauts', 'longs',
  'bons', 'premiers', 'derniers', 'anciens', 'autres', 'jeunes', 'vastes', 'pauvres', 'riches',
  'belles', 'bonnes', 'grandes', 'petites', 'nouvelles', 'vieilles', 'hautes', 'longues',
  'nombreux', 'nombreuses', 'vrais', 'fameux', 'heureux', 'doux', 'sérieux', 'sérieuses',
  'simples', 'tristes', 'doubles', 'chères', 'chers', 'braves', 'nobles', 'sages', 'hauts',
]);

// Adjectifs antéposés singuliers (/t/) devant nom (d -> /t/ pour grand)
const ADJ_T = new Set(['petit', 'grand', 'haut', 'saint']);

// Adjectifs antéposés singuliers (/n/) devant nom
const ADJ_N = new Set(['bon', 'ancien', 'certain', 'moyen', 'plein', 'prochain']);

// Adjectifs antéposés singuliers (/ʁ/) devant nom
const ADJ_R = new Set(['premier', 'dernier', 'léger']);

// Auxiliaire être / avoir à la 3e personne (/t/)
const VERB_T = new Set(['est', 'sont', 'ont', 'était', 'étaient']);

// Préfixes d'élision français (si le mot SUIVANT commence par l'un d'eux, il commence par une CONSONNE !)
const ELISION_PREFIX_REGEX = /^(?:l|d|n|s|j|m|t|c|qu|jusqu|puisqu|lorsqu|quelqu)['’]/i;

// Pronoms sujets inversés avec trait d'union (liaison INTERDITE après une inversion : « avez-vous eu », « est-on arrivé »)
const INVERTED_PRONOUN_SUFFIX_REGEX = /-(?:vous|nous|ils|elles|on|il|elle)$/i;

/**
 * Retire uniquement la ponctuation de bordure SANS retirer les élisions (l', d', s', qu'...)
 */
function stripOuterPunctuationOnly(raw: string): string {
  return raw
    .trim()
    .replace(/^[«»"“”„'’‘()[\]{},.;:!?—–\-…]+/, '')
    .replace(/[«»"“”„'’‘()[\]{},.;:!?—–\-…]+$/, '')
    .trim();
}

/**
 * Retire la ponctuation de bordure ET l'élision initiale du mot déclencheur (ex: "c'est" -> "est", "d'un" -> "un", "l'on" -> "on")
 */
function normalizeTriggerWord(raw: string): string {
  const stripped = stripOuterPunctuationOnly(raw).toLowerCase();
  return stripped.replace(/^(?:l|d|n|s|j|m|t|c|qu)['’]/i, '');
}

/**
 * Vérifie si le mot suivant commence phonétiquement par une voyelle ou un « h muet » (autorisant la liaison)
 */
export function isFrenchLiaisonTarget(rawNextToken: string): boolean {
  const trimmed = rawNextToken.trim();
  if (!trimmed) return false;

  // Pas de liaison à travers une ouverture de guillemet, parenthèse, tiret ou points de suspension
  if (/^[«"“„(\[—–…]/.test(trimmed)) return false;

  const bareNext = stripOuterPunctuationOnly(trimmed).toLowerCase();
  if (!bareNext) return false;

  // Un mot élidé (l'océan, d'équipage, s'arrêter, qu'un, c'est...) commence par une CONSONNE (/l/, /d/, /s/, /k/...)
  if (ELISION_PREFIX_REGEX.test(bareNext)) return false;

  const firstHyphenPart = bareNext.split(/[,.;:!?—–\-]+/)[0];

  // Mots spécifiques qui bloquent la liaison (onze, oui, yacht, yoga, yaourt...)
  if (
    FRENCH_NON_LIAISON_VOWEL_WORDS.has(bareNext) ||
    FRENCH_NON_LIAISON_VOWEL_WORDS.has(firstHyphenPart)
  ) {
    return false;
  }

  // Cas du « h » : autoriser uniquement si c'est un « h muet » (hors liste du « h aspiré », singulier et pluriel)
  if (bareNext.startsWith('h')) {
    const singularNext = bareNext.endsWith('s') && bareNext.length > 3 ? bareNext.slice(0, -1) : bareNext;
    const singularHyphen =
      firstHyphenPart.endsWith('s') && firstHyphenPart.length > 3
        ? firstHyphenPart.slice(0, -1)
        : firstHyphenPart;
    if (
      FRENCH_H_ASPIRE_ROOTS.has(bareNext) ||
      FRENCH_H_ASPIRE_ROOTS.has(singularNext) ||
      FRENCH_H_ASPIRE_ROOTS.has(firstHyphenPart) ||
      FRENCH_H_ASPIRE_ROOTS.has(singularHyphen)
    ) {
      return false;
    }
    if (/^h[aeiouyéèêëàâîïôùûüœæ]/.test(bareNext)) {
      return true;
    }
    return false;
  }

  // Cas du « y » : autoriser « y » (pronom), « yeux », « yeu... » mais bloquer les emprunts déjà filtrés
  if (bareNext.startsWith('y')) {
    return bareNext === 'y' || bareNext.startsWith('yeu') || bareNext.startsWith('yvel');
  }

  // Voyelles françaises standard
  return /^[aeiouéèêëàâîïôùûüœæ]/.test(bareNext);
}

/**
 * Évalue si une liaison française doit être affichée entre `currentToken` et `nextToken`
 */
export function evaluateFrenchLiaison(
  currentToken: string,
  nextToken?: string
): FrenchLiaisonResult {
  if (!currentToken || !nextToken) return { hasLiaison: false };

  const rawCurr = currentToken.trim();
  const rawNext = nextToken.trim();
  if (!rawCurr || !rawNext) return { hasLiaison: false };

  // 1. Pas de liaison à travers une ponctuation forte ou suspensive en fin de mot
  if (/[,.;:!?»"”)\]}—–…]$/.test(rawCurr)) return { hasLiaison: false };

  // 2. Pas de liaison après un pronom sujet inversé (« avez-vous eu », « sont-ils arrivés », « est-on entré »)
  //    ni après le pronom sujet « l'un » (« l'un agace », « l'un aime »)
  const bareCurr = stripOuterPunctuationOnly(rawCurr).toLowerCase();
  if (INVERTED_PRONOUN_SUFFIX_REGEX.test(bareCurr)) return { hasLiaison: false };
  if (/^l['’]un$/.test(bareCurr)) return { hasLiaison: false };

  // 3. Le mot suivant doit commencer phonétiquement par une voyelle ou un h muet
  if (!isFrenchLiaisonTarget(rawNext)) return { hasLiaison: false };

  const nextWord = stripOuterPunctuationOnly(rawNext).toLowerCase();

  // 4. Règle absolue : liaison INTERDITE devant « et »
  if (nextWord === 'et') return { hasLiaison: false };

  // 5. Déterminer le mot déclencheur (gère c'est -> est, d'un -> un, l'on -> on, qu'on -> on, n'est -> est, s'en -> en)
  const trigger = normalizeTriggerWord(rawCurr);
  if (!trigger || trigger === 'et') return { hasLiaison: false };

  // A. Déterminants (/z/) : les, des, aux, ces, mes, tes, ses, nos, vos, leurs, deux, trois, six, dix...
  if (DET_Z.has(trigger)) {
    // Pas de liaison devant « ou » (ex: « deux ou trois », « six ou sept »)
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    return {
      hasLiaison: true,
      phoneme: '/z/',
      ruleLabel: `Liaison obligatoire /z/ (déterminant « ${trigger} »)`,
    };
  }

  // B. Déterminants (/n/) : un, mon, ton, son, aucun
  if (DET_N.has(trigger)) {
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    // « un » suivi d'un verbe ou préposition (ex: « l'un a dit », « aucun a ») -> pas de liaison
    if (trigger === 'un' && /^(?:a|as|est|était|avait|aura|eut|à|en|au|aux)$/.test(nextWord)) {
      return { hasLiaison: false };
    }
    return {
      hasLiaison: true,
      phoneme: '/n/',
      ruleLabel: `Liaison obligatoire /n/ (déterminant « ${trigger} »)`,
    };
  }

  // C. « neuf » uniquement devant « ans » et « heures » (/v/)
  if (trigger === 'neuf' && (nextWord === 'ans' || nextWord === 'heures')) {
    return {
      hasLiaison: true,
      phoneme: '/v/',
      ruleLabel: 'Liaison obligatoire /v/ (f → /v/ devant ans/heures)',
    };
  }

  // D. « vingt » (/t/) et « cent » (/t/, sauf « cent un » / « cent une »)
  if (trigger === 'vingt' || trigger === 'cent') {
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    if (trigger === 'cent' && (nextWord === 'un' || nextWord === 'une')) {
      return { hasLiaison: false };
    }
    if (nextWord === 'ans' || nextWord === 'heures' || nextWord === 'euros' || nextWord === 'hommes' || nextWord === 'autres') {
      return {
        hasLiaison: true,
        phoneme: '/t/',
        ruleLabel: `Liaison obligatoire /t/ (numéral « ${trigger} »)`,
      };
    }
    return { hasLiaison: false };
  }

  // E. Pronoms personnels sujets/objets préverbaux (/z/) : nous, vous, ils, elles
  if (PRON_Z.has(trigger)) {
    if (SUBJECT_PRONOUN_NON_VERB_BLOCKERS.has(nextWord)) return { hasLiaison: false };
    return {
      hasLiaison: true,
      phoneme: '/z/',
      ruleLabel: `Liaison obligatoire /z/ (pronom « ${trigger} » + verbe/clitique)`,
    };
  }

  // F. « on » (l'on, qu'on) et « en » (pronom ou préposition) (/n/)
  if (trigger === 'on' || trigger === 'en') {
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    return {
      hasLiaison: true,
      phoneme: '/n/',
      ruleLabel: `Liaison obligatoire /n/ (« ${trigger} »)`,
    };
  }

  // G. Prépositions & adverbes monosyllabiques (/z/) : dans, sans, sous, chez, très, dès, plus, moins
  if (PREP_ADV_Z.has(trigger)) {
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    // Éviter « plus / moins » + verbe conjugué quand « plus » est négatif (« ne... plus » devant conjonction)
    return {
      hasLiaison: true,
      phoneme: '/z/',
      ruleLabel: `Liaison obligatoire /z/ (préposition/adverbe « ${trigger} »)`,
    };
  }

  // H. « bien » & « rien » (/n/)
  if (trigger === 'bien' || trigger === 'rien') {
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    return {
      hasLiaison: true,
      phoneme: '/n/',
      ruleLabel: `Liaison /n/ (adverbe « ${trigger} »)`,
    };
  }

  // I. « tout » (/t/) : tout à fait, tout en, tout est, tout autre, tout homme, tout entier...
  if (trigger === 'tout') {
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    return {
      hasLiaison: true,
      phoneme: '/t/',
      ruleLabel: 'Liaison obligatoire /t/ (« tout »)',
    };
  }

  // J. « quand » (/t/, d → /t/) UNIQUEMENT devant il, elle, on, ils, elles, un, une, à, en
  if (trigger === 'quand') {
    if (/^(?:il|elle|on|ils|elles|un|une|à|en)$/.test(nextWord)) {
      return {
        hasLiaison: true,
        phoneme: '/t/',
        ruleLabel: 'Liaison obligatoire /t/ (d → /t/ après « quand »)',
      };
    }
    return { hasLiaison: false };
  }

  // K. Adjectifs antéposés + Nom (uniquement si le mot suivant n'est ni conjonction, ni préposition, ni verbe)
  if (!NON_NOUN_FOLLOWERS.has(nextWord)) {
    if (ADJ_Z.has(trigger)) {
      return {
        hasLiaison: true,
        phoneme: '/z/',
        ruleLabel: `Liaison obligatoire /z/ (adjectif antéposé « ${trigger} » + nom)`,
      };
    }
    if (ADJ_T.has(trigger)) {
      return {
        hasLiaison: true,
        phoneme: '/t/',
        ruleLabel:
          trigger === 'grand'
            ? 'Liaison obligatoire /t/ (d → /t/, adjectif « grand » + nom)'
            : `Liaison obligatoire /t/ (adjectif « ${trigger} » + nom)`,
      };
    }
    if (ADJ_N.has(trigger)) {
      return {
        hasLiaison: true,
        phoneme: '/n/',
        ruleLabel: `Liaison obligatoire /n/ (adjectif « ${trigger} » + nom)`,
      };
    }
    if (ADJ_R.has(trigger)) {
      return {
        hasLiaison: true,
        phoneme: '/ʁ/',
        ruleLabel: `Liaison obligatoire /ʁ/ (adjectif « ${trigger} » + nom)`,
      };
    }
  }

  // L. Auxiliaire « être » / « avoir » (3e pers.) : c'est‿un, il est‿important, ils sont‿allés, ils ont‿eu
  if (VERB_T.has(trigger)) {
    if (BLOCKING_NEXT_CONJUNCTIONS.has(nextWord)) return { hasLiaison: false };
    return {
      hasLiaison: true,
      phoneme: '/t/',
      ruleLabel: `Liaison /t/ (verbe « ${trigger} »)`,
    };
  }

  return { hasLiaison: false };
}
