# Documentation Technique — WonderWord-UNI

> **Projet de Master Humanités Numériques (Parcours NET) — Université Paris 8**  
> **Langues cibles principales :** Français (`fr`) & Allemand (`de`)  
> **Production :** [https://wonderword.luisbetancourt.fr](https://wonderword.luisbetancourt.fr)

---

## 1. Vue d’Ensemble de l’Architecture (4 Conteneurs Isolés)

WonderWord-UNI repose sur une architecture micro-services conteneurisée orchestrée par `docker-compose.yml` autour d’un réseau privé Docker (`wonderword-network`) :

| Service Docker | Pile Technologique | Port Interne / Exposé | Rôle Technique |
| :--- | :--- | :--- | :--- |
| `wonderword-client` | React 19, TypeScript 5.8, Vite 8, Tailwind CSS, Nginx Alpine | `80` → `3000` | SPA réactive, rendu typographique `<ruby><rt>`, encodage audio Web Audio PCM 16 kHz, graphiques acoustiques SVG. |
| `wonderword-server` | Node.js 24, Fastify 5, Prisma ORM 6, `@fastify/jwt`, `@fastify/multipart` | `5000` → `5000` | API REST principale, authentification JWT/OAuth2, ingestion littéraire, algorithme FSRS-4.5, cache TTS HD et proxy sécurisé vers Praat. |
| `wonderword-postgres` | PostgreSQL 17 Alpine | `5432` (`127.0.0.1`) | Persistance relationnelle des utilisateurs, œuvres intégrales, chapitres, annotations, cartes FSRS-4.5 et lexique CECR. |
| `wonderword-phonetics` | Python 3.12, FastAPI, `praat-parselmouth`, `numpy`, `espeak-ng`, `ffmpeg` | `8001` (`127.0.0.1`) | Laboratoire acoustique isolé : extraction F0/F1/F2/F3, normalisation du conduit vocal, DTW sur MFCC et reconnaissance vocale ASR. |

> **Sécurité par conception :** Les conteneurs `wonderword-postgres` et `wonderword-phonetics` ne sont jamais exposés sur Internet. Toute requête d’analyse acoustique transite par `POST /api/phonetics/analyze` sur `wonderword-server`, qui vérifie le jeton JWT et impose une limite stricte de 15 Mo.

---

## 2. Modèle de Données Relationnel (Prisma & PostgreSQL 17)

Le schéma [`server/prisma/schema.prisma`](../server/prisma/schema.prisma) structure 7 entités :

1. **`User` (`users`)** : Identifiants (`email`, `passwordHash` Bcrypt ou `googleId` OAuth2), préférences linguistiques (`nativeLang`, `targetLang` centrées sur `fr`/`de`), jetons de vérification et de réinitialisation.
2. **`Book` (`books`)** : Métadonnées éditoriales (`slug`, `title`, `author`, `language`, `cefrLevel`, `totalChapters`, `totalWords`, `publisher`).
3. **`Chapter` (`chapters`)** : Contenu HTML assaini (`contentHtml`), numéro séquentiel et décompte lexical (`wordCount`). Contrainte d’unicité `@@unique([bookId, number])`.
4. **`UserBook` (`user_books`)** : Bibliothèque personnelle de chaque lecteur (`currentChapter`, `progressPercent`, `status`). **Un nouvel utilisateur démarre avec 0 entrée dans `user_books`**.
5. **`ReaderAnnotation` (`reader_annotations`)** : Signets paginés (`bookmark`) et passages surlignés (`highlight`) associés aux 4 pigments éditoriaux (*Soleil, Sauge, Prune, Terre*).
6. **`VocabularyCard` (`vocabulary_cards`)** : Cartes contextuelles 1:1 intégrant les **paramètres mathématiques FSRS-4.5** :
   - `word`, `ipa`, `definition`, `translation`, `grammatical`, `contextSentence`, `language`
   - `status` (`new` | `learning` | `review` | `mastered`)
   - `stability` ($S$), `difficulty` ($D$), `elapsedDays`, `scheduledDays`, `reps`, `lapses`, `lastReview`, `nextReview`
   - Index composite `@@index([userId, nextReview])` pour l’extraction instantanée des révisions dues.
7. **`CorpusLexicon` (`corpus_lexicon`)** : Échantillon fréquentiel gradué **A1 à C2** (**2 810 lemmes** : 1 894 en français, 916 en allemand), prêt à recevoir les +10 000 lemmes de *Lexique 3.83* (FR) et *DeReWo* (DE).

---

## 3. Moteurs Linguistiques, Cognitifs et Acoustiques

### 3.1 Ingestion Littéraire & Auto-Guérison Multi-Chapitres (`server/src/services/catalog.ts`)
- **Sources fédérées :** Interrogation conjointe de **Project Gutenberg** (API Gutendex + miroir académique haute disponibilité de l’Université de Waterloo `mirror.csclub.uwaterloo.ca`) et **DraCor** (*FreDraCor* & *GerDraCor*).
- **Décodage & Nettoyage :** Détection automatique d’encodage UTF-8 / Windows-1252, suppression des en-têtes/licences Gutenberg et découpage structurel en chapitres équilibrés (`splitTextIntoChapters`).
- **Auto-guérison (`healBookChaptersIfTruncated`) :** Si une œuvre présente en base ne comportait qu’un court extrait initial, l’ouverture ou l’importation télécharge et reconstruit automatiquement l’édition intégrale multi-chapitres.

### 3.2 Moteur Phonologique de Liaison Française (`client/src/lib/frenchLiaison.ts`)
Contrairement aux approches naïves qui lient toute consonne finale devant voyelle, le moteur applique les règles phonologiques du français standard :
- **Distinction *h muet* vs *h aspiré* :** Base de **+150 racines lexicales à *h aspiré*** (*haine, harpie, hasard, haut, héros, hibou, honte, houka, huée, huit…*) gérant pluriels, ponctuations attachées et mots composés (`les‿hommes` vs `des // harpies`, `sans // haine`).
- **Blocages syntaxiques obligatoires :** Conjonctions `et` / `ou`, numéraux `onze` / `huit` / `un` postposé, élisions consonantiques (`dans l'océan`, `sans s'arrêter`), inversions sujet-verbe (`avez-vous // eu`) et pronom sujet `l'un` (`L'un // agace`).
- ** Phonèmes restitués au survol :** Info-bulle précisant la consonne de liaison réalisée (`/z/`, `/n/`, `/t/`, `/v/`, `/ʁ/`).

### 3.3 Corpus Échantillon A1–C2 & Résolveur Morphologique (`client/src/lib/corpusMatch.ts`)
- Sélection dédupliquée **par sous-page** (maximum 5 mots cibles par niveau CECR sur la sous-page affichée) afin d’éviter la surcharge cognitive.
- Lemmatisation côté client des formes fléchies françaises et allemandes (participes, pluriels, *Umlaute*, verbes irréguliers fréquents) croisée avec `corpus_lexicon`.
- **Exclusion globale des acquis :** Toute carte dont le statut passe à `mastered` est immédiatement exclue du surlignage sur l’ensemble des pages et des ouvrages de la même langue.

### 3.4 Planificateur FSRS-4.5 Authentique (`server/src/services/fsrs.ts`)
Implémentation fidèle du modèle **DSR (Difficulty, Stability, Retrievability)** de Jarrett Ye (FSRS-4.5) avec ses 17 poids canoniques $w_0 \dots w_{16}$ :
- **Courbe d’oubli en loi de puissance :**
  $$R(t, S) = \left(1 + \frac{19}{81} \cdot \frac{t}{S}\right)^{-0.5}$$
  garantissant exactement $R(S, S) = 90\%$ à l’échéance $t = S$.
- **Quatre notes de rappel :** `1 = À revoir` (10 min + réinsertion dans la session active), `2 = Difficile` (12 h initial), `3 = Bien`, `4 = Facile`.
- **Promotion automatique :** Lorsqu’une carte atteint $S \ge 21\text{ jours}$ après au moins $4$ rappels réussis, elle est automatiquement promue au statut **`mastered`** (*Maîtrisée ✓*).

### 3.5 Synthèse Vocale Neuronale HD & Cache WAV (`server/src/services/tts.ts`)
- **Voix HD :** Intégration de `gemini-2.5-flash-preview-tts` (Google AI Studio) avec 6 voix expressives (`Aoede`, `Kore`, `Charon`, `Puck`, `Leda`, `Orus`) et encapsulation PCM 16-bit 24 kHz en conteneur `RIFF/WAVE`.
- **Double niveau de cache :** Cache mémoire LRU + volume Docker persistant `/app/tts-cache` (`X-TTS-Cache: HIT` servi en `< 200 ms`, préservant les crédits API).
- **Stratégie hybride :** Lecture de page et *Shadowing* sur voix neuronale Gemini HD ; clic sur mot isolé sur Web Speech API (latence `0 ms`, `0` quota) avec bascule automatique de secours.

### 3.6 Laboratoire Acoustique Praat / Parselmouth (`phonetics/app/analysis.py`)
1. **Capture Client (`client/src/lib/phonetics.ts`) :** Acquisition `MediaRecorder` avec filtrage WebRTC (`echoCancellation`, `noiseSuppression`, `autoGainControl`), VU-mètre RMS temps réel (`AnalyserNode`), rééchantillonnage `OfflineAudioContext` en **WAV PCM mono 16 kHz**, normalisation douce de gain et détection de micro muet (`peak < 0.008`).
2. **Analyse Formantique & Normalisation du Conduit Vocal :** Extraction Praat (`to_formant_burg`, `to_pitch`, `to_intensity`) et estimation d’un facteur d’échelle morphologique `vt_scale` combinant la médiane de $F_3$ et $F_0$ moyen afin d’évaluer équitablement les voix féminines et masculines dans des inventaires vocaliques propres à chaque langue (`fr`, `de`).
3. **Segmentation Syllabique & Prosodie :** Découpage des groupes voisés continus aux creux locaux d’intensité ($\ge 1{,}6\text{ dB}$) pour mesurer le débit articulatoire réel (`syll./s`), détection des pauses d’hésitation ($\ge 250\text{ ms}$) et alignement **DTW bandé** (distance cosinus sur 12 coefficients MFCC sans $c_0$) contre l’audio de référence Gemini HD (ou `espeak-ng` en secours).
4. **Reconnaissance Lexicale ASR :** Transcription multimodale via `gemini-2.5-flash` (`thinkingBudget: 0`, fallback `gemini-2.0-flash`) ou Vosk local, comparée à la phrase cible par distance de Levenshtein lexicale (*Word Error Rate*).

---

## 4. Référence des Endpoints REST Principaux

| Méthode & Route | Auth | Description |
| :--- | :---: | :--- |
| `POST /api/auth/register` / `login` / `google` | Non | Création de compte (initialisé à vide), connexion email/mot de passe ou Google OAuth 2.0. |
| `GET /api/auth/me` · `PUT /api/auth/me` | JWT | Lecture et mise à jour du profil et des langues (`fr` / `de`). |
| `DELETE /api/auth/me/data` | JWT | Remise à zéro sécurisée des seules données personnelles de l’utilisateur connecté. |
| `GET /api/books/discover` | Non | Recherche paginée dans le catalogue fédéré (Patrimoine, Gutenberg, DraCor FR/DE). |
| `POST /api/books/import` · `POST /api/books/custom` | JWT | Importation intégrale multi-chapitres ou création d’un texte depuis le Studio. |
| `GET /api/books/my-library` | JWT | Liste stricte des ouvrages personnels de l’utilisateur connecté. |
| `GET /api/books/:id/chapters/:num` | Opt. | Contenu d’un chapitre avec auto-guérison si l’ouvrage était tronqué. |
| `GET /api/books/corpus` | Non | Lexique fréquentiel gradué CECR (`A1`–`C2`) pour `fr` ou `de`. |
| `POST /api/books/analyze-word` | Non | Analyse lexicale en immersion (API, synonymes Wiktionary/OpenThesaurus, définition, traduction). |
| `GET /api/books/vocabulary` · `POST /api/books/vocabulary` | JWT | Liste enrichie FSRS-4.5 (`retrievability`, `isDue`, `schedulePreview`) et ajout auto-analysé. |
| `POST /api/books/vocabulary/:cardId/review` | JWT | Validation d’un rappel FSRS-4.5 (`rating` `1` à `4`) et recalcul de $S$, $D$ et `nextReview`. |
| `PUT /api/books/vocabulary/:cardId` · `POST .../reset` | JWT | Édition complète d’une carte ou réinitialisation de sa planification FSRS. |
| `PATCH /api/books/vocabulary/:cardId/status` | JWT | Bascule manuelle `mastered` / `learning` (masquage global dans les livres). |
| `GET /api/tts/status` · `POST /api/tts/speak` | Non | Statut et synthèse vocale neuronale Gemini HD avec cache WAV persistant. |
| `GET /api/phonetics/health` · `POST /api/phonetics/analyze` | Non / JWT | Santé du microservice Praat et analyse acoustique complète d’un enregistrement WAV 16 kHz. |
