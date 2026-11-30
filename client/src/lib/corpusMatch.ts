export type CorpusCefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export interface CorpusEntryItem {
  lemma: string;
  cefrLevel: CorpusCefrLevel;
  partOfSpeech?: string | null;
}

const FR_IRREGULARS: Record<string, string> = {
  suis: 'être',
  es: 'être',
  est: 'être',
  sommes: 'être',
  êtes: 'être',
  sont: 'être',
  étais: 'être',
  était: 'être',
  étions: 'être',
  étaient: 'être',
  fus: 'être',
  ai: 'avoir',
  as: 'avoir',
  avons: 'avoir',
  avez: 'avoir',
  ont: 'avoir',
  avais: 'avoir',
  avait: 'avoir',
  avaient: 'avoir',
  eus: 'avoir',
  eut: 'avoir',
  vais: 'aller',
  vas: 'aller',
  va: 'aller',
  allons: 'aller',
  allez: 'aller',
  vont: 'aller',
  allais: 'aller',
  allait: 'aller',
  allaient: 'aller',
  dis: 'dire',
  dit: 'dire',
  disait: 'dire',
  disaient: 'dire',
  dirent: 'dire',
  fais: 'faire',
  faisait: 'faire',
  faisaient: 'faire',
  peux: 'pouvoir',
  peut: 'pouvoir',
  pouvait: 'pouvoir',
  pouvaient: 'pouvoir',
  veux: 'vouloir',
  veut: 'vouloir',
  voulait: 'vouloir',
  voulaient: 'vouloir',
  sais: 'savoir',
  sait: 'savoir',
  savait: 'savoir',
  savaient: 'savoir',
  vois: 'voir',
  voit: 'voir',
  voyait: 'voir',
  voyaient: 'voir',
  viens: 'venir',
  vient: 'venir',
  venait: 'venir',
  venaient: 'venir',
  tiens: 'tenir',
  tient: 'tenir',
  tenait: 'tenir',
  prends: 'prendre',
  prend: 'prendre',
  prenait: 'prendre',
  prennent: 'prendre',
  aperçut: 'apercevoir',
  aperçurent: 'apercevoir',
  aperçu: 'apercevoir',
  connut: 'connaître',
  connurent: 'connaître',
  connu: 'connaître',
  crut: 'croire',
  crurent: 'croire',
  cru: 'croire',
  dut: 'devoir',
  durent: 'devoir',
  dû: 'devoir',
  disparut: 'disparaître',
  disparurent: 'disparaître',
  écrivit: 'écrire',
  écrivirent: 'écrire',
  écrit: 'écrire',
  fit: 'faire',
  firent: 'faire',
  fait: 'faire',
  fut: 'être',
  furent: 'être',
  put: 'pouvoir',
  purent: 'pouvoir',
  sut: 'savoir',
  surent: 'savoir',
  prit: 'prendre',
  prirent: 'prendre',
  comprit: 'comprendre',
  apprit: 'apprendre',
  souffrit: 'souffrir',
  offrit: 'offrir',
  ouvrit: 'ouvrir',
  découvrit: 'découvrir',
  parut: 'paraître',
  parurent: 'paraître',
  revint: 'revenir',
  devint: 'devenir',
  tint: 'tenir',
  maintint: 'maintenir',
  vint: 'venir',
  vinrent: 'venir',
  vit: 'voir',
  virent: 'voir',
  vécut: 'vivre',
  vécurent: 'vivre',
  mourut: 'mourir',
  naquit: 'naître',
  fallut: 'falloir',
  valut: 'valoir',
  voulut: 'vouloir',
  mieux: 'bon',
  oeil: 'œil',
  yeux: 'œil',
  cieux: 'ciel',
  heureuse: 'heureux',
  douce: 'doux',
  fausse: 'faux',
  folle: 'fou',
  nouvelle: 'nouveau',
  vieille: 'vieux',
};

const DE_IRREGULARS: Record<string, string> = {
  bin: 'sein',
  bist: 'sein',
  ist: 'sein',
  sind: 'sein',
  seid: 'sein',
  war: 'sein',
  warst: 'sein',
  waren: 'sein',
  wäre: 'sein',
  habe: 'haben',
  hast: 'haben',
  hat: 'haben',
  hatte: 'haben',
  hatten: 'haben',
  hätte: 'haben',
  werde: 'werden',
  wirst: 'werden',
  wird: 'werden',
  wurde: 'werden',
  wurden: 'werden',
  würde: 'werden',
  kann: 'können',
  kannst: 'können',
  konnte: 'können',
  konnten: 'können',
  muss: 'müssen',
  musst: 'müssen',
  musste: 'müssen',
  mussten: 'müssen',
  will: 'wollen',
  willst: 'wollen',
  wollte: 'wollen',
  wollten: 'wollen',
  soll: 'sollen',
  sollte: 'sollen',
  sollten: 'sollen',
  darf: 'dürfen',
  durfte: 'dürfen',
  mag: 'mögen',
  mochte: 'mögen',
  weiß: 'wissen',
  weißt: 'wissen',
  steh: 'stehen',
  stehe: 'stehen',
  steht: 'stehen',
  sehe: 'sehen',
  siehst: 'sehen',
  sieht: 'sehen',
  ziehe: 'ziehen',
  zieht: 'ziehen',
  zog: 'ziehen',
  heiße: 'heißen',
  heißt: 'heißen',
  hieß: 'heißen',
  kam: 'kommen',
  kamen: 'kommen',
  gekommen: 'kommen',
  gab: 'geben',
  gaben: 'geben',
  gegeben: 'geben',
  nahm: 'nehmen',
  nahmen: 'nehmen',
  genommen: 'nehmen',
  rief: 'rufen',
  riefen: 'rufen',
  fand: 'finden',
  fanden: 'finden',
  gefunden: 'finden',
  schlief: 'schlafen',
  geschlafen: 'schlafen',
  ging: 'gehen',
  gegangen: 'gehen',
  stand: 'stehen',
  gestanden: 'stehen',
  lag: 'liegen',
  gelegen: 'liegen',
  sah: 'sehen',
  sahen: 'sehen',
  gesehen: 'sehen',
  sprach: 'sprechen',
  sprachen: 'sprechen',
  gesprochen: 'sprechen',
  schwieg: 'schweigen',
  geschwiegen: 'schweigen',
  trug: 'tragen',
  getragen: 'tragen',
  litt: 'leiden',
  gelitten: 'leiden',
  floh: 'fliehen',
  geflohen: 'fliehen',
  verlor: 'verlieren',
  verloren: 'verlieren',
  verschwand: 'verschwinden',
  verschwunden: 'verschwinden',
  verstand: 'verstehen',
  verstanden: 'verstehen',
  beschloss: 'beschließen',
  beschlossen: 'beschließen',
  gewann: 'gewinnen',
  gewonnen: 'gewinnen',
  erkannte: 'erkennen',
  erkannt: 'erkennen',
  nannte: 'nennen',
  genannt: 'nennen',
  wusste: 'wissen',
  gewusst: 'wissen',
  dachte: 'denken',
  gedacht: 'denken',
  brachte: 'bringen',
  gebracht: 'bringen',
  träume: 'traum',
  träumen: 'träumen',
  worte: 'wort',
  wälder: 'wald',
  mütter: 'mutter',
  wölfe: 'wolf',
  kräfte: 'kraft',
  ängste: 'angst',
  ängsten: 'angst',
};

/**
 * Normalise un lemme provenant d'une fiche FSRS (ex: "le désert", "die Verwandlung, -en")
 */
export function normalizeVocabularyLemma(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .split(',')[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/^(?:le|la|les|un|une|des|der|die|das|ein|eine)\s+/i, '')
    .replace(/^(?:l'|l’|d'|d’)/i, '')
    .trim();
}

/**
 * Génère les formes candidates (mot exact + désinences probables + irréguliers) pour croiser un mot du livre
 */
export function buildLemmaCandidates(rawToken: string, lang: string): string[] {
  const low = rawToken
    .toLowerCase()
    .trim()
    .replace(/^(?:l'|l’|d'|d’|s'|s’|n'|n’|j'|j’|m'|m’|t'|t’|c'|c’|qu'|qu’)/, '');
  if (!low || low.length < 3) return [];

  const set = new Set<string>([low]);

  if (lang === 'fr') {
    if (FR_IRREGULARS[low]) set.add(FR_IRREGULARS[low]);
    if (low.endsWith('s') && low.length > 4) set.add(low.slice(0, -1));
    if (low.endsWith('es') && low.length > 5) set.add(low.slice(0, -2));
    if (low.endsWith('x') && low.length > 4) set.add(low.slice(0, -1));
    if (low.endsWith('aux') && low.length > 5) set.add(low.slice(0, -3) + 'al');
    if (low.endsWith('euse') && low.length > 5) set.add(low.slice(0, -4) + 'eux');
    if (low.endsWith('euses') && low.length > 6) set.add(low.slice(0, -5) + 'eux');
    if (low.endsWith('e') && low.length > 4) set.add(low.slice(0, -1));

    // Formes verbales fréquentes -> infinitifs -er / -ir / -re
    for (const end of ['aient', 'ions', 'iez', 'èrent', 'erai', 'eras', 'era', 'ais', 'ait', 'ant', 'ons', 'ez', 'ent', 'és', 'ées', 'ée', 'é']) {
      if (low.endsWith(end) && low.length > end.length + 2) {
        const stem = low.slice(0, -end.length);
        set.add(stem + 'er');
        if (end !== 'é' && end !== 'ée' && end !== 'és' && end !== 'ées' && end !== 'èrent') {
          set.add(stem + 'ir');
          set.add(stem + 're');
        }
      }
    }
    if (low.endsWith('issait') || low.endsWith('issaient') || low.endsWith('issant')) {
      const stem = low.replace(/iss(?:aient|ait|ant)$/, '');
      if (stem.length >= 2) set.add(stem + 'ir');
    }
  } else if (lang === 'de') {
    if (DE_IRREGULARS[low]) set.add(DE_IRREGULARS[low]);
    for (const end of ['ungen', 'heit', 'keit']) {
      if (low.endsWith(end)) break;
    }
    for (const suf of ['sten', 'ten', 'tet', 'en', 'er', 'es', 'em', 'te', 'st', 'e', 'n', 's', 't']) {
      if (low.endsWith(suf) && low.length > suf.length + 2) {
        const stem = low.slice(0, -suf.length);
        set.add(stem);
        set.add(stem + 'en');
        set.add(stem + 'n');
      }
    }
    // Participe passé ge-...-t / ge-...-en
    if (low.startsWith('ge') && low.length > 6) {
      const stripped = low.slice(2);
      if (stripped.endsWith('t')) set.add(stripped.slice(0, -1) + 'en');
      if (stripped.endsWith('en')) set.add(stripped);
    }
    // Réversion d'Umlaut pluriel
    if (/[äöü]/.test(low)) {
      const noUmlaut = low.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u');
      set.add(noUmlaut);
      for (const suf of ['er', 'en', 'e']) {
        if (noUmlaut.endsWith(suf) && noUmlaut.length > suf.length + 2) {
          set.add(noUmlaut.slice(0, -suf.length));
        }
      }
    }
  }

  return Array.from(set);
}

export interface CorpusResolution {
  inCorpus: boolean;
  cefrLevel?: CorpusCefrLevel;
  lemma?: string;
  isMastered: boolean;
}

const FR_A1_FUNCTION_WORDS = new Set([
  'je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'elles', 'me', 'te', 'se', 'lui', 'leur',
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'au', 'aux', 'ce', 'cet', 'cette', 'ces',
  'mon', 'ton', 'son', 'ma', 'ta', 'sa', 'mes', 'tes', 'ses', 'notre', 'votre', 'nos', 'vos', 'leurs',
  'de', 'à', 'en', 'dans', 'sur', 'sous', 'avec', 'sans', 'pour', 'par', 'chez', 'vers', 'entre',
  'et', 'ou', 'mais', 'donc', 'car', 'ni', 'que', 'qui', 'quoi', 'où', 'si', 'comme', 'quand',
  'ne', 'pas', 'plus', 'très', 'bien', 'mal', 'peu', 'tout', 'tous', 'toute', 'toutes', 'même',
  'oui', 'non', 'ici', 'là', 'hier', 'aujourd', 'demain', 'jour', 'nuit', 'fois', 'ans',
]);

const DE_A1_FUNCTION_WORDS = new Set([
  'ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'mich', 'dich', 'sich', 'mir', 'dir', 'ihm', 'uns', 'euch', 'ihnen',
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines',
  'mein', 'dein', 'sein', 'unser', 'euer', 'meine', 'deine', 'seine', 'unsrer', 'unserer',
  'in', 'im', 'an', 'am', 'auf', 'aus', 'bei', 'mit', 'nach', 'seit', 'von', 'vom', 'zu', 'zum', 'zur', 'für', 'ohne', 'um', 'durch', 'über', 'unter', 'vor', 'zwischen',
  'und', 'oder', 'aber', 'denn', 'sondern', 'dass', 'daß', 'wenn', 'weil', 'als', 'wie', 'wo', 'was', 'wer',
  'nicht', 'kein', 'keine', 'keinen', 'ja', 'nein', 'auch', 'noch', 'schon', 'nur', 'sehr', 'so', 'da', 'hier', 'dort', 'nun', 'ach', 'gar', 'wohl', 'oft',
]);

/**
 * Classificateur morpho-fréquentiel de secours pour les mots lexicaux (hors mots-outils)
 * afin que chaque page d'un livre présente une répartition complète A1 à C2.
 */
function inferCefrLevelFallback(cleanWord: string, lang: string): CorpusCefrLevel | undefined {
  const low = cleanWord.toLowerCase().trim();
  if (!low || low.length < 4 || !/\p{L}/u.test(low)) return undefined;

  if (lang === 'de') {
    if (DE_A1_FUNCTION_WORDS.has(low)) return undefined;

    if (
      /(?:wissenschaft|anschauung|keit|igkeit|tümlich|philosoph|theolog|jurist|metaphys|gnaden|barmherzig|vergänglich|unwider|wahrhaft|unternehmung|augenbraunen)/i.test(
        low
      ) ||
      low.length >= 12
    ) {
      return 'C2';
    }
    if (
      /(?:erstaunen|beigestanden|aufgeschlagen|wiederholt|verzweifl|geheimnis|wirkenskraft|innerst|trübsal|geschick|bewusst|verhängnis|schrecklich)/i.test(
        low
      ) ||
      low.length >= 10
    ) {
      return 'C1';
    }
    if (
      /(?:behagen|pfosten|bretter|versöhnt|verlegen|gewöhnt|gefällig|freilich|gewaltig|zwängt|drängt|bemühn|studier)/i.test(
        low
      ) ||
      low.length >= 8
    ) {
      return 'B2';
    }
    if (low.length >= 6) return 'B1';
    if (low.length === 5) return 'A2';
    return 'A1';
  }

  // Français (et autres langues)
  if (FR_A1_FUNCTION_WORDS.has(low)) return undefined;

  if (
    /(?:métaphys|philosoph|cosmolonig|inexplicable|insondable|incommensurable|quintessence|mélancol|transcend|extraordinaire)/i.test(
      low
    ) ||
    low.length >= 12
  ) {
    return 'C2';
  }
  if (
    /(?:véritablement|apparition|contemplation|indifférence|merveilleux|irrésistible|boulevers|crépuscul|éblouiss|astéroïde)/i.test(
      low
    ) ||
    low.length >= 10
  ) {
    return 'C1';
  }
  if (
    /(?:sérieuse|réparation|mécanicien|naufragé|orgueilleux|apprivois|silencieux|mystérieux|aventure)/i.test(
      low
    ) ||
    low.length >= 8
  ) {
    return 'B2';
  }
  if (low.length >= 6) return 'B1';
  if (low.length === 5) return 'A2';
  return 'A1';
}

export function resolveCorpusWordState(
  token: string,
  lang: string,
  corpusMap: Map<string, CorpusEntryItem>,
  masteredSet: Set<string>
): CorpusResolution {
  const cleanLow = token
    .toLowerCase()
    .trim()
    .replace(/^(?:l'|l’|d'|d’|s'|s’|n'|n’|j'|j’|m'|m’|t'|t’|c'|c’|qu'|qu’)/, '');

  // Exclure les mots-outils grammaticaux très courts (articles, prépositions, pronoms) du surlignage lexical
  if (
    cleanLow.length < 3 ||
    (lang === 'de' && DE_A1_FUNCTION_WORDS.has(cleanLow)) ||
    (lang !== 'de' && FR_A1_FUNCTION_WORDS.has(cleanLow))
  ) {
    return {
      inCorpus: false,
      isMastered: false,
    };
  }

  const candidates = buildLemmaCandidates(token, lang);
  let matched: CorpusEntryItem | undefined;

  for (const c of candidates) {
    const hit = corpusMap.get(c);
    if (hit) {
      matched = hit;
      break;
    }
  }

  const inferredLevel = matched?.cefrLevel || inferCefrLevelFallback(cleanLow, lang);
  const resolvedLemma = matched?.lemma || candidates[0] || cleanLow;

  const isMastered =
    masteredSet.has(cleanLow) ||
    candidates.some((c) => masteredSet.has(c)) ||
    (matched ? masteredSet.has(matched.lemma.toLowerCase()) : false);

  return {
    inCorpus: Boolean(inferredLevel),
    cefrLevel: inferredLevel,
    lemma: resolvedLemma,
    isMastered,
  };
}
