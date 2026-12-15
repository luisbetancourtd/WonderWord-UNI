import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Volume2,
  Bookmark,
  BookmarkPlus,
  Highlighter,
  Sparkles,
  X,
  ChevronLeft,
  ChevronRight,
  List,
  Headphones,
  Play,
  Pause,
  Square,
  SlidersHorizontal,
  Trash2,
  Plus,
  Check,
  Edit3,
  BookOpen,
  Globe,
  Upload,
  Eye,
  ExternalLink,
  Mic,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  DEFAULT_GEMINI_VOICES,
  createUnlockedAudio,
  fetchNeuralTtsAudio,
  speakWithBrowserTts,
} from '../../lib/tts';
import { evaluateFrenchLiaison } from '../../lib/frenchLiaison';
import {
  getSavedFontSize,
  getSavedIpaThreshold,
  getSavedShowLiaisons,
  getSavedTtsRate,
  getSavedTtsVoice,
  saveIpaThreshold,
  saveShowLiaisons,
  saveTtsRate,
  saveTtsVoice,
} from '../../lib/preferences';
import {
  resolveCorpusWordState,
  normalizeVocabularyLemma,
  type CorpusEntryItem,
  type CorpusCefrLevel,
} from '../../lib/corpusMatch';
import type { ViewType, BookSummary } from '../../types';

export type SupportedLang = 'fr' | 'de' | 'en' | 'es' | 'ru';

export interface ShadowingPracticePayload {
  word: string;
  ipa: string;
  sentence: string;
  translation?: string;
  language: SupportedLang;
  bookTitle?: string;
}

interface SelectedWord {
  word: string;
  lemma?: string;
  ipa: string;
  synonyms?: string[];
  translation: string;
  definition: string;
  grammatical: string;
  sentence?: string;
  corpusLevel?: CorpusCefrLevel;
}

interface ChapterSummaryItem {
  id: string;
  number: number;
  title: string;
  wordCount: number;
}

interface ChapterData {
  book: {
    id: string;
    slug?: string;
    title: string;
    author: string;
    language?: string;
    cefrLevel: string;
    totalChapters: number;
    chapters?: ChapterSummaryItem[];
  };
  chapter: {
    id: string;
    number: number;
    title: string;
    contentHtml: string;
    wordCount: number;
    audioUrl?: string;
  };
}

interface ReaderAnnotationItem {
  id: string;
  bookId: string;
  chapterNumber: number;
  type: 'bookmark' | 'highlight';
  selectedText: string;
  note?: string | null;
  color: string;
  createdAt: string;
}

interface VocabularyCardItem {
  id: string;
  word: string;
  ipa: string;
  language: string;
  status: string;
}

interface ReaderViewProps {
  bookId?: string;
  chapterNumber?: number;
  initialMode?: 'study' | 'book';
  onNavigate?: (view: ViewType) => void;
  onSelectBook?: (bookId: string, chapterNumber?: number) => void;
  onPracticeShadowing?: (payload: ShadowingPracticePayload) => void;
  onStatsChange?: () => void;
}

// Dictionnaire rapide côté client pour les gloses <ruby><rt> instantanées
const QUICK_IPA_FR: Record<string, string> = {
  sahara: '/sa.a.ʁa/',
  réparation: '/ʁe.pa.ʁa.sjɔ̃/',
  mille: '/mil/',
  'dessine-moi': '/de.sin.mwa/',
  mouton: '/mu.tɔ̃/',
  désert: '/de.zɛʁ/',
  moteur: '/mɔ.tœʁ/',
  mécanicien: '/me.ka.ni.sjɛ̃/',
  passagers: '/pa.sa.ʒe/',
  difficile: '/di.fi.sil/',
  question: '/kɛs.tjɔ̃/',
  naufragé: '/no.fʁa.ʒe/',
  radeau: '/ʁa.do/',
  surprise: '/syʁ.pʁiz/',
  foudre: '/fudʁ/',
  bonhomme: '/bɔ.nɔm/',
  extraordinaire: '/ɛk.stʁa.ɔʁ.di.nɛʁ/',
  gravement: '/ɡʁav.mɑ̃/',
  véritablement: '/ve.ʁi.ta.blə.mɑ̃/',
  planète: '/pla.nɛt/',
  astéroïde: '/as.te.ʁɔ.id/',
  château: '/ʃɑ.to/',
  métaphysique: '/me.ta.fi.zik/',
  optimisme: '/ɔp.ti.mism/',
  albatros: '/al.ba.tʁos/',
  équipage: '/e.ki.paʒ/',
  compagnons: '/kɔ̃.pa.ɲɔ̃/',
  gouffres: '/ɡufʁ/',
};

const QUICK_IPA_DE: Record<string, string> = {
  verwandlung: '/fɛɐ̯ˈvandlʊŋ/',
  ungeziefer: '/ˈʊnɡəˌt͡siːfɐ/',
  träumen: '/ˈtʁɔʏ̯mən/',
  unruhigen: '/ˈʊnˌʁuːɪɡn̩/',
  erwachte: '/ɛɐ̯ˈvaxtə/',
  ungeheuren: '/ˈʊnɡəˌhɔʏ̯ʁən/',
  verwandelt: '/fɛɐ̯ˈvandl̩t/',
  panzerartig: '/ˈpant͡sɐˌʔaːɐ̯tɪç/',
  rücken: '/ˈʁʏkn̩/',
  rotkäppchen: '/ˈʁoːtˌkɛpçən/',
  großmutter: '/ˈɡʁoːsˌmʊtɐ/',
  philosophie: '/filozoˈfiː/',
};

const STUDY_PRESETS: {
  label: string;
  title: string;
  author: string;
  lang: SupportedLang;
  text: string;
}[] = [
  {
    label: '🇫🇷 Saint-Exupéry',
    title: 'Le Petit Prince (Extrait)',
    author: 'Antoine de Saint-Exupéry',
    lang: 'fr',
    text: "J'ai ainsi vécu seul, sans personne avec qui parler véritablement, jusqu'à une panne dans le désert de Sahara, il y a six ans. Quelque chose s'était cassé dans mon moteur. Et comme je n'avais avec moi ni mécanicien, ni passagers, je me préparais à essayer de réussir, tout seul, une réparation difficile.\n\nLe premier soir je me suis donc endormi sur le sable à mille milles de toute terre habitée. J'étais bien plus isolé qu'un naufragé sur un radeau au milieu de l'océan. Alors vous imaginez ma surprise, au lever du jour, quand une drôle de petite voix m'a réveillé. Elle disait :\n\n— S'il vous plaît... dessine-moi un mouton !",
  },
  {
    label: '🇫🇷 Baudelaire (Poésie)',
    title: "L'Albatros — Les Fleurs du Mal",
    author: 'Charles Baudelaire',
    lang: 'fr',
    text: "Souvent, pour s'amuser, les hommes d'équipage prennent des albatros, vastes oiseaux des mers, qui suivent, indolents compagnons de voyage, le navire glissant sur les gouffres amers.\n\nLe Poète est semblable au prince des nuées qui hante la tempête et se rit de l'archer ; exilé sur le sol au milieu des huées, ses ailes de géant l'empêchent de marcher.",
  },
  {
    label: '🇩🇪 Franz Kafka',
    title: 'Die Verwandlung (Incipit)',
    author: 'Franz Kafka',
    lang: 'de',
    text: 'Als Gregor Samsa eines Morgens aus unruhigen Träumen erwachte, fand er sich in seinem Bett zu einem ungeheuren Ungeziefer verwandelt. Er lag auf seinem panzerartig harten Rücken und sah, wenn er den Kopf ein wenig hob, seinen gewölbten, braunen, von bogenförmigen Versteifungen geteilten Bauch.',
  },
  {
    label: '🇩🇪 Goethe (Faust)',
    title: 'Faust — Nacht (Monolog)',
    author: 'Johann Wolfgang von Goethe',
    lang: 'de',
    text: 'Habe nun, ach! Philosophie, Juristerei und Medizin, und leider auch Theologie durchaus studiert, mit heißem Bemühn. Da steh ich nun, ich armer Tor! Und bin so klug als wie zuvor.',
  },
];

function cleanToken(raw: string): string {
  return raw
    .trim()
    .replace(/^[«»"“”„'’‘()[\]{},.;:!?—–\-…]+/, '')
    .replace(/[«»"“”„'’‘()[\]{},.;:!?—–\-…]+$/, '')
    .replace(
      /^(l'|d'|qu'|n'|s'|j'|m'|t'|c'|L'|D'|Qu'|N'|S'|J'|M'|T'|C'|l’|d’|qu’|n’|s’|j’|m’|t’|c’|L’|D’|Qu’|N’|S’|J’|M’|T’|C’)/,
      ''
    )
    .trim();
}

function detectLanguageFromText(text: string): SupportedLang {
  const sample = text.slice(0, 800);
  if (/[а-яА-ЯёЁ]/.test(sample)) return 'ru';
  if (/[äöüßÄÖÜ]|\b(und|der|die|das|nicht|sich|einem|einer)\b/i.test(sample)) return 'de';
  if (/[ñ¿¡]|\b(el|la|los|las|una|para|como|pero)\b/i.test(sample)) return 'es';
  if (/\b(the|and|with|that|from|this|have|which)\b/i.test(sample)) return 'en';
  return 'fr';
}

export function quickClientIpa(
  rawWord: string,
  lang: SupportedLang,
  customMap?: Record<string, string>
): string {
  const clean = cleanToken(rawWord).toLowerCase();
  if (!clean) return '';
  if (customMap && customMap[clean]) return customMap[clean];
  if (lang === 'de' && QUICK_IPA_DE[clean]) return QUICK_IPA_DE[clean];
  if (lang === 'fr' && QUICK_IPA_FR[clean]) return QUICK_IPA_FR[clean];

  let p = clean;
  if (lang === 'de') {
    p = p
      .replace(/sch/g, 'ʃ')
      .replace(/^sp/g, 'ʃp')
      .replace(/^st/g, 'ʃt')
      .replace(/ch/g, 'ç')
      .replace(/ei|ai/g, 'aɪ̯')
      .replace(/eu|äu/g, 'ɔʏ̯')
      .replace(/au/g, 'aʊ̯')
      .replace(/ie/g, 'iː')
      .replace(/ä/g, 'ɛ')
      .replace(/ö/g, 'œ')
      .replace(/ü/g, 'ʏ')
      .replace(/ß/g, 's')
      .replace(/ung$/g, 'ʊŋ')
      .replace(/er$/g, 'ɐ')
      .replace(/w/g, 'v')
      .replace(/z/g, 't͡s')
      .replace(/r/g, 'ʁ');
    return `/${p}/`;
  }

  if (lang === 'es') {
    p = p
      .replace(/ch/g, 't͡ʃ')
      .replace(/ll/g, 'ʎ')
      .replace(/ñ/g, 'ɲ')
      .replace(/rr/g, 'r')
      .replace(/qu(?=[eiéí])/g, 'k')
      .replace(/c(?=[eiéí])/g, 's')
      .replace(/c/g, 'k')
      .replace(/j/g, 'x')
      .replace(/z/g, 's')
      .replace(/h/g, '');
    return `/${p}/`;
  }

  if (lang === 'en') {
    p = p
      .replace(/tion$/g, 'ʃən')
      .replace(/sh/g, 'ʃ')
      .replace(/ch/g, 't͡ʃ')
      .replace(/th/g, 'θ')
      .replace(/ee|ea/g, 'iː')
      .replace(/oo/g, 'uː')
      .replace(/ou|ow/g, 'aʊ')
      .replace(/ing$/g, 'ɪŋ')
      .replace(/r/g, 'ɹ');
    return `/${p}/`;
  }

  if (lang === 'ru') {
    const ruMap: Record<string, string> = {
      а: 'a', б: 'b', в: 'v', г: 'ɡ', д: 'd', е: 'je', ё: 'jo', ж: 'ʐ', з: 'z',
      и: 'i', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
      с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 't͡s', ч: 't͡ɕ', ш: 'ʂ', щ: 'ɕː',
      ъ: '', ы: 'ɨ', ь: 'ʲ', э: 'ɛ', ю: 'ju', я: 'ja',
    };
    p = Array.from(p)
      .map((ch) => ruMap[ch] ?? ch)
      .join('');
    return `/${p}/`;
  }

  // Français par défaut
  p = p
    .replace(/tion(s?)$/, 'sjɔ̃')
    .replace(/ement$/, 'ə@M_AN@')
    .replace(/ment$/, '@M_AN@')
    .replace(/eill(e?s?)$/g, 'ɛ@YOD@$1')
    .replace(/aill(e?s?)$/g, 'a@YOD@$1')
    .replace(/(?:eu|œu)ill(e?s?)$/g, 'œ@YOD@$1')
    .replace(/ouill(e?s?)$/g, 'u@YOD@$1')
    .replace(/eau(x?)$/, 'o')
    .replace(/ou/g, 'u')
    .replace(/oi/g, 'wa')
    .replace(/au/g, 'o')
    .replace(/ai|ei/g, 'ɛ')
    .replace(/eu|œu/g, 'ø')
    .replace(/ch/g, 'ʃ')
    .replace(/gn/g, 'ɲ')
    .replace(/qu/g, 'k')
    .replace(/(?:an|am|en|em)(?![aeiouyéèêɑɔɛøœə@])/g, 'ɑ̃')
    .replace(/(?:on|om)(?![aeiouyéèêɑɔɛøœə@])/g, 'ɔ̃')
    .replace(/(?:in|im|ain|ein)(?![aeiouyéèêɑɔɛøœə@])/g, 'ɛ̃')
    .replace(/^ex(?=[aeiouyéèêh])/g, 'ɛɡz')
    .replace(/x(?!$)/g, 'ks')
    .replace(/r/g, 'ʁ')
    .replace(/@YOD@/g, 'j')
    .replace(/[é]/g, 'e')
    .replace(/[èêë]/g, 'ɛ')
    .replace(/u/g, 'y')
    .replace(/[dsxtzp]$/, '')
    .replace(/e$/, '')
    .replace(/@M_AN@/g, 'mɑ̃');
  return `/${p || clean}/`;
}

/**
 * Extraction légère du texte d'un fichier EPUB (archive ZIP contenant des fichiers XHTML/HTML)
 * ou d'un fichier texte/HTML dans le navigateur
 */
async function extractTextFromUploadedFile(file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  if (ext === 'txt' || ext === 'md') {
    return await file.text();
  }

  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') {
    const rawHtml = await file.text();
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
    return doc.body?.innerText?.trim() || rawHtml.replace(/<[^>]*>/g, ' ').trim();
  }

  if (ext === 'epub') {
    // Lecture binaire des entrées ZIP non-compressées ou décompressées via DecompressionStream
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const extractedParts: string[] = [];

    let offset = 0;
    while (offset + 30 < bytes.length) {
      // Signature Local File Header ZIP : 0x04034b50
      if (view.getUint32(offset, true) !== 0x04034b50) {
        offset++;
        continue;
      }
      const compressionMethod = view.getUint16(offset + 8, true);
      const compressedSize = view.getUint32(offset + 18, true);
      const fileNameLength = view.getUint16(offset + 26, true);
      const extraFieldLength = view.getUint16(offset + 28, true);

      const nameBytes = bytes.slice(offset + 30, offset + 30 + fileNameLength);
      const entryName = new TextDecoder().decode(nameBytes);
      const dataStart = offset + 30 + fileNameLength + extraFieldLength;
      const dataEnd = dataStart + compressedSize;

      if (
        /\.(xhtml|html|htm|xml)$/i.test(entryName) &&
        !entryName.includes('META-INF') &&
        !entryName.includes('toc') &&
        compressedSize > 0 &&
        dataEnd <= bytes.length
      ) {
        try {
          const compressedData = bytes.slice(dataStart, dataEnd);
          let htmlContent = '';
          if (compressionMethod === 0) {
            htmlContent = new TextDecoder('utf-8').decode(compressedData);
          } else if (compressionMethod === 8 && 'DecompressionStream' in window) {
            const ds = new DecompressionStream('deflate-raw');
            const writer = ds.writable.getWriter();
            writer.write(compressedData);
            writer.close();
            const decompressedBuf = await new Response(ds.readable).arrayBuffer();
            htmlContent = new TextDecoder('utf-8').decode(decompressedBuf);
          }
          if (htmlContent) {
            const doc = new DOMParser().parseFromString(htmlContent, 'text/html');
            const paragraphs = Array.from(doc.querySelectorAll('p, h1, h2, h3, blockquote'))
              .map((el) => el.textContent?.trim() || '')
              .filter((t) => t.length > 15);
            if (paragraphs.length > 0) {
              extractedParts.push(paragraphs.join('\n\n'));
            }
          }
        } catch {
          // Ignorer les entrées non décodables
        }
      }

      offset = dataEnd > offset ? dataEnd : offset + 30;
    }

    if (extractedParts.length > 0) {
      return extractedParts.join('\n\n').slice(0, 60000);
    }
  }

  if (ext === 'pdf') {
    const raw = await file.text();
    // Extraire uniquement les chaînes littérales PDF non compressées : (texte) Tj / TJ
    const literalChunks: string[] = [];
    const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let m: RegExpExecArray | null;
    while ((m = tjRegex.exec(raw)) !== null) {
      const decoded = m[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/\\\\/g, '\\')
        .trim();
      if (decoded.length >= 2 && /[\p{L}]/u.test(decoded)) {
        literalChunks.push(decoded);
      }
    }
    const candidate = literalChunks.join(' ').replace(/[ \t]+/g, ' ').trim();
    const letterCount = (candidate.match(/\p{L}/gu) || []).length;
    if (candidate.length >= 40 && letterCount / candidate.length >= 0.55) {
      return candidate.slice(0, 40000);
    }
    throw new Error('PDF_COMPRESSED');
  }

  // Fallback générique pour fichiers texte brut
  const raw = await file.text();
  const clean = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\p{L}\p{N}\p{P}\s\n]/gu, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
  return clean.slice(0, 40000);
}

const FSRS_THRESHOLDS = [80, 90, 95, 98, 0] as const; // 0 = Masqué

export const ReaderView: React.FC<ReaderViewProps> = ({
  bookId = '',
  chapterNumber = 1,
  initialMode = 'study',
  onNavigate,
  onSelectBook,
  onPracticeShadowing,
  onStatsChange,
}) => {
  // ── Mode Principal : 'study' (1. Estudio & Taller /reader) vs 'book' (2. Visor de Libro /reader/1) ──
  const [readerMode, setReaderMode] = useState<'study' | 'book'>(initialMode);

  // Synchroniser si l'utilisateur ouvre un livre depuis la bibliothèque
  useEffect(() => {
    setReaderMode(initialMode);
  }, [initialMode, bookId, chapterNumber]);

  // ── ÉTATS DU MODE 1 : STUDIO & ATELIER (avec sauvegarde automatique du brouillon de session) ──
  const [studyText, setStudyText] = useState<string>(() => {
    try {
      const raw = sessionStorage.getItem('wonderword_studio_draft');
      return raw ? JSON.parse(raw).text || '' : '';
    } catch {
      return '';
    }
  });
  const [studyTitle, setStudyTitle] = useState<string>(() => {
    try {
      const raw = sessionStorage.getItem('wonderword_studio_draft');
      return raw ? JSON.parse(raw).title || '' : '';
    } catch {
      return '';
    }
  });
  const [studyAuthor, setStudyAuthor] = useState<string>(() => {
    try {
      const raw = sessionStorage.getItem('wonderword_studio_draft');
      return raw ? JSON.parse(raw).author || '' : '';
    } catch {
      return '';
    }
  });
  const [studyLang, setStudyLang] = useState<SupportedLang>(() => {
    try {
      const raw = sessionStorage.getItem('wonderword_studio_draft');
      const parsed = raw ? JSON.parse(raw).lang : null;
      return parsed === 'de' || parsed === 'en' || parsed === 'es' || parsed === 'ru'
        ? parsed
        : 'fr';
    } catch {
      return 'fr';
    }
  });
  const [studioMobilePane, setStudioMobilePane] = useState<'editor' | 'preview'>('editor');
  const [showStudyIpa, setShowStudyIpa] = useState<boolean>(true);
  const [showStudyLiaisons, setShowStudyLiaisons] = useState<boolean>(() =>
    getSavedShowLiaisons()
  );
  const [isSavingStudyBook, setIsSavingStudyBook] = useState<boolean>(false);
  const [isPrevisualizingIpa, setIsPrevisualizingIpa] = useState<boolean>(false);
  const [enrichedIpaMap, setEnrichedIpaMap] = useState<Record<string, string>>({});
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSavedStudyRef = useRef<{ signature: string; bookSlug: string } | null>(null);
  const pendingSubPageRef = useRef<number | null>(null);
  const pageTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  // Changement de page : revenir au début du TEXTE (et non tout en haut de la vue, où l'en-tête
  // et la barre d'outils occupent tout l'écran mobile).
  const scrollToReadingTop = () => {
    const el = articleRef.current;
    if (!el) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const top = el.getBoundingClientRect().top + window.scrollY - 64;
    if (top < window.scrollY) window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };

  // ── ÉTATS DU MODE 2 : LECTEUR D'OUVRAGE COMPLET (/reader/1) ──
  const [chapterData, setChapterData] = useState<ChapterData | null>(null);
  const [availableBooks, setAvailableBooks] = useState<BookSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentChapterNum, setCurrentChapterNum] = useState(chapterNumber);
  const [currentSubPage, setCurrentSubPage] = useState(1);

  // Inspection de mot (WordPanel Flotante partagé entre Mode 1 et Mode 2)
  const [selectedWord, setSelectedWord] = useState<SelectedWord | null>(null);
  const [wordLoading, setWordLoading] = useState(false);
  const [savedToFsrs, setSavedToFsrs] = useState(false);
  const [savingFsrs, setSavingFsrs] = useState(false);
  const [showTranslationRescue, setShowTranslationRescue] = useState(false);
  const [userVocabWords, setUserVocabWords] = useState<Set<string>>(new Set());
  const [masteredWords, setMasteredWords] = useState<Set<string>>(new Set());
  const [corpusItems, setCorpusItems] = useState<CorpusEntryItem[]>([]);
  const [corpusOnlyClickable, setCorpusOnlyClickable] = useState<boolean>(true);
  const [corpusLevelFilter, setCorpusLevelFilter] = useState<'ALL' | CorpusCefrLevel>('ALL');

  // Contrôles de la barre d'outils du livre (Typographie, Seuil FSRS, Audio TTS, Tiroirs)
  const [fontSize, setFontSize] = useState<number>(() => getSavedFontSize());
  const [fsrsThreshold, setFsrsThreshold] = useState<(typeof FSRS_THRESHOLDS)[number]>(() =>
    getSavedIpaThreshold()
  );
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'toc' | 'bookmarks'>('none');

  // Signets & Surlignages (Annotations)
  const [annotations, setAnnotations] = useState<ReaderAnnotationItem[]>([]);
  const [isHighlightMode, setIsHighlightMode] = useState(false);
  const [highlightColor, setHighlightColor] = useState<'soleil' | 'sauge' | 'prune' | 'terre'>('soleil');
  const [newBookmarkNote, setNewBookmarkNote] = useState('');
  const [selectedPassage, setSelectedPassage] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Lecteur Audio TTS V.O. (Google AI Studio Gemini HD + fallback Web Speech API)
  const [showTtsBar, setShowTtsBar] = useState(false);
  const [isTtsPlaying, setIsTtsPlaying] = useState(false);
  const [isTtsLoading, setIsTtsLoading] = useState(false);
  const [ttsRate, setTtsRate] = useState<0.8 | 1.0 | 1.2>(() => getSavedTtsRate());
  const [ttsProgress, setTtsProgress] = useState(0);
  const [ttsVoice, setTtsVoice] = useState<string>(() => getSavedTtsVoice('Aoede'));
  const [ttsActiveProvider, setTtsActiveProvider] = useState<'gemini' | 'browser' | null>(null);
  const [isWordSentenceHdLoading, setIsWordSentenceHdLoading] = useState(false);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAudioKeyRef = useRef<string>('');
  const wordSentenceAudioRef = useRef<HTMLAudioElement | null>(null);

  // Persister le brouillon du Studio pour éviter toute perte lors d'un passage vers Shadowing ou Vocabulaire
  useEffect(() => {
    try {
      sessionStorage.setItem(
        'wonderword_studio_draft',
        JSON.stringify({
          text: studyText,
          title: studyTitle,
          author: studyAuthor,
          lang: studyLang,
        })
      );
    } catch {
      // Ignorer quota sessionStorage
    }
  }, [studyText, studyTitle, studyAuthor, studyLang]);

  const bookLang: SupportedLang = useMemo(() => {
    const raw = (chapterData?.book.language || 'fr').toLowerCase();
    if (raw === 'de' || raw === 'en' || raw === 'es' || raw === 'ru') return raw;
    return 'fr';
  }, [chapterData?.book.language]);

  const activeLang: SupportedLang = readerMode === 'study' ? studyLang : bookLang;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  useEffect(() => {
    setCurrentChapterNum(chapterNumber);
    setCurrentSubPage(1);
  }, [chapterNumber, bookId]);

  // Charger uniquement les livres personnels de l'utilisateur ("Mes Livres") pour le sélecteur d'ouvrage actif
  useEffect(() => {
    apiFetch<BookSummary[]>('/books/my-library')
      .then((myBooks) => {
        const list = Array.isArray(myBooks) ? myBooks : [];
        setAvailableBooks(list);
      })
      .catch(() => {
        setAvailableBooks([]);
      });
  }, [bookId]);

  // Charger les cartes de vocabulaire de l'utilisateur + le corpus gradué CECR (B1–C2)
  useEffect(() => {
    apiFetch<VocabularyCardItem[]>('/books/vocabulary')
      .then((cards) => {
        const learningSet = new Set<string>();
        const learnedSet = new Set<string>();
        for (const c of cards || []) {
          if (c.language && c.language.toLowerCase() !== activeLang) continue;
          const raw = c.word.toLowerCase().trim();
          const norm = normalizeVocabularyLemma(c.word);
          if (c.status === 'mastered') {
            if (raw) learnedSet.add(raw);
            if (norm) learnedSet.add(norm);
          } else {
            if (raw) learningSet.add(raw);
            if (norm) learningSet.add(norm);
          }
        }
        setUserVocabWords(learningSet);
        setMasteredWords(learnedSet);
      })
      .catch(() => {});

    if (activeLang === 'fr' || activeLang === 'de') {
      apiFetch<{ items?: CorpusEntryItem[] }>(`/books/corpus?language=${activeLang}`)
        .then((res) => {
          setCorpusItems(Array.isArray(res?.items) ? res.items : []);
        })
        .catch(() => setCorpusItems([]));
    } else {
      setCorpusItems([]);
    }
  }, [activeLang]);

  const corpusMap = useMemo(() => {
    const map = new Map<string, CorpusEntryItem>();
    for (const item of corpusItems) {
      map.set(item.lemma.toLowerCase().trim(), item);
    }
    return map;
  }, [corpusItems]);

  // Arrêter toute synthèse vocale (Gemini WAV ou navigateur) au changement de page, chapitre, mode, texte d'étude ou démontage
  useEffect(() => {
    return () => {
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.currentTime = 0;
        ttsAudioRef.current = null;
        ttsAudioKeyRef.current = '';
      }
      if (wordSentenceAudioRef.current) {
        wordSentenceAudioRef.current.pause();
        wordSentenceAudioRef.current.currentTime = 0;
        wordSentenceAudioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsTtsPlaying(false);
      setIsTtsLoading(false);
      setTtsProgress(0);
    };
  }, [bookId, currentChapterNum, currentSubPage, readerMode, studyText, studyLang]);

  // Fermer le panneau mot, les tiroirs ou la sélection avec la touche Échap
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedWord(null);
        setActiveDrawer('none');
        setSelectedPassage('');
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, []);

  const effectiveBookId = bookId || availableBooks[0]?.slug || availableBooks[0]?.id || '';

  // Charger le chapitre et les annotations du livre pour le Mode 2
  useEffect(() => {
    if (!effectiveBookId) {
      setChapterData(null);
      setAnnotations([]);
      setLoading(false);
      return;
    }

    const fetchChapterAndAnnotations = async () => {
      try {
        setLoading(true);
        const requestedSubPage = pendingSubPageRef.current;
        pendingSubPageRef.current = null;
        setCurrentSubPage(requestedSubPage && requestedSubPage >= 1 ? requestedSubPage : 1);
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          setIsTtsPlaying(false);
          setTtsProgress(0);
        }

        const data = await apiFetch<ChapterData>(
          `/books/${effectiveBookId}/chapters/${currentChapterNum}`
        );
        setChapterData(data);

        // Charger les signets et surlignages de l'utilisateur
        apiFetch<ReaderAnnotationItem[]>(`/books/${data.book.id}/annotations`)
          .then((list) => setAnnotations(list))
          .catch(() => {});
      } catch (err) {
        console.error('Erreur chargement chapitre:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchChapterAndAnnotations();
  }, [effectiveBookId, currentChapterNum]);

  // ── GESTION DU MODE 1 : ESTUDIO & TALLER (/reader) ──
  const studyWordCount = useMemo(() => {
    return studyText.trim() ? studyText.trim().split(/\s+/).length : 0;
  }, [studyText]);

  const studyParagraphs = useMemo(() => {
    return studyText
      .split(/\r?\n\r?\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [studyText]);

  // Enrichir la phonétique des mots clés du texte d'étude via le serveur ("Previsualizar")
  const handleDeepPhoneticPreview = async () => {
    if (!studyText.trim()) {
      showToast('Veuillez saisir ou coller un texte à analyser.');
      return;
    }
    setIsPrevisualizingIpa(true);
    setShowStudyIpa(true);

    try {
      // Extraire jusqu'à 12 mots littéraires longs du texte pour les enrichir via le backend
      const tokens = Array.from(
        new Set(
          studyText
            .split(/\s+/)
            .map((t) => cleanToken(t))
            .filter((w) => w.length >= 5)
        )
      ).slice(0, 12);

      const newEntries: Record<string, string> = {};
      await Promise.all(
        tokens.map(async (w) => {
          try {
            const res = await apiFetch<{ ipa: string }>('/books/analyze-word', {
              method: 'POST',
              body: JSON.stringify({ word: w, language: studyLang }),
            });
            if (res.ipa) {
              newEntries[w.toLowerCase()] = res.ipa;
            }
          } catch {
            // Ignorer
          }
        })
      );

      setEnrichedIpaMap((prev) => ({ ...prev, ...newEntries }));
      setStudioMobilePane('preview');
      showToast(`Prononciation API enrichie (${studyLang.toUpperCase()}) mise à jour !`);
    } finally {
      setIsPrevisualizingIpa(false);
    }
  };

  // Sauvegarder le texte du Studio dans "Mes Livres" (PostgreSQL) et optionnellement l'ouvrir dans le Lecteur d'Ouvrage
  const handleSaveStudyToLibrary = async (openInBookViewer = false) => {
    const trimmedText = studyText.trim();
    if (!trimmedText) {
      showToast('Le texte est vide. Ajoutez du contenu avant de sauvegarder.');
      return;
    }

    const cleanTitle = studyTitle.trim() || 'Texte d’étude sans titre';
    const cleanAuthor = studyAuthor.trim() || 'Atelier WonderWord';
    const signature = `${cleanTitle}|${cleanAuthor}|${studyLang}|${trimmedText.length}|${trimmedText.slice(0, 120)}`;

    // Éviter de recréer un doublon si le même texte vient tout juste d'être enregistré
    if (lastSavedStudyRef.current && lastSavedStudyRef.current.signature === signature) {
      if (openInBookViewer) {
        if (onSelectBook) {
          onSelectBook(lastSavedStudyRef.current.bookSlug, 1);
        }
        setReaderMode('book');
      } else {
        showToast(`« ${cleanTitle} » est déjà enregistré dans votre Bibliothèque.`);
      }
      return;
    }

    try {
      setIsSavingStudyBook(true);
      const response = await apiFetch<{ success: boolean; message: string; book: BookSummary }>(
        '/books/custom',
        {
          method: 'POST',
          body: JSON.stringify({
            title: cleanTitle,
            author: cleanAuthor,
            language: studyLang,
            contentText: trimmedText,
            cefrLevel: 'B1',
          }),
        }
      );

      if (response.book) {
        const targetSlug = response.book.slug || response.book.id;
        lastSavedStudyRef.current = { signature, bookSlug: targetSlug };
        setAvailableBooks((prev) => {
          const exists = prev.some((b) => b.id === response.book.id || b.slug === targetSlug);
          return exists ? prev : [response.book, ...prev];
        });
        onStatsChange?.();
      }

      showToast(response.message || `« ${cleanTitle} » enregistré dans votre Bibliothèque !`);

      if (openInBookViewer && response.book) {
        const targetSlug = response.book.slug || response.book.id;
        if (onSelectBook) {
          onSelectBook(targetSlug, 1);
        }
        setReaderMode('book');
      }
    } catch (err) {
      console.error('Erreur sauvegarde texte étude:', err);
      showToast('Erreur lors de la sauvegarde dans la bibliothèque.');
    } finally {
      setIsSavingStudyBook(false);
    }
  };

  // Importation de fichier (.TXT, .MD, .HTML, .EPUB, .PDF)
  const handleFileImport = async (file: File) => {
    try {
      showToast(`Analyse et extraction de « ${file.name} »…`);
      const extractedText = await extractTextFromUploadedFile(file);
      if (!extractedText || extractedText.length < 5) {
        showToast('Impossible d’extraire du texte lisible depuis ce fichier.');
        return;
      }

      const cleanFileName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
      const detectedLang = detectLanguageFromText(extractedText);

      setStudyTitle(cleanFileName.charAt(0).toUpperCase() + cleanFileName.slice(1));
      setStudyAuthor('Document Importé');
      setStudyLang(detectedLang);
      setStudyText(extractedText);
      setStudioMobilePane('preview');
      showToast(
        `Document « ${cleanFileName} » prêt (${extractedText.split(/\s+/).length} mots · ${detectedLang.toUpperCase()}) !`
      );
    } catch (err) {
      console.error('Erreur import fichier:', err);
      if (err instanceof Error && err.message === 'PDF_COMPRESSED') {
        showToast(
          'Ce PDF est compressé ou scanné : utilisez un fichier .TXT, .EPUB, .HTML ou collez le texte directement.'
        );
      } else {
        showToast('Erreur lors de la lecture du fichier.');
      }
    }
  };

  // Ajuster la taille de police
  const handleAdjustFontSize = (delta: number) => {
    setFontSize((prev) => {
      const next = Math.max(16, Math.min(30, prev + delta));
      localStorage.setItem('wonderword_reader_fontsize', String(next));
      return next;
    });
  };

  // Alterner le seuil de rétention FSRS (< 80%, < 90%, < 95%, < 98%, Masqué)
  const handleCycleFsrsThreshold = () => {
    setFsrsThreshold((prev) => {
      const idx = FSRS_THRESHOLDS.indexOf(prev);
      const next = FSRS_THRESHOLDS[(idx + 1) % FSRS_THRESHOLDS.length];
      saveIpaThreshold(next);
      return next;
    });
  };

  // Prononcer un mot isolé ou une courte sélection via Web Speech API (instantané, 0 quota)
  const speakText = (text: string, lang: SupportedLang = activeLang, customRate?: number) => {
    if (!('speechSynthesis' in window)) {
      showToast('La synthèse vocale n’est pas supportée par ce navigateur.');
      return;
    }
    if (wordSentenceAudioRef.current) {
      wordSentenceAudioRef.current.pause();
      wordSentenceAudioRef.current = null;
    }
    speakWithBrowserTts(text, lang, customRate || ttsRate);
  };

  // Écouter la phrase contextuelle d'un mot inspecté en voix neuronale HD Gemini (avec secours navigateur)
  const speakWordSentenceHd = async (sentence: string, lang: SupportedLang = activeLang) => {
    const cleanSentence = sentence.trim();
    if (!cleanSentence || isWordSentenceHdLoading) return;
    if (wordSentenceAudioRef.current) {
      wordSentenceAudioRef.current.pause();
      wordSentenceAudioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsWordSentenceHdLoading(true);
    const unlockedAudio = createUnlockedAudio();
    try {
      const neural = await fetchNeuralTtsAudio({
        text: cleanSentence,
        language: lang,
        voiceName: ttsVoice,
        mode: 'reading',
      });
      if (neural) {
        unlockedAudio.src = neural.audioUrl;
        unlockedAudio.playbackRate = ttsRate;
        wordSentenceAudioRef.current = unlockedAudio;
        try {
          await unlockedAudio.play();
          return;
        } catch {
          // Repli voix navigateur si iOS Safari bloque la lecture différée
        }
      }
      speakWithBrowserTts(cleanSentence, lang, 0.95);
    } finally {
      setIsWordSentenceHdLoading(false);
    }
  };

  // Arrêter complètement le lecteur audio de la page (Gemini HD ou navigateur)
  const handleStopChapterTts = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsTtsPlaying(false);
    setIsTtsLoading(false);
    setTtsProgress(0);
  };

  // Lecture haute définition de la page courante (Google AI Studio Gemini 3.8 Flash TTS + fallback navigateur)
  const handleToggleChapterTts = async () => {
    if (isTtsLoading) return;

    const plainText =
      readerMode === 'study'
        ? studyText.trim()
        : visibleParagraphs
            .map((p) => p.text)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();

    if (!plainText) {
      showToast('Aucun texte à lire sur cette page.');
      return;
    }

    const playbackKey = `${readerMode}:${activeLang}:${ttsVoice}:${plainText.slice(0, 120)}:${plainText.length}`;

    // 1. Si l'audio Gemini HD de cette page est déjà chargé, basculer lecture / pause sans rappeler l'API
    if (ttsAudioRef.current && ttsAudioKeyRef.current === playbackKey) {
      if (isTtsPlaying) {
        ttsAudioRef.current.pause();
        setIsTtsPlaying(false);
      } else {
        if (ttsAudioRef.current.ended || ttsProgress >= 100) {
          ttsAudioRef.current.currentTime = 0;
          setTtsProgress(0);
        }
        ttsAudioRef.current.playbackRate = ttsRate;
        ttsAudioRef.current.play().catch(() => {});
        setIsTtsPlaying(true);
      }
      return;
    }

    // 2. Si lecture navigateur en cours, arrêter
    if (isTtsPlaying) {
      handleStopChapterTts();
      return;
    }

    // 3. Nettoyer toute lecture précédente puis demander l'audio Gemini HD (caché côté serveur & client)
    handleStopChapterTts();
    setIsTtsLoading(true);
    const unlockedAudio = createUnlockedAudio();

    const neural = await fetchNeuralTtsAudio({
      text: plainText,
      language: activeLang,
      voiceName: ttsVoice,
      mode: 'reading',
    });

    setIsTtsLoading(false);

    if (neural) {
      const audio = unlockedAudio;
      audio.src = neural.audioUrl;
      audio.playbackRate = ttsRate;
      audio.ontimeupdate = () => {
        if (audio.duration && Number.isFinite(audio.duration) && audio.duration > 0) {
          setTtsProgress(Math.min(100, Math.round((audio.currentTime / audio.duration) * 100)));
        }
      };
      audio.onended = () => {
        setIsTtsPlaying(false);
        setTtsProgress(100);
      };
      audio.onerror = () => {
        setIsTtsPlaying(false);
      };

      ttsAudioRef.current = audio;
      ttsAudioKeyRef.current = playbackKey;
      setTtsActiveProvider('gemini');
      setIsTtsPlaying(true);
      try {
        await audio.play();
        return;
      } catch {
        setIsTtsPlaying(false);
      }
    }

    // 4. Fallback gracieux vers la meilleure voix naturelle du navigateur
    setTtsActiveProvider('browser');
    setIsTtsPlaying(true);
    speakWithBrowserTts(plainText, activeLang, ttsRate, {
      onProgress: (pct) => setTtsProgress(pct),
      onEnd: () => setIsTtsPlaying(false),
      onError: () => setIsTtsPlaying(false),
    });
  };

  const handleChangeTtsRate = (newRate: 0.8 | 1.0 | 1.2) => {
    setTtsRate(newRate);
    saveTtsRate(newRate);
    if (ttsAudioRef.current) {
      ttsAudioRef.current.playbackRate = newRate;
    } else if (isTtsPlaying) {
      handleStopChapterTts();
    }
  };

  const handleChangeTtsVoice = (newVoice: string) => {
    setTtsVoice(newVoice);
    saveTtsVoice(newVoice);
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
      ttsAudioKeyRef.current = '';
    }
    setIsTtsPlaying(false);
    setTtsProgress(0);
  };

  // Clic sur n'importe quel mot (dans Estudio & Taller ou dans Visor de Libro)
  const handleInteractiveWordClick = async (
    rawToken: string,
    paragraphText: string,
    lang: SupportedLang = activeLang
  ) => {
    const cleaned = cleanToken(rawToken);
    if (!cleaned || cleaned.length < 2) return;

    const sentences = paragraphText.split(/(?<=[.!?…])\s+/);
    const matchingSentence =
      sentences.find((s) => s.toLowerCase().includes(cleaned.toLowerCase())) ||
      paragraphText.slice(0, 180);

    const corpusResolution = resolveCorpusWordState(cleaned, lang, corpusMap, masteredWords);
    const cleanedLow = cleaned.toLowerCase();
    const lemmaLow = (corpusResolution.lemma || cleaned).toLowerCase();
    const normLow = normalizeVocabularyLemma(cleaned);
    const alreadyInFsrs =
      userVocabWords.has(cleanedLow) ||
      userVocabWords.has(lemmaLow) ||
      (Boolean(normLow) && userVocabWords.has(normLow));
    setSavedToFsrs(alreadyInFsrs);
    setShowTranslationRescue(false);
    setWordLoading(true);

    const immediateIpa = quickClientIpa(cleaned, lang, enrichedIpaMap);
    setSelectedWord({
      word: cleaned,
      lemma: corpusResolution.lemma || cleaned,
      ipa: immediateIpa,
      synonyms: [],
      translation: '',
      definition: `Immersion ${lang.toUpperCase()} : recherche des synonymes et définition…`,
      grammatical: `Analyse lexicale · ${lang.toUpperCase()}`,
      sentence: matchingSentence,
      corpusLevel: corpusResolution.cefrLevel,
    });

    try {
      const analysis = await apiFetch<{
        word: string;
        lemma: string;
        ipa: string;
        synonyms?: string[];
        translation: string;
        definition: string;
        grammatical: string;
      }>('/books/analyze-word', {
        method: 'POST',
        body: JSON.stringify({
          word: cleaned,
          language: lang,
          sentence: matchingSentence,
        }),
      });

      if (analysis.ipa) {
        setEnrichedIpaMap((prev) => ({ ...prev, [cleaned.toLowerCase()]: analysis.ipa }));
      }

      const nextResolution = resolveCorpusWordState(
        analysis.lemma || cleaned,
        lang,
        corpusMap,
        masteredWords
      );
      const resolvedLemma = analysis.lemma || corpusResolution.lemma || cleaned;
      const resolvedLemmaLow = resolvedLemma.toLowerCase().trim();
      const resolvedNorm = normalizeVocabularyLemma(resolvedLemma);
      if (
        userVocabWords.has(resolvedLemmaLow) ||
        (Boolean(resolvedNorm) && userVocabWords.has(resolvedNorm))
      ) {
        setSavedToFsrs(true);
      }

      setSelectedWord({
        word: analysis.word || cleaned,
        lemma: resolvedLemma,
        ipa: analysis.ipa || immediateIpa,
        synonyms: Array.isArray(analysis.synonyms) ? analysis.synonyms : [],
        translation: analysis.translation || '',
        definition: analysis.definition,
        grammatical: analysis.grammatical,
        sentence: matchingSentence,
        corpusLevel: corpusResolution.cefrLevel || nextResolution.cefrLevel,
      });
    } catch {
      setSelectedWord({
        word: cleaned,
        lemma: corpusResolution.lemma || cleaned,
        ipa: immediateIpa,
        synonyms: [],
        translation: '',
        definition: `Employé dans ce passage : « ${matchingSentence.slice(0, 140)} »`,
        grammatical: `Vocabulaire littéraire · ${lang.toUpperCase()}`,
        sentence: matchingSentence,
        corpusLevel: corpusResolution.cefrLevel,
      });
    } finally {
      setWordLoading(false);
    }
  };

  // Marquer un mot directement comme appris ("mastered") pour qu'il ne soit plus cliquable dans les prochains livres
  const handleMarkWordMastered = async () => {
    if (!selectedWord || savingFsrs) return;
    try {
      setSavingFsrs(true);
      const fallbackTranslation =
        selectedWord.translation ||
        (selectedWord.synonyms && selectedWord.synonyms.length > 0
          ? selectedWord.synonyms.slice(0, 3).join(' · ')
          : selectedWord.definition.slice(0, 80));
      const targetWordKey = (
        selectedWord.lemma ||
        selectedWord.word
      )
        .toLowerCase()
        .trim();

      await apiFetch('/books/vocabulary', {
        method: 'POST',
        body: JSON.stringify({
          bookId: readerMode === 'book' ? chapterData?.book.id : undefined,
          word: targetWordKey,
          ipa: selectedWord.ipa,
          translation: fallbackTranslation,
          definition: selectedWord.definition,
          grammatical: selectedWord.grammatical,
          contextSentence: selectedWord.sentence,
          language: activeLang,
          status: 'mastered',
        }),
      });

      setMasteredWords((prev) => {
        const next = new Set(prev);
        next.add(selectedWord.word.toLowerCase().trim());
        next.add(targetWordKey);
        const normWord = normalizeVocabularyLemma(selectedWord.word);
        const normLemma = normalizeVocabularyLemma(targetWordKey);
        if (normWord) next.add(normWord);
        if (normLemma) next.add(normLemma);
        return next;
      });
      setUserVocabWords((prev) => {
        const next = new Set(prev);
        next.delete(selectedWord.word.toLowerCase().trim());
        next.delete(targetWordKey);
        return next;
      });
      const label = selectedWord.word;
      setSelectedWord(null);
      onStatsChange?.();
      showToast(`« ${label} » marquée apprise : elle disparaît de vos prochains livres !`);
    } catch (err) {
      console.error('Erreur marquage appris:', err);
      showToast('Erreur lors de la mise à jour du statut appris.');
    } finally {
      setSavingFsrs(false);
    }
  };

  // Sauvegarder le mot inspecté dans les cartes FSRS (PostgreSQL)
  const handleAddWordToFsrs = async () => {
    if (!selectedWord || savingFsrs || savedToFsrs) return;
    try {
      setSavingFsrs(true);
      const fallbackTranslation =
        selectedWord.translation ||
        (selectedWord.synonyms && selectedWord.synonyms.length > 0
          ? selectedWord.synonyms.slice(0, 3).join(' · ')
          : selectedWord.definition.slice(0, 80));
      await apiFetch('/books/vocabulary', {
        method: 'POST',
        body: JSON.stringify({
          bookId: readerMode === 'book' ? chapterData?.book.id : undefined,
          word: selectedWord.lemma || selectedWord.word,
          ipa: selectedWord.ipa,
          translation: fallbackTranslation,
          definition: selectedWord.definition,
          grammatical: selectedWord.grammatical,
          contextSentence: selectedWord.sentence,
          language: activeLang,
        }),
      });
      setSavedToFsrs(true);
      setUserVocabWords((prev) => {
        const next = new Set(prev);
        next.add(selectedWord.word.toLowerCase().trim());
        if (selectedWord.lemma) next.add(selectedWord.lemma.toLowerCase().trim());
        const norm = normalizeVocabularyLemma(selectedWord.lemma || selectedWord.word);
        if (norm) next.add(norm);
        return next;
      });
      onStatsChange?.();
      showToast(`« ${selectedWord.word} » ajouté à vos cartes de révision !`);
    } catch (err) {
      console.error('Erreur sauvegarde FSRS:', err);
      showToast('Erreur lors de l’ajout à vos cartes.');
    } finally {
      setSavingFsrs(false);
    }
  };

  // Envoyer le mot et la phrase vers le Studio de Shadowing
  const handleSendToShadowing = () => {
    if (!selectedWord) return;
    const payload: ShadowingPracticePayload = {
      word: selectedWord.word,
      ipa: selectedWord.ipa,
      sentence: selectedWord.sentence || selectedWord.word,
      translation: selectedWord.translation,
      language: activeLang,
      bookTitle:
        readerMode === 'study'
          ? studyTitle || 'Studio & Atelier'
          : `${chapterData?.book.title || 'Ouvrage en lecture'} · Chap. ${currentChapterNum}`,
    };
    localStorage.setItem('wonderword_shadowing_target', JSON.stringify(payload));
    if (onPracticeShadowing) {
      onPracticeShadowing(payload);
    } else if (onNavigate) {
      onNavigate('shadowing');
    }
  };

  // Créer un signet (bookmark) ou un surlignage (highlight)
  const handleCreateAnnotation = async (
    type: 'bookmark' | 'highlight',
    text: string,
    noteText?: string,
    color = highlightColor
  ) => {
    if (!chapterData) return;
    try {
      const created = await apiFetch<ReaderAnnotationItem>(
        `/books/${chapterData.book.id}/annotations`,
        {
          method: 'POST',
          body: JSON.stringify({
            chapterNumber: currentChapterNum,
            type,
            selectedText: text.trim(),
            note: noteText?.trim() || undefined,
            color,
          }),
        }
      );
      setAnnotations((prev) => [created, ...prev]);
      setNewBookmarkNote('');
      setSelectedPassage('');
      showToast(
        type === 'bookmark'
          ? `Signet enregistré au Chapitre ${currentChapterNum}`
          : 'Passage surligné enregistré dans vos notes'
      );
    } catch (err) {
      console.error('Erreur création annotation:', err);
      showToast('Impossible d’enregistrer l’annotation.');
    }
  };

  const handleDeleteAnnotation = async (annotationId: string) => {
    if (!chapterData) return;
    try {
      await apiFetch(`/books/${chapterData.book.id}/annotations/${annotationId}`, {
        method: 'DELETE',
      });
      setAnnotations((prev) => prev.filter((a) => a.id !== annotationId));
    } catch (err) {
      console.error('Erreur suppression annotation:', err);
    }
  };

  // Détecter la sélection de texte (souris ou poignées tactiles iOS/Android) pour le surlignage ou Shadowing
  const handleProseSelectionCheck = () => {
    if (readerMode !== 'book') return;
    const selection = window.getSelection();
    const text = selection?.toString().trim() || '';
    if (!text) return;

    if (isHighlightMode && text.length >= 3 && text.length <= 400) {
      handleCreateAnnotation('highlight', text, undefined, highlightColor);
      selection?.removeAllRanges();
      return;
    }

    const isMultiWordPassage = /\s/.test(text) || text.length >= 16;
    if (isMultiWordPassage && text.length <= 400) {
      setSelectedPassage(text);
    }
  };

  const handleProseTouchEnd = () => {
    window.setTimeout(() => {
      handleProseSelectionCheck();
    }, 130);
  };

  const handleSendPassageToShadowing = (passage: string) => {
    const clean = passage.trim();
    if (!clean) return;
    const payload: ShadowingPracticePayload = {
      word: '',
      ipa: '',
      sentence: clean,
      language: bookLang,
      bookTitle: `${chapterData?.book.title || 'Ouvrage'} · Chap. ${currentChapterNum}`,
    };
    localStorage.setItem('wonderword_shadowing_target', JSON.stringify(payload));
    setSelectedPassage('');
    if (onPracticeShadowing) {
      onPracticeShadowing(payload);
    } else if (onNavigate) {
      onNavigate('shadowing');
    }
  };

  // Balayage tactile gauche / droite sur la page du livre (comme une liseuse, sans gêner la sélection de texte)
  const handleArticleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    pageTouchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleArticleTouchEnd = (e: React.TouchEvent) => {
    const start = pageTouchStartRef.current;
    pageTouchStartRef.current = null;
    if (!start || isHighlightMode) return;
    const activeSelection = window.getSelection()?.toString().trim() || '';
    if (activeSelection.length > 0) return;

    const end = e.changedTouches[0];
    if (!end) return;
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;

    if (Math.abs(dx) > 58 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0 && canGoNextPage) {
        handleNextPageOrChapter();
      } else if (dx > 0 && canGoPrevPage) {
        handlePrevPageOrChapter();
      }
    }
  };

  // Navigation entre chapitres (et optionnellement vers une sous-page précise depuis un signet)
  const handleSelectChapterNumber = (targetNum: number, targetSubPage?: number) => {
    setActiveDrawer('none');
    if (targetNum === currentChapterNum) {
      if (targetSubPage && targetSubPage >= 1) {
        setCurrentSubPage(Math.min(targetSubPage, totalSubPages));
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    pendingSubPageRef.current = targetSubPage && targetSubPage >= 1 ? targetSubPage : null;
    setCurrentChapterNum(targetNum);
    setCurrentSubPage(targetSubPage && targetSubPage >= 1 ? targetSubPage : 1);
    if (onSelectBook) onSelectBook(bookId, targetNum);
    scrollToReadingTop();
  };

  // Découper le HTML du chapitre en paragraphes propres en décodant les entités HTML
  const parsedParagraphs = useMemo(() => {
    const rawHtml = chapterData?.chapter.contentHtml || '';
    if (!rawHtml) return [];

    const decodeEntities = (str: string) =>
      str
        .replace(/&#0*39;|&#x0*27;|&apos;/gi, '’')
        .replace(/&quot;|&#0*34;/gi, '"')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&');

    const matches = Array.from(
      rawHtml.matchAll(/<(p|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi)
    );

    let initialParas: { tag: 'p' | 'blockquote'; text: string }[] = [];

    if (matches.length > 0) {
      for (const m of matches) {
        const tag = m[1].toLowerCase() as 'p' | 'blockquote';
        const inner = m[2];
        // Si le paragraphe contient des strophes séparées par <br>, découper toutes les 4 lignes pour la pagination
        if (/<br\s*\/?>/i.test(inner)) {
          const lines = inner
            .split(/<br\s*\/?>/i)
            .map((l) => decodeEntities(l.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()))
            .filter(Boolean);
          for (let i = 0; i < lines.length; i += 4) {
            initialParas.push({
              tag,
              text: lines.slice(i, i + 4).join(' / '),
            });
          }
        } else {
          const cleaned = decodeEntities(
            inner.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
          );
          if (cleaned) {
            initialParas.push({ tag, text: cleaned });
          }
        }
      }
    } else {
      initialParas = decodeEntities(rawHtml.replace(/<[^>]*>/g, '\n'))
        .split(/\n+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((text) => ({ tag: 'p' as const, text }));
    }

    // Si certains paragraphes sont très longs (> 85 mots), les subdiviser par phrases pour garantir une pagination fluide
    const balanced: { tag: 'p' | 'blockquote'; text: string }[] = [];
    for (const p of initialParas) {
      const wordCount = p.text.split(/\s+/).filter(Boolean).length;
      if (wordCount <= 85) {
        balanced.push(p);
        continue;
      }
      const sentences = p.text.split(/(?<=[.!?…»"])\s+/).filter(Boolean);
      if (sentences.length <= 1) {
        balanced.push(p);
        continue;
      }
      let buf: string[] = [];
      let bufWords = 0;
      for (const s of sentences) {
        const sw = s.split(/\s+/).filter(Boolean).length;
        buf.push(s);
        bufWords += sw;
        if (bufWords >= 55) {
          balanced.push({ tag: p.tag, text: buf.join(' ') });
          buf = [];
          bufWords = 0;
        }
      }
      if (buf.length > 0) {
        balanced.push({ tag: p.tag, text: buf.join(' ') });
      }
    }

    return balanced;
  }, [chapterData?.chapter.contentHtml]);

  // Pagination en sous-pages confortables (3 paragraphes par sous-page pour une lecture aérée et fluide)
  const PARAGRAPHS_PER_SUBPAGE = 3;
  const totalSubPages = Math.max(1, Math.ceil(parsedParagraphs.length / PARAGRAPHS_PER_SUBPAGE));
  const visibleParagraphs = useMemo(() => {
    const start = (currentSubPage - 1) * PARAGRAPHS_PER_SUBPAGE;
    return parsedParagraphs.slice(start, start + PARAGRAPHS_PER_SUBPAGE);
  }, [parsedParagraphs, currentSubPage]);

  const totalChaptersCount = Math.max(
    chapterData?.book.totalChapters || 1,
    chapterData?.book.chapters?.length || 1
  );

  // Mettre à jour la progression réelle (chapitre + sous-page) uniquement lorsque le lecteur lit effectivement en Mode 2
  useEffect(() => {
    if (readerMode !== 'book' || !chapterData?.book.id || loading) return;
    const safeSub = Math.max(1, Math.min(currentSubPage, totalSubPages));
    const fraction =
      (Math.max(0, currentChapterNum - 1) + safeSub / Math.max(1, totalSubPages)) /
      Math.max(1, totalChaptersCount);
    const computedProgress = Math.max(1, Math.min(100, Math.round(fraction * 100)));

    apiFetch(`/books/${chapterData.book.id}/progress`, {
      method: 'PUT',
      body: JSON.stringify({
        currentChapter: currentChapterNum,
        progressPercent: computedProgress,
      }),
    }).catch(() => {});
  }, [
    readerMode,
    chapterData?.book.id,
    loading,
    currentChapterNum,
    currentSubPage,
    totalSubPages,
    totalChaptersCount,
  ]);

  const canGoPrevPage = currentSubPage > 1 || currentChapterNum > 1;
  const canGoNextPage = currentSubPage < totalSubPages || currentChapterNum < totalChaptersCount;

  const handlePrevPageOrChapter = () => {
    if (currentSubPage > 1) {
      setCurrentSubPage((p) => p - 1);
      scrollToReadingTop();
    } else if (currentChapterNum > 1) {
      handleSelectChapterNumber(currentChapterNum - 1);
    }
  };

  const handleNextPageOrChapter = () => {
    if (currentSubPage < totalSubPages) {
      setCurrentSubPage((p) => p + 1);
      scrollToReadingTop();
    } else if (currentChapterNum < totalChaptersCount) {
      handleSelectChapterNumber(currentChapterNum + 1);
    }
  };

  // Navigation au clavier (Flèche gauche / Flèche droite) dans le Visor de Libro
  useEffect(() => {
    if (readerMode !== 'book') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextPageOrChapter();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevPageOrChapter();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readerMode, currentSubPage, totalSubPages, currentChapterNum, totalChaptersCount]);

  // Surlignages actifs sur ce chapitre
  const chapterHighlights = useMemo(
    () =>
      annotations.filter(
        (a) => a.type === 'highlight' && a.chapterNumber === currentChapterNum
      ),
    [annotations, currentChapterNum]
  );

  // Sélection ciblée et dédupliquée des mots-clés A1–C2 strictement pour la SOUS-PAGE courante (max 6 mots/niveau/page)
  const { pageCorpusCounts, pageSelectedTokenKeys } = useMemo(() => {
    const counts = { ALL: 0, A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
    const MAX_PER_LEVEL_ON_PAGE = 5;
    const seenLemmasOnPage = new Set<string>();
    const selectedKeys = new Set<string>();

    const targetParas =
      readerMode === 'study'
        ? studyParagraphs.map((text) => ({ tag: 'p' as const, text }))
        : visibleParagraphs;
    const lang = readerMode === 'study' ? studyLang : bookLang;

    // Passe 1 : Prioriser les mots présents dans le lexique PostgreSQL (corpusMap) sur cette page
    targetParas.forEach((para, pIdx) => {
      const tokens = para.text.split(/(\s+)/);
      tokens.forEach((tok, tIdx) => {
        if (/^\s+$/.test(tok)) return;
        const clean = cleanToken(tok);
        if (!clean || clean.length < 4) return;
        const st = resolveCorpusWordState(clean, lang, corpusMap, masteredWords);
        if (st.isMastered || !st.inCorpus || !st.cefrLevel) return;
        const lemmaKey = (st.lemma || clean).toLowerCase();
        if (seenLemmasOnPage.has(lemmaKey)) return;

        const isDirectDictHit = corpusMap.has(lemmaKey) || corpusMap.has(clean.toLowerCase());
        if (isDirectDictHit && counts[st.cefrLevel] < MAX_PER_LEVEL_ON_PAGE) {
          seenLemmasOnPage.add(lemmaKey);
          selectedKeys.add(`${pIdx}:${tIdx}`);
          counts[st.cefrLevel]++;
          counts.ALL++;
        }
      });
    });

    // Passe 2 : Compléter les niveaux ayant moins de MAX_PER_LEVEL_ON_PAGE mots sur cette page
    targetParas.forEach((para, pIdx) => {
      const tokens = para.text.split(/(\s+)/);
      tokens.forEach((tok, tIdx) => {
        if (/^\s+$/.test(tok) || selectedKeys.has(`${pIdx}:${tIdx}`)) return;
        const clean = cleanToken(tok);
        if (!clean || clean.length < 4) return;
        const st = resolveCorpusWordState(clean, lang, corpusMap, masteredWords);
        if (st.isMastered || !st.inCorpus || !st.cefrLevel) return;
        const lemmaKey = (st.lemma || clean).toLowerCase();
        if (seenLemmasOnPage.has(lemmaKey)) return;

        if (counts[st.cefrLevel] < MAX_PER_LEVEL_ON_PAGE) {
          seenLemmasOnPage.add(lemmaKey);
          selectedKeys.add(`${pIdx}:${tIdx}`);
          counts[st.cefrLevel]++;
          counts.ALL++;
        }
      });
    });

    return { pageCorpusCounts: counts, pageSelectedTokenKeys: selectedKeys };
  }, [readerMode, studyParagraphs, visibleParagraphs, studyLang, bookLang, corpusMap, masteredWords]);

  // Déterminer si un mot reçoit une glose <ruby> selon le Seuil FSRS et le Filtre Corpus A1–C2
  const shouldDisplayRuby = (
    token: string,
    index: number,
    isStudyMode: boolean,
    isMastered: boolean,
    inCorpus: boolean
  ): boolean => {
    if (isMastered) return false;
    if (!isStudyMode && corpusOnlyClickable && !inCorpus) return false;
    if (isStudyMode && !showStudyIpa) return false;
    if (!isStudyMode && fsrsThreshold === 0) return false;

    const clean = cleanToken(token).toLowerCase();
    if (clean.length < 3) return false;

    // Lorsqu'un niveau CECR spécifique (A1, A2, B1, B2, C1 ou C2) est sélectionné, afficher la phonétique <ruby> sur tous les mots de ce niveau
    if (!isStudyMode && corpusLevelFilter !== 'ALL' && inCorpus) {
      return true;
    }

    if (clean.length < 4) return false;

    // Toujours annoter les mots cibles du dictionnaire critique ou du paquet FSRS en cours
    if (
      QUICK_IPA_FR[clean] ||
      QUICK_IPA_DE[clean] ||
      enrichedIpaMap[clean] ||
      userVocabWords.has(clean)
    ) {
      return true;
    }

    if (isStudyMode) {
      return clean.length >= 6 && index % 2 === 0;
    }

    // Densité adaptative selon le filtre de rétention FSRS (80%, 90%, 95%, 98%)
    if (fsrsThreshold === 98) return clean.length >= 5;
    if (fsrsThreshold === 95) return clean.length >= 6 && index % 2 === 0;
    if (fsrsThreshold === 90) return clean.length >= 7 && index % 3 === 0;
    return clean.length >= 9 && index % 4 === 0; // < 80%
  };

  // Calcul réel du pourcentage de vocabulaire maîtrisé sur le chapitre courant (réagit dès qu'un mot est marqué appris)
  const masteredVocabPercent = useMemo(() => {
    const words = parsedParagraphs
      .flatMap((p) => p.text.split(/\s+/))
      .map((w) => cleanToken(w))
      .filter((w) => w.length >= 4);
    if (words.length === 0) return 100;

    let unmasteredTargetCount = 0;
    const seen = new Set<string>();
    for (const w of words) {
      const low = w.toLowerCase();
      if (seen.has(low)) continue;
      seen.add(low);
      const st = resolveCorpusWordState(w, bookLang, corpusMap, masteredWords);
      if (st.inCorpus && !st.isMastered) {
        unmasteredTargetCount++;
      }
    }

    const totalUnique = seen.size;
    if (totalUnique === 0) return 100;
    const masteredCount = Math.max(0, totalUnique - unmasteredTargetCount);
    return Math.max(0, Math.min(100, Math.round((masteredCount / totalUnique) * 100)));
  }, [parsedParagraphs, bookLang, corpusMap, masteredWords]);

  const getHighlightBadgeClass = (color: string) => {
    switch (color) {
      case 'sauge':
        return 'bg-sauge-wash text-sauge border-b-2 border-sauge';
      case 'prune':
        return 'bg-prune-wash text-prune border-b-2 border-prune';
      case 'terre':
        return 'bg-terre-wash text-terre-ink border-b-2 border-terre';
      default:
        return 'bg-soleil-wash text-ink border-b-2 border-soleil';
    }
  };

  // Rendu interactif d'un ensemble de paragraphes (utilisé à la fois dans le Visor en Vivo du Studio et dans le Visor de Libro)
  const renderInteractiveProse = (
    paragraphs: { tag: 'p' | 'blockquote'; text: string }[],
    lang: SupportedLang,
    isStudyMode: boolean,
    enableDropCapOnFirstPara: boolean
  ) => {
    return paragraphs.map((para, pIdx) => {
      const tokens = para.text.split(/(\s+)/);
      let firstWordRendered = false;

      // Calculer les plages exactes [start, end) de chaque passage surligné dans ce paragraphe
      const paraLower = para.text.toLowerCase();
      const highlightSpans: { start: number; end: number; color: string }[] = [];
      if (!isStudyMode) {
        for (const h of chapterHighlights) {
          const needle = (h.selectedText || '').trim().toLowerCase();
          if (!needle) continue;
          let from = 0;
          while (from < paraLower.length) {
            const idx = paraLower.indexOf(needle, from);
            if (idx === -1) break;
            highlightSpans.push({ start: idx, end: idx + needle.length, color: h.color });
            from = idx + needle.length;
          }
        }
      }

      let charCursor = 0;
      const content = tokens.map((token, tIdx) => {
        const tokenStart = charCursor;
        const tokenEnd = charCursor + token.length;
        charCursor = tokenEnd;

        if (/^\s+$/.test(token)) {
          // Vérifier s'il y a une liaison française phonologiquement valide (voyelle ou h muet, hors h aspiré & élisions)
          const prevWord = tIdx > 0 ? tokens[tIdx - 1] : undefined;
          const nextWord = tIdx + 1 < tokens.length ? tokens[tIdx + 1] : undefined;
          const liaison =
            lang === 'fr' && showStudyLiaisons && prevWord && nextWord
              ? evaluateFrenchLiaison(prevWord, nextWord)
              : { hasLiaison: false };

          if (liaison.hasLiaison) {
            const pairPhrase = `${cleanToken(prevWord || '')} ${cleanToken(nextWord || '')}`.trim();
            const ruleMsg =
              liaison.ruleLabel ||
              `Liaison en français : « ${cleanToken(prevWord || '')}‿${cleanToken(nextWord || '')} »`;
            return (
              <span
                key={tIdx}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  if (pairPhrase) speakText(pairPhrase, 'fr', 0.9);
                  showToast(ruleMsg);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (pairPhrase) speakText(pairPhrase, 'fr', 0.9);
                    showToast(ruleMsg);
                  }
                }}
                className="liaison-mark"
                title={`${ruleMsg} · Toucher ou cliquer pour écouter`}
              >
                ‿
              </span>
            );
          }
          return <React.Fragment key={tIdx}>{token}</React.Fragment>;
        }

        const clean = cleanToken(token);
        const isFirstWord =
          enableDropCapOnFirstPara && pIdx === 0 && !firstWordRendered && clean.length > 0;
        if (isFirstWord) {
          firstWordRendered = true;
        }

        const corpusState = resolveCorpusWordState(clean, lang, corpusMap, masteredWords);
        const isMasteredWord = corpusState.isMastered;
        const isSelectedForThisPage = pageSelectedTokenKeys.has(`${pIdx}:${tIdx}`);
        const matchesLevelFilter =
          corpusLevelFilter === 'ALL' || corpusState.cefrLevel === corpusLevelFilter;
        const isHighlightedCorpusWord =
          !isMasteredWord &&
          isSelectedForThisPage &&
          corpusState.inCorpus &&
          matchesLevelFilter;
        // En mode Studio & Atelier, TOUS les mots non appris sont toujours cliquables ; en Lecteur d'Ouvrage, on suit le mode Corpus / Libre
        const isCorpusActive = !isStudyMode && corpusOnlyClickable;
        const isClickableWord =
          Boolean(clean) &&
          !isMasteredWord &&
          (!isCorpusActive || isHighlightedCorpusWord);

        const isSelected =
          isClickableWord &&
          selectedWord &&
          clean.toLowerCase() === selectedWord.word.toLowerCase();

        // Vérifier si ce token chevauche exactement une plage surlignée par l'utilisateur
        const matchingWordHighlight = highlightSpans.find(
          (span) => tokenStart < span.end && tokenEnd > span.start
        );
        const highlightClass = matchingWordHighlight
          ? `${getHighlightBadgeClass(matchingWordHighlight.color)} px-1 rounded`
          : '';

        const corpusUnderlineClass =
          isClickableWord && isHighlightedCorpusWord && corpusState.cefrLevel
            ? `cefr-word-${corpusState.cefrLevel}`
            : '';

        const corpusTitle =
          isClickableWord && isHighlightedCorpusWord
            ? `Corpus ${corpusState.cefrLevel} (${corpusState.lemma}) · Cliquer pour analyser`
            : undefined;

        const showRuby = shouldDisplayRuby(
          token,
          tIdx,
          isStudyMode,
          isMasteredWord,
          isHighlightedCorpusWord
        );
        const rubyIpa = showRuby ? quickClientIpa(clean, lang, enrichedIpaMap) : '';

        if (isFirstWord && token.length >= 1) {
          const firstChar = token.charAt(0);
          const restToken = token.slice(1);
          return (
            <span
              key={tIdx}
              onClick={
                isClickableWord
                  ? () => handleInteractiveWordClick(token, para.text, lang)
                  : undefined
              }
              title={corpusTitle}
              className={`rounded px-0.5 transition-colors ${
                isClickableWord ? 'cursor-pointer hover:bg-soleil-wash' : ''
              } ${corpusUnderlineClass} ${highlightClass} ${
                isSelected ? 'bg-prune-wash text-prune font-semibold' : ''
              }`}
            >
              <span className="drop-cap">{firstChar}</span>
              {restToken}
            </span>
          );
        }

        if (showRuby && rubyIpa) {
          return (
            <ruby
              key={tIdx}
              onClick={
                isClickableWord
                  ? () => handleInteractiveWordClick(token, para.text, lang)
                  : undefined
              }
              title={corpusTitle}
              className={`target-word rounded px-0.5 transition-colors ${
                isClickableWord ? 'cursor-pointer hover:bg-soleil-wash' : ''
              } ${corpusUnderlineClass} ${highlightClass} ${
                isSelected ? 'bg-prune-wash text-prune' : ''
              }`}
            >
              {token}
              <rt className="font-ipa text-sauge text-[11px] font-bold select-none">
                {rubyIpa}
              </rt>
            </ruby>
          );
        }

        if (!isClickableWord) {
          return (
            <span key={tIdx} className={highlightClass || undefined}>
              {token}
            </span>
          );
        }

        return (
          <span
            key={tIdx}
            onClick={() => handleInteractiveWordClick(token, para.text, lang)}
            title={corpusTitle}
            className={`cursor-pointer rounded px-0.5 transition-colors hover:bg-soleil-wash ${corpusUnderlineClass} ${highlightClass} ${
              isSelected ? 'bg-prune-wash text-prune font-semibold underline' : ''
            }`}
          >
            {token}
          </span>
        );
      });

      if (para.tag === 'blockquote' || para.text.startsWith('—') || para.text.startsWith('«')) {
        return (
          <p key={pIdx} className="italic pl-6 border-l-2 border-soleil my-4 text-ink">
            {content}
          </p>
        );
      }

      return <p key={pIdx}>{content}</p>;
    });
  };

  const langLabelMap: Record<SupportedLang, string> = {
    fr: 'FRANÇAIS',
    de: 'DEUTSCH',
    en: 'ENGLISH',
    es: 'ESPAÑOL',
    ru: 'РУССКИЙ',
  };

  return (
    <div className="max-w-[1400px] mx-auto w-full px-3.5 sm:px-7 md:px-11 py-5 sm:py-8 md:py-9 space-y-5 sm:space-y-7 relative">
      {/* Notification Toast discrète (centrée sur petit écran, à droite sur desktop) */}
      {toastMessage && (
        <div className="fixed top-16 sm:top-20 right-3 sm:right-8 left-3 sm:left-auto z-50 bg-rail text-rail-ink px-4 py-2.5 rounded-full shadow-lg border border-white/10 flex items-center justify-center sm:justify-start gap-2 text-xs font-semibold animate-in fade-in">
          <Check size={14} className="text-soleil flex-shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* ======================================================================
          EN-TÊTE ET COMMUTATEUR DE VUES : 1. STUDIO & ATELIER vs 2. LECTEUR D'OUVRAGE
         ====================================================================== */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-sauge flex-shrink-0" />
            <p className="text-[9.5px] uppercase tracking-[0.2em] font-bold text-sauge m-0 truncate">
              {readerMode === 'study'
                ? 'Atelier de Texte & Phonétique Vivante · Français & Deutsch'
                : chapterData?.book
                ? `Bibliothèque Personnelle · ${langLabelMap[bookLang]} ${
                    chapterData.book.cefrLevel || 'B1'
                  } · ${chapterData.book.author || ''}`
                : 'Lecteur d’Ouvrage · Bibliothèque Personnelle'}
            </p>
          </div>
          <h1 className="font-serif text-[28px] sm:text-[36px] md:text-[40px] font-normal text-ink m-0 leading-tight break-words">
            {readerMode === 'study'
              ? 'Studio de Lecture Critique'
              : chapterData?.book.title || 'Lecteur d’Ouvrage'}
          </h1>
          {readerMode === 'book' && availableBooks.length > 0 && (() => {
            const currentSlug = chapterData?.book.slug || bookId;
            const currentInLibrary = availableBooks.some(
              (b) => b.slug === currentSlug || b.id === (chapterData?.book.id || bookId)
            );
            return (
              <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                <span className="text-[10.5px] uppercase tracking-wider font-bold text-ink-3">
                  Mes Livres ({availableBooks.length}) :
                </span>
                <select
                  value={currentInLibrary ? currentSlug : '__current_external__'}
                  onChange={(e) => {
                    const nextSlug = e.target.value;
                    if (nextSlug === '__current_external__') return;
                    const target = availableBooks.find(
                      (b) => b.slug === nextSlug || b.id === nextSlug
                    );
                    if (onSelectBook) {
                      onSelectBook(nextSlug, target?.currentChapter || 1);
                    }
                  }}
                  className="max-w-full bg-paper border border-rule rounded-full px-3.5 py-1 text-xs font-bold text-prune outline-none cursor-pointer shadow-sm truncate"
                  title="Changer de livre parmi vos ouvrages importés (Mes Livres)"
                >
                  {!currentInLibrary && chapterData?.book && (
                    <option value="__current_external__">
                      📖 En lecture : {chapterData.book.title}
                    </option>
                  )}
                  {availableBooks.map((b) => (
                    <option key={b.slug || b.id} value={b.slug || b.id}>
                      {b.language === 'de' ? '🇩🇪' : '🇫🇷'} {b.title} ({b.totalChapters || 1} chap.)
                    </option>
                  ))}
                </select>
              </div>
            );
          })()}
        </div>

        {/* Sélecteur de Mode (grille 2 colonnes sur mobile iPhone SE, pilule auto dès sm) */}
        <div className="grid grid-cols-2 sm:inline-flex items-center bg-black/[0.05] p-1 rounded-full border border-rule gap-1 w-full sm:w-auto self-start md:self-auto">
          <button
            type="button"
            onClick={() => {
              setActiveDrawer('none');
              setSelectedWord(null);
              setReaderMode('study');
            }}
            className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
              readerMode === 'study'
                ? 'bg-paper text-prune shadow-md'
                : 'text-ink-2 hover:text-ink'
            }`}
          >
            <Edit3 size={14} className="flex-shrink-0" />
            <span className="truncate">1. Studio &amp; Atelier</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveDrawer('none');
              setSelectedWord(null);
              setReaderMode('book');
            }}
            className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
              readerMode === 'book'
                ? 'bg-paper text-prune shadow-md'
                : 'text-ink-2 hover:text-ink'
            }`}
          >
            <BookOpen size={14} className="flex-shrink-0" />
            <span className="truncate">2. Lecteur d’Ouvrage</span>
          </button>
        </div>
      </div>

      {/* ======================================================================
          VUE 1 : LE STUDIO & ATELIER DE LECTURE RAPIDE
         ====================================================================== */}
      {readerMode === 'study' && (
        <div className="space-y-4 lg:space-y-0">
          {/* Commutateur mobile Éditeur / Aperçu (< lg) pour éviter le défilement vertical infini */}
          <div className="grid grid-cols-2 lg:hidden p-1 bg-paper border border-rule rounded-full shadow-sm">
            <button
              type="button"
              onClick={() => setStudioMobilePane('editor')}
              className={`py-2 px-3 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                studioMobilePane === 'editor'
                  ? 'bg-prune text-white shadow-sm'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Edit3 size={13} />
              <span>Éditeur &amp; Fichier</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioMobilePane('preview')}
              className={`py-2 px-3 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                studioMobilePane === 'preview'
                  ? 'bg-sauge text-white shadow-sm'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Eye size={13} />
              <span>Aperçu ({studyWordCount} mots)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-start">
            {/* ── PANNEAU GAUCHE : ENTRÉE, MÉTADONNÉES ET IMPORTATION ── */}
            <div
              className={`${
                studioMobilePane === 'editor' ? 'flex' : 'hidden lg:flex'
              } flex-col gap-4 sm:gap-5 min-w-0`}
            >
              {/* Pastilles d'exemples rapides */}
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <span className="text-[10px] uppercase tracking-wider font-extrabold text-ink-3 mr-0.5">
                  Exemples rapides :
                </span>
                {STUDY_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setStudyTitle(preset.title);
                      setStudyAuthor(preset.author);
                      setStudyLang(preset.lang);
                      setStudyText(preset.text);
                      setStudioMobilePane('preview');
                    }}
                    className="text-[11px] font-semibold px-3 py-1 rounded-full bg-paper border border-rule hover:border-sauge hover:text-sauge text-ink-2 transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Boîte de Texte de l'Étude */}
              <div className="bg-paper rounded-[20px] border border-rule shadow-sm flex flex-col overflow-hidden focus-within:border-sauge transition-colors">
                <textarea
                  value={studyText}
                  onChange={(e) => setStudyText(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text') || '';
                    if (!studyText.trim() && pasted.trim().length >= 35) {
                      const detected = detectLanguageFromText(pasted);
                      setStudyLang(detected);
                    }
                  }}
                  placeholder="Collez ici un poème, un extrait de roman ou un article pour afficher sa prononciation et l'écouter…"
                  className="w-full min-h-[210px] sm:min-h-[260px] p-4 sm:p-6 border-none outline-none resize-y bg-transparent text-ink font-serif text-[16.5px] sm:text-[17.5px] leading-[1.8]"
                />

                {/* Barre d'outils inférieure de l'éditeur */}
                <div className="bg-paper-warm px-4 sm:px-5 py-3 border-t border-rule-soft flex items-center justify-between flex-wrap gap-2.5 sm:gap-3">
                  <div className="flex items-center gap-2.5 sm:gap-3.5 flex-wrap">
                    {/* Sélecteur de Langue */}
                    <div className="flex items-center gap-1.5">
                      <Globe size={14} className="text-sauge" />
                      <select
                        value={studyLang}
                        onChange={(e) => setStudyLang(e.target.value as SupportedLang)}
                        className="bg-transparent border border-rule rounded-lg px-2 py-1 text-[11.5px] font-bold text-ink outline-none cursor-pointer"
                      >
                        <optgroup label="Langues principales">
                          <option value="fr">🇫🇷 Français</option>
                          <option value="de">🇩🇪 Deutsch</option>
                        </optgroup>
                        <optgroup label="Autres langues">
                          <option value="en">English</option>
                          <option value="es">Español</option>
                          <option value="ru">Русский</option>
                        </optgroup>
                      </select>
                    </div>

                    <span className="w-px h-3.5 bg-rule" />

                    <button
                      type="button"
                      onClick={() => {
                        handleStopChapterTts();
                        setSelectedWord(null);
                        setStudyText('');
                      }}
                      className="text-ink-3 hover:text-terre text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Trash2 size={13} />
                      <span>Effacer</span>
                    </button>

                    <span className="text-[11px] text-ink-3 font-mono">
                      {studyWordCount} mots
                    </span>
                  </div>

                  {/* Switch Afficher API & Liaisons */}
                  <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
                    {studyLang === 'fr' && (
                      <label className="flex items-center gap-1.5 cursor-pointer select-none text-[11.5px] font-bold text-ink-2">
                        <input
                          type="checkbox"
                          checked={showStudyLiaisons}
                          onChange={(e) => {
                      setShowStudyLiaisons(e.target.checked);
                      saveShowLiaisons(e.target.checked);
                    }}
                          className="accent-terre rounded cursor-pointer"
                        />
                        <span>Liaisons (‿)</span>
                      </label>
                    )}

                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <span className="text-[11.5px] font-bold text-ink">Prononciation (API)</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={showStudyIpa}
                        onClick={() => setShowStudyIpa(!showStudyIpa)}
                        className={`relative inline-flex h-[22px] w-[38px] items-center rounded-full transition-colors cursor-pointer ${
                          showStudyIpa ? 'bg-sauge' : 'bg-black/20'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            showStudyIpa ? 'translate-x-[19px]' : 'translate-x-[3px]'
                          }`}
                        />
                      </button>
                    </label>
                  </div>
                </div>
              </div>

              {/* Métadonnées Optionnelles (Titre & Auteur) */}
              <div className="bg-paper rounded-[18px] border border-rule p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                <div>
                  <label className="text-[9.5px] uppercase tracking-[0.12em] font-extrabold text-ink-3 block mb-1">
                    Titre
                  </label>
                  <input
                    type="text"
                    value={studyTitle}
                    onChange={(e) => setStudyTitle(e.target.value)}
                    placeholder="Titre du texte ou de l'œuvre"
                    className="w-full bg-transparent border-0 border-b border-rule py-1 text-[13.5px] font-semibold text-ink outline-none focus:border-prune"
                  />
                </div>
                <div>
                  <label className="text-[9.5px] uppercase tracking-[0.12em] font-extrabold text-ink-3 block mb-1">
                    Auteur
                  </label>
                  <input
                    type="text"
                    value={studyAuthor}
                    onChange={(e) => setStudyAuthor(e.target.value)}
                    placeholder="Nom de l'auteur"
                    className="w-full bg-transparent border-0 border-b border-rule py-1 text-[13.5px] font-semibold text-ink outline-none focus:border-prune"
                  />
                </div>
              </div>

              {/* Zone d'Importation de Document (Dropzone .TXT, .PDF, .EPUB) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileImport(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`bg-paper-warm border border-dashed rounded-[18px] p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 cursor-pointer transition-all ${
                  isDraggingFile
                    ? 'border-sauge bg-sauge-wash scale-[1.01]'
                    : 'border-rule hover:border-sauge'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.html,.htm,.epub,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileImport(file);
                    e.target.value = '';
                  }}
                />
                <div className="w-10 h-10 rounded-xl bg-sauge-wash text-sauge flex items-center justify-center flex-shrink-0">
                  <Upload size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-[13px] sm:text-[13.5px] font-bold text-ink m-0 mb-0.5">
                    Importer un document
                  </h4>
                  <p className="text-[11px] sm:text-[11.5px] text-ink-3 m-0 line-clamp-2 sm:truncate">
                    Glissez un fichier ou touchez ici (.TXT, .EPUB, .HTML, .PDF texte).
                  </p>
                </div>
                <div className="hidden sm:flex gap-1.5 flex-shrink-0">
                  {['TXT', 'PDF', 'EPUB'].map((ext) => (
                    <span
                      key={ext}
                      className="text-[9.5px] font-extrabold bg-black/[0.06] px-2 py-0.5 rounded text-ink-2"
                    >
                      {ext}
                    </span>
                  ))}
                </div>
              </div>

              {/* 3 Boutons d'Action (empilés proprement sur petit mobile, côte à côte dès sm) */}
              <div className="grid grid-cols-1 sm:flex items-stretch sm:items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  disabled={isPrevisualizingIpa}
                  onClick={handleDeepPhoneticPreview}
                  className="sm:flex-1 bg-prune hover:bg-prune-2 text-white rounded-full py-3 px-4 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                >
                  <Eye size={15} />
                  <span>{isPrevisualizingIpa ? 'Analyse API…' : 'Prévisualiser'}</span>
                </button>

                <div className="grid grid-cols-2 sm:contents gap-2.5">
                  <button
                    type="button"
                    disabled={isSavingStudyBook}
                    onClick={() => handleSaveStudyToLibrary(false)}
                    className="sm:flex-1 bg-paper hover:bg-paper-warm border border-rule text-ink rounded-full py-3 px-3.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                  >
                    <BookmarkPlus size={15} className="text-sauge flex-shrink-0" />
                    <span className="truncate">
                      {isSavingStudyBook ? 'Enregistrement…' : 'Sauvegarder'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isSavingStudyBook}
                    onClick={() => handleSaveStudyToLibrary(true)}
                    title="Enregistrer ce texte et l’ouvrir dans le Lecteur d’Ouvrage"
                    className="bg-paper-2 hover:bg-sauge hover:text-white border border-rule text-ink rounded-full py-3 px-4 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    <ExternalLink size={15} className="flex-shrink-0" />
                    <span>Ouvrir</span>
                  </button>
                </div>
              </div>
            </div>

            {/* ── PANNEAU DROIT : APERÇU SUR PAPIER EN TEMPS RÉEL ── */}
            <div
              className={`${
                studioMobilePane === 'preview' ? 'flex' : 'hidden lg:flex'
              } bg-paper rounded-[20px] sm:rounded-[24px] border border-rule p-5 sm:p-9 md:p-11 shadow-xl relative min-h-[420px] sm:min-h-[540px] flex-col justify-between min-w-0`}
            >
              <div>
                {/* En-tête de l'aperçu + réglage de police A-/A+ */}
                <div className="border-b border-rule-soft pb-4 mb-5 sm:mb-6">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[9.5px] uppercase tracking-[0.16em] font-extrabold text-sauge">
                      Aperçu de lecture en direct
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9.5px] font-extrabold bg-sauge-wash text-sauge px-2.5 py-0.5 rounded-full">
                        {langLabelMap[studyLang]}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdjustFontSize(-1)}
                        className="px-2 py-0.5 rounded-full border border-rule-soft hover:bg-paper-warm text-[10.5px] font-bold text-ink-2 cursor-pointer"
                        title="Réduire la police"
                      >
                        A-
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustFontSize(1)}
                        className="px-2 py-0.5 rounded-full border border-rule-soft hover:bg-paper-warm text-[10.5px] font-bold text-ink-2 cursor-pointer"
                        title="Agrandir la police"
                      >
                        A+
                      </button>
                    </div>
                  </div>
                  <h2 className="font-serif text-[22px] sm:text-[26px] font-normal text-ink mt-1.5 mb-0.5 leading-snug break-words">
                    {studyTitle || 'Texte sans titre'}
                  </h2>
                  <p className="text-[12.5px] text-ink-3 m-0 truncate">
                    {studyAuthor ? `Par ${studyAuthor}` : 'Auteur non renseigné'}
                  </p>
                </div>

                {/* Contenu rendu en direct avec Phonétique Ruby & Liaisons */}
                {studyParagraphs.length === 0 ? (
                  <div className="text-center py-12 sm:py-16 space-y-3">
                    <p className="text-ink-3 italic font-serif text-sm sm:text-base m-0">
                      Votre page est prête. Collez ou écrivez un texte dans l’éditeur pour afficher
                      sa prononciation en direct.
                    </p>
                    <button
                      type="button"
                      onClick={() => setStudioMobilePane('editor')}
                      className="lg:hidden inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-prune text-white text-xs font-bold cursor-pointer"
                    >
                      <Edit3 size={13} />
                      <span>Aller à l’éditeur</span>
                    </button>
                  </div>
                ) : (
                  <div
                    lang={studyLang}
                    style={{ fontSize: `${fontSize}px` }}
                    className="font-serif leading-[2.15] text-ink text-left sm:text-justify hyphens-auto space-y-5 select-text break-words"
                  >
                    {renderInteractiveProse(
                      studyParagraphs.map((text) => ({ tag: 'p' as const, text })),
                      studyLang,
                      true,
                      true
                    )}
                  </div>
                )}
              </div>

              {/* Pied de l'aperçu en temps réel */}
              <div className="mt-7 sm:mt-9 pt-4 border-t border-rule-soft flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11.5px] text-ink-3">
                <span>
                  Touchez ou cliquez sur un mot (ou sur <strong className="text-terre">‿</strong>)
                  pour l’analyser et l’écouter
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={ttsVoice}
                    onChange={(e) => handleChangeTtsVoice(e.target.value)}
                    className="bg-paper-warm border border-rule rounded-full px-2.5 py-1 text-[10.5px] font-bold text-ink outline-none cursor-pointer"
                    title="Voix neuronale Gemini HD"
                  >
                    {DEFAULT_GEMINI_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        HD · {v.label} ({v.gender})
                      </option>
                    ))}
                  </select>
                  {(isTtsPlaying || ttsProgress > 0) && (
                    <button
                      type="button"
                      onClick={handleStopChapterTts}
                      className="p-1.5 rounded-full bg-paper-warm border border-rule text-ink-2 hover:text-ink cursor-pointer"
                      title="Arrêter l’audio"
                    >
                      <Square size={11} />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isTtsLoading}
                    onClick={handleToggleChapterTts}
                    className="bg-sauge-wash hover:bg-sauge text-sauge hover:text-white px-3 py-1 rounded-full font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-70 cursor-pointer"
                  >
                    {isTtsLoading ? (
                      <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    ) : isTtsPlaying ? (
                      <Pause size={13} />
                    ) : (
                      <Volume2 size={13} />
                    )}
                    <span>
                      {isTtsLoading
                        ? 'Synthèse HD…'
                        : isTtsPlaying
                        ? `Pause (${ttsProgress}%)`
                        : 'Écouter HD'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================
          VUE 2 : LE LECTEUR D'OUVRAGE COMPLET (/reader/1)
         ====================================================================== */}
      {readerMode === 'book' && !effectiveBookId && (
        <div className="max-w-[820px] mx-auto bg-paper border border-rule rounded-[24px] p-6 sm:p-12 text-center shadow-sm space-y-5">
          <BookOpen size={40} className="text-sauge mx-auto" />
          <div className="space-y-2">
            <h2 className="font-serif text-2xl sm:text-3xl font-normal text-ink m-0">
              Aucun ouvrage dans votre bibliothèque personnelle
            </h2>
            <p className="text-xs text-ink-2 max-w-md mx-auto leading-relaxed">
              Importez un classique francophone ou germanophone depuis l’onglet{' '}
              <strong>Découvrir</strong> de la Bibliothèque, ou analysez et enregistrez votre propre
              texte depuis le <strong>Studio &amp; Atelier</strong>.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate && onNavigate('library')}
              className="bg-prune hover:bg-prune-2 text-white text-xs font-bold uppercase tracking-wider px-6 py-3 rounded-full shadow transition-colors cursor-pointer"
            >
              Explorer le Catalogue (FR &amp; DE)
            </button>
            <button
              type="button"
              onClick={() => setReaderMode('study')}
              className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold uppercase tracking-wider px-6 py-3 rounded-full transition-colors cursor-pointer"
            >
              Ouvrir le Studio &amp; Atelier
            </button>
          </div>
        </div>
      )}

      {readerMode === 'book' && Boolean(effectiveBookId) && (
        <div className="max-w-[1060px] mx-auto w-full space-y-4 sm:space-y-6">
          {/* 1. BARRE D'OUTILS PREMIUM DU LECTEUR (RESPONSIVE MOBILE -> DESKTOP) */}
          <div className="bg-paper border border-rule rounded-[18px] sm:rounded-[20px] p-2 sm:p-3 sm:px-5 flex items-center justify-between gap-1.5 sm:gap-3 shadow-sm flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar">
            {/* Gauche : Sommaire, Signets, Surligner (une seule ligne défilante sur mobile) */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap sm:flex-wrap flex-shrink-0">
              <button
                type="button"
                onClick={() => setActiveDrawer(activeDrawer === 'toc' ? 'none' : 'toc')}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  activeDrawer === 'toc'
                    ? 'bg-sauge-wash text-sauge border-sauge'
                    : 'border-rule-soft hover:bg-paper-warm text-ink-2 hover:text-ink'
                }`}
                title="Sommaire des Chapitres"
              >
                <List size={15} />
                <span className="sm:hidden">{chapterData?.book.totalChapters || 1}</span>
                <span className="hidden sm:inline">Sommaire ({chapterData?.book.totalChapters || 1})</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer(activeDrawer === 'bookmarks' ? 'none' : 'bookmarks')
                }
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  activeDrawer === 'bookmarks'
                    ? 'bg-sauge-wash text-sauge border-sauge'
                    : 'border-rule-soft hover:bg-paper-warm text-ink-2 hover:text-ink'
                }`}
                title="Signets et Notes"
              >
                <Bookmark size={15} />
                <span className="sm:hidden">{annotations.length}</span>
                <span className="hidden sm:inline">Signets ({annotations.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !isHighlightMode;
                  setIsHighlightMode(next);
                  if (next) {
                    showToast(
                      'Mode Surlignage actif : sélectionnez un passage pour le surligner.'
                    );
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isHighlightMode
                    ? 'bg-soleil text-soleil-ink border-soleil font-bold shadow-sm'
                    : 'border-rule-soft hover:bg-paper-warm text-ink-2 hover:text-ink'
                }`}
                title="Mode Surlignage"
              >
                <Highlighter size={15} />
                <span className="hidden sm:inline">Surligner</span>
              </button>

              {isHighlightMode && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-paper-warm border border-rule-soft">
                  {(
                    [
                      { id: 'soleil', bg: 'bg-soleil' },
                      { id: 'sauge', bg: 'bg-sauge' },
                      { id: 'prune', bg: 'bg-prune' },
                      { id: 'terre', bg: 'bg-terre' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setHighlightColor(c.id)}
                      className={`w-4 h-4 rounded-full ${c.bg} transition-transform cursor-pointer ${
                        highlightColor === c.id
                          ? 'scale-125 ring-2 ring-ink'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                      title={`Pigment ${c.id}`}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Centre : Sélecteur Corpus A1-C2 & Densité phonétique */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap sm:flex-wrap flex-shrink-0">
              <button
                type="button"
                onClick={() => setCorpusOnlyClickable((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 sm:py-1 rounded-full border text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  corpusOnlyClickable
                    ? 'bg-prune-wash text-prune border-prune'
                    : 'bg-paper-warm text-ink-2 border-rule hover:text-ink'
                }`}
                title="Basculer entre le soulignement des mots clés par niveau (A1–C2) et le clic libre sur tous les mots"
              >
                <Sparkles size={12} />
                <span className="sm:hidden">{corpusOnlyClickable ? 'A1–C2' : 'Libre'}</span>
                <span className="hidden sm:inline">
                  {corpusOnlyClickable
                    ? `Mots clés A1–C2 (${masteredWords.size} appris)`
                    : 'Mode libre (tout cliquable)'}
                </span>
              </button>

              <div className="flex items-center gap-1.5 bg-paper-warm px-2.5 sm:px-3.5 py-1.5 sm:py-1 rounded-full border border-rule">
                <SlidersHorizontal size={12} className="text-sauge" />
                <span className="text-[10.5px] sm:text-[11px] font-bold text-ink-2 whitespace-nowrap">
                  <span className="sm:hidden">API</span>
                  <span className="hidden sm:inline">Aides API :</span>
                </span>
                <button
                  type="button"
                  onClick={handleCycleFsrsThreshold}
                  className="bg-sauge hover:bg-sauge-2 text-white rounded-full px-2.5 py-1.5 sm:py-0.5 text-[10.5px] font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                  title="Régler le nombre de prononciations affichées au-dessus des mots"
                >
                  {fsrsThreshold === 0
                    ? 'Masquées'
                    : fsrsThreshold === 80
                    ? 'Légères'
                    : fsrsThreshold === 90
                    ? 'Standard'
                    : fsrsThreshold === 95
                    ? 'Fréquentes'
                    : 'Maximales'}
                </button>
              </div>

              {bookLang === 'fr' && (
                <button
                  type="button"
                  onClick={() =>
                  setShowStudyLiaisons((prev) => {
                    const next = !prev;
                    saveShowLiaisons(next);
                    return next;
                  })
                }
                  className={`inline-flex items-center gap-1 px-3 py-2.5 sm:py-1 rounded-full border text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    showStudyLiaisons
                      ? 'bg-terre-wash text-terre-ink border-terre'
                      : 'bg-paper-warm text-ink-3 border-rule hover:text-ink'
                  }`}
                  title="Afficher ou masquer les liaisons françaises obligatoires (touchez ‿ pour écouter)"
                >
                  <span>Liaisons (‿)</span>
                </button>
              )}
            </div>

            {/* Droite : Audio TTS & Typographie A+ / A- */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => setShowTtsBar(!showTtsBar)}
                aria-label="Lecteur audio"
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                  showTtsBar || isTtsPlaying
                    ? 'bg-sauge-wash text-sauge border-sauge'
                    : 'border-rule-soft hover:bg-paper-warm text-ink-2 hover:text-ink'
                }`}
                title="Lecteur Audio Voix HD"
              >
                <Headphones size={15} />
                <span className="hidden sm:inline">Audio V.O.</span>
              </button>

              <button
                type="button"
                onClick={() => handleAdjustFontSize(-1)}
                className="px-3 py-2.5 sm:py-1.5 rounded-full border border-rule-soft hover:bg-paper-warm text-xs font-bold text-ink-2 hover:text-ink transition-colors cursor-pointer"
                title="Réduire la taille de police"
              >
                A-
              </button>

              <button
                type="button"
                onClick={() => handleAdjustFontSize(1)}
                className="px-3 py-2.5 sm:py-1.5 rounded-full border border-rule-soft hover:bg-paper-warm text-xs font-bold text-ink-2 hover:text-ink transition-colors cursor-pointer"
                title="Augmenter la taille de police"
              >
                A+
              </button>
            </div>
          </div>

          {/* 1b. RUBAN DU CORPUS FRÉQUENTIEL CECR PAR PAGE (défilement horizontal fluide sur mobile, multi-lignes dès sm) */}
          <div className="bg-paper-warm border border-rule rounded-2xl px-3.5 sm:px-4 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[10px] uppercase tracking-wider font-extrabold text-ink-3"
                title="Échantillon lexical gradué (~2 810 lemmes FR/DE en base + analyseur grammatical)"
              >
                Page {currentSubPage}/{totalSubPages} · Niveau des mots ({bookLang.toUpperCase()})
              </span>
              <span className="hidden md:inline text-[11px] text-ink-3">
                Touchez un niveau pour filtrer la page, ou un mot souligné pour l’analyser
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap no-scrollbar pb-0.5">
              {(
                [
                  {
                    id: 'ALL',
                    label: `Tous (${pageCorpusCounts.ALL})`,
                    activeClass: 'bg-ink text-paper',
                    idleClass: 'bg-paper text-ink-2 border-rule',
                  },
                  {
                    id: 'A1',
                    label: `A1 · Base (${pageCorpusCounts.A1})`,
                    activeClass: 'bg-sauge text-white',
                    idleClass: 'bg-sauge-wash text-sauge border-sauge',
                  },
                  {
                    id: 'A2',
                    label: `A2 · Usuel (${pageCorpusCounts.A2})`,
                    activeClass: 'bg-sauge-2 text-white',
                    idleClass: 'bg-sauge-wash text-sauge border-sauge',
                  },
                  {
                    id: 'B1',
                    label: `B1 · Seuil (${pageCorpusCounts.B1})`,
                    activeClass: 'bg-bleuet-ink text-white',
                    idleClass: 'bg-bleuet-wash text-bleuet-ink border-bleuet',
                  },
                  {
                    id: 'B2',
                    label: `B2 · Avancé (${pageCorpusCounts.B2})`,
                    activeClass: 'bg-soleil text-soleil-ink',
                    idleClass: 'bg-soleil-wash text-soleil-ink border-soleil',
                  },
                  {
                    id: 'C1',
                    label: `C1 · Littéraire (${pageCorpusCounts.C1})`,
                    activeClass: 'bg-prune text-white',
                    idleClass: 'bg-prune-wash text-prune border-prune',
                  },
                  {
                    id: 'C2',
                    label: `C2 · Érudit (${pageCorpusCounts.C2})`,
                    activeClass: 'bg-terre text-white',
                    idleClass: 'bg-terre-wash text-terre-ink border-terre',
                  },
                ] as const
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => {
                    setCorpusOnlyClickable(true);
                    setCorpusLevelFilter((prev) =>
                      prev === lvl.id && lvl.id !== 'ALL' ? 'ALL' : lvl.id
                    );
                  }}
                  className={`text-[10.5px] font-bold px-3 sm:px-2.5 py-2 sm:py-1 rounded-full border transition-all cursor-pointer flex-shrink-0 whitespace-nowrap ${
                    corpusLevelFilter === lvl.id && corpusOnlyClickable
                      ? `${lvl.activeClass} border-transparent shadow-sm`
                      : `${lvl.idleClass} hover:opacity-90`
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. BARRE FLOTTANTE D'AUDIO TTS HD (GEMINI 2.5 FLASH TTS) */}
          {showTtsBar && (
            <div className="bg-paper-warm border border-rule rounded-[18px] p-3 sm:px-5 shadow-sm flex items-center justify-between gap-3 sm:gap-4 flex-wrap animate-in fade-in">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={isTtsLoading}
                  onClick={handleToggleChapterTts}
                  className="w-11 h-11 sm:w-9 sm:h-9 flex-shrink-0 rounded-full bg-sauge hover:bg-sauge-2 text-white flex items-center justify-center shadow transition-transform active:scale-95 disabled:opacity-70 cursor-pointer"
                  title={
                    isTtsLoading
                      ? 'Génération de la voix HD en cours…'
                      : isTtsPlaying
                      ? 'Mettre en pause'
                      : 'Lire la page en voix HD'
                  }
                >
                  {isTtsLoading ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : isTtsPlaying ? (
                    <Pause size={15} />
                  ) : (
                    <Play size={15} />
                  )}
                </button>
                {(isTtsPlaying || ttsProgress > 0) && (
                  <button
                    type="button"
                    onClick={handleStopChapterTts}
                    className="w-10 h-10 sm:w-8 sm:h-8 flex-shrink-0 rounded-full bg-paper border border-rule text-ink-2 flex items-center justify-center hover:text-ink cursor-pointer"
                    title="Arrêter"
                    aria-label="Arrêter la lecture"
                  >
                    <Square size={12} />
                  </button>
                )}
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-[12.5px] font-bold text-ink m-0">
                      Lecture HD · {langLabelMap[bookLang]}
                    </p>
                    <span
                      className={`text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        ttsActiveProvider === 'browser'
                          ? 'bg-paper border border-rule text-ink-3'
                          : 'bg-prune-wash text-prune'
                      }`}
                    >
                      {isTtsLoading
                        ? 'Synthèse Gemini…'
                        : ttsActiveProvider === 'browser'
                        ? 'Voix Navigateur'
                        : `Gemini HD · ${ttsVoice}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-3 m-0">
                    {chapterData?.chapter.title || `Chapitre ${currentChapterNum}`} · Page{' '}
                    {currentSubPage}/{totalSubPages} · {ttsProgress}%
                  </p>
                </div>
              </div>

              <div className="flex-1 min-w-[120px] max-w-[240px] h-1.5 bg-rule-soft rounded-full overflow-hidden">
                <div
                  className="h-full bg-sauge transition-all duration-300 rounded-full"
                  style={{ width: `${ttsProgress}%` }}
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-between sm:justify-end">
                <select
                  value={ttsVoice}
                  onChange={(e) => handleChangeTtsVoice(e.target.value)}
                  className="max-w-[185px] sm:max-w-[260px] bg-paper border border-rule rounded-full px-3 py-1 text-[11px] font-bold text-ink outline-none cursor-pointer truncate"
                  title="Choisir la voix neuronale Gemini HD"
                >
                  {DEFAULT_GEMINI_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      Voix {v.label} ({v.gender}) · {v.description}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1">
                  {([0.8, 1.0, 1.2] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleChangeTtsRate(rate)}
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border transition-colors cursor-pointer ${
                        ttsRate === rate
                          ? 'bg-sauge-wash text-sauge border-sauge'
                          : 'border-rule-soft text-ink-2 hover:text-ink'
                      }`}
                    >
                      {rate.toFixed(1)}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Barre d'action rapide lorsqu'un passage est sélectionné (souris ou tactile) */}
          {selectedPassage && !isHighlightMode && (
            <div className="bg-paper-warm border border-rule rounded-xl p-3 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 text-xs animate-in fade-in">
              <div className="truncate text-ink-2">
                <strong className="text-ink">Sélection :</strong> «{' '}
                {selectedPassage.slice(0, 90)}
                {selectedPassage.length > 90 ? '…' : ''} »
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => speakText(selectedPassage, bookLang)}
                  className="px-3 py-1 rounded-full bg-paper border border-rule text-ink font-semibold hover:bg-sauge-wash hover:text-sauge transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <Volume2 size={12} />
                  <span>Écouter</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCreateAnnotation('highlight', selectedPassage, undefined, highlightColor)
                  }
                  className="px-3 py-1 rounded-full bg-soleil text-soleil-ink font-bold hover:opacity-90 transition-opacity inline-flex items-center gap-1 cursor-pointer"
                >
                  <Highlighter size={12} />
                  <span>Surligner</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendPassageToShadowing(selectedPassage)}
                  className="px-3 py-1 rounded-full bg-prune text-white font-bold hover:bg-prune-2 transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <Mic size={12} />
                  <span>Shadowing</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPassage('')}
                  className="text-ink-3 hover:text-ink p-1 ml-auto sm:ml-0 cursor-pointer"
                  aria-label="Fermer la sélection"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {/* 3. TOILE PRINCIPALE DE L'OUVRAGE (avec barre de progression & swipe tactile e-reader) */}
          <article
            ref={articleRef}
            onTouchStart={handleArticleTouchStart}
            onTouchEnd={handleArticleTouchEnd}
            className="bg-paper border border-rule rounded-[20px] sm:rounded-[24px] p-5 sm:p-9 md:p-14 shadow-xl min-h-[420px] sm:min-h-[540px] flex flex-col justify-between relative overflow-hidden"
          >
            {/* Fine jauge de progression du chapitre tout en haut de la page */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-rule-soft">
              <div
                className="h-full bg-sauge transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((currentSubPage / Math.max(1, totalSubPages)) * 100)
                  )}%`,
                }}
              />
            </div>

            {loading ? (
              <div className="py-24 sm:py-28 text-center space-y-3">
                <div className="w-8 h-8 border-2 border-prune border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-ink-2 font-medium">
                  Chargement du chapitre…
                </p>
              </div>
            ) : (
              <>
                <div>
                  {/* Titre du chapitre + Navigation rapide de page et chapitre en haut */}
                  <div className="mb-5 sm:mb-7 pb-3.5 sm:pb-4 border-b border-rule-soft flex items-center justify-between gap-2.5 sm:gap-4 flex-wrap">
                    <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                      <span className="text-xs font-serif italic text-ink-2 truncate max-w-[200px] sm:max-w-none">
                        {chapterData?.chapter.title || `Chapitre ${currentChapterNum}`}
                      </span>
                      {totalChaptersCount > 1 && (
                        <select
                          value={currentChapterNum}
                          onChange={(e) => handleSelectChapterNumber(Number(e.target.value))}
                          className="max-w-[210px] sm:max-w-[280px] bg-paper-warm border border-rule rounded-full px-3 py-1 text-[11px] font-bold text-ink outline-none cursor-pointer truncate"
                          title="Changer directement de chapitre"
                        >
                          {(chapterData?.book.chapters && chapterData.book.chapters.length > 0
                            ? chapterData.book.chapters
                            : Array.from({ length: totalChaptersCount }, (_, i) => ({
                                id: String(i + 1),
                                number: i + 1,
                                title: `Chap. ${i + 1}`,
                                wordCount: 0,
                              }))
                          ).map((ch) => (
                            <option key={ch.number} value={ch.number}>
                              Chap. {ch.number}/{totalChaptersCount} — {ch.title}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 ml-auto sm:ml-0">
                      <span className="text-[10.5px] sm:text-[11px] font-mono text-ink-3 mr-0.5 tabular-nums">
                        P. {currentSubPage}/{totalSubPages}
                      </span>
                      <button
                        type="button"
                        disabled={!canGoPrevPage}
                        onClick={handlePrevPageOrChapter}
                        className="inline-flex items-center justify-center gap-1 min-w-10 h-10 sm:min-w-0 sm:h-auto px-2.5 sm:py-1 rounded-full border border-rule-soft hover:bg-paper-warm text-[11px] font-semibold text-ink-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed transition-all cursor-pointer"
                        title="Page ou chapitre précédent"
                      >
                        <ChevronLeft size={13} />
                        <span className="hidden sm:inline">Préc.</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canGoNextPage}
                        onClick={handleNextPageOrChapter}
                        className="inline-flex items-center justify-center gap-1 min-w-10 h-10 sm:min-w-0 sm:h-auto px-2.5 sm:py-1 rounded-full border border-rule-soft hover:bg-paper-warm text-[11px] font-semibold text-ink-2 hover:text-ink disabled:opacity-35 disabled:cursor-not-allowed transition-all cursor-pointer"
                        title="Page ou chapitre suivant"
                      >
                        <span className="hidden sm:inline">Suiv.</span>
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Prose interactive (alignée à gauche sur petit mobile pour éviter les trous blancs, justifiée avec césure dès sm) */}
                  <div
                    lang={bookLang}
                    onMouseUp={handleProseSelectionCheck}
                    onTouchEnd={handleProseTouchEnd}
                    style={{ fontSize: `${fontSize}px` }}
                    className="font-serif leading-[2.1] sm:leading-[2.15] text-ink text-left sm:text-justify hyphens-auto space-y-5 sm:space-y-6 select-text transition-all break-words"
                  >
                    {renderInteractiveProse(
                      visibleParagraphs,
                      bookLang,
                      false,
                      currentSubPage === 1
                    )}
                  </div>
                </div>

                {/* PIED DE PAGE DU LECTEUR (100% responsive mobile & desktop, temps restant réel) */}
                <footer className="mt-8 sm:mt-12 pt-4 sm:pt-5 border-t border-rule-soft flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 text-[12px] text-ink-3">
                  <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                    <span className="text-[10px] uppercase tracking-[0.12em] font-extrabold bg-sauge-wash text-sauge px-2.5 py-1 rounded-full">
                      {masteredVocabPercent}% maîtrisé
                    </span>
                    <span>
                      Page {currentSubPage}/{totalSubPages} · Chap. {currentChapterNum}/
                      {totalChaptersCount}
                    </span>
                    <span>·</span>
                    <span>
                      {(() => {
                        const remainingPages = Math.max(0, totalSubPages - currentSubPage + 1);
                        const chapterWords = chapterData?.chapter.wordCount || totalSubPages * 150;
                        const remainingWords =
                          (chapterWords * remainingPages) / Math.max(1, totalSubPages);
                        const mins = Math.max(1, Math.round(remainingWords / 190));
                        return currentSubPage >= totalSubPages
                          ? 'Dernière page du chap.'
                          : `~${mins} min restantes`;
                      })()}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      disabled={!canGoPrevPage}
                      onClick={handlePrevPageOrChapter}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 sm:py-1.5 rounded-full border border-rule hover:bg-paper-warm text-xs font-semibold text-ink-2 hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                    >
                      <ChevronLeft size={14} />
                      <span className="truncate">
                        {currentSubPage > 1
                          ? 'Page préc.'
                          : currentChapterNum > 1
                          ? `Chap. ${currentChapterNum - 1}`
                          : 'Précédent'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!canGoNextPage}
                      onClick={handleNextPageOrChapter}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 sm:py-1.5 rounded-full bg-prune hover:bg-prune-2 text-white text-xs font-bold shadow-sm disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                    >
                      <span className="truncate">
                        {currentSubPage < totalSubPages
                          ? `Suivante (${currentSubPage + 1}/${totalSubPages})`
                          : currentChapterNum < totalChaptersCount
                          ? `Chap. ${currentChapterNum + 1}`
                          : 'Terminé'}
                      </span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </footer>
              </>
            )}
          </article>
        </div>
      )}

      {/* Fond transparent pour fermer le tiroir actif au clic extérieur */}
      {activeDrawer !== 'none' && (
        <div
          onClick={() => setActiveDrawer('none')}
          className="fixed inset-0 bg-black/15 z-40"
          aria-hidden="true"
        />
      )}

      {/* ======================================================================
          TIROIR LATÉRAL : SOMMAIRE DES CHAPITRES (TOC)
         ====================================================================== */}
      {activeDrawer === 'toc' && (
        <div className="fixed left-0 lg:left-[252px] top-[52px] sm:top-14 bottom-0 w-[88vw] max-w-[320px] bg-paper border-r border-rule shadow-2xl z-50 p-5 sm:p-6 flex flex-col animate-in slide-in-from-left">
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-rule">
            <h3 className="font-serif text-xl text-ink m-0">Sommaire</h3>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              className="p-2.5 sm:p-1.5 rounded-full hover:bg-paper-warm text-ink-3 hover:text-ink cursor-pointer"
              aria-label="Fermer"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {(chapterData?.book.chapters || []).map((ch) => {
              const isCurrent = ch.number === currentChapterNum;
              const isPast = ch.number < currentChapterNum;
              return (
                <button
                  key={ch.id || ch.number}
                  type="button"
                  onClick={() => handleSelectChapterNumber(ch.number)}
                  className={`w-full text-left p-3 rounded-xl transition-all text-[13px] cursor-pointer ${
                    isCurrent
                      ? 'bg-sauge-wash text-sauge font-bold border border-sauge'
                      : 'bg-paper-warm hover:bg-paper-2 text-ink font-semibold'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {ch.title} {isCurrent ? '· En cours' : ''}
                    </span>
                    {isPast && <Check size={13} className="text-sauge flex-shrink-0" />}
                  </div>
                  <div className="text-[11px] opacity-75 font-mono mt-0.5">
                    {ch.wordCount} mots
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================================
          TIROIR LATÉRAL : SIGNETS ET ANNOTATIONS
         ====================================================================== */}
      {activeDrawer === 'bookmarks' && (
        <div className="fixed left-0 lg:left-[252px] top-[52px] sm:top-14 bottom-0 w-[88vw] max-w-[320px] bg-paper border-r border-rule shadow-2xl z-50 p-5 sm:p-6 flex flex-col animate-in slide-in-from-left">
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-rule">
            <h3 className="font-serif text-xl text-ink m-0">Signets &amp; Notes</h3>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              className="p-2.5 sm:p-1.5 rounded-full hover:bg-paper-warm text-ink-3 hover:text-ink cursor-pointer"
              aria-label="Fermer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Ajout rapide d'un signet */}
          <div className="pb-4 mb-4 border-b border-rule-soft space-y-2">
            <label className="block text-[10px] uppercase tracking-wider font-bold text-ink-3">
              Nouveau signet · Chap. {currentChapterNum} (Sous-page {currentSubPage})
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newBookmarkNote}
                onChange={(e) => setNewBookmarkNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const noteText = newBookmarkNote.trim()
                      ? `${newBookmarkNote.trim()} (Sous-page ${currentSubPage})`
                      : `Sous-page ${currentSubPage}`;
                    handleCreateAnnotation(
                      'bookmark',
                      chapterData?.chapter.title || `Chapitre ${currentChapterNum}`,
                      noteText
                    );
                  }
                }}
                placeholder="Note phonétique ou littéraire…"
                className="flex-1 bg-paper-warm border border-rule rounded-xl px-3 py-2 text-xs text-ink outline-none focus:border-prune"
              />
              <button
                type="button"
                onClick={() => {
                  const noteText = newBookmarkNote.trim()
                    ? `${newBookmarkNote.trim()} (Sous-page ${currentSubPage})`
                    : `Sous-page ${currentSubPage}`;
                  handleCreateAnnotation(
                    'bookmark',
                    chapterData?.chapter.title || `Chapitre ${currentChapterNum}`,
                    noteText
                  );
                }}
                className="px-3 py-2 rounded-xl bg-prune hover:bg-prune-2 text-white text-xs font-bold flex items-center gap-1 flex-shrink-0"
                title="Enregistrer le signet"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3">
            {annotations.length === 0 ? (
              <div className="text-center py-10 space-y-2 text-ink-3">
                <Bookmark size={26} className="mx-auto opacity-50" />
                <p className="text-xs">Aucun signet ni passage surligné dans cet ouvrage.</p>
              </div>
            ) : (
              annotations.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-rule bg-paper-warm space-y-1.5 relative group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const subMatch = item.note?.match(/Sous-page\s+(\d+)/i);
                        const parsedSubPage = subMatch ? Number(subMatch[1]) : undefined;
                        handleSelectChapterNumber(item.chapterNumber, parsedSubPage);
                      }}
                      className={`text-[10px] font-bold uppercase tracking-wider hover:underline ${
                        item.type === 'highlight' ? 'text-sauge' : 'text-terre'
                      }`}
                    >
                      Chap. {item.chapterNumber} ·{' '}
                      {item.type === 'highlight' ? 'Surlignage' : 'Note Phonétique'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnotation(item.id)}
                      className="text-ink-3 hover:text-terre p-0.5 opacity-70 group-hover:opacity-100"
                      title="Supprimer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <p className="text-[12.5px] text-ink m-0 line-clamp-3">
                    « {item.selectedText} »
                  </p>
                  {item.note && (
                    <p className="text-[11px] text-ink-2 italic m-0 pt-1 border-t border-rule-soft">
                      {item.note}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ======================================================================
          PANNEAU D'INSPECTION (BOTTOM-SHEET CENTRÉ SUR MOBILE, CARTE FLOTTANTE SUR DESKTOP)
         ====================================================================== */}
      {selectedWord && (
        <>
          <div
            onClick={() => setSelectedWord(null)}
            className="fixed inset-0 bg-black/35 z-40 sm:hidden animate-in fade-in"
            aria-hidden="true"
          />
          <div className="fixed inset-x-0 bottom-0 sm:inset-auto sm:right-6 sm:bottom-6 md:right-8 md:bottom-8 w-full sm:w-[376px] max-h-[82dvh] overflow-y-auto bg-paper rounded-t-[26px] sm:rounded-[24px] border-t sm:border border-rule shadow-2xl p-5 sm:p-6 z-50 animate-in fade-in slide-in-from-bottom-4">
            <div className="w-10 h-1 rounded-full bg-rule mx-auto mb-3 sm:hidden" />

            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedWord.corpusLevel && (
                    <span className="inline-block text-[9.5px] uppercase tracking-[0.12em] font-extrabold text-prune bg-prune-wash px-2 py-0.5 rounded-full">
                      Niveau {selectedWord.corpusLevel}
                    </span>
                  )}
                  <span className="inline-block text-[9.5px] uppercase tracking-[0.12em] font-extrabold text-sauge bg-sauge-wash px-2.5 py-0.5 rounded-full">
                    {selectedWord.grammatical}
                  </span>
                </div>
                <h3 className="font-serif text-[22px] font-normal text-ink mt-1 mb-0.5 break-words">
                  {selectedWord.lemma || selectedWord.word}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWord(null)}
                aria-label="Fermer la fiche du mot"
                className="text-ink-3 hover:text-ink p-1 cursor-pointer flex-shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <span className="font-ipa text-[16px] text-sauge font-bold">
                {selectedWord.ipa}
              </span>
              <button
                type="button"
                onClick={() => speakText(selectedWord.word, activeLang, 0.9)}
                className="h-7 px-2.5 rounded-full bg-soleil-wash hover:bg-soleil text-soleil-ink inline-flex items-center gap-1 text-[11px] font-bold transition-colors cursor-pointer"
                title="Écouter la prononciation du mot"
              >
                <Volume2 size={12} />
                <span>Mot</span>
              </button>
              {selectedWord.sentence && selectedWord.sentence.length > selectedWord.word.length + 4 && (
                <button
                  type="button"
                  disabled={isWordSentenceHdLoading}
                  onClick={() => speakWordSentenceHd(selectedWord.sentence || '', activeLang)}
                  className="h-7 px-2.5 rounded-full bg-sauge-wash hover:bg-sauge text-sauge hover:text-white inline-flex items-center gap-1 text-[11px] font-bold transition-colors disabled:opacity-60 cursor-pointer"
                  title="Écouter la phrase entière en voix HD"
                >
                  {isWordSentenceHdLoading ? (
                    <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Headphones size={12} />
                  )}
                  <span>{isWordSentenceHdLoading ? 'Voix HD…' : 'Phrase HD'}</span>
                </button>
              )}
            </div>

          <div className="bg-paper-warm rounded-xl border border-rule-soft p-3.5 mb-4 space-y-2.5">
            {wordLoading ? (
              <p className="text-xs text-ink-3 italic animate-pulse m-0">
                Immersion {activeLang.toUpperCase()} : synonymes simples et définition…
              </p>
            ) : (
              <>
                {selectedWord.synonyms && selectedWord.synonyms.length > 0 && (
                  <div>
                    <p className="text-[9.5px] uppercase tracking-[0.11em] font-bold text-ink-3 mb-1.5 m-0">
                      {activeLang === 'de'
                        ? 'Einfache Synonyme'
                        : activeLang === 'en'
                        ? 'Simpler synonyms'
                        : activeLang === 'es'
                        ? 'Sinónimos simples'
                        : 'Synonymes plus simples'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedWord.synonyms.map((syn) => (
                        <button
                          key={syn}
                          type="button"
                          onClick={() =>
                            handleInteractiveWordClick(
                              syn,
                              selectedWord.sentence || '',
                              activeLang
                            )
                          }
                          className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sauge-wash text-sauge border border-sauge hover:bg-sauge hover:text-white transition-colors"
                          title={`Explorer « ${syn} » en immersion`}
                        >
                          {syn}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[12.5px] text-ink leading-[1.48] m-0">
                  {selectedWord.definition}
                </p>

                {selectedWord.translation && (
                  <div className="pt-1 border-t border-rule-soft">
                    <button
                      type="button"
                      onClick={() => setShowTranslationRescue((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-ink-3 hover:text-prune transition-colors cursor-pointer"
                    >
                      <Eye size={12} />
                      <span>
                        {showTranslationRescue
                          ? 'Masquer la traduction'
                          : 'Voir la traduction'}
                      </span>
                    </button>
                    {showTranslationRescue && (
                      <p className="text-xs font-semibold text-prune mt-1.5 mb-0 bg-prune-wash px-2.5 py-1.5 rounded-lg">
                        {selectedWord.translation}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={savingFsrs || savedToFsrs}
              onClick={handleAddWordToFsrs}
              className={`w-full rounded-full py-2.5 px-4 text-[11px] font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                savedToFsrs
                  ? 'bg-sauge-wash text-sauge cursor-default'
                  : 'bg-sauge hover:bg-sauge-2 text-white shadow-sm'
              }`}
            >
              {savedToFsrs ? <Check size={13} /> : <Sparkles size={13} />}
              <span>
                {savedToFsrs
                  ? 'Ajouté à mes cartes'
                  : savingFsrs
                  ? 'Enregistrement…'
                  : 'Ajouter à mes cartes'}
              </span>
            </button>

            <button
              type="button"
              disabled={savingFsrs}
              onClick={handleMarkWordMastered}
              className="w-full rounded-full py-2 px-4 text-[11px] font-bold border border-sauge bg-sauge-wash hover:bg-sauge hover:text-white text-sauge transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              title="Ce mot ne sera plus souligné dans vos prochains chapitres et livres"
            >
              <Check size={13} />
              <span>Déjà connu (ne plus souligner)</span>
            </button>

            <button
              type="button"
              onClick={handleSendToShadowing}
              className="w-full bg-paper-2 hover:bg-paper-warm border border-rule text-ink rounded-full py-2 px-4 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              Répéter à l’oral (Shadowing)
            </button>
          </div>
        </div>
        </>
      )}
    </div>
  );
};
