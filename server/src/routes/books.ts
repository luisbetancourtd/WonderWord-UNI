import { FastifyInstance } from 'fastify';
import {
  searchPublicCatalog,
  fetchAndSanitizeBookContent,
  splitTextIntoChapters,
  classifyTextReadability,
  findCuratedCatalogEntry,
} from '../services/catalog.js';
import { analyzeLiteraryWord, SupportedLanguage } from '../services/linguistics.js';
import { seedCorpusLexicon } from '../services/corpusLexicon.js';
import {
  applyFsrsReview,
  enrichVocabularyCard,
  type FsrsRating,
} from '../services/fsrs.js';

// Éditeur réservé aux textes personnels créés depuis le Studio : ils restent privés
// (jamais listés dans le catalogue public, jamais remplacés par une source externe).
const CUSTOM_PUBLISHER = 'Atelier de Lecture & Studio Phonétique';
const PUBLIC_BOOKS_ONLY = { NOT: { publisher: CUSTOM_PUBLISHER } };

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, '’')
    .replace(/&quot;|&#0*34;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

/**
 * Extrait lisible d'un chapitre : saute la page de titre / mentions d'imprimerie des éditions
 * numérisées (« ŒUVRES DE VOLTAIRE. TOME XXXIII… », phrases en capitales, numéros de tome)
 * pour commencer à la première vraie phrase du texte, puis coupe proprement sur un mot.
 */
function naturalExcerpt(html: string | null | undefined, max = 280): string | undefined {
  if (!html) return undefined;
  const plain = (s: string) =>
    decodeHtmlEntities(s.replace(/<[^>]*>/g, ' '))
      .replace(/(^|[\s(«"'])_([^_\n]{1,80})_(?=[\s.,;:!?)»"']|$)/g, '$1$2') // _italique_ Gutenberg
      .replace(/\s+/g, ' ')
      .trim();

  // 1. Paragraphes : on retire les notes éditoriales (transcription, Gutenberg), puis on saute
  //    les lignes courtes initiales (page de titre, éditeur, imprimeur, table des matières)
  //    jusqu'au premier vrai paragraphe de prose.
  const paragraphs = html
    .split(/(?<=<\/p>)/)
    .map(plain)
    .filter(
      (p) =>
        p &&
        !/Project Gutenberg|Transkription|Transcription|transcriber|Fraktur|We thank|made available|Bibliot?h[eè]que Nationale|gallica|Internet Archive|Distributed Proofread|Produced by/i.test(
          p
        )
    );
  const firstProse = paragraphs.findIndex((p, i) => i < 120 && p.length >= 140);
  const text = (firstProse > 0 ? paragraphs.slice(firstProse) : paragraphs).join(' ');
  if (!text) return undefined;

  const sentences = text.split(/(?<=[.!?…])\s+/);
  const isFrontMatter = (s: string) => {
    const letters = s.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
    if (letters.length < 12) return true; // fragments : « TOME I. », « 1759. », « Chapitre premier. »
    if (/Project Gutenberg|Transkription|Transcription|transcriber|Fraktur/i.test(s)) return true;
    // Table des matières en chiffres romains : « VI À toute vapeur VII Une baleine… »
    if ((s.match(/\b[IVXLC]{1,6}\b/g) || []).length >= 2) return true;
    // Entrée de sommaire isolée : « II Le père et le fils. », « XII. Tout par l'électricité. »
    if (/^[IVXLC]{1,6}\.?\s/.test(s) && s.length < 90) return true;
    const upper = letters.replace(/[^A-ZÀ-ÖØ-Þ]/g, '').length;
    return upper / letters.length > 0.45;
  };
  // 2. Phrases : tables des matières fusionnées en un seul paragraphe (« … d’icelui. CHAPITRE II
  //    Ce que devint… ») -> on démarre après le dernier intertitre en capitales de cette zone.
  const HEADING = /\b(CHAPITRE|CHAPTER|KAPITEL)\s+[IVXLC\d]+\b/;
  let start = 0;
  for (let i = 0; i < Math.min(sentences.length - 1, 120); i++) {
    if (HEADING.test(sentences[i])) start = i + 1;
    else if (i > start + 3) break; // le texte suivi a commencé : on ne cherche plus d'intertitres
  }
  const maxSkip = Math.min(sentences.length - 1, start + 40);
  while (start < maxSkip && isFrontMatter(sentences[start])) start++;
  const body = sentences.slice(start).join(' ');

  if (body.length <= max) return body;
  const cut = body.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:—–-]+$/, '')}…`;
}

// Longueurs maximales des champs d'une carte de vocabulaire (saisie libre de l'apprenant).
const VOCAB_LIMITS = {
  word: 120,
  ipa: 160,
  translation: 400,
  definition: 2000,
  grammatical: 120,
  contextSentence: 1200,
} as const;

/** Texte nettoyé et borné ; toute valeur non textuelle devient une chaîne vide. */
function capText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Nombre fini borné, ou undefined si la valeur reçue n'est pas exploitable. */
function boundedNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, value));
}

/** Date valide (ISO) ou undefined. */
function validDate(value: unknown): Date | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export default async function bookRoutes(server: FastifyInstance) {
  /**
   * Auto-réparation d'un ouvrage en base s'il ne contient qu'un court extrait (ex: 1 seul chapitre issu du seed initial)
   * ou un texte tronqué, en téléchargeant l'intégralité de l'œuvre depuis DraCor / Project Gutenberg.
   */
  async function healBookChaptersIfTruncated(
    book: any,
    hint?: {
      id?: string;
      source?: string;
      downloadUrl?: string;
      coverUrl?: string;
      genre?: string;
      year?: number;
    }
  ) {
    if (!book) return book;
    if (book.publisher === CUSTOM_PUBLISHER) return book;

    const curatedMatch =
      findCuratedCatalogEntry(book.title, hint?.id) ||
      findCuratedCatalogEntry(book.title, book.slug) ||
      findCuratedCatalogEntry(book.title, book.id);

    const resolvedSourceId =
      (hint?.id && (hint.id.startsWith('dracor:') || hint.id.startsWith('gutenberg:')))
        ? hint.id
        : curatedMatch?.id || hint?.id || book.slug || '';
    const resolvedSource = curatedMatch?.source || hint?.source || 'Patrimoine';
    const resolvedDownloadUrl = hint?.downloadUrl || curatedMatch?.downloadUrl;

    const canRefetchSource =
      Boolean(resolvedDownloadUrl) ||
      resolvedSourceId.startsWith('dracor:') ||
      resolvedSourceId.startsWith('gutenberg:');

    if (!canRefetchSource) return book;

    let hasLegacyDefect = false;
    let actualChapter1Words = book.totalWords || 0;
    if (book.totalChapters <= 1) {
      const ch1 = await server.prisma.chapter.findFirst({
        where: { bookId: book.id, number: 1 },
        select: { contentHtml: true, wordCount: true },
      });
      const sample = ch1?.contentHtml || '';
      const plainWords = sample
        .replace(/<[^>]*>/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;
      actualChapter1Words = plainWords || ch1?.wordCount || 0;
      hasLegacyDefect =
        plainWords < 450 ||
        /Life and Letters of Thomas Henry Huxley|Mornings in the College Chapel|eBook of The Robbers|Household Tales by Brothers Grimm/i.test(
          sample
        ) ||
        /&quot;|&#0*39;/.test(sample);
    }

    const needsRefresh =
      book.totalWords <= 1800 ||
      book.totalChapters <= 1 ||
      actualChapter1Words < 450 ||
      (book.totalChapters === 30 && book.totalWords > 60000) ||
      hasLegacyDefect;

    if (!needsRefresh) return book;

    try {
      const content = await fetchAndSanitizeBookContent({
        id: resolvedSourceId,
        source: resolvedSource,
        title: book.title,
        author: book.author,
        language: book.language === 'de' ? 'de' : 'fr',
        genre: hint?.genre || book.genre,
        year: hint?.year || book.year,
        downloadUrl: resolvedDownloadUrl,
      });

      if (!content.chapters || content.chapters.length === 0) return book;

      const totalWords = content.chapters.reduce((sum, ch) => sum + ch.wordCount, 0);
      await server.prisma.chapter.deleteMany({ where: { bookId: book.id } });
      const updatedBook = await server.prisma.book.update({
        where: { id: book.id },
        data: {
          cefrLevel: content.computedCefrLevel,
          publisher: `${resolvedSource} (Édition Numérique Intégrale)`,
          totalChapters: content.chapters.length,
          totalWords,
          ...(hint?.coverUrl && !book.coverImage && { coverImage: hint.coverUrl }),
          chapters: {
            create: content.chapters.map((ch) => ({
              number: ch.number,
              title: ch.title,
              contentHtml: ch.contentHtml,
              wordCount: ch.wordCount,
            })),
          },
        },
        include: {
          chapters: {
            select: { id: true, number: true, title: true, wordCount: true },
            orderBy: { number: 'asc' },
          },
        },
      });
      return updatedBook;
    } catch (err) {
      console.warn(`Impossible de rafraîchir le texte intégral pour « ${book.title} »:`, err);
      return book;
    }
  }

  // 1. Lister tous les livres du catalogue avec filtres de recherche et niveau CECR
  server.get('/', async (request) => {
    const { search, level, lang } = request.query as { search?: string; level?: string; lang?: string };

    // Tenter de décoder le token JWT si l'utilisateur est connecté pour indiquer ses favoris
    let userId: string | null = null;
    try {
      const authHeader = request.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const decoded = server.jwt.verify<{ id: string }>(authHeader.substring(7));
        userId = decoded.id;
      }
    } catch {
      // Utilisateur anonyme, pas d'erreur
    }

    const whereClause: any = { ...PUBLIC_BOOKS_ONLY };
    if (level && level !== 'ALL') {
      whereClause.cefrLevel = level.toUpperCase();
    }
    if (lang && lang !== 'ALL') {
      whereClause.language = lang.toLowerCase();
    }
    if (search) {
      whereClause.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { author: { contains: search, mode: 'insensitive' } },
        { genre: { contains: search, mode: 'insensitive' } },
      ];
    }

    const books = await server.prisma.book.findMany({
      where: whereClause,
      include: {
        chapters: {
          select: {
            id: true,
            number: true,
            title: true,
            wordCount: true,
            contentHtml: true,
          },
          orderBy: {
            number: 'asc',
          },
        },
        ...(userId && {
          userBooks: {
            where: { userId },
          },
        }),
      },
      orderBy: {
        title: 'asc',
      },
    });

    return books.map((book: any) => {
      const userBook = book.userBooks && book.userBooks.length > 0 ? book.userBooks[0] : null;
      const excerpt = naturalExcerpt(book.chapters?.[0]?.contentHtml);

      const cleanChapters = book.chapters?.map((ch: any) => ({
        id: ch.id,
        number: ch.number,
        title: ch.title,
        wordCount: ch.wordCount,
      }));

      return {
        id: book.id,
        slug: book.slug,
        title: book.title,
        author: book.author,
        description: book.description,
        excerpt: excerpt || book.description,
        coverColor: book.coverColor,
        coverImage: book.coverImage,
        publisher: book.publisher,
        language: book.language,
        cefrLevel: book.cefrLevel,
        year: book.year,
        genre: book.genre,
        totalChapters: book.totalChapters,
        totalWords: book.totalWords,
        chapters: cleanChapters,
        isAdded: Boolean(userBook),
        currentChapter: userBook?.currentChapter || 1,
        progressPercent: userBook?.progressPercent || 0,
        status: userBook?.status || 'not_started',
      };
    });
  });

  // 1a. Récupérer le corpus lexical gradué CECR (A1, A2, B1, B2, C1, C2) depuis PostgreSQL
  server.get('/corpus', async (request) => {
    const { language: rawLang, level } = request.query as {
      language?: string;
      level?: string;
    };
    const language = rawLang === 'de' ? 'de' : 'fr';
    const allowedLevels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
    const whereClause: any = { language };
    if (level && allowedLevels.includes(level.toUpperCase())) {
      whereClause.cefrLevel = level.toUpperCase();
    }

    let items = await server.prisma.corpusLexicon.findMany({
      where: whereClause,
      select: {
        lemma: true,
        cefrLevel: true,
        partOfSpeech: true,
      },
      orderBy: [{ cefrLevel: 'asc' }, { lemma: 'asc' }],
    });

    // Sécurité si le seed n'avait pas encore peuplé la table ou les nouveaux niveaux A1/A2
    const hasA1 = items.some((i) => i.cefrLevel === 'A1');
    if ((items.length === 0 || !hasA1) && !level) {
      await seedCorpusLexicon(server.prisma);
      items = await server.prisma.corpusLexicon.findMany({
        where: whereClause,
        select: {
          lemma: true,
          cefrLevel: true,
          partOfSpeech: true,
        },
        orderBy: [{ cefrLevel: 'asc' }, { lemma: 'asc' }],
      });
    }

    const counts = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
    for (const item of items) {
      if (item.cefrLevel in counts) {
        counts[item.cefrLevel as keyof typeof counts]++;
      }
    }

    return {
      language,
      total: items.length,
      counts,
      items,
    };
  });

  // 1b. Découverte d'ouvrages dans le catalogue public (8 classiques Paris 8 + Gutendex & DraCor) avec pagination
  server.get('/discover', async (request) => {
    const { query, lang, level, page: rawPage, paginated } = request.query as {
      query?: string;
      lang?: string;
      level?: string;
      page?: string;
      paginated?: string;
    };
    const language = (lang === 'fr' || lang === 'de') ? lang : 'all';
    const page = Math.max(1, parseInt(rawPage || '1', 10) || 1);

    // Identifier l'utilisateur connecté pour savoir quels livres sont dans "Mes Livres"
    let userId: string | null = null;
    try {
      const authHeader = request.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const decoded = server.jwt.verify<{ id: string }>(authHeader.substring(7));
        userId = decoded.id;
      }
    } catch {
      // Utilisateur anonyme
    }

    const userBookByTitle = new Map<
      string,
      {
        slug: string;
        id: string;
        currentChapter: number;
        totalChapters: number;
        totalWords: number;
        chapters: { id: string; number: number; title: string; wordCount: number }[];
      }
    >();
    if (userId) {
      const userBooks = await server.prisma.userBook.findMany({
        where: { userId },
        include: {
          book: {
            select: {
              id: true,
              slug: true,
              title: true,
              totalChapters: true,
              totalWords: true,
              chapters: {
                select: { id: true, number: true, title: true, wordCount: true },
                orderBy: { number: 'asc' },
              },
            },
          },
        },
      });
      for (const ub of userBooks) {
        userBookByTitle.set(ub.book.title.toLowerCase().trim(), {
          id: ub.book.id,
          slug: ub.book.slug,
          currentChapter: ub.currentChapter,
          totalChapters: ub.book.totalChapters,
          totalWords: ub.book.totalWords,
          chapters: ub.book.chapters,
        });
      }
    }

    // 1. Récupérer les œuvres du catalogue local uniquement sur la page 1
    let localCatalogItems: any[] = [];
    if (page === 1) {
      const dbWhere: any = { ...PUBLIC_BOOKS_ONLY };
      if (language !== 'all') {
        dbWhere.language = language;
      }
      if (level && level !== 'ALL') {
        dbWhere.cefrLevel = level.toUpperCase();
      }
      if (query && query.trim()) {
        dbWhere.OR = [
          { title: { contains: query.trim(), mode: 'insensitive' } },
          { author: { contains: query.trim(), mode: 'insensitive' } },
          { genre: { contains: query.trim(), mode: 'insensitive' } },
        ];
      }

      const dbBooks = await server.prisma.book.findMany({
        where: dbWhere,
        include: {
          chapters: {
            select: {
              id: true,
              number: true,
              title: true,
              wordCount: true,
              contentHtml: true,
            },
            orderBy: { number: 'asc' },
          },
        },
        orderBy: { year: 'asc' },
      });

      localCatalogItems = dbBooks.map((b) => {
        const excerpt = naturalExcerpt(b.chapters?.[0]?.contentHtml) || b.description || undefined;
        const cleanChapters = b.chapters?.map((ch) => ({
          id: ch.id,
          number: ch.number,
          title: ch.title,
          wordCount: ch.wordCount,
        }));
        const matchedUb = userBookByTitle.get(b.title.toLowerCase().trim());

        return {
          id: b.slug || b.id,
          slug: b.slug,
          source: 'Patrimoine' as const,
          title: b.title,
          author: b.author,
          language: (b.language === 'de' ? 'de' : 'fr') as 'fr' | 'de',
          cefrLevel: (b.cefrLevel === 'C1' || b.cefrLevel === 'B2' ? b.cefrLevel : 'B1') as 'B1' | 'B2' | 'C1',
          year: b.year,
          coverUrl: b.coverImage || undefined,
          coverColor: (b.coverColor || 'soleil') as any,
          description: b.description || 'Œuvre patrimoniale annotée pour la lecture critique.',
          excerpt,
          genre: b.genre,
          totalChapters: b.totalChapters,
          totalWords: b.totalWords,
          chapters: cleanChapters,
          currentChapter: matchedUb?.currentChapter || 1,
          isImported: Boolean(matchedUb),
        };
      });
    }

    // 2. Récupérer le catalogue externe paginé (Gutendex & DraCor)
    const externalResult = await searchPublicCatalog(query || '', language, page);
    const seenTitles = new Set(localCatalogItems.map((item) => item.title.toLowerCase().trim()));

    const mergedExternal = externalResult.items
      .filter((book) => !seenTitles.has(book.title.toLowerCase().trim()))
      .filter((book) => !level || level === 'ALL' || book.cefrLevel === level.toUpperCase())
      .map((book) => {
        const matchedUb = userBookByTitle.get(book.title.toLowerCase().trim());
        return {
          ...book,
          slug: matchedUb?.slug,
          currentChapter: matchedUb?.currentChapter || 1,
          isImported: Boolean(matchedUb),
          ...(matchedUb && {
            totalChapters: matchedUb.totalChapters,
            totalWords: matchedUb.totalWords,
            chapters: matchedUb.chapters,
          }),
        };
      });

    const combined = [...localCatalogItems, ...mergedExternal];

    if (paginated === '1' || paginated === 'true') {
      return {
        items: combined,
        page,
        hasMore: externalResult.hasMore,
        totalAvailable: externalResult.totalExternalCount + localCatalogItems.length,
      };
    }

    return combined;
  });

  // 1c. Importer un livre depuis le catalogue public dans sa bibliothèque ("Mes Livres")
  server.post('/import', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { id, title, author, language, source, genre, year, downloadUrl, coverUrl } = request.body as {
      id: string;
      title: string;
      author: string;
      language: string;
      source: string;
      genre?: string;
      year?: number;
      downloadUrl?: string;
      coverUrl?: string;
    };

    if (!title || !author) {
      return reply.status(400).send({ message: "Titre et auteur requis pour l'importation" });
    }

    // Vérifier si le livre existe déjà
    const baseSlug = title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    // Ne jamais laisser un identifiant absent (`{ id: undefined }` = filtre vide pour Prisma) correspondre à n'importe quel livre
    const lookupFilters: any[] = [{ slug: baseSlug }, { title: { equals: title, mode: 'insensitive' } }];
    if (id) lookupFilters.push({ id }, { slug: id });

    let book = await server.prisma.book.findFirst({
      where: {
        ...PUBLIC_BOOKS_ONLY,
        OR: lookupFilters,
      },
      include: {
        chapters: {
          select: { id: true, number: true, title: true, wordCount: true },
          orderBy: { number: 'asc' },
        },
      },
    });

    // Résoudre la source canonique (utile si l'ouvrage vient déjà de la base locale sans downloadUrl)
    const curatedMatch = findCuratedCatalogEntry(title, id);
    const resolvedSourceId =
      (id && (id.startsWith('dracor:') || id.startsWith('gutenberg:')))
        ? id
        : curatedMatch?.id || id || '';
    const resolvedSource = curatedMatch?.source || source || 'Catalogue Public';
    const resolvedDownloadUrl = downloadUrl || curatedMatch?.downloadUrl;

    if (book) {
      book = await healBookChaptersIfTruncated(book, {
        id: resolvedSourceId,
        source: resolvedSource,
        downloadUrl: resolvedDownloadUrl,
        coverUrl,
        genre,
        year,
      });
    }

    if (!book) {
      // Télécharger et découper le contenu
      const content = await fetchAndSanitizeBookContent({
        id: resolvedSourceId,
        source: resolvedSource,
        title,
        author,
        language: language === 'de' ? 'de' : 'fr',
        genre,
        year,
        downloadUrl: resolvedDownloadUrl,
      });

      const totalWords = content.chapters.reduce((sum, ch) => sum + ch.wordCount, 0);

      // Créer le livre et ses chapitres
      book = await server.prisma.book.create({
        data: {
          slug: `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`,
          title,
          author,
          language: language === 'de' ? 'de' : 'fr',
          cefrLevel: content.computedCefrLevel,
          publisher: `${resolvedSource} (Édition Numérique Libre)`,
          description: `Ouvrage importé depuis le catalogue public ${resolvedSource || 'Gutenberg/DraCor'}.`,
          coverColor: language === 'de' ? 'prune' : 'sauge',
          coverImage: coverUrl || null,
          year: typeof year === 'number' ? year : 1850,
          genre: genre || 'Patrimoine classique',
          totalChapters: content.chapters.length,
          totalWords,
          chapters: {
            create: content.chapters.map((ch) => ({
              number: ch.number,
              title: ch.title,
              contentHtml: ch.contentHtml,
              wordCount: ch.wordCount,
            })),
          },
        },
        include: {
          chapters: {
            select: { id: true, number: true, title: true, wordCount: true },
            orderBy: { number: 'asc' },
          },
        },
      });
    }

    // L'ajouter à la bibliothèque personnelle de l'utilisateur
    await server.prisma.userBook.upsert({
      where: {
        userId_bookId: {
          userId: decoded.id,
          bookId: book.id,
        },
      },
      update: {
        status: 'reading',
      },
      create: {
        userId: decoded.id,
        bookId: book.id,
        currentChapter: 1,
        progressPercent: 0,
        status: 'reading',
      },
    });

    return {
      success: true,
      message: `« ${book.title} » a été ajouté avec succès dans Mes Livres !`,
      book,
    };
  });

  // 1d. Créer et sauvegarder un texte ou document personnalisé depuis l'Atelier & Studio (/reader)
  server.post('/custom', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { title, author, language, contentText, cefrLevel, genre } = request.body as {
      title?: string;
      author?: string;
      language?: string;
      contentText?: string;
      cefrLevel?: string;
      genre?: string;
    };

    if (!contentText || !contentText.trim()) {
      return reply.status(400).send({ message: 'Le texte du document ne peut pas être vide' });
    }

    const cleanTitle = (title || 'Texte d’étude personnalisé').trim();
    const cleanAuthor = (author || 'Atelier de Lecture · WonderWord').trim();
    const cleanLang = ['fr', 'de', 'en', 'es', 'ru'].includes((language || '').toLowerCase())
      ? (language || 'fr').toLowerCase()
      : 'fr';

    const baseSlug = cleanTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'texte-etude';

    const chapters = splitTextIntoChapters(contentText, cleanLang);
    const totalWords = chapters.reduce((sum, ch) => sum + ch.wordCount, 0);
    const computedLevel = classifyTextReadability(contentText, { language: cleanLang, genre });

    const coverColors = ['sauge', 'prune', 'soleil', 'terre', 'bleuet'] as const;
    const chosenColor = coverColors[cleanTitle.length % coverColors.length];

    const book = await server.prisma.book.create({
      data: {
        slug: `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`,
        title: cleanTitle,
        author: cleanAuthor,
        language: cleanLang,
        cefrLevel: cefrLevel && cefrLevel !== 'A2' ? cefrLevel : computedLevel,
        publisher: CUSTOM_PUBLISHER,
        description: contentText.trim().slice(0, 240) + (contentText.trim().length > 240 ? '…' : ''),
        coverColor: chosenColor,
        year: new Date().getFullYear(),
        genre: genre || 'Document d’étude & Atelier',
        totalChapters: chapters.length,
        totalWords,
        chapters: {
          create: chapters.map((ch) => ({
            number: ch.number,
            title: ch.title,
            contentHtml: ch.contentHtml,
            wordCount: ch.wordCount,
          })),
        },
      },
      include: {
        chapters: {
          select: {
            id: true,
            number: true,
            title: true,
            wordCount: true,
          },
          orderBy: { number: 'asc' },
        },
      },
    });

    await server.prisma.userBook.upsert({
      where: {
        userId_bookId: {
          userId: decoded.id,
          bookId: book.id,
        },
      },
      update: {
        status: 'reading',
        currentChapter: 1,
      },
      create: {
        userId: decoded.id,
        bookId: book.id,
        currentChapter: 1,
        progressPercent: 0,
        status: 'reading',
      },
    });

    return {
      success: true,
      message: `« ${book.title} » a été enregistré dans votre bibliothèque !`,
      book,
    };
  });

  // 2. Bibliothèque personnelle de l'utilisateur connecté ("Mes Livres")
  server.get('/my-library', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { search, level, lang } = request.query as {
      search?: string;
      level?: string;
      lang?: string;
    };

    const bookFilter: any = {};
    if (level && level !== 'ALL') {
      bookFilter.cefrLevel = level.toUpperCase();
    }
    if (lang && lang !== 'ALL') {
      bookFilter.language = lang.toLowerCase();
    }
    if (search && search.trim()) {
      bookFilter.OR = [
        { title: { contains: search.trim(), mode: 'insensitive' } },
        { author: { contains: search.trim(), mode: 'insensitive' } },
        { genre: { contains: search.trim(), mode: 'insensitive' } },
      ];
    }

    const userBooks = await server.prisma.userBook.findMany({
      where: {
        userId: decoded.id,
        ...(Object.keys(bookFilter).length > 0 && { book: bookFilter }),
      },
      include: {
        book: {
          include: {
            chapters: {
              select: {
                id: true,
                number: true,
                title: true,
                wordCount: true,
                contentHtml: true,
              },
              orderBy: {
                number: 'asc',
              },
            },
          },
        },
      },
      orderBy: {
        lastReadAt: 'desc',
      },
    });

    return userBooks.map((ub) => {
      const activeChapterObj =
        ub.book.chapters?.find((c: any) => c.number === (ub.currentChapter || 1)) ||
        ub.book.chapters?.[0];

      const excerpt = naturalExcerpt(activeChapterObj?.contentHtml);

      const cleanChapters = ub.book.chapters?.map((ch: any) => ({
        id: ch.id,
        number: ch.number,
        title: ch.title,
        wordCount: ch.wordCount,
      }));

      return {
        id: ub.book.id,
        slug: ub.book.slug,
        title: ub.book.title,
        author: ub.book.author,
        description: ub.book.description,
        excerpt: excerpt || ub.book.description,
        coverColor: ub.book.coverColor,
        coverImage: ub.book.coverImage,
        publisher: ub.book.publisher,
        language: ub.book.language,
        cefrLevel: ub.book.cefrLevel,
        year: ub.book.year,
        genre: ub.book.genre,
        totalChapters: ub.book.totalChapters,
        totalWords: ub.book.totalWords,
        isAdded: true,
        currentChapter: ub.currentChapter,
        currentChapterTitle: activeChapterObj?.title || undefined,
        progressPercent: ub.progressPercent,
        status: ub.status,
        lastReadAt: ub.lastReadAt,
        chapters: cleanChapters,
      };
    });
  });

  // 2b. Vider intégralement sa bibliothèque personnelle ("Mes Livres")
  server.delete('/my-library/clear', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    await server.prisma.userBook.deleteMany({
      where: { userId: decoded.id },
    });

    return {
      success: true,
      message: 'Votre bibliothèque personnelle a été entièrement vidée.',
    };
  });

  /**
   * Recherche tolérante d'un livre par UUID, slug exact, préfixe de slug ou identifiant de catalogue
   */
  async function findBookTolerant(idOrSlug: string, includeFullChapters = false) {
    const cleanId = decodeURIComponent(idOrSlug || '').trim();
    if (!cleanId) return null;

    const curated = findCuratedCatalogEntry(cleanId, cleanId);
    const orFilters: any[] = [
      { id: cleanId },
      { slug: cleanId },
      { slug: { startsWith: cleanId } },
      { title: { equals: cleanId, mode: 'insensitive' } },
    ];
    if (curated) {
      orFilters.push({ title: { equals: curated.title, mode: 'insensitive' } });
    }

    return server.prisma.book.findFirst({
      where: { OR: orFilters },
      include: {
        chapters: includeFullChapters
          ? { orderBy: { number: 'asc' } }
          : {
              select: {
                id: true,
                number: true,
                title: true,
                wordCount: true,
              },
              orderBy: { number: 'asc' },
            },
      },
    });
  }

  // 3. Obtenir un livre spécifique avec tous ses chapitres
  server.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    let book = await findBookTolerant(id, true);

    if (!book) {
      return reply.status(404).send({ message: 'Livre introuvable' });
    }

    book = await healBookChaptersIfTruncated(book);

    return book;
  });

  // 4. Obtenir le contenu textuel d'un chapitre spécifique (avec le sommaire complet du livre)
  server.get('/:id/chapters/:number', async (request, reply) => {
    const { id, number } = request.params as { id: string; number: string };
    const requestedNumber = parseInt(number, 10) || 1;

    const foundBook = await findBookTolerant(id, false);

    if (!foundBook) {
      return reply.status(404).send({ message: 'Livre introuvable' });
    }

    const book = (await healBookChaptersIfTruncated(foundBook)) ?? foundBook;

    const safeChapterNum = Math.max(
      1,
      Math.min(requestedNumber, book.totalChapters || 1)
    );

    let chapter = await server.prisma.chapter.findUnique({
      where: {
        bookId_number: {
          bookId: book.id,
          number: safeChapterNum,
        },
      },
    });

    if (!chapter) {
      chapter = await server.prisma.chapter.findFirst({
        where: { bookId: book.id },
        orderBy: { number: 'asc' },
      });
    }

    if (!chapter) {
      return reply.status(404).send({ message: 'Chapitre introuvable' });
    }

    return {
      book: {
        id: book.id,
        slug: book.slug,
        title: book.title,
        author: book.author,
        language: book.language,
        cefrLevel: book.cefrLevel,
        totalChapters: book.totalChapters,
        chapters: book.chapters,
      },
      chapter: {
        id: chapter.id,
        number: chapter.number,
        title: chapter.title,
        contentHtml: chapter.contentHtml,
        wordCount: chapter.wordCount,
        audioUrl: chapter.audioUrl,
      },
    };
  });

  // 4b. Analyser un mot cliqué dans le lecteur (API Phonétique IPA, traduction, définition, grammaire)
  server.post('/analyze-word', async (request, reply) => {
    const { word, language, sentence } = request.body as {
      word: string;
      language?: SupportedLanguage;
      sentence?: string;
    };

    if (!word || !word.trim()) {
      return reply.status(400).send({ message: 'Mot requis pour l’analyse' });
    }

    const supported: SupportedLanguage[] = ['fr', 'de', 'en', 'es', 'ru'];
    const lang: SupportedLanguage =
      language && supported.includes(language) ? language : 'fr';
    const analysis = await analyzeLiteraryWord(word, lang, sentence);
    return analysis;
  });

  // 4c. Lister les signets (bookmarks) et surlignages (highlights) d'un livre pour l'utilisateur
  server.get('/:id/annotations', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { id } = request.params as { id: string };

    const book = await server.prisma.book.findFirst({
      where: { OR: [{ id }, { slug: id }] },
    });

    if (!book) {
      return reply.status(404).send({ message: 'Livre introuvable' });
    }

    const annotations = await server.prisma.readerAnnotation.findMany({
      where: {
        userId: decoded.id,
        bookId: book.id,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return annotations;
  });

  // 4d. Créer un signet ou un surlignage dans le lecteur
  server.post('/:id/annotations', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { id } = request.params as { id: string };
    const { chapterNumber, type, selectedText, note, color } = request.body as {
      chapterNumber: number;
      type?: 'bookmark' | 'highlight';
      selectedText: string;
      note?: string;
      color?: string;
    };

    const book = await server.prisma.book.findFirst({
      where: { OR: [{ id }, { slug: id }] },
    });

    if (!book) {
      return reply.status(404).send({ message: 'Livre introuvable' });
    }

    const annotation = await server.prisma.readerAnnotation.create({
      data: {
        userId: decoded.id,
        bookId: book.id,
        chapterNumber: chapterNumber || 1,
        type: type || 'bookmark',
        selectedText: selectedText || `Chapitre ${chapterNumber || 1}`,
        note: note || null,
        color: color || 'soleil',
      },
    });

    return annotation;
  });

  // 4e. Supprimer un signet ou surlignage
  server.delete('/:id/annotations/:annotationId', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { annotationId } = request.params as { id: string; annotationId: string };

    await server.prisma.readerAnnotation.deleteMany({
      where: {
        id: annotationId,
        userId: decoded.id,
      },
    });

    return { success: true };
  });

  // 4f. Lister et sauvegarder les mots inspectés dans les cartes de vocabulaire FSRS-4.5
  server.get('/vocabulary', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const cards = await server.prisma.vocabularyCard.findMany({
      where: { userId: decoded.id },
      orderBy: [{ nextReview: 'asc' }, { createdAt: 'desc' }],
    });
    const now = new Date();
    return cards.map((card) => enrichVocabularyCard(card, now));
  });

  server.post('/vocabulary', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const {
      bookId,
      word,
      ipa,
      translation,
      definition,
      grammatical,
      contextSentence,
      language,
      status,
    } = request.body as {
      bookId?: string;
      word: string;
      ipa?: string;
      translation?: string;
      definition?: string;
      grammatical?: string;
      contextSentence?: string;
      language?: string;
      status?: string;
    };

    if (typeof word !== 'string' || !word.trim()) {
      return reply.status(400).send({ message: 'Mot requis' });
    }
    if (word.trim().length > VOCAB_LIMITS.word) {
      return reply
        .status(400)
        .send({ message: `Mot ou expression trop long (${VOCAB_LIMITS.word} caractères max.)` });
    }

    const supported: SupportedLanguage[] = ['fr', 'de', 'en', 'es', 'ru'];
    const rawLang = (typeof language === 'string' ? language : 'fr').toLowerCase() as SupportedLanguage;
    const lang: SupportedLanguage = supported.includes(rawLang) ? rawLang : 'fr';
    const cleanWord = word.trim();
    const validStatuses = ['new', 'learning', 'review', 'mastered'];
    const targetStatus =
      typeof status === 'string' && validStatuses.includes(status) ? status : undefined;
    const cleanContext =
      contextSentence === undefined || contextSentence === null
        ? undefined
        : capText(contextSentence, VOCAB_LIMITS.contextSentence);

    // Un identifiant de livre inconnu ne doit pas faire échouer l'ajout (clé étrangère).
    let linkedBookId: string | null = null;
    if (typeof bookId === 'string' && bookId) {
      const book = await server.prisma.book.findUnique({ where: { id: bookId }, select: { id: true } });
      linkedBookId = book ? book.id : null;
    }

    const existingCard = await server.prisma.vocabularyCard.findUnique({
      where: { userId_word_language: { userId: decoded.id, word: cleanWord, language: lang } },
    });

    // Auto-enrichissement linguistique si l'utilisateur crée une carte manuellement sans IPA/définition
    let resolvedIpa = capText(ipa, VOCAB_LIMITS.ipa);
    let resolvedTranslation = capText(translation, VOCAB_LIMITS.translation);
    let resolvedDefinition = capText(definition, VOCAB_LIMITS.definition);
    let resolvedGrammatical = capText(grammatical, VOCAB_LIMITS.grammatical);

    if (!existingCard && (!resolvedIpa || !resolvedDefinition)) {
      try {
        const analyzed = await analyzeLiteraryWord(cleanWord, lang, cleanContext);
        if (!resolvedIpa) resolvedIpa = analyzed.ipa;
        if (!resolvedTranslation) resolvedTranslation = analyzed.translation;
        if (!resolvedDefinition) resolvedDefinition = analyzed.definition;
        if (!resolvedGrammatical) resolvedGrammatical = analyzed.grammatical;
      } catch {
        // Fallback gracieux
      }
    }

    const now = new Date();
    const masteredFuture = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    // Carte déjà présente : ne jamais écraser ce que l'apprenant a saisi ou corrigé.
    // On complète seulement les champs vides et la phrase de contexte manquante.
    const isBlank = (value: string | null | undefined) =>
      !value || !value.trim() || value.trim() === '//';
    const card = await server.prisma.vocabularyCard.upsert({
      where: {
        userId_word_language: {
          userId: decoded.id,
          word: cleanWord,
          language: lang,
        },
      },
      update: {
        ...(resolvedIpa && isBlank(existingCard?.ipa) && { ipa: resolvedIpa }),
        ...(resolvedTranslation &&
          (isBlank(existingCard?.translation) || existingCard?.translation === cleanWord) && {
            translation: resolvedTranslation,
          }),
        ...(resolvedDefinition && isBlank(existingCard?.definition) && { definition: resolvedDefinition }),
        ...(resolvedGrammatical &&
          (isBlank(existingCard?.grammatical) || existingCard?.grammatical === 'Terme lexical') && {
            grammatical: resolvedGrammatical,
          }),
        ...(cleanContext && !existingCard?.contextSentence && { contextSentence: cleanContext }),
        ...(targetStatus && {
          status: targetStatus,
          ...(targetStatus === 'mastered'
            ? { stability: 30, nextReview: masteredFuture, lastReview: now }
            : {}),
        }),
      },
      create: {
        userId: decoded.id,
        bookId: linkedBookId,
        word: cleanWord,
        ipa: resolvedIpa || '//',
        translation: resolvedTranslation || cleanWord,
        definition: resolvedDefinition || '',
        grammatical: resolvedGrammatical || 'Terme lexical',
        contextSentence: cleanContext || null,
        language: lang,
        status: targetStatus || 'new',
        stability: targetStatus === 'mastered' ? 30 : 0,
        difficulty: 5.0,
        reps: targetStatus === 'mastered' ? 4 : 0,
        lastReview: targetStatus === 'mastered' ? now : null,
        nextReview: targetStatus === 'mastered' ? masteredFuture : now,
      },
    });

    return {
      success: true,
      card: enrichVocabularyCard(card, now),
    };
  });

  // 4f-bis. Soumettre une révision FSRS-4.5 (1 = À revoir, 2 = Difficile, 3 = Bien, 4 = Facile)
  server.post('/vocabulary/:cardId/review', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { cardId } = request.params as { cardId: string };
    const { rating } = request.body as { rating?: number };

    if (!rating || ![1, 2, 3, 4].includes(rating)) {
      return reply.status(400).send({ message: 'Note FSRS invalide (attendu : 1, 2, 3 ou 4)' });
    }

    const existing = await server.prisma.vocabularyCard.findFirst({
      where: { id: cardId, userId: decoded.id },
    });

    if (!existing) {
      return reply.status(404).send({ message: 'Carte introuvable' });
    }

    const now = new Date();
    const outcome = applyFsrsReview(existing, rating as FsrsRating, now);

    const updated = await server.prisma.vocabularyCard.update({
      where: { id: cardId },
      data: {
        status: outcome.status,
        stability: outcome.stability,
        difficulty: outcome.difficulty,
        elapsedDays: outcome.elapsedDays,
        scheduledDays: outcome.scheduledDays,
        reps: outcome.reps,
        lapses: outcome.lapses,
        lastReview: outcome.lastReview,
        nextReview: outcome.nextReview,
      },
    });

    return {
      success: true,
      card: enrichVocabularyCard(updated, now),
      intervalLabel: outcome.intervalLabel,
      promotedToMastered: outcome.promotedToMastered,
    };
  });

  // 4f-ter. Modifier les champs d'une carte de vocabulaire (édition manuelle)
  server.put('/vocabulary/:cardId', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { cardId } = request.params as { cardId: string };
    const { word, ipa, translation, definition, grammatical, contextSentence } = request.body as {
      word?: string;
      ipa?: string;
      translation?: string;
      definition?: string;
      grammatical?: string;
      contextSentence?: string;
    };

    const existing = await server.prisma.vocabularyCard.findFirst({
      where: { id: cardId, userId: decoded.id },
    });

    if (!existing) {
      return reply.status(404).send({ message: 'Carte introuvable' });
    }

    const nextWord = capText(word, VOCAB_LIMITS.word + 1) || undefined;
    if (nextWord && nextWord.length > VOCAB_LIMITS.word) {
      return reply
        .status(400)
        .send({ message: `Mot ou expression trop long (${VOCAB_LIMITS.word} caractères max.)` });
    }
    if (nextWord && nextWord !== existing.word) {
      const duplicate = await server.prisma.vocabularyCard.findFirst({
        where: { userId: decoded.id, word: nextWord, language: existing.language, NOT: { id: cardId } },
        select: { id: true },
      });
      if (duplicate) {
        return reply.status(409).send({ message: `Une carte « ${nextWord} » existe déjà dans votre paquet` });
      }
    }

    const updated = await server.prisma.vocabularyCard.update({
      where: { id: cardId },
      data: {
        ...(nextWord && { word: nextWord }),
        ...(typeof ipa === 'string' && { ipa: capText(ipa, VOCAB_LIMITS.ipa) || '//' }),
        ...(typeof translation === 'string' && {
          translation: capText(translation, VOCAB_LIMITS.translation),
        }),
        ...(typeof definition === 'string' && {
          definition: capText(definition, VOCAB_LIMITS.definition),
        }),
        ...(typeof grammatical === 'string' && {
          grammatical: capText(grammatical, VOCAB_LIMITS.grammatical) || 'Terme lexical',
        }),
        ...(typeof contextSentence === 'string' && {
          contextSentence: capText(contextSentence, VOCAB_LIMITS.contextSentence) || null,
        }),
      },
    });

    return {
      success: true,
      card: enrichVocabularyCard(updated, new Date()),
    };
  });

  // 4f-quater. Réinitialiser la planification FSRS d'une carte (remettre à réviser maintenant)
  server.post('/vocabulary/:cardId/reset', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { cardId } = request.params as { cardId: string };

    const existing = await server.prisma.vocabularyCard.findFirst({
      where: { id: cardId, userId: decoded.id },
    });

    if (!existing) {
      return reply.status(404).send({ message: 'Carte introuvable' });
    }

    const now = new Date();
    const updated = await server.prisma.vocabularyCard.update({
      where: { id: cardId },
      data: {
        status: 'new',
        stability: 0,
        difficulty: 5.0,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 0,
        lapses: 0,
        lastReview: null,
        nextReview: now,
      },
    });

    return {
      success: true,
      card: enrichVocabularyCard(updated, now),
    };
  });

  // 4f-quinquies. Restaurer exactement l'état précédent d'une carte après un clic "Annuler" en session FSRS
  server.post('/vocabulary/:cardId/restore', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { cardId } = request.params as { cardId: string };
    const body = request.body as {
      status?: string;
      stability?: number;
      difficulty?: number;
      elapsedDays?: number;
      scheduledDays?: number;
      reps?: number;
      lapses?: number;
      lastReview?: string | null;
      nextReview?: string;
    };

    const existing = await server.prisma.vocabularyCard.findFirst({
      where: { id: cardId, userId: decoded.id },
    });

    if (!existing) {
      return reply.status(404).send({ message: 'Carte introuvable' });
    }

    // L'état restauré vient du client : valeurs bornées et dates validées
    // (une valeur NaN ou une date invalide faisait échouer Prisma en 500).
    const validStatuses = ['new', 'learning', 'review', 'mastered'];
    const stability = boundedNumber(body.stability, 0, 36500);
    const difficulty = boundedNumber(body.difficulty, 1, 10);
    const elapsedDays = boundedNumber(body.elapsedDays, 0, 36500);
    const scheduledDays = boundedNumber(body.scheduledDays, 0, 36500);
    const reps = boundedNumber(body.reps, 0, 100000);
    const lapses = boundedNumber(body.lapses, 0, 100000);
    const nextReview = validDate(body.nextReview);
    const lastReview = body.lastReview === null ? null : validDate(body.lastReview);
    const updated = await server.prisma.vocabularyCard.update({
      where: { id: cardId },
      data: {
        ...(typeof body.status === 'string' &&
          validStatuses.includes(body.status) && { status: body.status }),
        ...(stability !== undefined && { stability }),
        ...(difficulty !== undefined && { difficulty }),
        ...(elapsedDays !== undefined && { elapsedDays }),
        ...(scheduledDays !== undefined && { scheduledDays }),
        ...(reps !== undefined && { reps: Math.round(reps) }),
        ...(lapses !== undefined && { lapses: Math.round(lapses) }),
        ...(lastReview !== undefined && { lastReview }),
        ...(nextReview && { nextReview }),
      },
    });

    return {
      success: true,
      card: enrichVocabularyCard(updated, new Date()),
    };
  });

  // 4g. Mettre à jour le statut d'apprentissage d'une carte (new | learning | review | mastered)
  server.patch('/vocabulary/:cardId/status', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { cardId } = request.params as { cardId: string };
    const { status } = request.body as { status?: string };
    const validStatuses = ['new', 'learning', 'review', 'mastered'];

    if (!status || !validStatuses.includes(status)) {
      return reply.status(400).send({ message: 'Statut FSRS invalide' });
    }

    const existing = await server.prisma.vocabularyCard.findFirst({
      where: { id: cardId, userId: decoded.id },
    });

    if (!existing) {
      return reply.status(404).send({ message: 'Carte introuvable' });
    }

    const now = new Date();
    const nextData: any = { status };
    if (status === 'mastered') {
      nextData.stability = Math.max(existing.stability || 0, 30);
      nextData.lastReview = now;
      nextData.nextReview = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    } else if (existing.status === 'mastered') {
      // Réactivation : rendre immédiatement disponible pour une révision FSRS
      nextData.nextReview = now;
    }

    const updated = await server.prisma.vocabularyCard.update({
      where: { id: cardId },
      data: nextData,
    });

    return {
      success: true,
      card: enrichVocabularyCard(updated, now),
    };
  });

  // 4h. Supprimer une carte du paquet FSRS
  server.delete('/vocabulary/:cardId', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { cardId } = request.params as { cardId: string };

    const deleted = await server.prisma.vocabularyCard.deleteMany({
      where: { id: cardId, userId: decoded.id },
    });

    return {
      success: true,
      deletedCount: deleted.count,
    };
  });

  // 5. Ajouter un livre à sa bibliothèque personnelle
  server.post('/:id/add-to-library', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { id } = request.params as { id: string };

    const book = await server.prisma.book.findFirst({
      where: {
        OR: [{ id }, { slug: id }],
      },
    });

    if (!book) {
      return reply.status(404).send({ message: 'Livre introuvable' });
    }

    const userBook = await server.prisma.userBook.upsert({
      where: {
        userId_bookId: {
          userId: decoded.id,
          bookId: book.id,
        },
      },
      update: {
        status: 'reading',
      },
      create: {
        userId: decoded.id,
        bookId: book.id,
        currentChapter: 1,
        progressPercent: 0,
        status: 'reading',
      },
    });

    return {
      success: true,
      message: `« ${book.title} » ajouté à votre bibliothèque personnelle !`,
      userBook,
    };
  });

  // 6. Retirer un livre de sa bibliothèque personnelle
  server.delete('/:id/remove-from-library', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { id } = request.params as { id: string };
    const { title } = request.query as { title?: string };

    const orConditions: any[] = [
      { bookId: id },
      { id: id },
      { book: { id: id } },
      { book: { slug: id } },
    ];

    if (title && title.trim()) {
      orConditions.push({
        book: { title: { equals: title.trim(), mode: 'insensitive' } },
      });
    }

    const deleted = await server.prisma.userBook.deleteMany({
      where: {
        userId: decoded.id,
        OR: orConditions,
      },
    });

    return {
      success: true,
      deletedCount: deleted.count,
      message: `Livre retiré de votre bibliothèque.`,
    };
  });

  // 7. Mettre à jour la progression de lecture d'un livre
  server.put('/:id/progress', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const decoded = request.user as { id: string };
    const { id } = request.params as { id: string };
    const { currentChapter, progressPercent } = request.body as {
      currentChapter?: number;
      progressPercent?: number;
    };

    const book = await server.prisma.book.findFirst({
      where: {
        OR: [{ id }, { slug: id }],
      },
    });

    if (!book) {
      return reply.status(404).send({ message: 'Livre introuvable' });
    }

    const updated = await server.prisma.userBook.updateMany({
      where: {
        userId: decoded.id,
        bookId: book.id,
      },
      data: {
        ...(currentChapter !== undefined && { currentChapter }),
        ...(progressPercent !== undefined && { progressPercent }),
        lastReadAt: new Date(),
        status: (progressPercent || 0) >= 100 ? 'completed' : 'reading',
      },
    });

    return {
      success: true,
      updatedCount: updated.count,
    };
  });
}
